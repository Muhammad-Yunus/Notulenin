import React, { useEffect, useRef, useState } from "react";
import {
  X,
  Copy,
  Check,
  Printer,
  Trash2,
  RefreshCw,
  Clock,
  Users,
  Globe,
  FileText,
  ListChecks,
  Mail,
  AlignLeft,
  Pencil,
  Phone,
  Radio,
  MessageSquare,
  Play,
  Sparkles,
  Loader2,
  Network,
  CheckCheck,
  XCircle,
} from "lucide-react";
import type { NoteRecord, OutputMode, TranscriptCorrection } from "../types";
import { formatDurationShort, formatTimer } from "../data/tinyasrModels";
import {
  BriefcaseIcon,
  InterviewQaIcon,
  MailIcon,
  NotepadIcon,
  PhoneCallIcon,
  PodcastRadioIcon,
  TranscriptWaveIcon,
} from "./AppIcons";
import {
  SegmentedAudioPlayer,
  type SegmentedAudioPlayerHandle,
} from "./SegmentedAudioPlayer";

interface DocumentModalProps {
  note: NoteRecord;
  token: string;
  speakerDeviceId?: string;
  onClose: () => void;
  onDelete: (id: string) => void;
  onUpdateTitle: (noteId: string, newTitle: string) => Promise<void>;
  onRenameSpeaker: (noteId: string, oldSpeaker: string, newSpeaker: string) => Promise<void>;
  onToggleActionDone: (noteId: string, actionIndex: number) => void;
  onResummarize: (note: NoteRecord, newMode: OutputMode) => Promise<void>;
  onSuggestCorrections: (noteId: string) => Promise<void>;
  onApplyCorrection: (noteId: string, correctionId: string, action: "accept" | "reject") => Promise<void>;
  onBulkCorrections: (noteId: string, action: "accept_all" | "reject_all") => Promise<void>;
  onIndexGraph: (noteId: string) => Promise<void>;
  isResummarizing: boolean;
  isCheckingCorrections: boolean;
  isIndexingGraph: boolean;
}

