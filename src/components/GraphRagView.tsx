import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  FileText,
  Loader2,
  Network,
  RefreshCw,
  Search,
  Sparkles,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from "lucide-react";
import type { GraphEntityNode, GraphEntityType, GraphPayload } from "../types";

interface GraphRagViewProps {
  graph: GraphPayload | null;
  isLoading: boolean;
  isRebuilding: boolean;
  onRefresh: () => void;
  onRebuild: (force?: boolean) => Promise<void>;
  onOpenNoteById: (noteId: string) => void;
  onAskAboutEntity: (entityName: string, noteIds: string[]) => void;
}

const TYPE_COLORS: Record<GraphEntityType, string> = {
  person: "#4F46BA",
  project: "#7E74EE",
  topic: "#107C41",
  decision: "#C27D0E",
  action: "#C42B3E",
  organization: "#2F5ECA",
  term: "#7F7C94",
};

interface SimNode {
  id: string;
  kind: "note" | "entity";
  label: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  entityType?: GraphEntityType;
  communityId?: string;
  noteIds: string[];
  rawEntity?: GraphEntityNode;
}

interface SimEdge {
  source: string;
  target: string;
  label: string;
  weight: number;
  kind: "note-link" | "relation";
  evidence?: string;
}

export const GraphRagView: React.FC<GraphRagViewProps> = ({
  graph,
  isLoading,
  isRebuilding,
  onRefresh,
  onRebuild,
  onOpenNoteById,
  onAskAboutEntity,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [showNotes, setShowNotes] = useState(true);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);

  // Camera pan/zoom state kept in ref for 60fps smooth canvas rendering
  const camRef = useRef({ x: 0, y: 0, zoom: 1 });
  const dragRef = useRef<{ mode: "none" | "pan" | "node"; nodeId?: string; lastX: number; lastY: number }>({
    mode: "none",
    lastX: 0,
    lastY: 0,
  });
  const nodesRef = useRef<SimNode[]>([]);
  const edgesRef = useRef<SimEdge[]>([]);

  // Build simulation nodes & edges when graph/filters change
  const { visibleNodes, visibleEdges } = useMemo(() => {
    if (!graph) return { visibleNodes: [] as SimNode[], visibleEdges: [] as SimEdge[] };

    const q = search.trim().toLowerCase();
    const communityColor = new Map(graph.communities.map((c) => [c.id, c.color]));

    const filteredEntities = graph.entities.filter((e) => {
      if (typeFilter !== "all" && e.type !== typeFilter) return false;
      if (q && !e.name.toLowerCase().includes(q) && !e.description.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    const entIds = new Set(filteredEntities.map((e) => e.id));
    const listNodes: SimNode[] = [];
    const listEdges: SimEdge[] = [];

    filteredEntities.forEach((e, idx) => {
      const angle = (idx / Math.max(1, filteredEntities.length)) * Math.PI * 2;
      const dist = 120 + (idx % 4) * 55;
      listNodes.push({
        id: `e:${e.id}`,
        kind: "entity",
        label: e.name,
        x: Math.cos(angle) * dist,
        y: Math.sin(angle) * dist,
        vx: 0,
        vy: 0,
        radius: Math.min(20, 8 + Math.sqrt(Math.max(1, e.degree + e.noteIds.length)) * 3.2),
        color: TYPE_COLORS[e.type] || communityColor.get(e.communityId) || "#7E74EE",
        entityType: e.type,
        communityId: e.communityId,
        noteIds: e.noteIds,
        rawEntity: e,
      });
    });

    for (const ed of graph.edges) {
      if (entIds.has(ed.sourceEntityId) && entIds.has(ed.targetEntityId)) {
        listEdges.push({
          source: `e:${ed.sourceEntityId}`,
          target: `e:${ed.targetEntityId}`,
          label: ed.relationType,
          weight: ed.weight,
          kind: "relation",
          evidence: ed.evidence,
        });
      }
    }

    if (showNotes) {
      graph.notes.forEach((n, idx) => {
        const linked = n.entityIds.filter((eid) => entIds.has(eid));
        if (linked.length === 0 && q && !n.title.toLowerCase().includes(q)) return;
        const angle = (idx / Math.max(1, graph.notes.length)) * Math.PI * 2 + 0.4;
        const dist = 240;
        listNodes.push({
          id: `n:${n.id}`,
          kind: "note",
          label: n.title,
          x: Math.cos(angle) * dist,
          y: Math.sin(angle) * dist,
          vx: 0,
          vy: 0,
          radius: 17,
          color: "#5E54D6",
          noteIds: [n.id],
        });
        for (const eid of linked) {
          listEdges.push({
            source: `n:${n.id}`,
            target: `e:${eid}`,
            label: "MENTIONS",
            weight: 1,
            kind: "note-link",
          });
        }
      });
    }

    return { visibleNodes: listNodes, visibleEdges: listEdges };
  }, [graph, search, showNotes, typeFilter]);

  useEffect(() => {
    nodesRef.current = visibleNodes.map((n) => ({ ...n }));
    edgesRef.current = visibleEdges;
  }, [visibleNodes, visibleEdges]);

  // Physics loop + HTML5 Canvas renderer
  useEffect(() => {
    let rafId = 0;

    const tick = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = window.devicePixelRatio || 1;
        const rect = canvas.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
            canvas.width = Math.round(rect.width * dpr);
            canvas.height = Math.round(rect.height * dpr);
          }

          const nodes = nodesRef.current;
          const edges = edgesRef.current;
          const nodeMap = new Map(nodes.map((n) => [n.id, n]));

          // Simple stable force-directed step
          for (let i = 0; i < nodes.length; i++) {
            const a = nodes[i];
            if (dragRef.current.mode === "node" && dragRef.current.nodeId === a.id) continue;
            // Gentle centering gravity
            a.vx += -a.x * 0.0022;
            a.vy += -a.y * 0.0022;

            for (let j = i + 1; j < nodes.length; j++) {
              const b = nodes[j];
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const d2 = dx * dx + dy * dy + 25;
              const repulse = 1550 / d2;
              const d = Math.sqrt(d2);
              const fx = (dx / d) * repulse;
              const fy = (dy / d) * repulse;
              a.vx -= fx;
              a.vy -= fy;
              if (!(dragRef.current.mode === "node" && dragRef.current.nodeId === b.id)) {
                b.vx += fx;
                b.vy += fy;
              }
            }
          }

          for (const ed of edges) {
            const a = nodeMap.get(ed.source);
            const b = nodeMap.get(ed.target);
            if (!a || !b) continue;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const dist = Math.sqrt(dx * dx + dy * dy) || 1;
            const targetLen = ed.kind === "note-link" ? 115 : 85;
            const k = ed.kind === "note-link" ? 0.015 : 0.025;
            const f = (dist - targetLen) * k;
            const fx = (dx / dist) * f;
            const fy = (dy / dist) * f;
            if (!(dragRef.current.mode === "node" && dragRef.current.nodeId === a.id)) {
              a.vx += fx;
              a.vy += fy;
            }
            if (!(dragRef.current.mode === "node" && dragRef.current.nodeId === b.id)) {
              b.vx -= fx;
              b.vy -= fy;
            }
          }

          for (const n of nodes) {
            if (dragRef.current.mode === "node" && dragRef.current.nodeId === n.id) continue;
            n.vx *= 0.84;
            n.vy *= 0.84;
            n.x += n.vx;
            n.y += n.vy;
          }

          // Render
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.save();
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, rect.width, rect.height);
            ctx.fillStyle = "#F8F7FE";
            ctx.fillRect(0, 0, rect.width, rect.height);

            // Subtle dot grid
            const cam = camRef.current;
            ctx.translate(rect.width / 2 + cam.x, rect.height / 2 + cam.y);
            ctx.scale(cam.zoom, cam.zoom);

            const focusId = hoveredNodeId || selectedNodeId;
            const connectedSet = new Set<string>();
            if (focusId) {
              connectedSet.add(focusId);
              for (const ed of edges) {
                if (ed.source === focusId) connectedSet.add(ed.target);
                if (ed.target === focusId) connectedSet.add(ed.source);
              }
            }

            // Draw edges
            for (const ed of edges) {
              const a = nodeMap.get(ed.source);
              const b = nodeMap.get(ed.target);
              if (!a || !b) continue;
              const isHighlighted = !focusId || (ed.source === focusId || ed.target === focusId);

              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              if (ed.kind === "note-link") {
                ctx.setLineDash([4, 4]);
                ctx.strokeStyle = isHighlighted ? "rgba(79,70,186,0.3)" : "rgba(126,116,238,0.09)";
                ctx.lineWidth = isHighlighted ? 1.2 : 0.7;
              } else {
                ctx.setLineDash([]);
                ctx.strokeStyle = isHighlighted ? "rgba(126,116,238,0.56)" : "rgba(126,116,238,0.12)";
                ctx.lineWidth = Math.min(3.5, 1 + ed.weight * 0.55);
              }
              ctx.stroke();
              ctx.setLineDash([]);

              if (focusId && isHighlighted && ed.kind === "relation") {
                ctx.font = "600 9px 'Plus Jakarta Sans', sans-serif";
                ctx.fillStyle = "#4F46BA";
                const mx = (a.x + b.x) / 2;
                const my = (a.y + b.y) / 2;
                ctx.fillText(ed.label.replace(/_/g, " ").toLowerCase(), mx + 3, my - 3);
              }
            }

            // Draw nodes
            for (const n of nodes) {
              const dimmed = focusId && !connectedSet.has(n.id);
              const isSelected = n.id === selectedNodeId;
              ctx.globalAlpha = dimmed ? 0.2 : 1;

              if (n.kind === "note") {
                ctx.fillStyle = "#5E54D6";
                ctx.beginPath();
                ctx.roundRect(n.x - 15, n.y - 11, 30, 22, 7);
                ctx.fill();
                if (isSelected) {
                  ctx.strokeStyle = "#4F46BA";
                  ctx.lineWidth = 2.5;
                  ctx.stroke();
                }
                ctx.fillStyle = "#FFFFFF";
                ctx.font = "700 9px 'Plus Jakarta Sans', sans-serif";
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText("DOC", n.x, n.y);
              } else {
                ctx.beginPath();
                ctx.arc(n.x, n.y, n.radius, 0, Math.PI * 2);
                ctx.fillStyle = n.color;
                ctx.fill();
                if (isSelected || n.id === hoveredNodeId) {
                  ctx.strokeStyle = "#FFFFFF";
                  ctx.lineWidth = 3;
                  ctx.stroke();
                  ctx.strokeStyle = n.color;
                  ctx.lineWidth = 1.5;
                  ctx.stroke();
                }
              }

              // Label
              ctx.textAlign = "center";
              ctx.textBaseline = "top";
              ctx.font = n.kind === "note" ? "600 10.5px 'Plus Jakarta Sans', sans-serif" : "600 10px 'Plus Jakarta Sans', sans-serif";
              ctx.fillStyle = "#242424";
              const text = n.label.length > 24 ? n.label.slice(0, 22) + "…" : n.label;
              ctx.fillText(text, n.x, n.y + (n.kind === "note" ? 14 : n.radius + 4));
            }
            ctx.globalAlpha = 1;
            ctx.restore();
          }
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [hoveredNodeId, selectedNodeId]);

  const toWorld = (clientX: number, clientY: number) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const cam = camRef.current;
    return {
      x: (clientX - rect.left - rect.width / 2 - cam.x) / cam.zoom,
      y: (clientY - rect.top - rect.height / 2 - cam.y) / cam.zoom,
    };
  };

  const hitTest = (wx: number, wy: number): SimNode | null => {
    const nodes = nodesRef.current;
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i];
      const dx = wx - n.x;
      const dy = wy - n.y;
      const r = n.kind === "note" ? 18 : n.radius + 4;
      if (dx * dx + dy * dy <= r * r) return n;
    }
    return null;
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const world = toWorld(e.clientX, e.clientY);
    const hit = hitTest(world.x, world.y);
    if (hit) {
      setSelectedNodeId(hit.id);
      dragRef.current = { mode: "node", nodeId: hit.id, lastX: e.clientX, lastY: e.clientY };
    } else {
      dragRef.current = { mode: "pan", lastX: e.clientX, lastY: e.clientY };
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (dragRef.current.mode === "node" && dragRef.current.nodeId) {
      const world = toWorld(e.clientX, e.clientY);
      const n = nodesRef.current.find((item) => item.id === dragRef.current.nodeId);
      if (n) {
        n.x = world.x;
        n.y = world.y;
        n.vx = 0;
        n.vy = 0;
      }
      return;
    }
    if (dragRef.current.mode === "pan") {
      camRef.current.x += e.clientX - dragRef.current.lastX;
      camRef.current.y += e.clientY - dragRef.current.lastY;
      dragRef.current.lastX = e.clientX;
      dragRef.current.lastY = e.clientY;
      return;
    }
    const world = toWorld(e.clientX, e.clientY);
    const hit = hitTest(world.x, world.y);
    setHoveredNodeId(hit ? hit.id : null);
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 0.9 : 1.1;
    camRef.current.zoom = Math.max(0.35, Math.min(2.6, camRef.current.zoom * factor));
  };

  const selectedEntity = useMemo(() => {
    if (!graph || !selectedNodeId?.startsWith("e:")) return null;
    return graph.entities.find((e) => e.id === selectedNodeId.slice(2)) || null;
  }, [graph, selectedNodeId]);

  const selectedNote = useMemo(() => {
    if (!graph || !selectedNodeId?.startsWith("n:")) return null;
    return graph.notes.find((n) => n.id === selectedNodeId.slice(2)) || null;
  }, [graph, selectedNodeId]);

  const selectedEntityRelations = useMemo(() => {
    if (!graph || !selectedEntity) return [];
    const entMap = new Map(graph.entities.map((e) => [e.id, e]));
    return graph.edges
      .filter((ed) => ed.sourceEntityId === selectedEntity.id || ed.targetEntityId === selectedEntity.id)
      .map((ed) => ({
        ...ed,
        otherName:
          ed.sourceEntityId === selectedEntity.id
            ? entMap.get(ed.targetEntityId)?.name || "?"
            : entMap.get(ed.sourceEntityId)?.name || "?",
        direction: ed.sourceEntityId === selectedEntity.id ? "out" : "in",
      }));
  }, [graph, selectedEntity]);

  const stats = graph?.stats;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div>
          <div className="flex items-center gap-2">
            <Network className="w-5 h-5 text-[#7E74EE]" />
            <h1 className="text-[20px] font-bold tracking-[-0.02em] text-[#242424]">
              Meeting Connections
            </h1>
          </div>
          <p className="text-[12.5px] text-[#7F7C94] mt-0.5">
            Visual map of shared people, projects, decisions, and topics across all your meetings.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            className="h-9 px-3 rounded-full fluent-btn-secondary text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            type="button"
            disabled={isRebuilding || !stats || stats.totalNotes === 0}
            onClick={() => onRebuild(stats ? stats.unindexedNotes === 0 : false)}
            className="h-9 px-4 rounded-full fluent-btn-primary text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
          >
            {isRebuilding ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            {isRebuilding
              ? "Updating map..."
              : stats && stats.unindexedNotes > 0
                ? `Analyze ${stats.unindexedNotes} new`
                : "Refresh Map"}
          </button>
        </div>
      </div>

      {/* Compact Metrics Strip */}
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="soft-card rounded-[16px] px-4 py-3">
            <div className="text-[11px] text-[#7F7C94]">Analyzed meetings</div>
            <div className="text-[18px] font-bold text-[#242424] tabular-nums">
              {stats.indexedNotes} <span className="text-[12px] font-normal text-[#7F7C94]">/ {stats.totalNotes}</span>
            </div>
          </div>
          <div className="soft-card rounded-[16px] px-4 py-3">
            <div className="text-[11px] text-[#7F7C94]">Key topics</div>
            <div className="text-[18px] font-bold text-[#4F46BA] tabular-nums">{stats.entityCount}</div>
          </div>
          <div className="soft-card rounded-[16px] px-4 py-3">
            <div className="text-[11px] text-[#7F7C94]">Connections</div>
            <div className="text-[18px] font-bold text-[#242424] tabular-nums">{stats.edgeCount}</div>
          </div>
          <div className="soft-card rounded-[16px] px-4 py-3">
            <div className="text-[11px] text-[#7F7C94]">Topic groups</div>
            <div className="text-[18px] font-bold text-[#242424] tabular-nums">{stats.communityCount}</div>
          </div>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="soft-card rounded-[18px] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#7F7C94] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter entities or notes..."
              className="h-8 pl-8 pr-3 rounded-full bg-[#F7F6FE] border border-[#7E74EE]/15 text-[12px] text-[#242424] focus:outline-none focus:ring-2 focus:ring-[#7E74EE]/25 w-48"
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="h-8 px-3 rounded-full bg-[#F7F6FE] border border-[#7E74EE]/15 text-[12px] font-medium text-[#424242] focus:outline-none"
          >
            <option value="all">All types</option>
            <option value="person">Person</option>
            <option value="project">Project</option>
            <option value="topic">Topic</option>
            <option value="decision">Decision</option>
            <option value="action">Action</option>
            <option value="organization">Organization</option>
            <option value="term">Term</option>
          </select>

          <label className="inline-flex items-center gap-1.5 text-[12px] text-[#55536A] cursor-pointer ml-1">
            <input
              type="checkbox"
              checked={showNotes}
              onChange={(e) => setShowNotes(e.target.checked)}
              className="accent-[#7E74EE]"
            />
            Show meetings
          </label>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => { camRef.current.zoom = Math.min(2.6, camRef.current.zoom * 1.2); }}
            className="w-7 h-7 rounded-full bg-[#F0EFFD] hover:bg-[#E4E2FC] text-[#4F46BA] flex items-center justify-center cursor-pointer"
            title="Zoom in"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => { camRef.current.zoom = Math.max(0.35, camRef.current.zoom * 0.8); }}
            className="w-7 h-7 rounded-full bg-[#F0EFFD] hover:bg-[#E4E2FC] text-[#4F46BA] flex items-center justify-center cursor-pointer"
            title="Zoom out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => { camRef.current = { x: 0, y: 0, zoom: 1 }; }}
            className="w-7 h-7 rounded-full bg-[#F0EFFD] hover:bg-[#E4E2FC] text-[#4F46BA] flex items-center justify-center cursor-pointer"
            title="Reset view"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Graph Canvas + Side Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_290px] gap-4">
        <div className="soft-card rounded-[24px] overflow-hidden relative h-[480px]">
          {!graph || (graph.entities.length === 0 && graph.notes.length === 0) ? (
            <div className="h-full flex flex-col items-center justify-center p-8 text-center">
              <Network className="w-10 h-10 text-[#C4BFF8] mb-3" />
              <p className="text-[14.5px] font-semibold text-[#242424]">No connections yet</p>
              <p className="text-[12.5px] text-[#7F7C94] mt-1 max-w-sm">
                Record meetings first, then click <strong>Analyze new</strong> or <strong>Refresh Map</strong> to discover shared people, projects, and topics.
              </p>
            </div>
          ) : graph.entities.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center p-8 text-center">
              <Sparkles className="w-9 h-9 text-[#7E74EE] mb-3" />
              <p className="text-[14.5px] font-semibold text-[#242424]">
                {graph.notes.length} meeting{graph.notes.length === 1 ? "" : "s"} ready to connect
              </p>
              <p className="text-[12.5px] text-[#7F7C94] mt-1 max-w-sm mb-4">
                Click below to find shared people, projects, decisions, and links across your meetings.
              </p>
              <button
                type="button"
                disabled={isRebuilding}
                onClick={() => onRebuild(false)}
                className="h-9 px-4 rounded-full fluent-btn-primary text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isRebuilding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                Find Connections
              </button>
            </div>
          ) : (
            <canvas
              ref={canvasRef}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={() => { dragRef.current.mode = "none"; }}
              onMouseLeave={() => {
                dragRef.current.mode = "none";
                setHoveredNodeId(null);
              }}
              onWheel={handleWheel}
              className="w-full h-full block cursor-grab active:cursor-grabbing"
            />
          )}

          {/* Legend */}
          {graph && graph.entities.length > 0 && (
            <div className="absolute bottom-3 left-3 bg-white/90 backdrop-blur-sm border border-[#7E74EE]/15 rounded-[12px] px-3 py-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[10.5px] text-[#55536A]">
              {Object.entries(TYPE_COLORS).map(([type, color]) => (
                <span key={type} className="inline-flex items-center gap-1 capitalize">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: color }} />
                  {type}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Right Node Inspector */}
        <aside className="soft-card rounded-[24px] p-4 h-[480px] overflow-y-auto space-y-4">
          {selectedEntity ? (
            <>
              <div>
                <span
                  className="text-[10.5px] font-bold uppercase px-2 py-0.5 rounded-full text-white"
                  style={{ backgroundColor: TYPE_COLORS[selectedEntity.type] || "#7E74EE" }}
                >
                  {selectedEntity.type}
                </span>
                <h2 className="text-[16px] font-bold text-[#242424] mt-2">
                  {selectedEntity.name}
                </h2>
                <p className="text-[12.5px] text-[#55536A] mt-1 leading-relaxed">
                  {selectedEntity.description || "Extracted entity across your recordings."}
                </p>
              </div>

              <button
                type="button"
                onClick={() =>
                  onAskAboutEntity(
                    `Jelaskan semua informasi dan hubungan terkait "${selectedEntity.name}" lintas rapat.`,
                    selectedEntity.noteIds,
                  )
                }
                className="w-full h-9 rounded-full fluent-btn-primary text-[12px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Ask AI about this
              </button>

              <div className="space-y-2">
                <div className="text-[11.5px] font-semibold text-[#242424]">
                  Appears in ({selectedEntity.noteIds.length})
                </div>
                {selectedEntity.noteIds.map((nid) => {
                  const n = graph?.notes.find((x) => x.id === nid);
                  if (!n) return null;
                  return (
                    <button
                      key={nid}
                      type="button"
                      onClick={() => onOpenNoteById(nid)}
                      className="w-full rounded-[10px] bg-[#F4F3FC] hover:bg-[#E4E2FC] px-2.5 py-2 text-left text-[12px] font-medium text-[#242424] flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5 text-[#4F46BA] shrink-0" />
                      <span className="truncate">{n.title}</span>
                    </button>
                  );
                })}
              </div>

              {selectedEntityRelations.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11.5px] font-semibold text-[#242424]">
                    Relationships ({selectedEntityRelations.length})
                  </div>
                  <div className="space-y-1.5">
                    {selectedEntityRelations.map((r) => (
                      <div key={r.id} className="rounded-[10px] bg-[#F8F7FE] border border-[#7E74EE]/12 px-2.5 py-2 text-[11.5px]">
                        <div className="font-semibold text-[#242424]">
                          {r.direction === "out" ? "→" : "←"} {r.relationType.toLowerCase().replace(/_/g, " ")}{" "}
                          <span className="text-[#4F46BA]">{r.otherName}</span>
                        </div>
                        {r.evidence && (
                          <p className="text-[10.5px] text-[#616161] mt-0.5 italic">“{r.evidence}”</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : selectedNote ? (
            <>
              <div>
                <span className="text-[10.5px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#5E54D6] text-white">
                  {selectedNote.category}
                </span>
                <h2 className="text-[16px] font-bold text-[#242424] mt-2">
                  {selectedNote.title}
                </h2>
                <p className="text-[12px] text-[#7F7C94] mt-1">
                  {new Date(selectedNote.createdAt).toLocaleString()} · {selectedNote.entityIds.length} linked entities
                </p>
              </div>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => onOpenNoteById(selectedNote.id)}
                  className="w-full h-9 rounded-full fluent-btn-primary text-[12px] font-medium cursor-pointer"
                >
                  Open meeting document
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onAskAboutEntity(`Ringkas poin penting dari rapat "${selectedNote.title}".`, [selectedNote.id])
                  }
                  className="w-full h-9 rounded-full bg-[#E4E2FC] hover:bg-[#D7D4FA] text-[#4F46BA] text-[12px] font-semibold cursor-pointer transition-colors"
                >
                  Ask AI about meeting
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <h2 className="text-[14px] font-semibold text-[#242424]">Details</h2>
              <p className="text-[12.5px] text-[#7F7C94] leading-relaxed">
                Click any meeting or topic circle on the map to explore related discussions or ask the assistant about it.
              </p>
              {graph && graph.communities.length > 0 && (
                <div className="pt-2 border-t border-[#7E74EE]/12 space-y-2">
                  <div className="text-[11.5px] font-semibold text-[#242424]">
                    Topic groups
                  </div>
                  {graph.communities.map((c) => (
                    <div key={c.id} className="rounded-[10px] bg-[#F8F7FE] border border-[#7E74EE]/12 p-2.5">
                      <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#242424]">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: c.color }} />
                        <span className="truncate">{c.label}</span>
                      </div>
                      <p className="text-[10.5px] text-[#616161] mt-0.5">{c.summary}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
