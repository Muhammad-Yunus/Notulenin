import crypto from "crypto";
import { and, eq } from "drizzle-orm";
import type { GoogleGenAI } from "@google/genai";
import { createInteractionWithFallback } from "./gemini";
import { db } from "../db/index";
import {
  graphCommunities,
  graphEdges,
  graphEntities,
  graphNoteEntities,
  notes,
  users,
} from "../db/schema";
import { readMeetingFiles, resolveUserWorkspaceRoot } from "./workspace";
import type {
  ChatGraphContext,
  GraphEntityType,
  GraphPayload,
  TranscriptSegment,
} from "../types";

const ALLOWED_ENTITY_TYPES = new Set<GraphEntityType>([
  "person",
  "topic",
  "project",
  "decision",
  "action",
  "organization",
  "term",
]);

const COMMUNITY_COLORS = [
  "#7E74EE",
  "#107C41",
  "#C27D0E",
  "#5E54D6",
  "#C42B3E",
  "#2F5ECA",
  "#4F46BA",
  "#7F7C94",
];

function canonicalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/^(pak|bu|ibu|mas|mbak|mr\.?|mrs\.?|ms\.?|dr\.?)\s+/i, "")
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenizeQuery(text: string): string[] {
  const stop = new Set([
    "the", "and", "for", "with", "that", "this", "from", "what", "when", "where",
    "who", "how", "why", "about", "into", "over", "after", "yang", "dan", "dari",
    "untuk", "dengan", "apa", "siapa", "kapan", "dimana", "bagaimana", "kenapa",
    "itu", "ini", "adalah", "atau", "juga", "sudah", "belum", "bisa", "akan",
    "ada", "di", "ke", "pada", "saya", "aku", "kita", "kami", "mereka", "nya",
    "meeting", "rapat", "bahas", "tentang", "terkait", "tolong", "jelaskan",
  ]);
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !stop.has(w));
}

function formatSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

/**
 * Extracts typed entities and semantic relations from a single meeting note
 * using Gemini Helium and merges them into the user's persistent SQLite graph.
 */