export const DocumentModal: React.FC<DocumentModalProps> = ({
  note,
  token,
  speakerDeviceId,
  onClose,
  onDelete,
  onUpdateTitle,
  onRenameSpeaker,
  onToggleActionDone,
  onResummarize,
  onSuggestCorrections,
  onApplyCorrection,
  onBulkCorrections,
  onIndexGraph,
  isResummarizing,
  isCheckingCorrections,
  isIndexingGraph,
}) => {
  const [tab, setTab] = useState<"formatted" | "transcript">("formatted");
  const [copied, setCopied] = useState(false);

  // Title inline editing
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(note.title);

  // Speaker inline editing (track specific target key so only one input mounts at a time)
  const [editingTarget, setEditingTarget] = useState<{ key: string; oldName: string } | null>(null);
  const [speakerDraft, setSpeakerDraft] = useState("");
  const savingSpeakerRef = useRef(false);

  // Synced audio playback time
  const playerRef = useRef<SegmentedAudioPlayerHandle | null>(null);
  const [currentTimeSec, setCurrentTimeSec] = useState<number>(0);
  const activeSegRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setTitleDraft(note.title);
  }, [note.title]);

  const activeSegId = note.segments.find(
    (s) => currentTimeSec >= s.startSec && currentTimeSec <= s.endSec + 0.25,
  )?.id;

  useEffect(() => {
    if (tab === "transcript" && activeSegRef.current) {
      activeSegRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [activeSegId, tab]);

  const doc = note.document;
  const corrections = Array.isArray(note.corrections) ? note.corrections : [];
  const pendingCorrections = corrections.filter((c) => c.status === "pending");

  const dateFormatted = new Date(note.createdAt).toLocaleDateString(undefined, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  const timeLabel = new Date(note.createdAt).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });

  const handleSaveTitle = async () => {
    const trimmed = titleDraft.trim();
    setEditingTitle(false);
    if (trimmed && trimmed !== note.title) {
      await onUpdateTitle(note.id, trimmed);
    } else {
      setTitleDraft(note.title);
    }
  };

  const handleSaveSpeaker = async (oldName: string) => {
    if (savingSpeakerRef.current) return;
    savingSpeakerRef.current = true;
    const trimmed = speakerDraft.trim();
    setEditingTarget(null);
    try {
      if (trimmed && trimmed !== oldName) {
        await onRenameSpeaker(note.id, oldName, trimmed);
      }
    } finally {
      savingSpeakerRef.current = false;
    }
  };

  const openSpeakerEdit = (key: string, currentName: string) => {
    savingSpeakerRef.current = false;
    setEditingTarget({ key, oldName: currentName });
    setSpeakerDraft(currentName);
  };

  const handleCopy = async () => {
    let text = "";
    if (tab === "transcript") {
      text = note.segments
        .map(
          (s) =>
            `[${formatTimer(s.startSec)} – ${formatTimer(s.endSec)}] ${s.speaker}: ${s.text}`,
        )
        .join("\n\n");
    } else if (note.outputMode === "email" && doc.emailBody) {
      text = `Subject: ${doc.emailSubject || note.title}\n\n${doc.emailBody}`;
    } else {
      const lines: string[] = [note.title, "", doc.executiveSummary || ""];
      if (doc.keyDecisions?.length) {
        lines.push("", "Key Decisions:", ...doc.keyDecisions.map((d) => `- ${d}`));
      }
      if (doc.actionItems?.length) {
        lines.push(
          "",
          "Action Items:",
          ...doc.actionItems.map((a) => `- [${a.done ? "x" : " "}] ${a.task} (${a.owner} · ${a.dueDate})`),
        );
      }
      if (doc.agendaTopics?.length) {
        lines.push(
          "",
          "Discussion Points:",
          ...doc.agendaTopics.map((t) => `- ${t.timestampLabel ? `[${t.timestampLabel}] ` : ""}${t.topic}: ${t.summary}`),
        );
      }
      if (doc.keyQuotes?.length) {
        lines.push("", "Key Quotes:", ...doc.keyQuotes.map((q) => `> "${q}"`));
      }
      if (doc.qaPairs?.length) {
        lines.push("", "Q&A:", ...doc.qaPairs.map((qa) => `Q: ${qa.question}\nA: ${qa.answer}`));
      }
      if (note.outputMode === "clean_transcript" && doc.cleanedTranscript) {
        lines.push("", doc.cleanedTranscript);
      }
      text = lines.join("\n").trim();
    }

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  // Render inline code-editor style diff highlighting inside a segment
  const renderSegmentWithDiffs = (text: string, segCorrections: TranscriptCorrection[]) => {
    const pending = segCorrections.filter((c) => c.status === "pending" && text.includes(c.originalText));
    if (pending.length === 0) return text;

    // Split text non-overlapping by earliest match
    type Part = { kind: "text"; value: string } | { kind: "diff"; corr: TranscriptCorrection };
    let parts: Part[] = [{ kind: "text", value: text }];

    for (const corr of pending) {
      const nextParts: Part[] = [];
      let appliedOnce = false;
      for (const p of parts) {
        if (p.kind !== "text" || appliedOnce) {
          nextParts.push(p);
          continue;
        }
        const idx = p.value.indexOf(corr.originalText);
        if (idx === -1) {
          nextParts.push(p);
          continue;
        }
        appliedOnce = true;
        if (idx > 0) nextParts.push({ kind: "text", value: p.value.slice(0, idx) });
        nextParts.push({ kind: "diff", corr });
        const after = p.value.slice(idx + corr.originalText.length);
        if (after) nextParts.push({ kind: "text", value: after });
      }
      parts = nextParts;
    }

    return parts.map((p, i) => {
      if (p.kind === "text") return <React.Fragment key={i}>{p.value}</React.Fragment>;
      const c = p.corr;
      return (
        <span
          key={c.id}
          className="inline-flex flex-wrap items-center gap-1 mx-0.5 align-baseline rounded-[7px] bg-[#F8F7FE] border border-[#7E74EE]/20 px-1.5 py-0.5"
          title={c.reason}
        >
          <span className="bg-[#FDECEE] text-[#C42B3E] line-through px-1 rounded-[4px] text-[13.5px]">
            {c.originalText}
          </span>
          <span className="text-[#7F7C94] text-[11px]">→</span>
          <span className="bg-[#E3F6EE] text-[#107C41] font-semibold px-1 rounded-[4px] text-[13.5px]">
            {c.suggestedText}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onApplyCorrection(note.id, c.id, "accept");
            }}
            className="w-5 h-5 rounded-full bg-[#107C41] hover:bg-[#0C6434] text-white inline-flex items-center justify-center cursor-pointer"
            title="Accept AI correction"
            aria-label="Accept correction"
          >
            <Check className="w-3 h-3" strokeWidth={2.8} />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onApplyCorrection(note.id, c.id, "reject");
            }}
            className="w-5 h-5 rounded-full bg-[#E6E4FA] hover:bg-[#FDECEE] hover:text-[#C42B3E] text-[#55536A] inline-flex items-center justify-center cursor-pointer"
            title="Reject suggestion"
            aria-label="Reject correction"
          >
            <X className="w-3 h-3" strokeWidth={2.5} />
          </button>
        </span>
      );
    });
  };

  const categoryIcon =
    note.outputMode === "email" ? (
      <MailIcon size={26} />
    ) : note.outputMode === "todo_list" ? (
      <NotepadIcon size={26} />
    ) : note.outputMode === "phone_call" ? (
      <PhoneCallIcon size={26} />
    ) : note.outputMode === "podcast_radio" ? (
      <PodcastRadioIcon size={26} />
    ) : note.outputMode === "interview_qa" ? (
      <InterviewQaIcon size={26} />
    ) : note.outputMode === "clean_transcript" ? (
      <TranscriptWaveIcon size={26} />
    ) : (
      <BriefcaseIcon size={26} />
    );

  const modeButtons: { id: OutputMode; label: string; icon: React.ReactNode }[] = [
    { id: "meeting_notes", label: "Meeting", icon: <FileText className="w-3.5 h-3.5" /> },
    { id: "todo_list", label: "To-do", icon: <ListChecks className="w-3.5 h-3.5" /> },
    { id: "email", label: "Email", icon: <Mail className="w-3.5 h-3.5" /> },
    { id: "phone_call", label: "Call", icon: <Phone className="w-3.5 h-3.5" /> },
    { id: "podcast_radio", label: "Podcast", icon: <Radio className="w-3.5 h-3.5" /> },
    { id: "interview_qa", label: "Q&A", icon: <MessageSquare className="w-3.5 h-3.5" /> },
    { id: "clean_transcript", label: "Clean", icon: <AlignLeft className="w-3.5 h-3.5" /> },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2E295E]/25 backdrop-blur-[4px] p-2 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={note.title}
    >
      <div className="soft-card print-only-doc rounded-[24px] w-full max-w-[960px] max-h-[94vh] flex flex-col overflow-hidden bg-white">
        {/* Header bar with editable meeting title */}
        <div className="no-print flex items-start justify-between gap-4 px-6 pt-5 pb-3.5 border-b border-[#7E74EE]/12">
          <div className="flex items-start gap-3.5 min-w-0 flex-1">
            <div className="w-11 h-11 rounded-[14px] bg-[#F3F2FE] flex items-center justify-center shrink-0">
              {categoryIcon}
            </div>
            <div className="min-w-0 flex-1">
              {editingTitle ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSaveTitle();
                  }}
                >
                  <input
                    type="text"
                    autoFocus
                    value={titleDraft}
                    onChange={(e) => setTitleDraft(e.target.value)}
                    onBlur={handleSaveTitle}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        setTitleDraft(note.title);
                        setEditingTitle(false);
                      }
                    }}
                    className="w-full text-[18px] font-bold tracking-[-0.02em] text-[#242424] bg-[#F7F6FE] border border-[#7E74EE]/25 rounded-[9px] px-2.5 py-1 focus:outline-none focus:ring-2 focus:ring-[#7E74EE]/30"
                  />
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setTitleDraft(note.title);
                    setEditingTitle(true);
                  }}
                  className="group flex items-center gap-2 text-left max-w-full cursor-pointer"
                  title="Click to rename"
                >
                  <h2 className="text-[19px] font-bold tracking-[-0.02em] text-[#242424] leading-snug truncate">
                    {note.title}
                  </h2>
                  <Pencil className="w-3.5 h-3.5 text-[#9895AD] opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                </button>
              )}

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#7F7C94] mt-1 tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  {dateFormatted} · {timeLabel} · {formatDurationShort(note.durationSeconds)}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Globe className="w-3.5 h-3.5" />
                  {note.languageLabel}
                </span>
                <span className="inline-flex flex-wrap items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 shrink-0" />
                  {(note.speakers.length > 0 ? note.speakers : ["Unknown 1"]).map((spk) => {
                    const headerKey = `header:${spk}`;
                    const isEditingHeader = editingTarget?.key === headerKey;
                    if (isEditingHeader) {
                      return (
                        <form
                          key={headerKey}
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleSaveSpeaker(spk);
                          }}
                          className="inline-flex items-center gap-1"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={speakerDraft}
                            onChange={(e) => setSpeakerDraft(e.target.value)}
                            onBlur={() => void handleSaveSpeaker(spk)}
                            onKeyDown={(e) => {
                              if (e.key === "Escape") {
                                e.preventDefault();
                                setEditingTarget(null);
                              }
                            }}
                            className="h-6 px-2 rounded-[6px] bg-white border border-[#7E74EE]/45 text-[11.5px] font-semibold text-[#242424] focus:outline-none focus:ring-2 focus:ring-[#7E74EE]/25 w-28"
                            aria-label={`Rename ${spk}`}
                          />
                          <button
                            type="submit"
                            onMouseDown={(e) => e.preventDefault()}
                            className="w-5 h-5 rounded-full bg-[#7E74EE] text-white inline-flex items-center justify-center cursor-pointer"
                            title="Save speaker name"
                            aria-label="Save speaker name"
                          >
                            <Check className="w-3 h-3" strokeWidth={2.8} />
                          </button>
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => setEditingTarget(null)}
                            className="w-5 h-5 rounded-full bg-[#ECEBFE] text-[#55536A] hover:bg-[#FDECEE] hover:text-[#C42B3E] inline-flex items-center justify-center cursor-pointer"
                            title="Cancel"
                            aria-label="Cancel rename"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </form>
                      );
                    }
                    return (
                      <button
                        key={headerKey}
                        type="button"
                        onClick={() => openSpeakerEdit(headerKey, spk)}
                        className="group inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F3F2FE] hover:bg-[#E7E5FD] text-[#4F46BA] text-[11.5px] font-medium transition-colors cursor-pointer"
                        title={`Rename "${spk}" everywhere in this meeting`}
                      >
                        <span>{spk}</span>
                        <Pencil className="w-2.5 h-2.5 opacity-60 group-hover:opacity-100 transition-opacity" />
                      </button>
                    );
                  })}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-[#F0EFFD] hover:bg-[#E4E2FC] text-[#4F46BA] flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            aria-label="Close document"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Dual-track oscilloscope / logic-analyzer segmented audio player */}
        <SegmentedAudioPlayer
          ref={playerRef}
          noteId={note.id}
          token={token}
          hasAudio={note.hasAudio}
          durationSeconds={note.durationSeconds}
          segments={note.segments}
          speakerDeviceId={speakerDeviceId}
          onTimeUpdate={setCurrentTimeSec}
        />

        {/* Toolbar: Document & Transcript tabs + Graph sync + Copy & Print */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 px-6 py-2.5 bg-[#F8F7FE] border-b border-[#7E74EE]/12">
          <div className="flex items-center gap-1 bg-[#ECEBFE] p-1 rounded-[11px]">
            <button
              type="button"
              onClick={() => setTab("formatted")}
              className={`px-3.5 py-1 rounded-[8px] text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                tab === "formatted"
                  ? "bg-white text-[#4F46BA] shadow-[0_1px_4px_rgba(79,70,186,0.12)]"
                  : "text-[#616161] hover:text-[#4F46BA]"
              }`}
            >
              Document
            </button>
            <button
              type="button"
              onClick={() => setTab("transcript")}
              className={`px-3.5 py-1 rounded-[8px] text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                tab === "transcript"
                  ? "bg-white text-[#4F46BA] shadow-[0_1px_4px_rgba(79,70,186,0.12)]"
                  : "text-[#616161] hover:text-[#4F46BA]"
              }`}
            >
              Transcript ({note.segments.length})
              {pendingCorrections.length > 0 && (
                <span className="bg-[#7E74EE] text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full tabular-nums">
                  {pendingCorrections.length}
                </span>
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={isIndexingGraph}
              onClick={() => onIndexGraph(note.id)}
              className={`h-8 px-3 rounded-[9px] border text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 ${
                note.graphIndexedAt
                  ? "bg-[#E3F6EE] border-[#107C41]/25 text-[#107C41]"
                  : "fluent-btn-secondary"
              }`}
              title="Link this meeting's topics and people with your other meetings"
            >
              {isIndexingGraph ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Network className="w-3.5 h-3.5" />
              )}
              {note.graphIndexedAt ? "Linked" : "Link meeting"}
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="h-8 px-3 rounded-[9px] fluent-btn-secondary text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#107C41]" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? "Copied" : "Copy"}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="h-8 px-3 rounded-[9px] fluent-btn-secondary text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={() => {
                onDelete(note.id);
                onClose();
              }}
              className="h-8 w-8 rounded-[9px] bg-white border border-[#7E74EE]/18 hover:bg-[#FDECEE] hover:text-[#C42B3E] hover:border-[#C42B3E]/25 text-[#7F7C94] inline-flex items-center justify-center transition-colors cursor-pointer"
              title="Delete note"
              aria-label="Delete note"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 md:px-8">
          {tab === "formatted" ? (
            <article className="space-y-6 text-[#25272D]">
              <div className="hidden print:block pb-4 border-b border-black/15">
                <p className="text-xs text-neutral-500">Notulenin · {note.category}</p>
                <h1 className="text-2xl font-bold text-neutral-900 mt-1">{note.title}</h1>
                <p className="text-xs text-neutral-500 mt-1">
                  {dateFormatted} · {timeLabel} · {formatDurationShort(note.durationSeconds)} ·{" "}
                  {note.speakers.join(", ")}
                </p>
              </div>

              {note.outputMode === "email" && doc.emailBody ? (
                <div className="rounded-[18px] bg-[#F7F6FE] p-5 border border-[#7E74EE]/14 space-y-3">
                  <div className="text-[12.5px] text-[#616161]">
                    Subject:{" "}
                    <span className="font-semibold text-[#242424]">
                      {doc.emailSubject || note.title}
                    </span>
                  </div>
                  <div className="h-px bg-[#7E74EE]/12" />
                  <div className="text-[14.5px] leading-[1.7] whitespace-pre-wrap text-[#32313F]">
                    {doc.emailBody}
                  </div>
                </div>
              ) : note.outputMode === "clean_transcript" ? (
                <div className="rounded-[18px] bg-[#F7F6FE] p-5 border border-[#7E74EE]/14">
                  <h3 className="text-[13px] font-semibold text-[#242424] mb-2.5">
                    Cleaned Transcript
                  </h3>
                  <p className="text-[15px] leading-[1.75] whitespace-pre-wrap text-[#32313F]">
                    {doc.cleanedTranscript}
                  </p>
                </div>
              ) : (
                <>
                  {doc.executiveSummary && (
                    <section>
                      <h3 className="text-[13px] font-semibold text-[#242424] mb-2">
                        {note.outputMode === "podcast_radio"
                          ? "Episode summary"
                          : note.outputMode === "phone_call"
                            ? "Call summary"
                            : "Executive summary"}
                      </h3>
                      <p className="text-[14.5px] leading-[1.68] text-[#424242] bg-[#F7F6FE] border border-[#7E74EE]/10 rounded-[16px] px-4 py-3.5">
                        {doc.executiveSummary}
                      </p>
                    </section>
                  )}

                  {doc.qaPairs && doc.qaPairs.length > 0 && (
                    <section>
                      <h3 className="text-[13px] font-semibold text-[#242424] mb-2">
                        Questions & answers
                      </h3>
                      <div className="space-y-2.5">
                        {doc.qaPairs.map((qa, i) => (
                          <div key={i} className="rounded-[14px] bg-[#F8F7FE] border border-[#7E74EE]/12 px-4 py-3 space-y-1.5">
                            <div className="text-[13.5px] font-semibold text-[#242424]">Q: {qa.question}</div>
                            <p className="text-[13.5px] leading-[1.6] text-[#55536A]">A: {qa.answer}</p>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {doc.keyDecisions && doc.keyDecisions.length > 0 && (
                    <section>
                      <h3 className="text-[13px] font-semibold text-[#242424] mb-2">
                        {note.outputMode === "podcast_radio"
                          ? "Key takeaways"
                          : note.outputMode === "phone_call"
                            ? "Agreements"
                            : "Key decisions"}
                      </h3>
                      <ul className="space-y-2">
                        {doc.keyDecisions.map((d, i) => (
                          <li
                            key={i}
                            className="flex items-start gap-2.5 text-[14px] leading-[1.55] bg-[#F4F3FC] rounded-[12px] px-3.5 py-2.5"
                          >
                            <span className="mt-[2px] w-4 h-4 rounded-full bg-[#7E74EE] text-white flex items-center justify-center shrink-0">
                              <Check className="w-2.5 h-2.5" strokeWidth={3} />
                            </span>
                            <span>{d}</span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {doc.keyQuotes && doc.keyQuotes.length > 0 && (
                    <section>
                      <h3 className="text-[13px] font-semibold text-[#242424] mb-2">Notable quotes</h3>
                      <div className="space-y-2">
                        {doc.keyQuotes.map((q, i) => (
                          <blockquote
                            key={i}
                            className="rounded-[14px] bg-[#F8F4FD] border-l-[3px] border-[#9E95F5] px-4 py-3 text-[14px] italic text-[#424242] leading-relaxed"
                          >
                            “{q}”
                          </blockquote>
                        ))}
                      </div>
                    </section>
                  )}

                  {doc.actionItems && doc.actionItems.length > 0 && (
                    <section>
                      <h3 className="text-[13px] font-semibold text-[#242424] mb-2">
                        {note.outputMode === "phone_call" ? "Follow-ups & callbacks" : "Action items"}
                      </h3>
                      <div className="rounded-[16px] border border-[#7E74EE]/14 overflow-x-auto">
                        <table className="w-full text-left border-collapse text-[13.5px]">
                          <thead>
                            <tr className="bg-[#F6F5FD] text-[#7F7C94] text-[11.5px] font-medium border-b border-[#7E74EE]/12">
                              <th className="py-2.5 px-3.5 w-10">Done</th>
                              <th className="py-2.5 px-2">Task</th>
                              <th className="py-2.5 px-3">Owner</th>
                              <th className="py-2.5 px-3">Deadline</th>
                              <th className="py-2.5 px-3 text-right">Priority</th>
                            </tr>
                          </thead>
                          <tbody>
                            {doc.actionItems.map((item, idx) => (
                              <tr key={idx} className="border-b last:border-b-0 border-[#7E74EE]/10 hover:bg-[#FAF9FF]">
                                <td className="py-2.5 px-3.5">
                                  <button
                                    type="button"
                                    onClick={() => onToggleActionDone(note.id, idx)}
                                    className={`w-5 h-5 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                                      item.done
                                        ? "bg-[#7E74EE] text-white"
                                        : "border-[1.5px] border-[#C9C5EF] bg-white hover:border-[#7E74EE]"
                                    }`}
                                    aria-label="Toggle action item"
                                  >
                                    {item.done && <Check className="w-3 h-3" strokeWidth={3} />}
                                  </button>
                                </td>
                                <td className={`py-2.5 px-2 font-medium ${item.done ? "line-through text-[#9895AD]" : "text-[#242424]"}`}>
                                  {item.task}
                                </td>
                                <td className="py-2.5 px-3 whitespace-nowrap">
                                  <span className="bg-[#DFECFF] text-[#2F5ECA] text-[11px] font-semibold px-2.5 py-0.5 rounded-full">
                                    {item.owner}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-[#616161] tabular-nums whitespace-nowrap">
                                  {item.dueDate}
                                </td>
                                <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                  <span
                                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                                      item.priority === "High"
                                        ? "bg-[#FDECEE] text-[#C42B3E]"
                                        : item.priority === "Medium"
                                          ? "bg-[#FFF3D6] text-[#8A5A00]"
                                          : "bg-[#E4E2FC] text-[#4F46BA]"
                                    }`}
                                  >
                                    {item.priority}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  )}

                  {doc.agendaTopics && doc.agendaTopics.length > 0 && (
                    <section>
                      <h3 className="text-[13px] font-semibold text-[#242424] mb-2">
                        {note.outputMode === "podcast_radio" ? "Chapters" : "Discussion points"}
                      </h3>
                      <div className="space-y-2.5">
                        {doc.agendaTopics.map((topic, i) => (
                          <div key={i} className="rounded-[14px] bg-[#F8F7FE] border border-[#7E74EE]/12 px-4 py-3">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[13.5px] font-semibold text-[#242424]">
                                {i + 1}. {topic.topic}
                              </span>
                              {topic.timestampLabel && (
                                <span className="text-[11px] font-medium tabular-nums bg-[#E4E2FC] text-[#4F46BA] px-2 py-0.5 rounded-full shrink-0">
                                  {topic.timestampLabel}
                                </span>
                              )}
                            </div>
                            <p className="text-[13.5px] leading-[1.6] text-[#55536A] mt-1">{topic.summary}</p>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {(doc.openQuestions?.length > 0 || doc.nextSteps?.length > 0) && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {doc.openQuestions?.length > 0 && (
                        <section className="rounded-[16px] bg-[#F8F4FD] border border-[#7E74EE]/10 p-4">
                          <h3 className="text-[12.5px] font-semibold text-[#242424] mb-2">Open questions</h3>
                          <ul className="space-y-1.5 text-[13px] text-[#55536A] list-disc pl-4">
                            {doc.openQuestions.map((q, i) => (
                              <li key={i}>{q}</li>
                            ))}
                          </ul>
                        </section>
                      )}
                      {doc.nextSteps?.length > 0 && (
                        <section className="rounded-[16px] bg-[#F3F2FE] border border-[#7E74EE]/10 p-4">
                          <h3 className="text-[12.5px] font-semibold text-[#242424] mb-2">Next steps</h3>
                          <ul className="space-y-1.5 text-[13px] text-[#55536A] list-disc pl-4">
                            {doc.nextSteps.map((s, i) => (
                              <li key={i}>{s}</li>
                            ))}
                          </ul>
                        </section>
                      )}
                    </div>
                  )}
                </>
              )}
            </article>
          ) : (
            /* Timestamped Transcript Tab + AI Correction Diff Review */
            <div className="space-y-3">
              {/* AI Transcription Correction Diff Toolbar */}
              <div className="no-print fluent-tint-banner rounded-[15px] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-[13px] font-semibold text-[#3B33A0]">
                    <Sparkles className="w-4 h-4 text-[#4F46BA] shrink-0" />
                    AI transcription correction
                    {pendingCorrections.length > 0 && (
                      <span className="bg-[#7E74EE] text-white text-[10.5px] font-bold px-2 py-0.5 rounded-full tabular-nums">
                        {pendingCorrections.length} pending
                      </span>
                    )}
                  </div>
                  <p className="text-[11.5px] text-[#55536A] mt-0.5">
                    {pendingCorrections.length > 0
                      ? "Review highlighted word diffs below — accept or reject each suggestion like a code editor."
                      : "Scan for typos, misheard words, and contact spelling mismatches with visual diff approval."}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {pendingCorrections.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => onBulkCorrections(note.id, "accept_all")}
                        className="h-8 px-3 rounded-full bg-[#107C41] hover:bg-[#0C6434] text-white text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        Accept all
                      </button>
                      <button
                        type="button"
                        onClick={() => onBulkCorrections(note.id, "reject_all")}
                        className="h-8 px-3 rounded-full bg-white border border-[#7E74EE]/20 hover:bg-[#FDECEE] hover:text-[#C42B3E] text-[#55536A] text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reject all
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    disabled={isCheckingCorrections || note.segments.length === 0}
                    onClick={() => onSuggestCorrections(note.id)}
                    className="h-8 px-3.5 rounded-full fluent-btn-primary text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isCheckingCorrections ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    {isCheckingCorrections ? "Scanning..." : "Check typos with AI"}
                  </button>
                </div>
              </div>

              {note.segments.length === 0 ? (
                <p className="text-[14.5px] leading-[1.65] text-[#32313F] whitespace-pre-wrap">
                  {note.rawTranscript}
                </p>
              ) : (
                note.segments.map((seg) => {
                  const isActive = seg.id === activeSegId;
                  const isEditingThisSpeaker = editingTarget?.key === seg.id;
                  const segDiffs = corrections.filter((c) => c.segmentId === seg.id);
                  const segPending = segDiffs.filter((c) => c.status === "pending");

                  return (
                    <div
                      key={seg.id}
                      ref={isActive ? activeSegRef : null}
                      className={`rounded-[15px] px-4 py-3 transition-colors border ${
                        segPending.length > 0
                          ? "bg-[#FAF9FF] border-[#7E74EE]/35"
                          : isActive
                            ? "bg-[#F3F2FE] border-[#7E74EE]/35"
                            : "bg-[#F9F8FE] border-[#7E74EE]/10 hover:bg-[#F2F0FD]"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                        <div className="flex items-center gap-2">
                          {isEditingThisSpeaker ? (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                void handleSaveSpeaker(seg.speaker);
                              }}
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1.5"
                            >
                              <input
                                type="text"
                                autoFocus
                                value={speakerDraft}
                                onChange={(e) => setSpeakerDraft(e.target.value)}
                                onBlur={() => void handleSaveSpeaker(seg.speaker)}
                                onKeyDown={(e) => {
                                  if (e.key === "Escape") {
                                    e.preventDefault();
                                    setEditingTarget(null);
                                  }
                                }}
                                className="h-7 px-2.5 rounded-[7px] bg-white border border-[#7E74EE]/45 text-[12px] font-semibold text-[#242424] focus:outline-none focus:ring-2 focus:ring-[#7E74EE]/25 w-36"
                                aria-label={`Rename ${seg.speaker}`}
                              />
                              <button
                                type="submit"
                                onMouseDown={(e) => e.preventDefault()}
                                className="w-6 h-6 rounded-full bg-[#7E74EE] hover:bg-[#6A60E5] text-white inline-flex items-center justify-center cursor-pointer"
                                title="Save for all occurrences"
                                aria-label="Save speaker name"
                              >
                                <Check className="w-3 h-3" strokeWidth={2.8} />
                              </button>
                              <button
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => setEditingTarget(null)}
                                className="w-6 h-6 rounded-full bg-[#ECEBFE] hover:bg-[#FDECEE] hover:text-[#C42B3E] text-[#55536A] inline-flex items-center justify-center cursor-pointer"
                                title="Cancel"
                                aria-label="Cancel rename"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </form>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openSpeakerEdit(seg.id, seg.speaker);
                              }}
                              className="group inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#242424] hover:text-[#4F46BA] px-1.5 py-0.5 -ml-1.5 rounded-[6px] hover:bg-[#ECEBFE]/70 transition-colors cursor-pointer"
                              title={`Rename "${seg.speaker}" everywhere in this meeting`}
                            >
                              {seg.speaker}
                              <Pencil className="w-3 h-3 text-[#7E74EE] opacity-60 group-hover:opacity-100 transition-opacity" />
                            </button>
                          )}

                          {segPending.length > 0 && (
                            <span className="text-[10.5px] font-medium text-[#4F46BA] bg-[#E4E2FC] px-2 py-0.5 rounded-full">
                              {segPending.length} edit{segPending.length === 1 ? "" : "s"}
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          disabled={!note.hasAudio}
                          onClick={() => playerRef.current?.seekTo(seg.startSec, true)}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium tabular-nums transition-colors ${
                            note.hasAudio
                              ? "bg-white border border-[#7E74EE]/20 text-[#4F46BA] hover:bg-[#7E74EE] hover:text-white cursor-pointer"
                              : "bg-[#EFEFFD] text-[#7F7C94]"
                          }`}
                        >
                          {note.hasAudio && <Play className="w-2.5 h-2.5" />}
                          {formatTimer(seg.startSec)} – {formatTimer(seg.endSec)}
                        </button>
                      </div>

                      <p className="text-[14.5px] leading-[1.7] text-[#32313F]">
                        {renderSegmentWithDiffs(seg.text, segDiffs)}
                      </p>

                      {segPending.length > 0 && (
                        <div className="mt-2 pt-2 border-t border-[#7E74EE]/12 space-y-1">
                          {segPending.map((c) => (
                            <div
                              key={`note-${c.id}`}
                              className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#7F7C94]"
                            >
                              <span>
                                Reason: <span className="text-[#424242]">{c.reason}</span>
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}

              <div className="pt-3 border-t border-[#7E74EE]/12 text-[12px] text-[#7F7C94] tabular-nums flex flex-wrap items-center justify-between gap-2">
                <span>
                  {note.wordCount} words · {note.fillerWordsRemoved} filler words removed · Source:{" "}
                  {note.source === "tinyasr_file"
                    ? "Uploaded audio file"
                    : "Microphone recording"}
                </span>
                {note.workspaceFolder && (
                  <span className="text-[11.5px] text-[#7F7C94]">
                    Folder: <span className="font-medium text-[#4F46BA]">{note.workspaceFolder}</span>
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer: regenerate in any of the 7 formats */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2 px-6 py-3 bg-[#F8F7FE] border-t border-[#7E74EE]/12">
          <span className="text-[12px] text-[#7F7C94] inline-flex items-center gap-1.5">
            <RefreshCw className={`w-3.5 h-3.5 ${isResummarizing ? "animate-spin" : ""}`} />
            {isResummarizing ? "Re-formatting document..." : "Re-format:"}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {modeButtons.map((btn) => (
              <button
                key={btn.id}
                type="button"
                disabled={isResummarizing}
                onClick={() => onResummarize(note, btn.id)}
                className={`h-7 px-2.5 rounded-full text-[11.5px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50 ${
                  note.outputMode === btn.id
                    ? "bg-[#7E74EE] text-white"
                    : "bg-white border border-[#7E74EE]/18 text-[#55536A] hover:bg-[#F0EFFD] hover:text-[#4F46BA]"
                }`}
              >
                {btn.icon}
                {btn.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
