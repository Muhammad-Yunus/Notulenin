import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { Pause, Play, RotateCcw, RotateCw, ZoomIn, ZoomOut } from "lucide-react";
import type { TranscriptSegment } from "../types";
import { formatTimer } from "../data/tinyasrModels";

export interface SegmentedAudioPlayerHandle {
  seekTo: (seconds: number, autoPlay?: boolean) => void;
}

interface SegmentedAudioPlayerProps {
  noteId: string;
  token: string;
  hasAudio: boolean;
  durationSeconds: number;
  segments: TranscriptSegment[];
  speakerDeviceId?: string;
  onTimeUpdate: (timeSec: number) => void;
}

const SPEAKER_COLORS = [
  "#685CE5",
  "#2F5ECA",
  "#C27D0E",
  "#107C41",
  "#9B51E0",
  "#C42B3E",
];

const ZOOM_PRESETS = [
  { label: "30s", sec: 30 },
  { label: "1m", sec: 60 },
  { label: "2m", sec: 120 },
  { label: "5m", sec: 300 },
  { label: "Full", sec: 0 },
];

export const SegmentedAudioPlayer = React.forwardRef<
  SegmentedAudioPlayerHandle,
  SegmentedAudioPlayerProps
>(({ noteId, token, hasAudio, durationSeconds, segments, speakerDeviceId, onTimeUpdate }, ref) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const overviewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const zoomCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const zoomContainerRef = useRef<HTMLDivElement | null>(null);
  const animPhaseRef = useRef<number>(0);

  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [peaks, setPeaks] = useState<Float32Array | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(Math.max(durationSeconds, 1));
  const [rate, setRate] = useState(1);

  // Logic-analyzer style dual-view state (default 2-minute window when audio is longer)
  const [windowSec, setWindowSec] = useState<number>(120);
  const [viewStartSec, setViewStartSec] = useState<number>(0);
  const [hoveredInfo, setHoveredInfo] = useState<{
    xPct: number;
    speaker: string;
    time: string;
    text: string;
  } | null>(null);
  const [draggingOverview, setDraggingOverview] = useState(false);

  const effectiveDuration = Math.max(
    duration,
    segments.length > 0 ? segments[segments.length - 1].endSec : 1,
    1,
  );

  const effectiveWindowSec = useMemo(() => {
    if (windowSec === 0 || windowSec >= effectiveDuration) return effectiveDuration;
    return Math.max(10, Math.min(windowSec, effectiveDuration));
  }, [effectiveDuration, windowSec]);

  const speakerColorMap = useMemo(() => {
    const map = new Map<string, string>();
    const unique = Array.from(new Set(segments.map((s) => s.speaker)));
    unique.forEach((sp, idx) => map.set(sp, SPEAKER_COLORS[idx % SPEAKER_COLORS.length]));
    return map;
  }, [segments]);

  const getSpeakerColorAt = useCallback(
    (timeSec: number): string | null => {
      for (let i = 0; i < segments.length; i++) {
        const s = segments[i];
        if (timeSec >= s.startSec && timeSec <= s.endSec + 0.15) {
          return speakerColorMap.get(s.speaker) || "#685CE5";
        }
      }
      return null;
    },
    [segments, speakerColorMap],
  );

  // Fetch audio Blob with Bearer token and extract REAL waveform peaks via Web Audio API
  useEffect(() => {
    if (!hasAudio) return;
    let cancelled = false;
    let createdUrl: string | null = null;
    setLoading(true);
    setLoadError(null);
    setPeaks(null);

    fetch(`/api/audio/${encodeURIComponent(noteId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => {
        if (!res.ok) throw new Error(`Could not load audio (${res.status})`);
        return res.blob();
      })
      .then(async (blob) => {
        if (cancelled) return;
        createdUrl = URL.createObjectURL(blob);
        setBlobUrl(createdUrl);

        // Decode real amplitude peaks for the oscilloscope dashed bars
        try {
          const buf = await blob.arrayBuffer();
          const ctx = new AudioContext();
          const decoded = await ctx.decodeAudioData(buf);
          await ctx.close();
          if (cancelled) return;

          if (Number.isFinite(decoded.duration) && decoded.duration > 0) {
            setDuration(decoded.duration);
          }

          const ch = decoded.getChannelData(0);
          const bins = Math.min(1800, Math.max(240, Math.round(decoded.duration * 6)));
          const blockSize = Math.max(1, Math.floor(ch.length / bins));
          const computed = new Float32Array(bins);
          let maxVal = 0.01;
          for (let i = 0; i < bins; i++) {
            const start = i * blockSize;
            const end = Math.min(ch.length, start + blockSize);
            let sumSq = 0;
            for (let j = start; j < end; j++) sumSq += ch[j] * ch[j];
            const rms = Math.sqrt(sumSq / Math.max(1, end - start));
            computed[i] = rms;
            if (rms > maxVal) maxVal = rms;
          }
          for (let i = 0; i < bins; i++) {
            computed[i] = Math.min(1, computed[i] / maxVal);
          }
          setPeaks(computed);
        } catch {
          // If browser cannot decode peaks for a specific codec, fallback gently to uniform segment dashes
          setPeaks(null);
        }
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : "Audio unavailable");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [noteId, token, hasAudio]);

  // Apply chosen output speaker sink ID if browser supports setSinkId
  useEffect(() => {
    const el = audioRef.current as (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null;
    if (el && speakerDeviceId && typeof el.setSinkId === "function") {
      el.setSinkId(speakerDeviceId).catch(() => {});
    }
  }, [speakerDeviceId, blobUrl]);

  // Keep zoom window clamped when duration/window size changes
  useEffect(() => {
    setViewStartSec((prev) =>
      Math.max(0, Math.min(prev, Math.max(0, effectiveDuration - effectiveWindowSec))),
    );
  }, [effectiveDuration, effectiveWindowSec]);

  // Auto-follow playhead in zoomed window when playing
  useEffect(() => {
    if (!playing) return;
    if (currentTime < viewStartSec || currentTime > viewStartSec + effectiveWindowSec * 0.92) {
      const next = Math.max(
        0,
        Math.min(currentTime - effectiveWindowSec * 0.18, effectiveDuration - effectiveWindowSec),
      );
      setViewStartSec(next);
    }
  }, [currentTime, effectiveDuration, effectiveWindowSec, playing, viewStartSec]);

  useImperativeHandle(ref, () => ({
    seekTo: (sec: number, autoPlay = true) => {
      const el = audioRef.current;
      if (!el) return;
      const clamped = Math.max(0, Math.min(sec, effectiveDuration));
      el.currentTime = clamped;
      setCurrentTime(clamped);
      onTimeUpdate(clamped);
      // Center zoomed view nicely on jumped segment
      const targetStart = Math.max(
        0,
        Math.min(clamped - effectiveWindowSec * 0.2, effectiveDuration - effectiveWindowSec),
      );
      setViewStartSec(targetStart);
      if (autoPlay) {
        el.play().catch(() => {});
      }
    },
  }));

  // Draw FULL OVERVIEW minimap canvas
  const drawOverview = useCallback(() => {
    const canvas = overviewCanvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    const w = rect.width;
    const h = rect.height;
    ctx.clearRect(0, 0, w, h);

    // Base strip
    ctx.fillStyle = "#EFEFFD";
    ctx.fillRect(0, 0, w, h);

    // Dashed mini bars across full audio duration
    const step = 4;
    const barW = 2;
    for (let x = 0; x < w; x += step) {
      const t = (x / w) * effectiveDuration;
      const segColor = getSpeakerColorAt(t);
      let amp = segColor ? 0.38 : 0.12;
      if (peaks && peaks.length > 0) {
        const idx = Math.min(peaks.length - 1, Math.floor((t / effectiveDuration) * peaks.length));
        amp = Math.max(0.08, peaks[idx]);
      }
      const barH = Math.max(3, amp * (h - 6));
      ctx.fillStyle = segColor || "#C6C2F0";
      ctx.globalAlpha = t <= currentTime ? 0.92 : segColor ? 0.45 : 0.38;
      ctx.fillRect(x, (h - barH) / 2, barW, barH);
    }
    ctx.globalAlpha = 1;

    // Active zoomed window bracket (logic analyzer style)
    const winLeft = (viewStartSec / effectiveDuration) * w;
    const winWidth = Math.max(12, (effectiveWindowSec / effectiveDuration) * w);
    ctx.fillStyle = "rgba(126, 116, 238, 0.14)";
    ctx.fillRect(winLeft, 0, winWidth, h);
    ctx.strokeStyle = "#7E74EE";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(winLeft + 0.75, 0.75, Math.max(2, winWidth - 1.5), h - 1.5);

    // Playhead line
    const phX = (currentTime / effectiveDuration) * w;
    ctx.fillStyle = "#DC4C42";
    ctx.fillRect(phX - 1, 0, 2, h);
  }, [currentTime, effectiveDuration, effectiveWindowSec, getSpeakerColorAt, peaks, viewStartSec]);

  // Draw ZOOMED OSCILLOSCOPE dashed wave track canvas
  const drawZoomed = useCallback(
    (phase = 0) => {
      const canvas = zoomCanvasRef.current;
      if (!canvas) return;
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.scale(dpr, dpr);

      const w = rect.width;
      const h = rect.height;
      const rulerH = 18;
      const waveTop = rulerH + 4;
      const waveH = h - waveTop - 6;
      const midY = waveTop + waveH / 2;

      ctx.clearRect(0, 0, w, h);

      // Background subtle oscilloscope grid
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, w, h);

      // Center zero-crossing dashed line
      ctx.strokeStyle = "rgba(126, 116, 238, 0.12)";
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(w, midY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Time ruler ticks
      const tickInterval =
        effectiveWindowSec <= 30
          ? 5
          : effectiveWindowSec <= 75
            ? 10
            : effectiveWindowSec <= 180
              ? 15
              : effectiveWindowSec <= 400
                ? 30
                : 60;
      const firstTick = Math.ceil(viewStartSec / tickInterval) * tickInterval;
      ctx.font = "500 10px 'Plus Jakarta Sans', sans-serif";
      ctx.fillStyle = "#7F7C94";
      ctx.strokeStyle = "rgba(126, 116, 238, 0.08)";
      ctx.lineWidth = 1;

      for (let t = firstTick; t <= viewStartSec + effectiveWindowSec; t += tickInterval) {
        const x = ((t - viewStartSec) / effectiveWindowSec) * w;
        ctx.beginPath();
        ctx.moveTo(x, rulerH - 4);
        ctx.lineTo(x, h);
        ctx.stroke();
        ctx.fillText(formatTimer(t), Math.max(2, Math.min(w - 34, x + 3)), 11);
      }

      // Speaker segment background strips (subtle lane highlight)
      for (const seg of segments) {
        if (seg.endSec < viewStartSec || seg.startSec > viewStartSec + effectiveWindowSec) continue;
        const sx = Math.max(0, ((seg.startSec - viewStartSec) / effectiveWindowSec) * w);
        const ex = Math.min(w, ((seg.endSec - viewStartSec) / effectiveWindowSec) * w);
        const segW = Math.max(4, ex - sx);
        const color = speakerColorMap.get(seg.speaker) || "#685CE5";
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.06;
        ctx.fillRect(sx, waveTop, segW, waveH);

        // Top speaker dash bar for quick chapter scanning
        ctx.globalAlpha = 0.85;
        ctx.fillRect(sx, waveTop - 2, Math.max(2, segW - 1), 2.5);
        ctx.globalAlpha = 1;

        if (segW > 56) {
          ctx.fillStyle = color;
          ctx.font = "600 9.5px 'Plus Jakarta Sans', sans-serif";
          ctx.fillText(seg.speaker.slice(0, 16), sx + 4, waveTop + 10);
        }
      }

      // Dashed waveform bars (real PCM amplitude peaks + live subtle pulse near playhead when playing)
      const stride = 5;
      const barW = 2.5;
      for (let x = 2; x < w; x += stride) {
        const t = viewStartSec + (x / w) * effectiveWindowSec;
        const segColor = getSpeakerColorAt(t);
        let amp = segColor ? 0.36 : 0.1;

        if (peaks && peaks.length > 0) {
          const startIdx = Math.floor((t / effectiveDuration) * peaks.length);
          const span = Math.max(1, Math.floor((effectiveWindowSec / effectiveDuration) * (peaks.length / (w / stride))));
          let peak = 0;
          for (let j = startIdx; j < Math.min(peaks.length, startIdx + span); j++) {
            if (j >= 0 && peaks[j] > peak) peak = peaks[j];
          }
          amp = Math.max(0.06, peak);
        }

        // Animated audio wave breathing around playhead while actively playing
        const distToPlayhead = Math.abs(t - currentTime);
        if (playing && distToPlayhead < effectiveWindowSec * 0.06) {
          const boost = 1 + 0.24 * Math.sin(phase + x * 0.18) * (1 - distToPlayhead / (effectiveWindowSec * 0.06));
          amp = Math.min(1, amp * boost);
        }

        const halfH = Math.max(2.5, (amp * (waveH - 16)) / 2);
        const isPlayed = t <= currentTime;
        const baseColor = segColor || "#9CA3AF";
        ctx.fillStyle = baseColor;
        ctx.globalAlpha = isPlayed ? 0.95 : segColor ? 0.42 : 0.22;

        // Dashed vertical strip (rounded cap bar)
        const bx = x;
        const by = midY - halfH;
        const bh = halfH * 2;
        ctx.beginPath();
        ctx.roundRect(bx, by, barW, bh, 1.25);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Playhead cursor line
      if (currentTime >= viewStartSec && currentTime <= viewStartSec + effectiveWindowSec) {
        const px = ((currentTime - viewStartSec) / effectiveWindowSec) * w;
        ctx.fillStyle = "#DC4C42";
        ctx.fillRect(px - 1, rulerH - 2, 2, h - rulerH + 2);
        ctx.beginPath();
        ctx.arc(px, rulerH, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    [
      currentTime,
      effectiveDuration,
      effectiveWindowSec,
      getSpeakerColorAt,
      peaks,
      playing,
      segments,
      speakerColorMap,
      viewStartSec,
    ],
  );

  // Redraw canvases on data changes + animate wave while playing
  useEffect(() => {
    drawOverview();
    drawZoomed(animPhaseRef.current);
  }, [drawOverview, drawZoomed]);

  useEffect(() => {
    if (!playing) return;
    let rafId = 0;
    const loop = () => {
      animPhaseRef.current += 0.22;
      drawZoomed(animPhaseRef.current);
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [playing, drawZoomed]);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el || !blobUrl) return;
    if (el.paused) el.play().catch(() => {});
    else el.pause();
  };

  const skip = (delta: number) => {
    const el = audioRef.current;
    if (!el) return;
    const next = Math.max(0, Math.min(effectiveDuration, el.currentTime + delta));
    el.currentTime = next;
    setCurrentTime(next);
    onTimeUpdate(next);
  };

  const cycleRate = () => {
    const next = rate === 1 ? 1.25 : rate === 1.25 ? 1.5 : rate === 1.5 ? 2 : 1;
    setRate(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  };

  const seekOverviewAtClientX = (clientX: number) => {
    const rect = overviewCanvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const targetTime = pct * effectiveDuration;
    const nextStart = Math.max(
      0,
      Math.min(targetTime - effectiveWindowSec / 2, effectiveDuration - effectiveWindowSec),
    );
    setViewStartSec(nextStart);
    if (audioRef.current) {
      audioRef.current.currentTime = targetTime;
      setCurrentTime(targetTime);
      onTimeUpdate(targetTime);
    }
  };

  const handleZoomClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = zoomCanvasRef.current?.getBoundingClientRect();
    const el = audioRef.current;
    if (!rect || !el) return;
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const targetTime = Math.max(0, Math.min(effectiveDuration, viewStartSec + pct * effectiveWindowSec));
    el.currentTime = targetTime;
    setCurrentTime(targetTime);
    onTimeUpdate(targetTime);
  };

  const handleZoomMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = zoomCanvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const t = viewStartSec + pct * effectiveWindowSec;
    const match = segments.find((s) => t >= s.startSec && t <= s.endSec + 0.2);
    if (match) {
      setHoveredInfo({
        xPct: pct * 100,
        speaker: match.speaker,
        time: `${formatTimer(match.startSec)}–${formatTimer(match.endSec)}`,
        text: match.text.slice(0, 44),
      });
    } else {
      setHoveredInfo({
        xPct: pct * 100,
        speaker: "Audio",
        time: formatTimer(t),
        text: "",
      });
    }
  };

  const handleZoomWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (effectiveWindowSec >= effectiveDuration) return;
    if (Math.abs(e.deltaX) > 0 || Math.abs(e.deltaY) > 0) {
      e.preventDefault();
      const delta = (e.deltaX || e.deltaY) * (effectiveWindowSec / 800);
      setViewStartSec((prev) =>
        Math.max(0, Math.min(prev + delta, effectiveDuration - effectiveWindowSec)),
      );
    }
  };

  const zoomStep = (dir: "in" | "out") => {
    const cur = effectiveWindowSec;
    const next = dir === "in" ? Math.max(15, cur / 2) : cur * 2;
    setWindowSec(next >= effectiveDuration ? 0 : Math.round(next));
  };

  if (!hasAudio) return null;

  return (
    <div className="no-print px-6 py-3.5 bg-[#F8F7FE] border-b border-[#7E74EE]/12 space-y-2.5">
      {blobUrl && (
        <audio
          ref={audioRef}
          src={blobUrl}
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setDuration(d);
          }}
          onTimeUpdate={(e) => {
            const t = e.currentTarget.currentTime;
            setCurrentTime(t);
            onTimeUpdate(t);
          }}
        />
      )}

      {loadError ? (
        <div className="text-[12px] text-[#C42B3E]">{loadError}</div>
      ) : (
        <>
          {/* Transport + Zoom Controls Row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={loading || !blobUrl}
                onClick={togglePlay}
                className="w-8 h-8 rounded-full fluent-btn-primary flex items-center justify-center shrink-0 transition-all cursor-pointer disabled:opacity-50"
                aria-label={playing ? "Pause audio" : "Play audio"}
              >
                {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
              </button>
              <button
                type="button"
                onClick={() => skip(-5)}
                className="w-7 h-7 rounded-full hover:bg-[#E4E2FC] text-[#55536A] hover:text-[#4F46BA] flex items-center justify-center cursor-pointer"
                title="Back 5s"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => skip(5)}
                className="w-7 h-7 rounded-full hover:bg-[#E4E2FC] text-[#55536A] hover:text-[#4F46BA] flex items-center justify-center cursor-pointer"
                title="Forward 5s"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
              <span className="text-[12px] font-semibold text-[#242424] tabular-nums ml-1">
                {formatTimer(currentTime)}{" "}
                <span className="font-normal text-[#7F7C94]">/ {formatTimer(effectiveDuration)}</span>
              </span>
              <button
                type="button"
                onClick={cycleRate}
                className="h-6 px-2 rounded-full bg-[#ECEBFE] hover:bg-[#E0DEFC] text-[10.5px] font-semibold text-[#4F46BA] tabular-nums cursor-pointer"
                title="Playback speed"
              >
                {rate}×
              </button>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => zoomStep("in")}
                className="w-6 h-6 rounded-md bg-white border border-[#7E74EE]/18 hover:bg-[#F0EFFD] flex items-center justify-center text-[#4F46BA] cursor-pointer"
                title="Zoom in"
              >
                <ZoomIn className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => zoomStep("out")}
                className="w-6 h-6 rounded-md bg-white border border-[#7E74EE]/18 hover:bg-[#F0EFFD] flex items-center justify-center text-[#4F46BA] cursor-pointer"
                title="Zoom out"
              >
                <ZoomOut className="w-3 h-3" />
              </button>
              <div className="flex items-center gap-0.5 bg-[#ECEBFE] p-0.5 rounded-[8px] ml-1">
                {ZOOM_PRESETS.map((p) => {
                  const active = (p.sec === 0 && windowSec === 0) || (p.sec > 0 && windowSec === p.sec);
                  return (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => setWindowSec(p.sec)}
                      className={`px-1.5 py-0.5 rounded-[6px] text-[10.5px] font-medium cursor-pointer transition-colors ${
                        active ? "bg-white text-[#4F46BA] shadow-xs" : "text-[#616161] hover:text-[#4F46BA]"
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 1. Full Audio Overview Minimap (drag/click to jump anywhere) */}
          <div className="space-y-1">
            <canvas
              ref={overviewCanvasRef}
              onMouseDown={(e) => {
                setDraggingOverview(true);
                seekOverviewAtClientX(e.clientX);
              }}
              onMouseMove={(e) => {
                if (draggingOverview) seekOverviewAtClientX(e.clientX);
              }}
              onMouseUp={() => setDraggingOverview(false)}
              onMouseLeave={() => setDraggingOverview(false)}
              className="w-full h-[22px] rounded-[7px] cursor-pointer block border border-[#7E74EE]/15"
            />
          </div>

          {/* 2. Zoomed Oscilloscope / Logic-Analyzer Segmented Wave Track */}
          <div
            ref={zoomContainerRef}
            onWheel={handleZoomWheel}
            className="relative rounded-[12px] border border-[#7E74EE]/16 bg-white overflow-hidden"
          >
            {hoveredInfo && (
              <div
                className="pointer-events-none absolute top-1 z-20 -translate-x-1/2 max-w-[260px] rounded-[8px] bg-[#3B33A0]/95 text-white px-2 py-0.5 text-[10.5px] shadow-md whitespace-nowrap truncate"
                style={{ left: `${Math.max(12, Math.min(88, hoveredInfo.xPct))}%` }}
              >
                <span className="font-semibold">{hoveredInfo.speaker}</span>{" "}
                <span className="text-white/75 tabular-nums">{hoveredInfo.time}</span>
                {hoveredInfo.text ? ` · ${hoveredInfo.text}` : ""}
              </div>
            )}

            <canvas
              ref={zoomCanvasRef}
              onClick={handleZoomClick}
              onMouseMove={handleZoomMouseMove}
              onMouseLeave={() => setHoveredInfo(null)}
              className="w-full h-[76px] cursor-crosshair block"
            />
          </div>

          {/* Scrollbar / scrubber for zoomed window position */}
          {effectiveWindowSec < effectiveDuration && (
            <div className="flex items-center gap-2 text-[10.5px] text-[#7F7C94] tabular-nums">
              <span>{formatTimer(viewStartSec)}</span>
              <input
                type="range"
                min={0}
                max={Math.max(0.1, effectiveDuration - effectiveWindowSec)}
                step={0.5}
                value={viewStartSec}
                onChange={(e) => setViewStartSec(Number(e.target.value))}
                className="flex-1 h-1 accent-[#7E74EE] cursor-pointer"
                aria-label="Pan zoomed timeline"
              />
              <span>{formatTimer(Math.min(effectiveDuration, viewStartSec + effectiveWindowSec))}</span>
            </div>
          )}
        </>
      )}
    </div>
  );
});

SegmentedAudioPlayer.displayName = "SegmentedAudioPlayer";
