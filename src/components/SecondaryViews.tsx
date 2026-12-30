import React, { useEffect, useRef, useState } from "react";
import {
  Camera,
  Check,
  Download,
  FolderOpen,
  KeyRound,
  Loader2,
  Mic,
  Play,
  Plus,
  RefreshCw,
  Square,
  Trash2,
  User,
  UserPlus,
  Volume2,
} from "lucide-react";
import type { AuthUser, ContactItem, FolderItem, NoteRecord, WritingStyle } from "../types";
import { TINYASR_MODELS, formatDurationShort } from "../data/tinyasrModels";
import { FolderGlyph } from "./AppIcons";
import { UserAvatar } from "./UserAvatar";

interface NotesLibraryProps {
  notes: NoteRecord[];
  title: string;
  folder?: FolderItem;
  onOpenNote: (note: NoteRecord) => void;
  onToggleComplete: (id: string) => void;
  onDeleteNote: (id: string) => void;
}

export const NotesLibraryView: React.FC<NotesLibraryProps> = ({
  notes,
  title,
  folder,
  onOpenNote,
  onToggleComplete,
  onDeleteNote,
}) => {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2.5">
          {folder && <FolderGlyph icon={folder.icon} size={22} />}
          <h1 className="text-[20px] font-bold tracking-[-0.02em] text-[#242424]">
            {title}
          </h1>
          <span className="text-[12.5px] text-[#7F7C94] tabular-nums">
            {notes.length} {notes.length === 1 ? "item" : "items"}
          </span>
        </div>
      </div>

      {notes.length === 0 ? (
        <div className="soft-card rounded-[24px] p-10 text-center">
          <p className="text-[14.5px] font-semibold text-[#242424]">No recordings yet</p>
          <p className="text-[13px] text-[#7F7C94] mt-1">
            Record a meeting, phone call, or upload audio to get a clear transcript and summary.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {notes.map((note) => {
            const timeStr = new Date(note.createdAt).toLocaleTimeString([], {
              hour: "numeric",
              minute: "2-digit",
            });
            return (
              <div
                key={note.id}
                onClick={() => onOpenNote(note)}
                className={`soft-card rounded-[20px] px-5 py-4 flex items-center justify-between gap-4 hover:shadow-[0_14px_34px_rgba(79,70,186,0.12)] transition-all cursor-pointer ${
                  note.completed ? "opacity-65" : ""
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-[12px] bg-[#F3F2FE] flex items-center justify-center shrink-0">
                    <FolderGlyph
                      icon={
                        note.category === "Email"
                          ? "mail"
                          : note.category === "Calls"
                            ? "phone"
                            : note.category === "Podcasts"
                              ? "radio"
                              : note.category === "Journal"
                                ? "notepad"
                                : "briefcase"
                      }
                      size={22}
                    />
                  </div>
                  <div className="min-w-0">
                    <div
                      className={`text-[14.5px] font-semibold truncate ${
                        note.completed ? "text-[#7F7C94]" : "text-[#242424]"
                      }`}
                    >
                      {note.title}
                    </div>
                    <div className="text-[12px] text-[#7F7C94] tabular-nums mt-0.5 flex flex-wrap items-center gap-2">
                      <span>
                        {timeStr} · {formatDurationShort(note.durationSeconds)}
                      </span>
                      <span className="bg-[#ECEBFE] text-[#4F46BA] text-[10.5px] font-medium px-2 py-0.5 rounded-full">
                        {note.category}
                      </span>
                      <span className="hidden sm:inline text-[#8A889B]">
                        {note.segments.length} seg · {note.wordCount} words
                      </span>
                      {note.graphIndexedAt && (
                        <span className="bg-[#E3F6EE] text-[#107C41] text-[10px] font-semibold px-2 py-0.5 rounded-full">
                          Graph
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteNote(note.id);
                    }}
                    className="w-8 h-8 rounded-full hover:bg-[#FDECEE] hover:text-[#C42B3E] text-[#9895AD] flex items-center justify-center transition-colors cursor-pointer"
                    aria-label="Delete note"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleComplete(note.id);
                    }}
                    className={`w-[24px] h-[24px] rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                      note.completed
                        ? "bg-[#7E74EE] text-white"
                        : "border-[1.5px] border-[#C9C5EF] bg-white hover:border-[#7E74EE]"
                    }`}
                    aria-label="Toggle completed"
                  >
                    {note.completed && <Check className="w-3 h-3" strokeWidth={2.8} />}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface StylesViewProps {
  styles: WritingStyle[];
  selectedStyleId: string;
  onSelectStyle: (id: string) => void;
}

export const StylesView: React.FC<StylesViewProps> = ({
  styles,
  selectedStyleId,
  onSelectStyle,
}) => (
  <div className="space-y-4">
    <div className="px-1">
      <h1 className="text-[20px] font-bold tracking-[-0.02em] text-[#242424]">
        Writing Styles
      </h1>
      <p className="text-[13px] text-[#7F7C94] mt-0.5">
        Choose how your summarized documents are formatted and toned.
      </p>
    </div>

    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
      {styles.map((style) => {
        const active = style.id === selectedStyleId;
        return (
          <button
            key={style.id}
            type="button"
            onClick={() => onSelectStyle(style.id)}
            className={`soft-card rounded-[22px] p-5 text-left transition-all cursor-pointer ${
              active ? "ring-[1.5px] ring-[#7E74EE] shadow-[0_8px_24px_rgba(126,116,238,0.14)]" : "hover:bg-[#FAF9FF]"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[15px] font-semibold text-[#242424]">
                {style.name}
              </span>
              {active ? (
                <span className="w-5 h-5 rounded-full bg-[#7E74EE] text-white flex items-center justify-center">
                  <Check className="w-3 h-3" strokeWidth={2.8} />
                </span>
              ) : (
                <span className="w-5 h-5 rounded-full border-[1.5px] border-[#C9C5EF]" />
              )}
            </div>
            <p className="text-[13px] text-[#616161] leading-relaxed mt-2">
              {style.description}
            </p>
          </button>
        );
      })}
    </div>
  </div>
);

interface DevicesViewProps {
  selectedMicId: string;
  selectedSpeakerId: string;
  onChangeMicId: (id: string) => void;
  onChangeSpeakerId: (id: string) => void;
}

/**
 * Zoom Meeting-style Audio Device Tester:
 * - Select Microphone & Speaker
 * - Speaker Test: plays real synthesized chime loop with live output meter
 * - Mic Test: records up to 5s of voice then automatically plays it back through selected speaker
 */
export const DevicesView: React.FC<DevicesViewProps> = ({
  selectedMicId,
  selectedSpeakerId,
  onChangeMicId,
  onChangeSpeakerId,
}) => {
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [speakers, setSpeakers] = useState<MediaDeviceInfo[]>([]);
  const [deviceError, setDeviceError] = useState<string | null>(null);

  // Speaker test state
  const [testingSpeaker, setTestingSpeaker] = useState(false);
  const [speakerLevel, setSpeakerLevel] = useState(0);
  const spkCtxRef = useRef<AudioContext | null>(null);
  const spkIntervalRef = useRef<number | null>(null);

  // Mic test state (Zoom-style: idle -> recording -> playing -> idle)
  const [micPhase, setMicPhase] = useState<"idle" | "recording" | "playing">("idle");
  const [micLevel, setMicLevel] = useState(0);
  const [micProgressPct, setMicProgressPct] = useState(0);
  const [playbackUrl, setPlaybackUrl] = useState<string | null>(null);

  const micStreamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const micTimerRef = useRef<number | null>(null);
  const micLevelTimerRef = useRef<number | null>(null);
  const playbackAudioRef = useRef<HTMLAudioElement | null>(null);

  const enumerate = async () => {
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const ins = list.filter((d) => d.kind === "audioinput");
      const outs = list.filter((d) => d.kind === "audiooutput");
      setMics(ins);
      setSpeakers(outs);
      if (!selectedMicId && ins[0]?.deviceId) onChangeMicId(ins[0].deviceId);
      if (!selectedSpeakerId && outs[0]?.deviceId) onChangeSpeakerId(outs[0].deviceId);
    } catch {
      setDeviceError("Unable to list audio devices in this browser.");
    }
  };

  useEffect(() => {
    enumerate();
    return () => {
      stopSpeakerTest();
      stopMicTest();
      if (playbackUrl) URL.revokeObjectURL(playbackUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopSpeakerTest = () => {
    if (spkIntervalRef.current) {
      window.clearInterval(spkIntervalRef.current);
      spkIntervalRef.current = null;
    }
    if (spkCtxRef.current) {
      spkCtxRef.current.close().catch(() => {});
      spkCtxRef.current = null;
    }
    setTestingSpeaker(false);
    setSpeakerLevel(0);
  };

  const toggleSpeakerTest = async () => {
    if (testingSpeaker) {
      stopSpeakerTest();
      return;
    }
    setDeviceError(null);
    try {
      const ctx = new AudioContext() as AudioContext & { setSinkId?: (id: string) => Promise<void> };
      if (selectedSpeakerId && typeof ctx.setSinkId === "function") {
        await ctx.setSinkId(selectedSpeakerId).catch(() => {});
      }
      spkCtxRef.current = ctx;
      setTestingSpeaker(true);

      const notes = [523.25, 659.25, 783.99, 659.25]; // C5, E5, G5, E5 pleasant chime
      let step = 0;

      const playNote = () => {
        if (!spkCtxRef.current) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = notes[step % notes.length];
        gain.gain.setValueAtTime(0.001, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.36);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.38);
        setSpeakerLevel(step % 2 === 0 ? 78 : 56);
        window.setTimeout(() => setSpeakerLevel(22), 200);
        step++;
      };

      playNote();
      spkIntervalRef.current = window.setInterval(playNote, 450);
    } catch {
      setDeviceError("Speaker test failed. Check your browser audio permissions.");
      stopSpeakerTest();
    }
  };

  const stopMicTest = () => {
    if (micTimerRef.current) {
      window.clearInterval(micTimerRef.current);
      micTimerRef.current = null;
    }
    if (micLevelTimerRef.current) {
      window.clearInterval(micLevelTimerRef.current);
      micLevelTimerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      try { recorderRef.current.stop(); } catch { /* ignore */ }
    }
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;
    playbackAudioRef.current?.pause();
    setMicPhase("idle");
    setMicLevel(0);
    setMicProgressPct(0);
  };

  const handleMicTestClick = async () => {
    if (micPhase !== "idle") {
      stopMicTest();
      return;
    }
    setDeviceError(null);
    stopSpeakerTest();
    if (playbackUrl) {
      URL.revokeObjectURL(playbackUrl);
      setPlaybackUrl(null);
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: selectedMicId ? { deviceId: { exact: selectedMicId } } : true,
      });
      micStreamRef.current = stream;
      await enumerate();

      const ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      chunksRef.current = [];
      const mr = new MediaRecorder(stream);
      recorderRef.current = mr;

      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      mr.onstop = () => {
        ctx.close().catch(() => {});
        stream.getTracks().forEach((t) => t.stop());
        if (micLevelTimerRef.current) window.clearInterval(micLevelTimerRef.current);
        if (micTimerRef.current) window.clearInterval(micTimerRef.current);
        setMicLevel(0);

        const blob = new Blob(chunksRef.current, { type: mr.mimeType || "audio/webm" });
        if (blob.size < 200) {
          setMicPhase("idle");
          setMicProgressPct(0);
          return;
        }
        const url = URL.createObjectURL(blob);
        setPlaybackUrl(url);
        setMicPhase("playing");
        setMicProgressPct(0);

        window.setTimeout(() => {
          const el = playbackAudioRef.current as (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null;
          if (el) {
            if (selectedSpeakerId && typeof el.setSinkId === "function") {
              el.setSinkId(selectedSpeakerId).catch(() => {});
            }
            el.play().catch(() => setMicPhase("idle"));
          }
        }, 60);
      };

      setMicPhase("recording");
      setMicProgressPct(0);
      mr.start();

      const startAt = Date.now();
      const maxMs = 4500; // 4.5s voice check like Zoom
      micLevelTimerRef.current = window.setInterval(() => {
        analyser.getByteFrequencyData(data);
        const avg = data.reduce((a, b) => a + b, 0) / data.length;
        setMicLevel(Math.min(100, Math.round((avg / 120) * 100)));
      }, 60);

      micTimerRef.current = window.setInterval(() => {
        const pct = Math.min(100, Math.round(((Date.now() - startAt) / maxMs) * 100));
        setMicProgressPct(pct);
        if (pct >= 100 && mr.state === "recording") {
          mr.stop();
        }
      }, 80);
    } catch {
      setDeviceError("Microphone permission denied or device unavailable.");
      stopMicTest();
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div>
          <h1 className="text-[20px] font-bold tracking-[-0.02em] text-[#242424]">
            Audio Devices
          </h1>
          <p className="text-[13px] text-[#7F7C94] mt-0.5">
            Test your speaker and record a short microphone check with automatic playback (Zoom-style).
          </p>
        </div>
        <button
          type="button"
          onClick={enumerate}
          className="fluent-btn-secondary h-8 px-3 rounded-full text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh devices
        </button>
      </div>

      {deviceError && (
        <div className="rounded-[14px] bg-[#FDECEE] border border-[#C42B3E]/15 px-4 py-2.5 text-[12.5px] text-[#C42B3E]">
          {deviceError}
        </div>
      )}

      {/* Speaker Card */}
      <div className="soft-card rounded-[24px] p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <Volume2 className="w-4.5 h-4.5 text-[#4F46BA]" />
          <h2 className="text-[15px] font-semibold text-[#242424]">Speaker</h2>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            onClick={toggleSpeakerTest}
            className={`h-10 px-4 rounded-[12px] text-[13px] font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0 ${
              testingSpeaker
                ? "bg-[#DC4C42] text-white hover:bg-[#C63D34]"
                : "fluent-btn-primary"
            }`}
          >
            {testingSpeaker ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {testingSpeaker ? "Stop Speaker" : "Test Speaker"}
          </button>

          <select
            value={selectedSpeakerId}
            onChange={(e) => onChangeSpeakerId(e.target.value)}
            className="flex-1 h-10 px-3 rounded-[12px] bg-[#F7F6FE] border border-[#7E74EE]/18 text-[13px] text-[#242424] focus:outline-none focus:ring-2 focus:ring-[#7E74EE]/25"
          >
            {speakers.length === 0 ? (
              <option value="">System Default Speaker</option>
            ) : (
              speakers.map((s, idx) => (
                <option key={s.deviceId || idx} value={s.deviceId}>
                  {s.label || `Speaker ${idx + 1}`}
                </option>
              ))
            )}
          </select>
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-[11.5px] text-[#7F7C94]">
            <span>Output Level</span>
            <span>{testingSpeaker ? "Playing test chime..." : "Idle"}</span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-[#ECEBFE] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#7E74EE] transition-[width] duration-150"
              style={{ width: `${speakerLevel}%` }}
            />
          </div>
        </div>
      </div>

      {/* Microphone Card (Zoom-style Record + Auto Playback) */}
      <div className="soft-card rounded-[24px] p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <Mic className="w-4.5 h-4.5 text-[#4F46BA]" />
          <h2 className="text-[15px] font-semibold text-[#242424]">Microphone</h2>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            onClick={handleMicTestClick}
            className={`h-10 px-4 rounded-[12px] text-[13px] font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0 ${
              micPhase === "recording"
                ? "bg-[#DC4C42] text-white hover:bg-[#C63D34]"
                : micPhase === "playing"
                  ? "bg-[#2F5ECA] text-white hover:bg-[#244CAE]"
                  : "fluent-btn-primary"
            }`}
          >
            {micPhase === "recording" ? (
              <>
                <span className="w-2.5 h-2.5 rounded-full bg-white animate-pulse" />
                Recording... (click to play)
              </>
            ) : micPhase === "playing" ? (
              <>
                <Volume2 className="w-3.5 h-3.5" />
                Playing back... (stop)
              </>
            ) : (
              <>
                <Mic className="w-3.5 h-3.5" />
                Test Mic
              </>
            )}
          </button>

          <select
            value={selectedMicId}
            onChange={(e) => onChangeMicId(e.target.value)}
            className="flex-1 h-10 px-3 rounded-[12px] bg-[#F7F6FE] border border-[#7E74EE]/18 text-[13px] text-[#242424] focus:outline-none focus:ring-2 focus:ring-[#7E74EE]/25"
          >
            {mics.length === 0 ? (
              <option value="">System Default Microphone</option>
            ) : (
              mics.map((m, idx) => (
                <option key={m.deviceId || idx} value={m.deviceId}>
                  {m.label || `Microphone ${idx + 1}`}
                </option>
              ))
            )}
          </select>
        </div>

        <div className="space-y-1.5">
          <div className="flex justify-between text-[11.5px] text-[#7F7C94]">
            <span>Input Level</span>
            <span>
              {micPhase === "recording"
                ? "Speak clearly — recording 4.5s sample..."
                : micPhase === "playing"
                  ? "Playing back your voice sample"
                  : "Selected mic will be used for recording"}
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-[#ECEBFE] overflow-hidden">
            <div
              className={`h-full rounded-full transition-[width] duration-75 ${
                micPhase === "recording"
                  ? "bg-[#DC4C42]"
                  : micPhase === "playing"
                    ? "bg-[#107C41]"
                    : "bg-[#7E74EE]"
              }`}
              style={{ width: `${micPhase === "playing" ? micProgressPct : micLevel}%` }}
            />
          </div>
          {micPhase === "recording" && (
            <div className="h-1.5 w-full rounded-full bg-[#FDECEE] overflow-hidden">
              <div
                className="h-full bg-[#DC4C42] transition-[width] duration-100"
                style={{ width: `${micProgressPct}%` }}
              />
            </div>
          )}
        </div>

        {playbackUrl && (
          <audio
            ref={playbackAudioRef}
            src={playbackUrl}
            onTimeUpdate={(e) => {
              const el = e.currentTarget;
              if (el.duration > 0) {
                setMicProgressPct(Math.round((el.currentTime / el.duration) * 100));
              }
            }}
            onEnded={() => {
              setMicPhase("idle");
              setMicProgressPct(0);
            }}
          />
        )}
      </div>
    </div>
  );
};

interface IntegrationsViewProps {
  onPreloadModel: (file: string) => void;
  loadedModels: Set<string>;
  downloadingFile: string | null;
  downloadPct: number;
}

export const IntegrationsView: React.FC<IntegrationsViewProps> = ({
  onPreloadModel,
  loadedModels,
  downloadingFile,
  downloadPct,
}) => (
  <div className="space-y-4">
    <div className="px-1">
      <h1 className="text-[20px] font-bold tracking-[-0.02em] text-[#242424]">
        Speech Languages
      </h1>
      <p className="text-[13px] text-[#7F7C94] mt-0.5">
        Download language packs once so transcription starts immediately with automatic speaker separation.
      </p>
    </div>

    <div className="soft-card rounded-[24px] p-5 space-y-2.5">
      {TINYASR_MODELS.map((m) => {
        const isLoaded = loadedModels.has(m.file);
        const isDownloading = downloadingFile === m.file;
        return (
          <div
            key={m.file}
            className="rounded-[14px] bg-[#F4F3FC] border border-[#7E74EE]/10 px-4 py-3 flex items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <div className="text-[13.5px] font-semibold text-[#242424] truncate">
                {m.name}
              </div>
              <div className="text-[11.5px] text-[#7F7C94] tabular-nums">
                {m.mb} MB · {m.langs.join(", ")}
              </div>
            </div>

            {isLoaded ? (
              <span className="bg-[#E3F6EE] text-[#107C41] text-[11.5px] font-semibold px-3 py-1 rounded-full whitespace-nowrap">
                Ready
              </span>
            ) : isDownloading ? (
              <span className="bg-[#E4E2FC] text-[#4F46BA] text-[11.5px] font-semibold px-3 py-1 rounded-full tabular-nums whitespace-nowrap">
                {downloadPct}%
              </span>
            ) : (
              <button
                type="button"
                onClick={() => onPreloadModel(m.file)}
                className="fluent-btn-secondary h-8 px-3 rounded-full text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Load
              </button>
            )}
          </div>
        );
      })}
    </div>
  </div>
);

// Separated APPLICATION Settings view (no Daily Goal, no profile fields)
interface SettingsViewProps {
  contacts: ContactItem[];
  onAddContact: (name: string) => Promise<void>;
  onRemoveContact: (id: string) => Promise<void>;
  smartPunctuation: boolean;
  onChangeSmartPunctuation: (v: boolean) => void;
  showFillerStrike: boolean;
  onChangeShowFillerStrike: (v: boolean) => void;
  workspacePath: string;
  defaultWorkspacePath: string;
  onSaveWorkspacePath: (nextPath: string) => Promise<{ ok: boolean; error?: string }>;
  onOpenAccount: () => void;
  onOpenDevices: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  contacts,
  onAddContact,
  onRemoveContact,
  smartPunctuation,
  onChangeSmartPunctuation,
  showFillerStrike,
  onChangeShowFillerStrike,
  workspacePath,
  defaultWorkspacePath,
  onSaveWorkspacePath,
  onOpenAccount,
  onOpenDevices,
}) => {
  const [nameInput, setNameInput] = useState("");
  const [folderDraft, setFolderDraft] = useState(workspacePath);
  const [savingFolder, setSavingFolder] = useState(false);
  const [folderStatus, setFolderStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(
    null,
  );

  useEffect(() => {
    setFolderDraft(workspacePath);
  }, [workspacePath]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = nameInput.trim();
    if (cleaned) {
      await onAddContact(cleaned);
      setNameInput("");
    }
  };

  const handleSaveFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingFolder(true);
    setFolderStatus(null);
    const result = await onSaveWorkspacePath(folderDraft.trim());
    setSavingFolder(false);
    if (result.ok) {
      setFolderStatus({
        kind: "ok",
        text: "Workspace folder saved. New recordings and meeting files will be stored here.",
      });
    } else {
      setFolderStatus({
        kind: "error",
        text: result.error || "Could not use that folder path. Please check write permissions.",
      });
    }
  };

  const handleResetFolder = async () => {
    setSavingFolder(true);
    setFolderStatus(null);
    const result = await onSaveWorkspacePath("");
    setSavingFolder(false);
    if (result.ok) {
      setFolderDraft(defaultWorkspacePath);
      setFolderStatus({
        kind: "ok",
        text: "Reset to the default workspace folder.",
      });
    } else {
      setFolderStatus({
        kind: "error",
        text: result.error || "Could not reset workspace folder.",
      });
    }
  };

  return (
    <div className="space-y-4">
      <div className="px-1">
        <h1 className="text-[20px] font-bold tracking-[-0.02em] text-[#242424]">
          Application Settings
        </h1>
        <p className="text-[13px] text-[#7F7C94] mt-0.5">
          Configure transcription rules, vocabulary, and app behavior. For profile & password, open{" "}
          <button
            type="button"
            onClick={onOpenAccount}
            className="text-[#4F46BA] hover:underline font-medium cursor-pointer"
          >
            Account
          </button>
          .
        </p>
      </div>

      {/* Contact Spelling Dictionary */}
      <div className="soft-card rounded-[24px] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <UserPlus className="w-4 h-4 text-[#4F46BA]" />
          <h2 className="text-[14.5px] font-semibold text-[#242424]">
            Contact spelling dictionary
          </h2>
        </div>

        <form onSubmit={handleAdd} className="flex gap-2">
          <input
            type="text"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder="Add attendee or client name..."
            className="flex-1 h-10 px-3.5 rounded-[12px] bg-[#F7F6FE] border border-[#7E74EE]/18 text-[13.5px] text-[#242424] placeholder:text-[#8A889B] focus:outline-none focus:ring-2 focus:ring-[#7E74EE]/25"
          />
          <button
            type="submit"
            className="fluent-btn-primary h-10 px-4 rounded-[12px] text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add
          </button>
        </form>

        {contacts.length === 0 ? (
          <p className="text-[12.5px] text-[#7F7C94]">
            No contacts saved yet. Names added here improve spelling accuracy in transcripts and summaries.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {contacts.map((c) => (
              <span
                key={c.id}
                className="inline-flex items-center gap-1.5 bg-[#ECEBFE] text-[#4F46BA] text-[12.5px] font-medium pl-3 pr-2 py-1.5 rounded-full"
              >
                {c.name}
                <button
                  type="button"
                  onClick={() => onRemoveContact(c.id)}
                  className="w-4 h-4 rounded-full hover:bg-[#7E74EE]/15 flex items-center justify-center text-[#4F46BA]/70 hover:text-[#4F46BA] cursor-pointer"
                  aria-label={`Remove ${c.name}`}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Transcription Preferences */}
      <div className="soft-card rounded-[24px] p-5 space-y-4">
        <h2 className="text-[14.5px] font-semibold text-[#242424]">
          Transcription behavior
        </h2>

        <label className="flex items-center justify-between gap-4 cursor-pointer">
          <div>
            <div className="text-[13.5px] font-medium text-[#242424]">Smart punctuation</div>
            <div className="text-[12px] text-[#7F7C94]">
              Keep natural punctuation and capitalization in your transcripts and summaries.
            </div>
          </div>
          <input
            type="checkbox"
            checked={smartPunctuation}
            onChange={(e) => onChangeSmartPunctuation(e.target.checked)}
            className="w-4 h-4 accent-[#7E74EE]"
          />
        </label>

        <div className="h-px bg-[#7E74EE]/10" />

        <label className="flex items-center justify-between gap-4 cursor-pointer">
          <div>
            <div className="text-[13.5px] font-medium text-[#242424]">Show filler words struck through</div>
            <div className="text-[12px] text-[#7F7C94]">
              Display words like “um”, “uh”, or “eh” with strikethrough during live recording.
            </div>
          </div>
          <input
            type="checkbox"
            checked={showFillerStrike}
            onChange={(e) => onChangeShowFillerStrike(e.target.checked)}
            className="w-4 h-4 accent-[#7E74EE]"
          />
        </label>

        <div className="h-px bg-[#7E74EE]/10" />

        <div className="flex items-center justify-between">
          <div>
            <div className="text-[13.5px] font-medium text-[#242424]">Audio input & speaker test</div>
            <div className="text-[12px] text-[#7F7C94]">
              Choose microphone and run a voice playback test.
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenDevices}
            className="fluent-btn-secondary h-8 px-3.5 rounded-full text-[12px] font-medium cursor-pointer"
          >
            Open Devices
          </button>
        </div>
      </div>

      {/* Workspace Storage Folder */}
      <div className="soft-card rounded-[24px] p-5 space-y-3.5">
        <div className="flex items-center gap-2">
          <FolderOpen className="w-4 h-4 text-[#4F46BA]" />
          <h2 className="text-[14.5px] font-semibold text-[#242424]">
            Workspace storage folder
          </h2>
        </div>

        <p className="text-[12.5px] leading-relaxed text-[#7F7C94]">
          Each meeting gets its own folder outside the app containing the audio recording, raw
          transcript text, and formatted notes. The folder is created automatically if it does not
          exist yet.
        </p>

        <form onSubmit={handleSaveFolder} className="space-y-3">
          <input
            type="text"
            value={folderDraft}
            onChange={(e) => setFolderDraft(e.target.value)}
            placeholder={defaultWorkspacePath || "Enter full folder path..."}
            className="w-full h-10 px-3.5 rounded-[12px] bg-[#F7F6FE] border border-[#7E74EE]/18 text-[13px] text-[#242424] placeholder:text-[#8A889B] focus:outline-none focus:ring-2 focus:ring-[#7E74EE]/25"
            aria-label="Workspace storage folder path"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={savingFolder}
              className="fluent-btn-primary h-9 px-4 rounded-[11px] text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {savingFolder ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              Save folder
            </button>

            <button
              type="button"
              disabled={savingFolder}
              onClick={handleResetFolder}
              className="fluent-btn-secondary h-9 px-3.5 rounded-[11px] text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Reset to default
            </button>
          </div>
        </form>

        {defaultWorkspacePath && (
          <p className="text-[11.5px] text-[#7F7C94] break-all">
            Default location: <span className="font-medium text-[#424242]">{defaultWorkspacePath}</span>
          </p>
        )}

        {folderStatus && (
          <div
            className={`text-[12.5px] rounded-[11px] px-3.5 py-2.5 border ${
              folderStatus.kind === "ok"
                ? "bg-[#E3F6EE] border-[#107C41]/25 text-[#107C41]"
                : "bg-[#FEF2F2] border-[#DC2626]/25 text-[#B91C1C]"
            }`}
          >
            {folderStatus.text}
          </div>
        )}
      </div>
    </div>
  );
};

// Dedicated ACCOUNT View (separated from Settings)
interface AccountViewProps {
  user: AuthUser;
  avatarUrl?: string | null;
  onUploadAvatar: (file: File) => Promise<{ ok: boolean; error?: string }>;
  onRemoveAvatar: () => Promise<{ ok: boolean; error?: string }>;
  onUpdateAccount: (patch: {
    displayName: string;
    username: string;
    email: string;
    jobTitle: string;
    bio: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  onLogout: () => void;
}

export const AccountView: React.FC<AccountViewProps> = ({
  user,
  avatarUrl,
  onUploadAvatar,
  onRemoveAvatar,
  onUpdateAccount,
  onChangePassword,
  onLogout,
}) => {
  const [displayName, setDisplayName] = useState(user.displayName);
  const [username, setUsername] = useState(user.username);
  const [email, setEmail] = useState(user.email || "");
  const [jobTitle, setJobTitle] = useState(user.jobTitle || "");
  const [bio, setBio] = useState(user.bio || "");
  const [saving, setSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarMsg, setAvatarMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    setDisplayName(user.displayName);
    setUsername(user.username);
    setEmail(user.email || "");
    setJobTitle(user.jobTitle || "");
    setBio(user.bio || "");
  }, [user]);

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setAvatarMsg({ type: "err", text: "Please choose a JPG, PNG, WebP, or GIF image." });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setAvatarMsg({ type: "err", text: "Image must be 5 MB or smaller." });
      return;
    }
    setAvatarBusy(true);
    setAvatarMsg(null);
    const res = await onUploadAvatar(file);
    setAvatarBusy(false);
    setAvatarMsg(
      res.ok
        ? { type: "ok", text: "Photo updated." }
        : { type: "err", text: res.error || "Could not upload photo." },
    );
  };

  const handleDeleteAvatar = async () => {
    setAvatarBusy(true);
    setAvatarMsg(null);
    const res = await onRemoveAvatar();
    setAvatarBusy(false);
    setAvatarMsg(
      res.ok
        ? { type: "ok", text: "Photo removed." }
        : { type: "err", text: res.error || "Could not remove photo." },
    );
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setProfileMsg(null);
    const res = await onUpdateAccount({ displayName, username, email, jobTitle, bio });
    setSaving(false);
    setProfileMsg(
      res.ok
        ? { type: "ok", text: "Profile saved." }
        : { type: "err", text: res.error || "Could not save profile." },
    );
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwSaving(true);
    setPwMsg(null);
    const res = await onChangePassword(currentPassword, newPassword);
    setPwSaving(false);
    if (res.ok) {
      setCurrentPassword("");
      setNewPassword("");
      setPwMsg({ type: "ok", text: "Password updated successfully." });
    } else {
      setPwMsg({ type: "err", text: res.error || "Could not update password." });
    }
  };

  return (
    <div className="space-y-4">
      <div className="px-1 flex items-center justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-bold tracking-[-0.02em] text-[#242424]">Account</h1>
          <p className="text-[13px] text-[#7F7C94] mt-0.5">
            Manage your profile identity and password securely.
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="h-9 px-4 rounded-full bg-[#FDECEE] hover:bg-[#FBD6DC] text-[#C42B3E] text-[12.5px] font-semibold cursor-pointer"
        >
          Sign out
        </button>
      </div>

      {/* Profile Form */}
      <form onSubmit={handleSaveProfile} className="soft-card rounded-[24px] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="relative group shrink-0">
              <UserAvatar
                displayName={displayName}
                username={username}
                avatarUrl={avatarUrl}
                sizeClass="w-16 h-16"
                textClass="text-[18px]"
                shadowClass="shadow-[0_6px_16px_rgba(94,84,214,0.28)]"
              />
              <button
                type="button"
                disabled={avatarBusy}
                onClick={() => avatarInputRef.current?.click()}
                className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full fluent-btn-primary flex items-center justify-center shadow-sm cursor-pointer disabled:opacity-50"
                title="Change profile photo"
                aria-label="Change profile photo"
              >
                {avatarBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5" />
                )}
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={handleAvatarFileChange}
              />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <User className="w-4 h-4 text-[#4F46BA]" />
                <h2 className="text-[15px] font-semibold text-[#242424]">Profile details</h2>
              </div>
              <p className="text-[12px] text-[#7F7C94]">
                @{user.username}
                {user.createdAt ? ` · Joined ${new Date(user.createdAt).toLocaleDateString()}` : ""}
              </p>
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <button
                  type="button"
                  disabled={avatarBusy}
                  onClick={() => avatarInputRef.current?.click()}
                  className="fluent-btn-secondary h-7 px-3 rounded-full text-[11.5px] font-medium cursor-pointer disabled:opacity-50"
                >
                  {user.hasAvatar ? "Change photo" : "Upload photo"}
                </button>
                {user.hasAvatar && (
                  <button
                    type="button"
                    disabled={avatarBusy}
                    onClick={handleDeleteAvatar}
                    className="h-7 px-3 rounded-full text-[11.5px] font-medium text-[#C42B3E] hover:bg-[#FDECEE] cursor-pointer disabled:opacity-50"
                  >
                    Remove
                  </button>
                )}
                {avatarMsg && (
                  <span
                    className={`text-[11.5px] ${
                      avatarMsg.type === "ok" ? "text-[#107C41]" : "text-[#C42B3E]"
                    }`}
                  >
                    {avatarMsg.text}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <label className="block space-y-1">
            <span className="text-[12px] font-medium text-[#55536A]">Display name</span>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full h-10 px-3.5 rounded-[12px] bg-[#F7F6FE] border border-[#7E74EE]/18 text-[13.5px] text-[#242424] focus:outline-none focus:ring-2 focus:ring-[#7E74EE]/25"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[12px] font-medium text-[#55536A]">Username</span>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full h-10 px-3.5 rounded-[12px] bg-[#F7F6FE] border border-[#7E74EE]/18 text-[13.5px] text-[#242424] focus:outline-none focus:ring-2 focus:ring-[#7E74EE]/25"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[12px] font-medium text-[#55536A]">Email</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              className="w-full h-10 px-3.5 rounded-[12px] bg-[#F7F6FE] border border-[#7E74EE]/18 text-[13.5px] text-[#242424] placeholder:text-[#8A889B] focus:outline-none focus:ring-2 focus:ring-[#7E74EE]/25"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[12px] font-medium text-[#55536A]">Role / Job title</span>
            <input
              type="text"
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              placeholder="e.g. Product Manager"
              className="w-full h-10 px-3.5 rounded-[12px] bg-[#F7F6FE] border border-[#7E74EE]/18 text-[13.5px] text-[#242424] placeholder:text-[#8A889B] focus:outline-none focus:ring-2 focus:ring-[#7E74EE]/25"
            />
          </label>
        </div>

        <label className="block space-y-1">
          <span className="text-[12px] font-medium text-[#55536A]">Bio</span>
          <textarea
            rows={2}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Short note about your role or team..."
            className="w-full px-3.5 py-2.5 rounded-[12px] bg-[#F7F6FE] border border-[#7E74EE]/18 text-[13.5px] text-[#242424] placeholder:text-[#8A889B] focus:outline-none focus:ring-2 focus:ring-[#7E74EE]/25 resize-none"
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[12.5px]">
            {profileMsg && (
              <span className={profileMsg.type === "ok" ? "text-[#107C41]" : "text-[#C42B3E]"}>
                {profileMsg.text}
              </span>
            )}
          </div>
          <button
            type="submit"
            disabled={saving}
            className="fluent-btn-primary h-9 px-5 rounded-full text-[13px] font-medium inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Save profile
          </button>
        </div>
      </form>

      {/* Password Form */}
      <form onSubmit={handleSavePassword} className="soft-card rounded-[24px] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-[#4F46BA]" />
          <h2 className="text-[15px] font-semibold text-[#242424]">Change password</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <label className="block space-y-1">
            <span className="text-[12px] font-medium text-[#55536A]">Current password</span>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full h-10 px-3.5 rounded-[12px] bg-[#F7F6FE] border border-[#7E74EE]/18 text-[13.5px] text-[#242424] focus:outline-none focus:ring-2 focus:ring-[#7E74EE]/25"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[12px] font-medium text-[#55536A]">New password</span>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="w-full h-10 px-3.5 rounded-[12px] bg-[#F7F6FE] border border-[#7E74EE]/18 text-[13.5px] text-[#242424] placeholder:text-[#8A889B] focus:outline-none focus:ring-2 focus:ring-[#7E74EE]/25"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[12.5px]">
            {pwMsg && (
              <span className={pwMsg.type === "ok" ? "text-[#107C41]" : "text-[#C42B3E]"}>
                {pwMsg.text}
              </span>
            )}
          </div>
          <button
            type="submit"
            disabled={pwSaving}
            className="fluent-btn-secondary h-9 px-5 rounded-full text-[13px] font-medium inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {pwSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Update password
          </button>
        </div>
      </form>
    </div>
  );
};