export async function indexNoteIntoGraph(
  ai: GoogleGenAI,
  userId: string,
  noteId: string,
): Promise<{ entitiesAdded: number; edgesAdded: number }> {
  const noteRow = db
    .select()
    .from(notes)
    .where(and(eq(notes.id, noteId), eq(notes.userId, userId)))
    .get();

  if (!noteRow) {
    throw new Error("Note not found");
  }

  const ownerRow = db
    .select({ workspacePath: users.workspacePath })
    .from(users)
    .where(eq(users.id, userId))
    .get();
  const workspaceRoot = resolveUserWorkspaceRoot(ownerRow?.workspacePath);
  const diskData = readMeetingFiles(workspaceRoot, noteRow.workspaceFolder);

  let docSummary = noteRow.summaryPreview || "";
  let keyDecisions: string[] = [];
  let actionTasks: string[] = [];
  try {
    const doc = diskData?.document || JSON.parse(noteRow.documentJson || "{}");
    if (typeof doc.executiveSummary === "string" && doc.executiveSummary) {
      docSummary = doc.executiveSummary;
    }
    keyDecisions = Array.isArray(doc.keyDecisions) ? doc.keyDecisions : [];
    actionTasks = Array.isArray(doc.actionItems)
      ? doc.actionItems.map((a: { task?: string; owner?: string }) => `${a.task || ""} (${a.owner || ""})`)
      : [];
  } catch {
    // ignore malformed json
  }

  const rawTranscriptText = diskData?.rawTranscript || noteRow.rawTranscript || "";

  const combinedInput = [
    `Title: ${noteRow.title}`,
    `Category: ${noteRow.category}`,
    `Date: ${noteRow.createdAt}`,
    docSummary ? `Summary: ${docSummary}` : "",
    keyDecisions.length ? `Decisions: ${keyDecisions.join(" | ")}` : "",
    actionTasks.length ? `Action Items: ${actionTasks.join(" | ")}` : "",
    `Transcript excerpt:\n${rawTranscriptText.slice(0, 14000)}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  if (combinedInput.trim().length < 20) {
    return { entitiesAdded: 0, edgesAdded: 0 };
  }

  const interaction = await createInteractionWithFallback(ai, {
    system_instruction:
      "You are a GraphRAG knowledge graph extractor. Extract concise, reusable entities and semantic relations strictly grounded in the provided meeting/audio record. " +
      "Normalize entity names cleanly so the same person, project, or topic uses the same name across different meetings (e.g. 'Yunus' instead of 'Pak Yunus'). " +
      "Avoid generic filler entities like 'Meeting' or 'Unknown 1'. Return 4 to 14 high-value entities and 3 to 18 directed relationships.",
    input: combinedInput,
    generation_config: { thinking_level: "minimal" },
    store: false,
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: {
        type: "object",
        properties: {
          entities: {
            type: "array",
            items: {
              type: "object",
              properties: {
                name: { type: "string" },
                type: {
                  type: "string",
                  enum: ["person", "topic", "project", "decision", "action", "organization", "term"],
                },
                description: { type: "string" },
                salience: { type: "number" },
              },
              required: ["name", "type", "description"],
            },
          },
          relations: {
            type: "array",
            items: {
              type: "object",
              properties: {
                source: { type: "string" },
                target: { type: "string" },
                relationType: { type: "string" },
                evidence: { type: "string" },
              },
              required: ["source", "target", "relationType", "evidence"],
            },
          },
        },
        required: ["entities", "relations"],
      },
    },
  });

  const parsed = JSON.parse(interaction.output_text?.trim() || '{"entities":[],"relations":[]}');
  const rawEntities: { name: string; type: string; description: string; salience?: number }[] =
    Array.isArray(parsed.entities) ? parsed.entities : [];
  const rawRelations: { source: string; target: string; relationType: string; evidence: string }[] =
    Array.isArray(parsed.relations) ? parsed.relations : [];

  const now = new Date().toISOString();

  // Clear previous note-entity links for this note so re-indexing is idempotent
  db.delete(graphNoteEntities)
    .where(and(eq(graphNoteEntities.userId, userId), eq(graphNoteEntities.noteId, noteId)))
    .run();

  const existingEntities = db
    .select()
    .from(graphEntities)
    .where(eq(graphEntities.userId, userId))
    .all();

  const byCanonical = new Map<string, typeof graphEntities.$inferSelect>();
  for (const e of existingEntities) {
    byCanonical.set(e.canonicalName, e);
  }

  let entitiesAdded = 0;
  const localNameToId = new Map<string, string>();

  for (const ent of rawEntities.slice(0, 18)) {
    const cleanName = (ent.name || "").trim().slice(0, 80);
    if (!cleanName || /^unknown\s*\d*$/i.test(cleanName)) continue;
    const canon = canonicalizeName(cleanName);
    if (canon.length < 2) continue;

    const entityType: GraphEntityType = ALLOWED_ENTITY_TYPES.has(ent.type as GraphEntityType)
      ? (ent.type as GraphEntityType)
      : "topic";

    let target = byCanonical.get(canon);
    if (!target) {
      const id = crypto.randomUUID();
      const row = {
        id,
        userId,
        name: cleanName,
        canonicalName: canon,
        type: entityType,
        description: (ent.description || "").trim().slice(0, 260),
        communityId: "c-0",
        degree: 0,
        updatedAt: now,
      };
      db.insert(graphEntities).values(row).run();
      byCanonical.set(canon, row);
      target = row;
      entitiesAdded++;
    } else {
      const nextDesc =
        ent.description && ent.description.length > target.description.length
          ? ent.description.trim().slice(0, 260)
          : target.description;
      db.update(graphEntities)
        .set({ description: nextDesc, updatedAt: now })
        .where(eq(graphEntities.id, target.id))
        .run();
    }

    localNameToId.set(canon, target.id);
    db.insert(graphNoteEntities)
      .values({
        id: crypto.randomUUID(),
        userId,
        noteId,
        entityId: target.id,
        salience: typeof ent.salience === "number" ? Math.max(0.1, Math.min(5, ent.salience)) : 1,
      })
      .run();
  }

  const existingEdges = db
    .select()
    .from(graphEdges)
    .where(eq(graphEdges.userId, userId))
    .all();

  const edgeKeyMap = new Map<string, typeof graphEdges.$inferSelect>();
  for (const ed of existingEdges) {
    edgeKeyMap.set(`${ed.sourceEntityId}|${ed.targetEntityId}|${ed.relationType.toLowerCase()}`, ed);
  }

  let edgesAdded = 0;
  for (const rel of rawRelations.slice(0, 24)) {
    const srcCanon = canonicalizeName(rel.source || "");
    const tgtCanon = canonicalizeName(rel.target || "");
    const srcId = localNameToId.get(srcCanon) || byCanonical.get(srcCanon)?.id;
    const tgtId = localNameToId.get(tgtCanon) || byCanonical.get(tgtCanon)?.id;
    if (!srcId || !tgtId || srcId === tgtId) continue;

    const relationType = (rel.relationType || "RELATED_TO")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_]+/g, "_")
      .slice(0, 40) || "RELATED_TO";

    const key = `${srcId}|${tgtId}|${relationType.toLowerCase()}`;
    const existing = edgeKeyMap.get(key);
    if (existing) {
      let noteIds: string[] = [];
      try { noteIds = JSON.parse(existing.noteIdsJson || "[]"); } catch { noteIds = []; }
      if (!noteIds.includes(noteId)) noteIds.push(noteId);
      db.update(graphEdges)
        .set({
          weight: existing.weight + 1,
          noteIdsJson: JSON.stringify(noteIds),
          evidence: existing.evidence || (rel.evidence || "").slice(0, 240),
          updatedAt: now,
        })
        .where(eq(graphEdges.id, existing.id))
        .run();
    } else {
      const edgeRow = {
        id: crypto.randomUUID(),
        userId,
        sourceEntityId: srcId,
        targetEntityId: tgtId,
        relationType,
        weight: 1,
        evidence: (rel.evidence || "").trim().slice(0, 240),
        noteIdsJson: JSON.stringify([noteId]),
        updatedAt: now,
      };
      db.insert(graphEdges).values(edgeRow).run();
      edgeKeyMap.set(key, edgeRow);
      edgesAdded++;
    }
  }

  db.update(notes)
    .set({ graphIndexedAt: now })
    .where(and(eq(notes.id, noteId), eq(notes.userId, userId)))
    .run();

  recomputeCommunitiesAndDegrees(userId);
  return { entitiesAdded, edgesAdded };
}

/**
 * Pure TypeScript Label Propagation community detection + degree centrality.
 * Runs quickly over the user's SQLite graph after every indexing pass or deletion.
 */
export function recomputeCommunitiesAndDegrees(userId: string): void {
  const entities = db.select().from(graphEntities).where(eq(graphEntities.userId, userId)).all();
  const edges = db.select().from(graphEdges).where(eq(graphEdges.userId, userId)).all();

  // Remove orphaned entities no longer referenced by any note
  const links = db
    .select()
    .from(graphNoteEntities)
    .where(eq(graphNoteEntities.userId, userId))
    .all();
  const liveEntityIds = new Set(links.map((l) => l.entityId));
  for (const e of entities) {
    if (!liveEntityIds.has(e.id)) {
      db.delete(graphEntities).where(eq(graphEntities.id, e.id)).run();
    }
  }

  const activeEntities = entities.filter((e) => liveEntityIds.has(e.id));
  const activeIds = new Set(activeEntities.map((e) => e.id));
  const activeEdges = edges.filter(
    (ed) => activeIds.has(ed.sourceEntityId) && activeIds.has(ed.targetEntityId),
  );

  // Build weighted adjacency list
  const adj = new Map<string, Map<string, number>>();
  const degree = new Map<string, number>();
  for (const e of activeEntities) {
    adj.set(e.id, new Map());
    degree.set(e.id, 0);
  }

  for (const ed of activeEdges) {
    const w = Math.max(1, ed.weight);
    adj.get(ed.sourceEntityId)!.set(ed.targetEntityId, (adj.get(ed.sourceEntityId)!.get(ed.targetEntityId) || 0) + w);
    adj.get(ed.targetEntityId)!.set(ed.sourceEntityId, (adj.get(ed.targetEntityId)!.get(ed.sourceEntityId) || 0) + w);
    degree.set(ed.sourceEntityId, (degree.get(ed.sourceEntityId) || 0) + 1);
    degree.set(ed.targetEntityId, (degree.get(ed.targetEntityId) || 0) + 1);
  }

  // Deterministic Label Propagation (up to 10 iterations)
  const labels = new Map<string, string>();
  activeEntities.forEach((e, idx) => labels.set(e.id, `raw-${idx}`));

  const sortedIds = activeEntities
    .map((e) => e.id)
    .sort((a, b) => (degree.get(b) || 0) - (degree.get(a) || 0));

  for (let iter = 0; iter < 10; iter++) {
    let changed = 0;
    for (const id of sortedIds) {
      const neighbors = adj.get(id);
      if (!neighbors || neighbors.size === 0) continue;
      const tally = new Map<string, number>();
      for (const [nbId, w] of neighbors.entries()) {
        const lbl = labels.get(nbId)!;
        tally.set(lbl, (tally.get(lbl) || 0) + w);
      }
      let bestLbl = labels.get(id)!;
      let bestScore = -1;
      for (const [lbl, score] of tally.entries()) {
        if (score > bestScore) {
          bestScore = score;
          bestLbl = lbl;
        }
      }
      if (bestLbl !== labels.get(id)) {
        labels.set(id, bestLbl);
        changed++;
      }
    }
    if (changed === 0) break;
  }

  // Group into dense communities
  const groups = new Map<string, typeof graphEntities.$inferSelect[]>();
  for (const e of activeEntities) {
    const raw = labels.get(e.id)!;
    if (!groups.has(raw)) groups.set(raw, []);
    groups.get(raw)!.push(e);
  }

  db.delete(graphCommunities).where(eq(graphCommunities.userId, userId)).run();
  const now = new Date().toISOString();

  const sortedGroups = Array.from(groups.values()).sort((a, b) => b.length - a.length);
  sortedGroups.forEach((members, idx) => {
    const communityId = `c-${idx}`;
    const sortedMembers = [...members].sort(
      (a, b) => (degree.get(b.id) || 0) - (degree.get(a.id) || 0),
    );
    const topNames = sortedMembers.slice(0, 3).map((m) => m.name);
    const label = topNames[0] ? `${topNames[0]} Cluster` : `Topic Group ${idx + 1}`;
    const summary = `Connects ${sortedMembers.length} entities including ${topNames.join(", ")}.`;

    db.insert(graphCommunities)
      .values({
        id: `${userId}:${communityId}`,
        userId,
        label,
        summary,
        entityCount: sortedMembers.length,
        color: COMMUNITY_COLORS[idx % COMMUNITY_COLORS.length],
        updatedAt: now,
      })
      .run();

    for (const m of members) {
      db.update(graphEntities)
        .set({ communityId: `${userId}:${communityId}`, degree: degree.get(m.id) || 0 })
        .where(eq(graphEntities.id, m.id))
        .run();
    }
  });
}

export function getGraphPayload(userId: string): GraphPayload {
  const userNotes = db.select().from(notes).where(eq(notes.userId, userId)).all();
  const entities = db.select().from(graphEntities).where(eq(graphEntities.userId, userId)).all();
  const edges = db.select().from(graphEdges).where(eq(graphEdges.userId, userId)).all();
  const communities = db
    .select()
    .from(graphCommunities)
    .where(eq(graphCommunities.userId, userId))
    .all();
  const links = db
    .select()
    .from(graphNoteEntities)
    .where(eq(graphNoteEntities.userId, userId))
    .all();

  const entityToNotes = new Map<string, Set<string>>();
  const noteToEntities = new Map<string, string[]>();
  for (const l of links) {
    if (!entityToNotes.has(l.entityId)) entityToNotes.set(l.entityId, new Set());
    entityToNotes.get(l.entityId)!.add(l.noteId);
    if (!noteToEntities.has(l.noteId)) noteToEntities.set(l.noteId, []);
    noteToEntities.get(l.noteId)!.push(l.entityId);
  }

  const parsedEdges = edges.map((ed) => {
    let noteIds: string[] = [];
    try { noteIds = JSON.parse(ed.noteIdsJson || "[]"); } catch { noteIds = []; }
    return {
      id: ed.id,
      sourceEntityId: ed.sourceEntityId,
      targetEntityId: ed.targetEntityId,
      relationType: ed.relationType,
      weight: ed.weight,
      evidence: ed.evidence,
      noteIds,
    };
  });

  const indexedNotes = userNotes.filter((n) => Boolean(n.graphIndexedAt)).length;
  const crossMeetingEdges = parsedEdges.filter((e) => e.noteIds.length >= 2).length;

  return {
    entities: entities.map((e) => ({
      id: e.id,
      name: e.name,
      canonicalName: e.canonicalName,
      type: (ALLOWED_ENTITY_TYPES.has(e.type as GraphEntityType) ? e.type : "topic") as GraphEntityType,
      description: e.description,
      communityId: e.communityId,
      degree: e.degree,
      noteIds: Array.from(entityToNotes.get(e.id) || []),
    })),
    edges: parsedEdges,
    communities: communities.map((c) => ({
      id: c.id,
      label: c.label,
      summary: c.summary,
      entityCount: c.entityCount,
      color: c.color,
    })),
    notes: userNotes.map((n) => ({
      id: n.id,
      title: n.title,
      category: n.category as GraphPayload["notes"][number]["category"],
      createdAt: n.createdAt,
      entityIds: noteToEntities.get(n.id) || [],
    })),
    stats: {
      totalNotes: userNotes.length,
      indexedNotes,
      unindexedNotes: Math.max(0, userNotes.length - indexedNotes),
      entityCount: entities.length,
      edgeCount: parsedEdges.length,
      communityCount: communities.length,
      crossMeetingEdges,
    },
  };
}

export interface RetrievalResult {
  contextText: string;
  candidateNotes: {
    id: string;
    title: string;
    category: string;
    createdAt: string;
    excerpt: string;
    timestampLabel?: string;
  }[];
  graphContext: ChatGraphContext;
}

/**
 * Hybrid GraphRAG Retrieval:
 * 1. Scores user notes lexically (or restricts to @taggedNoteIds)
 * 2. Matches query tokens against knowledge graph entities (seed entities)
 * 3. Expands 1-hop along knowledge graph edges to discover correlated meetings
 * 4. Injects community summaries, relationship triples, and timestamped excerpts
 */
export function retrieveGraphRagContext(
  userId: string,
  query: string,
  taggedNoteIds: string[],
): RetrievalResult {
  const allNotes = db.select().from(notes).where(eq(notes.userId, userId)).all();
  const ownerRow = db
    .select({ workspacePath: users.workspacePath })
    .from(users)
    .where(eq(users.id, userId))
    .get();
  const workspaceRoot = resolveUserWorkspaceRoot(ownerRow?.workspacePath);
  const diskByNoteId = new Map<string, ReturnType<typeof readMeetingFiles>>();
  for (const n of allNotes) {
    diskByNoteId.set(n.id, readMeetingFiles(workspaceRoot, n.workspaceFolder));
  }
  const entities = db.select().from(graphEntities).where(eq(graphEntities.userId, userId)).all();
  const edges = db.select().from(graphEdges).where(eq(graphEdges.userId, userId)).all();
  const communities = db
    .select()
    .from(graphCommunities)
    .where(eq(graphCommunities.userId, userId))
    .all();
  const links = db
    .select()
    .from(graphNoteEntities)
    .where(eq(graphNoteEntities.userId, userId))
    .all();

  const hasTags = taggedNoteIds.length > 0;
  const tagSet = new Set(taggedNoteIds);
  const queryTokens = tokenizeQuery(query);
  const entityById = new Map(entities.map((e) => [e.id, e]));
  const communityById = new Map(communities.map((c) => [c.id, c]));

  const entityToNotes = new Map<string, Set<string>>();
  for (const l of links) {
    if (!entityToNotes.has(l.entityId)) entityToNotes.set(l.entityId, new Set());
    entityToNotes.get(l.entityId)!.add(l.noteId);
  }

  // 1. Score seed entities by lexical match to query
  const seedEntityScores = new Map<string, number>();
  for (const e of entities) {
    let score = 0;
    const hay = `${e.name} ${e.canonicalName} ${e.description}`.toLowerCase();
    for (const tok of queryTokens) {
      if (e.canonicalName.includes(tok)) score += 3;
      else if (hay.includes(tok)) score += 1.2;
    }
    if (hasTags) {
      const noteSet = entityToNotes.get(e.id);
      if (noteSet && Array.from(noteSet).some((nid) => tagSet.has(nid))) {
        score += 1.5;
      }
    }
    if (score > 0) seedEntityScores.set(e.id, score);
  }

  const seedEntities = Array.from(seedEntityScores.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([id]) => entityById.get(id)!)
    .filter(Boolean);

  const seedIds = new Set(seedEntities.map((e) => e.id));

  // 2. 1-hop graph expansion to pull related entities & bridging edges
  const relatedEdges = edges
    .filter((ed) => seedIds.has(ed.sourceEntityId) || seedIds.has(ed.targetEntityId))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 18);

  const expandedEntityIds = new Set<string>(seedIds);
  for (const ed of relatedEdges) {
    expandedEntityIds.add(ed.sourceEntityId);
    expandedEntityIds.add(ed.targetEntityId);
  }

  // 3. Hybrid ranking of meetings (tagged override OR lexical + graph centrality boost)
  const noteScores = new Map<string, number>();
  const scopedNotes = hasTags ? allNotes.filter((n) => tagSet.has(n.id)) : allNotes;

  for (const n of scopedNotes) {
    const disk = diskByNoteId.get(n.id);
    let score = hasTags ? 10 : 0.2;
    let docText = n.summaryPreview || "";
    try {
      const d = disk?.document || JSON.parse(n.documentJson || "{}");
      docText = `${d.executiveSummary || docText} ${(d.keyDecisions || []).join(" ")}`;
    } catch { /* ignore */ }
    const rawTx = disk?.rawTranscript || n.rawTranscript || "";
    const hay = `${n.title} ${n.category} ${docText} ${rawTx}`.toLowerCase();

    for (const tok of queryTokens) {
      if (n.title.toLowerCase().includes(tok)) score += 4;
      if (docText.toLowerCase().includes(tok)) score += 2.2;
      if (hay.includes(tok)) score += 1;
    }

    // Graph-bridge boost: notes connected to seed or 1-hop expanded entities
    for (const eid of expandedEntityIds) {
      if (entityToNotes.get(eid)?.has(n.id)) {
        score += seedIds.has(eid) ? 3.5 : 1.5;
      }
    }

    noteScores.set(n.id, score);
  }

  const rankedNotes = scopedNotes
    .sort((a, b) => (noteScores.get(b.id) || 0) - (noteScores.get(a.id) || 0))
    .slice(0, hasTags ? Math.min(8, scopedNotes.length) : 6);

  // Extract best matching timestamped segment excerpt per ranked note
  const candidateNotes = rankedNotes.map((n) => {
    const disk = diskByNoteId.get(n.id);
    let segs: TranscriptSegment[] = disk?.segments || [];
    if (segs.length === 0) {
      try { segs = JSON.parse(n.segmentsJson || "[]"); } catch { segs = []; }
    }
    let bestSeg: TranscriptSegment | null = null;
    let bestSegScore = -1;
    for (const s of segs) {
      const low = s.text.toLowerCase();
      let sc = 0;
      for (const tok of queryTokens) {
        if (low.includes(tok)) sc += 1;
      }
      if (sc > bestSegScore) {
        bestSegScore = sc;
        bestSeg = s;
      }
    }

    let fallbackSummary = n.summaryPreview || "";
    try {
      const d = disk?.document || JSON.parse(n.documentJson || "{}");
      fallbackSummary = d.executiveSummary || fallbackSummary;
    } catch { /* ignore */ }
    const rawTx = disk?.rawTranscript || n.rawTranscript || "";

    return {
      id: n.id,
      title: n.title,
      category: n.category,
      createdAt: n.createdAt,
      excerpt: bestSeg
        ? `${bestSeg.speaker}: ${bestSeg.text.slice(0, 220)}`
        : (fallbackSummary || rawTx).slice(0, 220),
      timestampLabel: bestSeg ? `${formatSec(bestSeg.startSec)} – ${formatSec(bestSeg.endSec)}` : undefined,
    };
  });

  // Collect community summaries touched by seed/expanded entities
  const touchedCommunityIds = new Set<string>();
  for (const eid of expandedEntityIds) {
    const ent = entityById.get(eid);
    if (ent?.communityId) touchedCommunityIds.add(ent.communityId);
  }
  const communityLabels: string[] = [];
  const communityLines: string[] = [];
  for (const cid of touchedCommunityIds) {
    const comm = communityById.get(cid);
    if (comm) {
      communityLabels.push(comm.label);
      communityLines.push(`- ${comm.label}: ${comm.summary}`);
    }
  }

  const relationLines = relatedEdges.map((ed) => {
    const sName = entityById.get(ed.sourceEntityId)?.name || "?";
    const tName = entityById.get(ed.targetEntityId)?.name || "?";
    return `- (${sName}) --[${ed.relationType}]--> (${tName}) | evidence: "${ed.evidence}"`;
  });

  const meetingBlocks = rankedNotes.map((n) => {
    const disk = diskByNoteId.get(n.id);
    let docSummary = n.summaryPreview || "";
    let decisions: string[] = [];
    let actions: string[] = [];
    try {
      const d = disk?.document || JSON.parse(n.documentJson || "{}");
      docSummary = d.executiveSummary || docSummary;
      decisions = Array.isArray(d.keyDecisions) ? d.keyDecisions : [];
      actions = Array.isArray(d.actionItems)
        ? d.actionItems.map((a: { task?: string; owner?: string; dueDate?: string }) =>
            `${a.task} (owner: ${a.owner}, due: ${a.dueDate})`,
          )
        : [];
    } catch { /* ignore */ }
    const rawTx = disk?.rawTranscript || n.rawTranscript || "";

    return [
      `### Meeting ID: ${n.id}`,
      `Title: ${n.title} | Category: ${n.category} | Date: ${n.createdAt}`,
      docSummary ? `Summary: ${docSummary}` : "",
      decisions.length ? `Key Decisions:\n${decisions.map((d) => `  - ${d}`).join("\n")}` : "",
      actions.length ? `Action Items:\n${actions.map((a) => `  - ${a}`).join("\n")}` : "",
      `Transcript:\n${rawTx.slice(0, 3500)}`,
    ]
      .filter(Boolean)
      .join("\n");
  });

  const contextText = [
    hasTags
      ? `MODE: Focused on tagged meeting(s): ${rankedNotes.map((n) => n.title).join(", ")}`
      : `MODE: Cross-meeting GraphRAG retrieval across ${allNotes.length} total recorded meetings`,
    communityLines.length ? `COMMUNITY CONTEXT:\n${communityLines.join("\n")}` : "",
    relationLines.length ? `KNOWLEDGE GRAPH TRIPLES (1-hop expansion):\n${relationLines.join("\n")}` : "",
    meetingBlocks.length ? `RETRIEVED MEETINGS:\n\n${meetingBlocks.join("\n\n---\n\n")}` : "NO MEETINGS RECORDED YET.",
  ]
    .filter(Boolean)
    .join("\n\n");

  return {
    contextText,
    candidateNotes,
    graphContext: {
      seedEntities: seedEntities.map((e) => e.name),
      connectedRelations: relatedEdges.slice(0, 8).map((ed) => {
        const sName = entityById.get(ed.sourceEntityId)?.name || "?";
        const tName = entityById.get(ed.targetEntityId)?.name || "?";
        return `${sName} → ${ed.relationType.toLowerCase().replace(/_/g, " ")} → ${tName}`;
      }),
      communities: communityLabels.slice(0, 5),
      bridgedNotes: rankedNotes.map((n) => n.title),
      mode: hasTags ? "tagged" : "cross_meeting",
    },
  };
}
