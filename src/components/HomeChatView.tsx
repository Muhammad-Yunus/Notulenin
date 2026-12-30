import React, { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowUp,
  AtSign,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  History,
  Loader2,
  MessageSquare,
  Mic,
  Network,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type {
  ChatMessageItem,
  ChatProgressStep,
  ChatSessionItem,
  NoteRecord,
} from "../types";
import { formatDurationShort } from "../data/tinyasrModels";
import { FolderGlyph } from "./AppIcons";

interface HomeChatViewProps {
  userName: string;
  notes: NoteRecord[];
  sessions: ChatSessionItem[];
  activeSessionId: string | null;
  messages: ChatMessageItem[];
  messagesLoading: boolean;
  isSending: boolean;
  thinkingSteps: ChatProgressStep[];
  onSelectSession: (sessionId: string) => void;
  onNewSession: () => void;
  onRenameSession: (sessionId: string, title: string) => Promise<void>;
  onDeleteSession: (sessionId: string) => Promise<void>;
  onSendMessage: (query: string, taggedNoteIds: string[]) => Promise<void>;
  onRetryMessage: (errorMsgId: string) => void;
  onClearChat: () => Promise<void>;
  onOpenNoteById: (noteId: string) => void;
  onStartRecording: () => void;
  onOpenGraph: () => void;
  initialPrompt?: string;
  initialTaggedIds?: string[];
  onConsumeInitial?: () => void;
}

function formatSessionTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

export const HomeChatView: React.FC<HomeChatViewProps> = ({
  userName,
  notes,
  sessions,
  activeSessionId,
  messages,
  messagesLoading,
  isSending,
  thinkingSteps,
  onSelectSession,
  onNewSession,
  onRenameSession,
  onDeleteSession,
  onSendMessage,
  onRetryMessage,
  onClearChat,
  onOpenNoteById,
  onStartRecording,
  onOpenGraph,
  initialPrompt,
  initialTaggedIds,
  onConsumeInitial,
}) => {
  const [input, setInput] = useState("");
  const [taggedIds, setTaggedIds] = useState<string[]>([]);
  const [tagMenuOpen, setTagMenuOpen] = useState(false);
  const [tagFilter, setTagFilter] = useState("");
  const [expandedCtxId, setExpandedCtxId] = useState<string | null>(null);
  const [mobileSessionsOpen, setMobileSessionsOpen] = useState(false);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (messages.length > 0 || isSending) {
      threadEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [messages.length, isSending, thinkingSteps.length]);

  React.useEffect(() => {
    if (initialPrompt || (initialTaggedIds && initialTaggedIds.length > 0)) {
      if (initialPrompt) setInput(initialPrompt);
      if (initialTaggedIds) setTaggedIds(initialTaggedIds);
      onConsumeInitial?.();
      window.setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [initialPrompt, initialTaggedIds, onConsumeInitial]);

  const noteById = useMemo(() => new Map(notes.map((n) => [n.id, n])), [notes]);
  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) || null,
    [sessions, activeSessionId],
  );

  const filteredTagNotes = useMemo(() => {
    const q = tagFilter.trim().toLowerCase();
    return notes.filter(
      (n) =>
        !taggedIds.includes(n.id) &&
        (!q || n.title.toLowerCase().includes(q) || n.category.toLowerCase().includes(q)),
    );
  }, [notes, tagFilter, taggedIds]);

  const toggleTag = (noteId: string) => {
    setTaggedIds((prev) =>
      prev.includes(noteId) ? prev.filter((id) => id !== noteId) : [...prev, noteId],
    );
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = input.trim();
    if (!q || isSending) return;
    setInput("");
    setTagMenuOpen(false);
    const currentTags = [...taggedIds];
    await onSendMessage(q, currentTags);
  };

  const handleInputChange = (val: string) => {
    setInput(val);
    if (val.endsWith("@") && notes.length > 0) {
      setTagMenuOpen(true);
    }
  };

  const commitRename = async (sessionId: string) => {
    const clean = editingTitle.trim();
    setEditingSessionId(null);
    if (!clean) return;
    await onRenameSession(sessionId, clean);
  };

  const quickPrompts =
    notes.length > 0
      ? [
          "Apa keputusan utama dari semua rapat terakhir?",
          "Siapa saja yang punya action item dan kapan tenggatnya?",
          "Topik apa yang saling berkaitan antar rapat?",
        ]
      : [];

  const renderSessionList = (onPick?: () => void) => (
    <div className="flex flex-col h-full gap-3">
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <MessageSquare className="w-4 h-4 text-[#4F46BA] shrink-0" />
          <span className="text-[13px] font-semibold text-[#242424] truncate">
            Chats
          </span>
          {sessions.length > 0 && (
            <span className="text-[11px] text-[#7F7C94] tabular-nums">
              {sessions.length}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            onNewSession();
            onPick?.();
            window.setTimeout(() => inputRef.current?.focus(), 60);
          }}
          className="h-7 px-2.5 rounded-full fluent-btn-primary text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
          title="Start a new chat session"
        >
          <Plus className="w-3.5 h-3.5" />
          New
        </button>
      </div>

      <div className="flex-1 overflow-y-auto space-y-1 pr-0.5 max-h-[54vh] lg:max-h-[calc(100vh-220px)]">
        {/* Draft / New Chat indicator when starting fresh */}
        {activeSessionId === null && messages.length === 0 && (
          <div className="px-2.5 py-2 rounded-[12px] bg-[#E8E6FD]/90 border border-[#7E74EE]/22 text-[12px] font-semibold text-[#3F36A3] flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">New conversation</span>
          </div>
        )}

        {sessions.length === 0 ? (
          <p className="text-[11.5px] text-[#7F7C94] px-2 py-3 leading-relaxed">
            No saved chats yet. Ask a question to start your first session.
          </p>
        ) : (
          sessions.map((s) => {
            const isActive = s.id === activeSessionId;
            const isEditing = editingSessionId === s.id;
            return (
              <div
                key={s.id}
                onClick={() => {
                  if (isEditing) return;
                  onSelectSession(s.id);
                  onPick?.();
                }}
                className={`group rounded-[12px] px-2.5 py-2 transition-colors cursor-pointer border ${
                  isActive
                    ? "bg-[#E8E6FD] border-[#7E74EE]/22 text-[#3F36A3]"
                    : "bg-transparent border-transparent hover:bg-[#F3F2FE] text-[#32313F]"
                }`}
              >
                {isEditing ? (
                  <div
                    className="flex items-center gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="text"
                      autoFocus
                      value={editingTitle}
                      onChange={(e) => setEditingTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") commitRename(s.id);
                        if (e.key === "Escape") setEditingSessionId(null);
                      }}
                      className="flex-1 min-w-0 h-7 px-2 rounded-[8px] bg-white border border-[#7E74EE]/35 text-[12px] text-[#242424] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => commitRename(s.id)}
                      className="w-6 h-6 rounded-[7px] bg-[#7E74EE] text-white flex items-center justify-center cursor-pointer shrink-0"
                      aria-label="Save title"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-1.5">
                    <div className="min-w-0 flex-1">
                      <div className="text-[12.5px] font-semibold truncate leading-snug">
                        {s.title}
                      </div>
                      <div className="flex items-center gap-1.5 text-[10.5px] text-[#7F7C94] mt-0.5 tabular-nums">
                        <span>{formatSessionTime(s.updatedAt)}</span>
                        <span>·</span>
                        <span>{s.messageCount} msg</span>
                      </div>
                    </div>
                    <div
                      className={`flex items-center gap-0.5 shrink-0 transition-opacity ${
                        isActive ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                      }`}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSessionId(s.id);
                          setEditingTitle(s.title);
                        }}
                        className="w-6 h-6 rounded-[7px] hover:bg-white/80 text-[#616161] hover:text-[#4F46BA] flex items-center justify-center cursor-pointer"
                        title="Rename chat"
                        aria-label="Rename chat"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSession(s.id)}
                        className="w-6 h-6 rounded-[7px] hover:bg-[#FDECEE] text-[#616161] hover:text-[#C42B3E] flex items-center justify-center cursor-pointer"
                        title="Delete chat"
                        aria-label="Delete chat"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <div className="flex gap-4 w-full max-w-[1160px] mx-auto pb-8 items-start">
      {/* Desktop Chat Sessions Rail */}
      <aside className="hidden lg:flex flex-col w-60 shrink-0 soft-card rounded-[22px] p-3.5 sticky top-4 border border-[#7E74EE]/15">
        {renderSessionList()}
      </aside>

      {/* Mobile Sessions Drawer */}
      {mobileSessionsOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-[#242424]/25 backdrop-blur-[2px] flex justify-start"
          onClick={() => setMobileSessionsOpen(false)}
        >
          <div
            className="w-72 max-w-[85vw] h-full bg-[#F8F7FE] border-r border-[#7E74EE]/18 p-4 shadow-xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-end mb-2">
              <button
                type="button"
                onClick={() => setMobileSessionsOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-[#E8E6FD] flex items-center justify-center cursor-pointer"
                aria-label="Close sessions list"
              >
                <X className="w-4 h-4 text-[#424242]" />
              </button>
            </div>
            {renderSessionList(() => setMobileSessionsOpen(false))}
          </div>
        </div>
      )}

      {/* Main Chat Column */}
      <div className="flex-1 min-w-0 flex flex-col gap-5">
        {/* Top bar (always shows quick session switch on mobile, and active title/actions when chatting) */}
        {messages.length === 0 && !isSending && !messagesLoading ? (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between lg:hidden px-1">
              <button
                type="button"
                onClick={() => setMobileSessionsOpen(true)}
                className="h-8 px-3 rounded-full fluent-btn-secondary text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <History className="w-3.5 h-3.5 text-[#4F46BA]" />
                Chats ({sessions.length})
              </button>
              <button
                type="button"
                onClick={onNewSession}
                className="h-8 px-3 rounded-full fluent-btn-primary text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                New chat
              </button>
            </div>

            <div className="pt-3 sm:pt-6 text-center space-y-2 px-2">
              <div className="inline-flex items-center gap-1.5 bg-[#E8E6FD]/90 border border-[#7E74EE]/20 text-[#4F46BA] text-[11.5px] font-semibold px-3 py-1 rounded-full shadow-xs">
                <Sparkles className="w-3.5 h-3.5" />
                Meeting Assistant
              </div>
              <h1 className="text-[28px] sm:text-[34px] font-bold tracking-[-0.03em] text-[#242424] leading-tight">
                Hi, {userName.split(" ")[0]}
              </h1>
              <p className="text-[14px] text-[#616161] max-w-[540px] mx-auto leading-relaxed">
                Ask anything across all your recorded meetings, phone calls, and podcasts — or tag specific meetings with <span className="font-semibold text-[#4F46BA]">@</span> to focus the analysis.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setMobileSessionsOpen(true)}
                className="lg:hidden h-8 px-2.5 rounded-full fluent-btn-secondary text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
                title="View chat sessions"
              >
                <History className="w-3.5 h-3.5 text-[#4F46BA]" />
                Chats
              </button>
              <Sparkles className="w-4 h-4 text-[#7E74EE] shrink-0 hidden sm:block" />
              <h1 className="text-[16.5px] font-bold tracking-[-0.02em] text-[#242424] truncate">
                {activeSession ? activeSession.title : "New conversation"}
              </h1>
              <span className="text-[11.5px] text-[#7F7C94] shrink-0 hidden sm:inline">
                Across {notes.length} meeting{notes.length === 1 ? "" : "s"}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onNewSession();
                  window.setTimeout(() => inputRef.current?.focus(), 60);
                }}
                className="h-8 px-3 rounded-full fluent-btn-secondary text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#4F46BA]" />
                New chat
              </button>
              <button
                type="button"
                onClick={onOpenGraph}
                className="h-8 px-3 rounded-full fluent-btn-secondary text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer hidden sm:inline-flex"
              >
                <Network className="w-3.5 h-3.5 text-[#4F46BA]" />
                Connections
              </button>
              {activeSessionId && (
                <button
                  type="button"
                  onClick={onClearChat}
                  className="h-8 px-3 rounded-full bg-white/85 border border-[#7E74EE]/18 hover:bg-[#FDECEE] hover:text-[#C42B3E] hover:border-[#C42B3E]/25 text-[12px] font-medium text-[#616161] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear
                </button>
              )}
            </div>
          </div>
        )}

        {/* Loading skeleton when switching sessions */}
        {messagesLoading ? (
          <div className="soft-card rounded-[20px] p-8 flex items-center justify-center gap-2 text-[13px] text-[#7F7C94]">
            <Loader2 className="w-4 h-4 animate-spin text-[#7E74EE]" />
            Loading conversation...
          </div>
        ) : (
          /* Conversation Messages Thread */
          (messages.length > 0 || isSending) && (
            <div className="flex flex-col gap-4">
              {messages.map((msg) => {
                const isUser = msg.role === "user";
                const isError = Boolean(msg.isError);
                const ctx = msg.graphContext || {};
                const hasGraphCtx =
                  !isUser &&
                  !isError &&
                  ((ctx.seedEntities && ctx.seedEntities.length > 0) ||
                    (ctx.connectedRelations && ctx.connectedRelations.length > 0) ||
                    (ctx.bridgedNotes && ctx.bridgedNotes.length > 0));
                const ctxExpanded = expandedCtxId === msg.id;

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col gap-2 ${isUser ? "items-end" : "items-start"}`}
                  >
                    {isUser ? (
                      <div className="max-w-[85%] rounded-[20px] rounded-br-[6px] bg-gradient-to-br from-[#867DF0] to-[#685CE5] text-white px-4 py-3 text-[14px] leading-relaxed shadow-[0_6px_18px_rgba(104,92,229,0.22)] space-y-1.5">
                        {msg.taggedNoteIds && msg.taggedNoteIds.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {msg.taggedNoteIds.map((id) => {
                              const n = noteById.get(id);
                              return (
                                <span
                                  key={id}
                                  className="bg-white/20 text-white text-[10.5px] font-medium px-2 py-0.5 rounded-full"
                                >
                                  @{n ? n.title.slice(0, 26) : "Meeting"}
                                </span>
                              );
                            })}
                          </div>
                        )}
                        <p className="whitespace-pre-wrap">{msg.content}</p>
                      </div>
                    ) : isError ? (
                      <div
                        role="alert"
                        className="w-full rounded-[18px] bg-[#FEF2F2] border border-[#DC2626]/30 px-4 py-3.5 text-[#991B1B] shadow-[0_4px_14px_rgba(220,38,38,0.08)]"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <div className="w-7 h-7 rounded-full bg-[#FEE2E2] text-[#DC2626] flex items-center justify-center shrink-0 mt-0.5">
                              <AlertCircle className="w-4 h-4" />
                            </div>
                            <div className="min-w-0 space-y-0.5">
                              <div className="text-[12.5px] font-semibold text-[#991B1B]">
                                Request failed
                              </div>
                              <p className="text-[13.5px] leading-relaxed text-[#7F1D1D] whitespace-pre-wrap break-words">
                                {msg.content}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={isSending}
                            onClick={() => onRetryMessage(msg.id)}
                            className="h-8 px-3 rounded-full bg-white hover:bg-[#FEE2E2] border border-[#DC2626]/25 text-[12px] font-medium text-[#B91C1C] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 transition-colors"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Retry
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="w-full soft-card rounded-[20px] px-5 py-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <div className="w-6 h-6 rounded-full bg-[#E4E2FC] text-[#4F46BA] flex items-center justify-center shrink-0">
                              <Sparkles className="w-3.5 h-3.5" />
                            </div>
                            <span className="text-[12.5px] font-semibold text-[#242424]">
                              Notulenin Assistant
                            </span>
                            <span className="text-[10.5px] text-[#4F46BA] bg-[#F0EFFD] px-2 py-0.5 rounded-full">
                              {ctx.mode === "tagged" ? "Tagged focus" : "Cross-meeting"}
                            </span>
                          </div>

                          {hasGraphCtx && (
                            <button
                              type="button"
                              onClick={() => setExpandedCtxId(ctxExpanded ? null : msg.id)}
                              className="text-[11px] font-medium text-[#4F46BA] hover:underline inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Network className="w-3 h-3" />
                              Related topics
                              {ctxExpanded ? (
                                <ChevronUp className="w-3 h-3" />
                              ) : (
                                <ChevronDown className="w-3 h-3" />
                              )}
                            </button>
                          )}
                        </div>

                        {hasGraphCtx && ctxExpanded && (
                          <div className="rounded-[12px] bg-[#F3F2FE] border border-[#7E74EE]/20 p-3 space-y-2 text-[11.5px] text-[#424242]">
                            {ctx.seedEntities && ctx.seedEntities.length > 0 && (
                              <div>
                                <span className="font-semibold text-[#242424]">Key topics: </span>
                                {ctx.seedEntities.join(", ")}
                              </div>
                            )}
                            {ctx.communities && ctx.communities.length > 0 && (
                              <div>
                                <span className="font-semibold text-[#242424]">Clusters: </span>
                                {ctx.communities.join(" · ")}
                              </div>
                            )}
                            {ctx.connectedRelations && ctx.connectedRelations.length > 0 && (
                              <div className="space-y-0.5">
                                <span className="font-semibold text-[#242424]">
                                  Connections found:
                                </span>
                                <ul className="list-disc pl-4 text-[#55536A]">
                                  {ctx.connectedRelations.map((r, i) => (
                                    <li key={i}>{r}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>
                        )}

                        <div className="text-[14.5px] leading-[1.7] text-[#32313F] whitespace-pre-wrap">
                          {msg.content}
                        </div>

                        {msg.citations && msg.citations.length > 0 && (
                          <div className="pt-2.5 border-t border-[#7E74EE]/12 space-y-2">
                            <div className="text-[11px] font-medium text-[#7F7C94]">
                              Sources referenced
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {msg.citations.map((cit, i) => (
                                <button
                                  key={`${cit.noteId}-${i}`}
                                  type="button"
                                  onClick={() => onOpenNoteById(cit.noteId)}
                                  className="rounded-[12px] bg-[#F6F5FD] hover:bg-[#ECEAFE] border border-[#7E74EE]/12 px-3 py-2 text-left transition-colors cursor-pointer"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[12.5px] font-semibold text-[#242424] truncate inline-flex items-center gap-1.5">
                                      <FileText className="w-3 h-3 text-[#4F46BA] shrink-0" />
                                      {cit.title}
                                    </span>
                                    {cit.timestampLabel && (
                                      <span className="text-[10px] text-[#7F7C94] tabular-nums shrink-0">
                                        {cit.timestampLabel}
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11px] text-[#616161] line-clamp-2 mt-0.5">
                                    {cit.excerpt}
                                  </p>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {isSending && (
                <div className="w-full soft-card rounded-[20px] px-5 py-4 space-y-3 border border-[#7E74EE]/18">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-full bg-[#E4E2FC] text-[#4F46BA] flex items-center justify-center shrink-0">
                      <Sparkles className="w-3.5 h-3.5 animate-pulse" />
                    </div>
                    <span className="text-[12.5px] font-semibold text-[#242424]">
                      Notulenin Assistant
                    </span>
                    <span className="text-[11px] text-[#7F7C94]">Thinking...</span>
                  </div>

                  <div className="space-y-1.5 pl-1">
                    {thinkingSteps.map((step) => (
                      <div
                        key={step.id}
                        className={`flex items-center gap-2 text-[12.5px] transition-opacity ${
                          step.status === "done"
                            ? "text-[#55536A]"
                            : "text-[#4F46BA] font-medium"
                        }`}
                      >
                        {step.status === "done" ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#107C41] shrink-0" />
                        ) : (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#7E74EE] shrink-0" />
                        )}
                        <span>{step.label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div ref={threadEndRef} />
            </div>
          )
        )}

        {/* Rounded Chat Composer with @ Meeting Tagging */}
        <form
          onSubmit={handleSubmit}
          className="soft-card rounded-[24px] p-3 sm:p-4 relative border border-[#7E74EE]/18"
        >
          {taggedIds.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-2 px-1">
              {taggedIds.map((id) => {
                const n = noteById.get(id);
                if (!n) return null;
                return (
                  <span
                    key={id}
                    className="inline-flex items-center gap-1 bg-[#E4E2FC] text-[#4F46BA] text-[11.5px] font-semibold pl-2.5 pr-1.5 py-1 rounded-full"
                  >
                    @{n.title.slice(0, 28)}
                    <button
                      type="button"
                      onClick={() => toggleTag(id)}
                      className="w-4 h-4 rounded-full hover:bg-[#7E74EE]/15 flex items-center justify-center cursor-pointer"
                      aria-label="Remove meeting tag"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                );
              })}
            </div>
          )}

          <textarea
            ref={inputRef}
            rows={messages.length === 0 ? 2 : 1}
            value={input}
            onChange={(e) => handleInputChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSubmit();
              }
            }}
            placeholder={
              notes.length === 0
                ? "Record your first meeting to start asking questions..."
                : "Ask across all meetings, or type @ to tag a specific meeting..."
            }
            className="w-full px-2 py-1 text-[14.5px] text-[#242424] placeholder:text-[#8E8BA3] bg-transparent focus:outline-none resize-none"
          />

          <div className="flex items-center justify-between gap-2 pt-2 mt-1 border-t border-[#7E74EE]/12">
            <div className="flex items-center gap-1.5 relative">
              <button
                type="button"
                disabled={notes.length === 0}
                onClick={() => setTagMenuOpen((v) => !v)}
                className="h-8 px-3 rounded-full bg-[#F0EFFD] hover:bg-[#E4E2FC] text-[12px] font-medium text-[#4F46BA] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 transition-colors"
              >
                <AtSign className="w-3.5 h-3.5 text-[#4F46BA]" />
                Tag meeting
              </button>
              <button
                type="button"
                onClick={onStartRecording}
                className="h-8 px-3 rounded-full bg-[#F0EFFD] hover:bg-[#E4E2FC] text-[12px] font-medium text-[#424242] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Mic className="w-3.5 h-3.5 text-[#DC4C42]" />
                Record
              </button>

              {tagMenuOpen && (
                <div className="absolute left-0 bottom-10 w-72 soft-card rounded-[16px] p-2 z-40 space-y-1.5">
                  <input
                    type="text"
                    autoFocus
                    value={tagFilter}
                    onChange={(e) => setTagFilter(e.target.value)}
                    placeholder="Filter meetings..."
                    className="w-full h-8 px-2.5 rounded-[9px] bg-[#F7F6FE] border border-[#7E74EE]/15 text-[12px] text-[#242424] focus:outline-none"
                  />
                  <div className="max-h-48 overflow-y-auto space-y-0.5">
                    {filteredTagNotes.length === 0 ? (
                      <div className="text-[11.5px] text-[#7F7C94] px-2 py-2">
                        No matching meetings.
                      </div>
                    ) : (
                      filteredTagNotes.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            toggleTag(n.id);
                            setTagMenuOpen(false);
                            setTagFilter("");
                            setInput((prev) => (prev.endsWith("@") ? prev.slice(0, -1) : prev));
                          }}
                          className="w-full px-2.5 py-2 rounded-[9px] hover:bg-[#F0EFFD] text-left cursor-pointer"
                        >
                          <div className="text-[12.5px] font-semibold text-[#242424] truncate">
                            {n.title}
                          </div>
                          <div className="text-[10.5px] text-[#7F7C94] truncate">
                            {n.category} · {new Date(n.createdAt).toLocaleDateString()}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={!input.trim() || isSending}
              className="w-9 h-9 rounded-full fluent-btn-primary flex items-center justify-center transition-all cursor-pointer disabled:opacity-40"
              aria-label="Send message"
            >
              <ArrowUp className="w-4 h-4" strokeWidth={2.4} />
            </button>
          </div>
        </form>

        {/* Quick prompt suggestions */}
        {quickPrompts.length > 0 && messages.length === 0 && !isSending && (
          <div className="flex flex-wrap justify-center gap-2">
            {quickPrompts.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => onSendMessage(p, taggedIds)}
                className="px-3.5 py-1.5 rounded-full bg-white/85 border border-[#7E74EE]/18 hover:bg-[#F0EFFD] hover:text-[#4F46BA] text-[12px] font-medium text-[#55536A] transition-colors cursor-pointer"
              >
                {p}
              </button>
            ))}
          </div>
        )}

        {/* Past Meeting Cards Grid underneath the chat */}
        <section className="space-y-3 pt-2">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-[14.5px] font-semibold tracking-[-0.01em] text-[#242424]">
              Past meetings
            </h2>
            {notes.length > 0 && (
              <button
                type="button"
                onClick={onOpenGraph}
                className="text-[12px] font-medium text-[#4F46BA] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Network className="w-3.5 h-3.5" />
                Explore correlations
              </button>
            )}
          </div>

          {notes.length === 0 ? (
            <div className="soft-card rounded-[20px] p-8 text-center">
              <p className="text-[14px] font-semibold text-[#242424]">No meetings recorded yet</p>
              <p className="text-[12.5px] text-[#7F7C94] mt-1 mb-4">
                Start your first recording to get clear transcripts, structured summaries, and cross-meeting insights.
              </p>
              <button
                type="button"
                onClick={onStartRecording}
                className="h-9 px-4 rounded-full fluent-btn-primary text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Mic className="w-3.5 h-3.5" />
                Start recording
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {notes.slice(0, 9).map((note) => {
                const isTagged = taggedIds.includes(note.id);
                return (
                  <div
                    key={note.id}
                    onClick={() => onOpenNoteById(note.id)}
                    className={`soft-card rounded-[18px] p-4 flex flex-col justify-between gap-3 hover:shadow-[0_14px_34px_rgba(79,70,186,0.12)] transition-all cursor-pointer ${
                      isTagged ? "ring-[1.5px] ring-[#7E74EE]" : ""
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="w-9 h-9 rounded-[11px] bg-[#F3F2FE] flex items-center justify-center shrink-0">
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
                            size={20}
                          />
                        </div>
                        {note.graphIndexedAt && (
                          <span className="text-[10px] font-semibold bg-[#E3F6EE] text-[#107C41] px-2 py-0.5 rounded-full">
                            Indexed
                          </span>
                        )}
                      </div>
                      <div>
                        <h3 className="text-[13.5px] font-semibold text-[#242424] leading-snug line-clamp-2">
                          {note.title}
                        </h3>
                        <div className="flex items-center gap-1.5 text-[11px] text-[#7F7C94] tabular-nums mt-1">
                          <Clock className="w-3 h-3" />
                          <span>
                            {new Date(note.createdAt).toLocaleDateString()} ·{" "}
                            {formatDurationShort(note.durationSeconds)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#7E74EE]/12">
                      <span className="text-[11px] text-[#7F7C94] truncate">
                        {note.speakers.length > 0 ? note.speakers.slice(0, 2).join(", ") : "Unknown 1"}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleTag(note.id);
                          inputRef.current?.focus();
                        }}
                        className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold transition-colors cursor-pointer shrink-0 ${
                          isTagged
                            ? "bg-[#7E74EE] text-white"
                            : "bg-[#F0EFFD] hover:bg-[#E4E2FC] text-[#4F46BA]"
                        }`}
                      >
                        {isTagged ? "Tagged" : "@ Ask"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
