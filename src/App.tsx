import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Clock,
  Download,
  Globe,
  Loader2,
  LogOut,
  Menu,
  Mic,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Sparkles,
  Square,
  Upload,
  X,
} from "lucide-react";
import type {
  AuthUser,
  ChatMessageItem,
  ChatProgressStep,
  ChatSessionItem,
  ContactItem,
  EngineStatus,
  FolderItem,
  FormattedDocument,
  GraphPayload,
  NoteRecord,
  OutlineHighlight,
  OutputMode,
  SidebarView,
  TranscriptSegment,
  WordToken,
} from "./types";
import {
  LANGUAGE_OPTIONS,
  LANG_DISPLAY_NAMES,
  WRITING_STYLES,
  countWords,
  formatDurationShort,
  formatTimer,
  splitFillerWords,
  stripFillerWords,
} from "./data/tinyasrModels";
import { TinyAsrEngine, wordsToText } from "./lib/tinyasrEngine";
import { SpeakerClusterTracker, segmentWordsByPause } from "./lib/speakerDiarization";
import { AuthScreen } from "./components/AuthScreen";
import { Sidebar } from "./components/Sidebar";
import { RightPanel } from "./components/RightPanel";
import { WaveformVisualizer } from "./components/WaveformVisualizer";
import { FolderGlyph } from "./components/AppIcons";
import { DocumentModal } from "./components/DocumentModal";
import { HomeChatView } from "./components/HomeChatView";
import { GraphRagView } from "./components/GraphRagView";
import { UserAvatar } from "./components/UserAvatar";
import {
  AccountView,
  DevicesView,
  IntegrationsView,
  NotesLibraryView,
  SettingsView,
  StylesView,
} from "./components/SecondaryViews";

export default function App() {
  // In-memory auth session ONLY (zero localStorage / IndexedDB)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);

  const [activeView, setActiveView] = useState<SidebarView>("home");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Real SQLite-backed state
  const [notes, setNotes] = useState<NoteRecord[]>([]);
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [contacts, setContacts] = useState<ContactItem[]>([]);
  const [dataLoading, setDataLoading] = useState(false);

  // GraphRAG & Chat state (SQLite-backed)
  const [graphData, setGraphData] = useState<GraphPayload | null>(null);
  const [graphLoading, setGraphLoading] = useState(false);
  const [graphRebuilding, setGraphRebuilding] = useState(false);
  const [indexingNoteId, setIndexingNoteId] = useState<string | null>(null);
  const [chatSessions, setChatSessions] = useState<ChatSessionItem[]>([]);
  const [activeChatSessionId, setActiveChatSessionId] = useState<string | null>(null);
  const [chatMessagesLoading, setChatMessagesLoading] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessageItem[]>([]);
  const [chatSending, setChatSending] = useState(false);
  const [chatThinkingSteps, setChatThinkingSteps] = useState<ChatProgressStep[]>([]);
  const [chatPrefill, setChatPrefill] = useState<{ prompt?: string; taggedIds?: string[] }>({});
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);

  // AI transcription correction diff state
  const [checkingCorrections, setCheckingCorrections] = useState(false);

  // Selected audio hardware IDs (Zoom-style Devices view)
  const [selectedMicId, setSelectedMicId] = useState<string>("");
  const [selectedSpeakerId, setSelectedSpeakerId] = useState<string>("");

  // Output & language options
  const [outputMode, setOutputMode] = useState<OutputMode>("meeting_notes");
  const [selectedLangId, setSelectedLangId] = useState<string>("auto");
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [showFillerStrike, setShowFillerStrike] = useState<boolean>(true);
  const [smartPunctuation, setSmartPunctuation] = useState<boolean>(true);
  const [contactsPopoverOpen, setContactsPopoverOpen] = useState<boolean>(false);
  const [quickContact, setQuickContact] = useState<string>("");
  const [topProfileOpen, setTopProfileOpen] = useState<boolean>(false);

  // TinyASR first-load download prompt state
  const [showDownloadPrompt, setShowDownloadPrompt] = useState<boolean>(true);
  const [toolsetReady, setToolsetReady] = useState<boolean>(false);
  const [downloadLabel, setDownloadLabel] = useState<string | null>(null);
  const [downloadPct, setDownloadPct] = useState<number>(0);
  const [downloadingFile, setDownloadingFile] = useState<string | null>(null);
  const [loadedModels, setLoadedModels] = useState<Set<string>>(() => new Set());

  // Live recording / transcript state (ZERO dummy seed data)
  const [engineStatus, setEngineStatus] = useState<EngineStatus>("idle");
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [liveBars, setLiveBars] = useState<number[]>([]);
  const [segments, setSegments] = useState<TranscriptSegment[]>([]);
  const [partialText, setPartialText] = useState<string>("");
  const [outlineItems, setOutlineItems] = useState<OutlineHighlight[]>([]);
  const [isOutlineLoading, setIsOutlineLoading] = useState<boolean>(false);
  const [detectedLangLabel, setDetectedLangLabel] = useState<string | null>(null);
  const [fileProgressPct, setFileProgressPct] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [editingLiveSpeaker, setEditingLiveSpeaker] = useState<string | null>(null);
  const [liveSpeakerDraft, setLiveSpeakerDraft] = useState<string>("");

  // Modals & search
  const [openedNoteId, setOpenedNoteId] = useState<string | null>(null);
  const [isResummarizing, setIsResummarizing] = useState<boolean>(false);
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>("");

  const engineRef = useRef<TinyAsrEngine | null>(null);
  const speakerTrackerRef = useRef<SpeakerClusterTracker>(new SpeakerClusterTracker());
  const renameMapRef = useRef<Map<string, string>>(new Map());
  const committedWordsRef = useRef<WordToken[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const lastOutlineLengthRef = useRef<number>(0);
  const pendingAudioBlobRef = useRef<Blob | null>(null);
  const lastSourceRef = useRef<"tinyasr_mic" | "tinyasr_file">("tinyasr_mic");
  const segmentsRef = useRef<TranscriptSegment[]>(segments);
  const partialTextRef = useRef<string>(partialText);
  const elapsedSecRef = useRef<number>(elapsedSec);
  const tokenRef = useRef<string | null>(token);

  segmentsRef.current = segments;
  partialTextRef.current = partialText;
  elapsedSecRef.current = elapsedSec;
  tokenRef.current = token;

  const authedFetch = useCallback(async (url: string, init: RequestInit = {}) => {
    const authToken = tokenRef.current;
    const headers = new Headers(init.headers || {});
    if (authToken) headers.set("Authorization", `Bearer ${authToken}`);
    return fetch(url, { ...init, headers });
  }, []);

  // Load real workspace data from SQLite after login
  const loadWorkspace = useCallback(async () => {
    if (!tokenRef.current) return;
    setDataLoading(true);
    try {
      const [notesRes, foldersRes, contactsRes, sessionsRes, graphRes] = await Promise.all([
        authedFetch("/api/notes"),
        authedFetch("/api/folders"),
        authedFetch("/api/contacts"),
        authedFetch("/api/chat/sessions"),
        authedFetch("/api/graph"),
      ]);
      if (notesRes.ok) {
        const d = await notesRes.json();
        setNotes(Array.isArray(d.notes) ? d.notes : []);
      }
      if (foldersRes.ok) {
        const d = await foldersRes.json();
        setFolders(Array.isArray(d.folders) ? d.folders : []);
      }
      if (contactsRes.ok) {
        const d = await contactsRes.json();
        setContacts(Array.isArray(d.contacts) ? d.contacts : []);
      }
      if (sessionsRes.ok) {
        const d = await sessionsRes.json();
        const loadedSessions: ChatSessionItem[] = Array.isArray(d.sessions) ? d.sessions : [];
        setChatSessions(loadedSessions);
        if (loadedSessions.length > 0) {
          const latestId = loadedSessions[0].id;
          setActiveChatSessionId(latestId);
          const msgRes = await authedFetch(`/api/chat/messages?sessionId=${encodeURIComponent(latestId)}`);
          if (msgRes.ok) {
            const md = await msgRes.json();
            setChatMessages(Array.isArray(md.messages) ? md.messages : []);
          }
        } else {
          setActiveChatSessionId(null);
          setChatMessages([]);
        }
      }
      if (graphRes.ok) {
        const d = await graphRes.json();
        setGraphData(d);
      }
    } catch {
      setErrorMessage("Failed to load your workspace data.");
    } finally {
      setDataLoading(false);
    }
  }, [authedFetch]);

  const loadGraph = useCallback(async () => {
    if (!tokenRef.current) return;
    setGraphLoading(true);
    try {
      const res = await authedFetch("/api/graph");
      if (res.ok) setGraphData(await res.json());
    } finally {
      setGraphLoading(false);
    }
  }, [authedFetch]);

  useEffect(() => {
    if (user && token) {
      loadWorkspace();
    }
  }, [user, token, loadWorkspace]);

  const selectedLangOption = useMemo(
    () => LANGUAGE_OPTIONS.find((l) => l.id === selectedLangId) || LANGUAGE_OPTIONS[0],
    [selectedLangId],
  );

  const selectedStyle = useMemo(
    () =>
      WRITING_STYLES.find((s) => s.id === (user?.selectedStyleId || "executive-formal")) ||
      WRITING_STYLES[0],
    [user?.selectedStyleId],
  );

  const activeLanguageBadge = useMemo(() => {
    if (detectedLangLabel) return detectedLangLabel;
    return selectedLangOption.shortLabel;
  }, [detectedLangLabel, selectedLangOption]);

  const fillerCount = useMemo(
    () => segments.reduce((sum, s) => sum + splitFillerWords(s.text).count, 0),
    [segments],
  );

  const uniqueActiveSpeakers = useMemo(() => {
    const set = new Set(segments.map((s) => s.speaker));
    return set.size > 0 ? Array.from(set) : ["Unknown 1"];
  }, [segments]);

  // Re-segment words emitted by TinyASR using pause cuts + acoustic voice clustering
  const resegmentAllWords = useCallback((words: WordToken[]) => {
    const tracker = new SpeakerClusterTracker();
    const { segments: nextSegments, newlyDetected } = segmentWordsByPause(words, {
      pauseThresholdSec: 1.4,
      maxSegmentSec: 14,
      maxWordsPerSegment: 28,
      getPcmSlice: (startSec, endSec) =>
        engineRef.current?.getAudioSlice(startSec, endSec) ?? null,
      tracker,
      existingRenameMap: renameMapRef.current,
    });
    speakerTrackerRef.current = tracker;
    if (newlyDetected.length > 0) {
      for (const d of newlyDetected) {
        renameMapRef.current.set(d.originalLabel, d.realName);
      }
    }
    setSegments(nextSegments);
  }, []);

  const callGeminiSummarize = useCallback(
    async (
      formattedTranscript: string,
      mode: OutputMode,
      durationSec: number,
      speakers: string[],
      languageLabel: string,
    ): Promise<FormattedDocument> => {
      const res = await authedFetch("/api/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcript: formattedTranscript,
          outputMode: mode,
          language: languageLabel,
          style: selectedStyle.instruction,
          speakers,
          contacts: contacts.map((c) => c.name),
          durationSeconds: durationSec,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.document) {
        throw new Error(data?.error || `Could not generate summary (${res.status})`);
      }
      return data.document as FormattedDocument;
    },
    [authedFetch, contacts, selectedStyle.instruction],
  );

  const pickFolderIdForCategory = useCallback(
    (category: string): string => {
      const match = folders.find(
        (f) => f.name.toLowerCase() === category.toLowerCase(),
      );
      if (match) return match.id;
      const fallback = folders.find((f) => f.name.toLowerCase() === "meetings");
      return fallback?.id || folders[0]?.id || "";
    },
    [folders],
  );

  const finalizeAndPersistNote = useCallback(
    async (
      segs: TranscriptSegment[],
      extraPartial: string,
      durationSec: number,
      source: "tinyasr_mic" | "tinyasr_file",
      audioBlob: Blob | null,
    ) => {
      let finalSegs = segs.map((s) => ({ ...s }));
      if (extraPartial.trim()) {
        const lastStart = finalSegs.length > 0 ? finalSegs[finalSegs.length - 1].endSec + 0.2 : 0;
        finalSegs.push({
          id: `seg-final-${Date.now()}`,
          speaker: finalSegs.length > 0 ? finalSegs[finalSegs.length - 1].speaker : "Unknown 1",
          text: extraPartial.trim(),
          startSec: Number(lastStart.toFixed(2)),
          endSec: Number(Math.max(durationSec, lastStart + 1).toFixed(2)),
        });
      }

      if (finalSegs.length === 0 || finalSegs.every((s) => !s.text.trim())) {
        setEngineStatus("ready");
        setErrorMessage("No speech was detected. Try speaking closer to the microphone or upload a clearer audio file.");
        return;
      }

      setEngineStatus("summarizing");
      setErrorMessage(null);

      const timestampedTranscript = finalSegs
        .map((s) => {
          const cleanText = smartPunctuation ? s.text : stripFillerWords(s.text);
          return `[${formatTimer(s.startSec)} – ${formatTimer(s.endSec)}] ${s.speaker}: ${cleanText}`;
        })
        .join("\n");

      const initialSpeakers = Array.from(new Set(finalSegs.map((s) => s.speaker)));
      const fillerRemoved = finalSegs.reduce((sum, s) => sum + splitFillerWords(s.text).count, 0);
      const wordCount = countWords(finalSegs.map((s) => s.text).join(" "));

      try {
        const doc = await callGeminiSummarize(
          timestampedTranscript,
          outputMode,
          durationSec,
          initialSpeakers,
          activeLanguageBadge,
        );

        // Apply any self-introduced speaker name detected by Gemini (e.g., "nama saya Yunus")
        if (Array.isArray(doc.speakerNamesMap) && doc.speakerNamesMap.length > 0) {
          for (const mapping of doc.speakerNamesMap) {
            if (mapping.originalLabel && mapping.realName) {
              finalSegs = finalSegs.map((s) =>
                s.speaker === mapping.originalLabel
                  ? { ...s, speaker: mapping.realName }
                  : s,
              );
            }
          }
        }

        const updatedSpeakers = Array.from(new Set(finalSegs.map((s) => s.speaker)));
        const finalRawTranscript = finalSegs
          .map((s) => `[${formatTimer(s.startSec)} – ${formatTimer(s.endSec)}] ${s.speaker}: ${s.text}`)
          .join("\n");

        const folderId = pickFolderIdForCategory(doc.category || "Meeting");

        const createRes = await authedFetch("/api/notes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: doc.title || "Untitled recording",
            category: doc.category || "Meeting",
            folderId,
            outputMode,
            languageLabel: activeLanguageBadge,
            durationSeconds: durationSec,
            wordCount,
            fillerWordsRemoved: fillerRemoved,
            speakers: updatedSpeakers,
            segments: finalSegs,
            rawTranscript: finalRawTranscript,
            outlineHighlights: doc.outlineHighlights?.length ? doc.outlineHighlights : outlineItems,
            document: doc,
            source,
          }),
        });

        const createData = await createRes.json().catch(() => ({}));
        if (!createRes.ok || !createData?.note) {
          throw new Error(createData?.error || "Failed to save your note.");
        }

        let savedNote: NoteRecord = createData.note;

        // Upload real audio blob to Express server for segmented chapter playback
        if (audioBlob && audioBlob.size > 0) {
          const audioRes = await authedFetch(`/api/notes/${encodeURIComponent(savedNote.id)}/audio`, {
            method: "POST",
            headers: { "Content-Type": audioBlob.type || "audio/wav" },
            body: audioBlob,
          });
          if (audioRes.ok) {
            savedNote = { ...savedNote, hasAudio: true };
          }
        }

        setNotes((prev) => [savedNote, ...prev]);
        setSegments(finalSegs);
        if (doc.outlineHighlights?.length) setOutlineItems(doc.outlineHighlights);
        setOpenedNoteId(savedNote.id);
        setEngineStatus("ready");

        // Auto-index new meeting into GraphRAG in background (non-blocking)
        authedFetch(`/api/graph/index/${encodeURIComponent(savedNote.id)}`, { method: "POST" })
          .then(async (r) => {
            if (!r.ok) return;
            const d = await r.json();
            if (d?.graph) setGraphData(d.graph);
            setNotes((prev) =>
              prev.map((n) =>
                n.id === savedNote.id ? { ...n, graphIndexedAt: new Date().toISOString() } : n,
              ),
            );
          })
          .catch(() => {});
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : "Failed to summarize recording.");
        setEngineStatus("error");
      }
    },
    [
      activeLanguageBadge,
      authedFetch,
      callGeminiSummarize,
      outlineItems,
      outputMode,
      pickFolderIdForCategory,
      smartPunctuation,
    ],
  );

  // Lazy-create TinyASR engine
  const getEngine = useCallback(() => {
    if (engineRef.current) return engineRef.current;
    const engine = new TinyAsrEngine({
      onCommitWords: (words) => {
        committedWordsRef.current = [...committedWordsRef.current, ...words];
        resegmentAllWords(committedWordsRef.current);
        setPartialText("");
      },
      onReplaceWords: (words) => {
        committedWordsRef.current = [...words];
        if (words.length > 0) {
          resegmentAllWords(committedWordsRef.current);
        } else {
          setSegments([]);
        }
        setPartialText("");
      },
      onPartialWords: (open, tail) => {
        setPartialText(wordsToText([...open, ...tail]));
      },
      onAudioLevel: (_rms, bars) => setLiveBars(bars),
      onModelProgress: (label, pct) => {
        setDownloadLabel(label);
        setDownloadPct(pct);
        if (pct >= 100) {
          setLoadedModels(new Set(engineRef.current?.getLoadedModels() || []));
        }
      },
      onFileProgress: (pct) => setFileProgressPct(pct),
      onDetectedLanguage: (lang) => {
        const friendly = LANG_DISPLAY_NAMES[lang] || lang;
        setDetectedLangLabel(`${friendly} · auto`);
      },
      onFileDone: (_rtf, lang) => {
        const friendly = LANG_DISPLAY_NAMES[lang] || lang;
        setDetectedLangLabel(friendly);
        setDownloadLabel(null);
        setLoadedModels(new Set(engineRef.current?.getLoadedModels() || []));
        finalizeAndPersistNote(
          segmentsRef.current,
          partialTextRef.current,
          elapsedSecRef.current,
          "tinyasr_file",
          pendingAudioBlobRef.current,
        );
      },
      onError: (msg) => {
        setErrorMessage(msg);
        setEngineStatus("error");
        setDownloadLabel(null);
      },
      onStopped: () => setLiveBars([]),
    });
    engineRef.current = engine;
    return engine;
  }, [finalizeAndPersistNote, resegmentAllWords]);

  useEffect(() => {
    return () => {
      engineRef.current?.dispose();
    };
  }, []);

  // Pre-download TinyASR toolset on user confirmation right after entering workspace
  const handlePrepareTinyAsr = useCallback(async () => {
    setErrorMessage(null);
    setShowDownloadPrompt(false);
    setEngineStatus("downloading_model");
    try {
      const engine = getEngine();
      const defaultFile = selectedLangOption.modelFile || "id-ms.tzf";
      await engine.preloadToolset(defaultFile);
      setLoadedModels(new Set(engine.getLoadedModels()));
      setToolsetReady(true);
      setDownloadLabel(null);
      setEngineStatus("ready");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to prepare language pack.");
      setDownloadLabel(null);
      setEngineStatus("error");
    }
  }, [getEngine, selectedLangOption.modelFile]);

  // Recording elapsed timer
  useEffect(() => {
    if (engineStatus === "recording") {
      timerRef.current = window.setInterval(() => setElapsedSec((p) => p + 1), 1000);
    } else if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
    };
  }, [engineStatus]);

  // Live Gemini Outline & self-intro name check during active recording
  const combinedTranscript = useMemo(
    () => segments.map((s) => `${s.speaker}: ${s.text}`).join("\n").trim(),
    [segments],
  );

  useEffect(() => {
    if (engineStatus !== "recording" && engineStatus !== "paused") return;
    if (combinedTranscript.length < 40 || combinedTranscript.length - lastOutlineLengthRef.current < 55) return;

    const timeout = window.setTimeout(async () => {
      lastOutlineLengthRef.current = combinedTranscript.length;
      setIsOutlineLoading(true);
      try {
        const res = await authedFetch("/api/outline", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            transcript: combinedTranscript,
            language: activeLanguageBadge,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data?.items) && data.items.length > 0) {
            setOutlineItems(data.items);
          }
          if (Array.isArray(data?.detectedNames)) {
            for (const m of data.detectedNames) {
              if (m.originalLabel && m.realName && m.originalLabel.startsWith("Unknown")) {
                renameMapRef.current.set(m.originalLabel, m.realName);
                setSegments((prev) =>
                  prev.map((s) =>
                    s.speaker === m.originalLabel ? { ...s, speaker: m.realName } : s,
                  ),
                );
              }
            }
          }
        }
      } catch {
        // non-blocking outline update
      } finally {
        setIsOutlineLoading(false);
      }
    }, 1500);

    return () => window.clearTimeout(timeout);
  }, [activeLanguageBadge, authedFetch, combinedTranscript, engineStatus]);

  const handleStartRecording = useCallback(async () => {
    setErrorMessage(null);
    setShowDownloadPrompt(false);
    setActiveView("recordings");
    setSegments([]);
    setPartialText("");
    setOutlineItems([]);
    setElapsedSec(0);
    setDetectedLangLabel(null);
    committedWordsRef.current = [];
    renameMapRef.current = new Map();
    speakerTrackerRef.current.reset();
    lastOutlineLengthRef.current = 0;
    pendingAudioBlobRef.current = null;
    lastSourceRef.current = "tinyasr_mic";

    try {
      setEngineStatus("downloading_model");
      const engine = getEngine();
      await engine.startRecording(
        selectedLangOption.modelFile,
        selectedLangOption.langCode,
        selectedMicId || undefined,
      );
      setLoadedModels(new Set(engine.getLoadedModels()));
      setToolsetReady(true);
      setDownloadLabel(null);
      setEngineStatus("recording");
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Could not access microphone or prepare transcription.",
      );
      setDownloadLabel(null);
      setEngineStatus("error");
    }
  }, [getEngine, selectedLangOption, selectedMicId]);

  const handleStopAndSummarize = useCallback(async () => {
    if (engineStatus === "recording" || engineStatus === "paused") {
      const wavBlob = engineRef.current ? await engineRef.current.stopRecording() : null;
      pendingAudioBlobRef.current = wavBlob;
      await finalizeAndPersistNote(
        segmentsRef.current,
        partialTextRef.current,
        elapsedSecRef.current,
        "tinyasr_mic",
        wavBlob,
      );
    } else if (segments.length > 0) {
      await finalizeAndPersistNote(
        segments,
        partialText,
        elapsedSec,
        lastSourceRef.current,
        pendingAudioBlobRef.current,
      );
    }
  }, [elapsedSec, engineStatus, finalizeAndPersistNote, partialText, segments]);

  const handleTogglePause = useCallback(() => {
    if (engineStatus === "recording") {
      engineRef.current?.setPaused(true);
      setEngineStatus("paused");
    } else if (engineStatus === "paused") {
      engineRef.current?.setPaused(false);
      setEngineStatus("recording");
    } else {
      handleStartRecording();
    }
  }, [engineStatus, handleStartRecording]);

  const handleDiscard = useCallback(async () => {
    if (engineStatus === "recording" || engineStatus === "paused") {
      await engineRef.current?.stopRecording();
    }
    setErrorMessage(null);
    setDownloadLabel(null);
    setLiveBars([]);
    setPartialText("");
    committedWordsRef.current = [];
    renameMapRef.current = new Map();
    speakerTrackerRef.current.reset();
    lastOutlineLengthRef.current = 0;
    pendingAudioBlobRef.current = null;
    setEngineStatus(toolsetReady ? "ready" : "idle");
    setSegments([]);
    setOutlineItems([]);
    setElapsedSec(0);
  }, [engineStatus, toolsetReady]);

  const handleUploadFile = useCallback(
    async (file: File) => {
      setErrorMessage(null);
      setShowDownloadPrompt(false);
      setActiveView("recordings");
      setSegments([]);
      setPartialText("");
      setOutlineItems([]);
      setFileProgressPct(0);
      committedWordsRef.current = [];
      renameMapRef.current = new Map();
      speakerTrackerRef.current.reset();
      lastSourceRef.current = "tinyasr_file";
      pendingAudioBlobRef.current = file;

      try {
        setEngineStatus("transcribing_file");
        const engine = getEngine();
        const { audioBlob, durationSec } = await engine.transcribeFile(
          file,
          selectedLangOption.modelFile,
          selectedLangOption.langCode,
        );
        pendingAudioBlobRef.current = audioBlob;
        const roundedDuration = Math.round(durationSec);
        elapsedSecRef.current = roundedDuration;
        setElapsedSec(roundedDuration);
        setLoadedModels(new Set(engine.getLoadedModels()));
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : "Could not transcribe audio file.");
        setEngineStatus("error");
      }
    },
    [getEngine, selectedLangOption],
  );

  const handlePreloadModel = useCallback(
    async (file: string) => {
      setDownloadingFile(file);
      setDownloadPct(0);
      try {
        const engine = getEngine();
        await engine.ensureModel(file);
        setLoadedModels(new Set(engine.getLoadedModels()));
        setToolsetReady(true);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : "Failed to load language pack.");
      } finally {
        setDownloadingFile(null);
        setDownloadLabel(null);
      }
    },
    [getEngine],
  );

  const handleRenameLiveSpeaker = (oldLabel: string, newLabel: string) => {
    const clean = newLabel.trim();
    setEditingLiveSpeaker(null);
    if (!clean || clean === oldLabel) return;
    renameMapRef.current.set(oldLabel, clean);
    speakerTrackerRef.current.renameLabel(oldLabel, clean);
    setSegments((prev) =>
      prev.map((s) => (s.speaker === oldLabel ? { ...s, speaker: clean } : s)),
    );
  };

  // SQLite CRUD mutations for notes
  const handleUpdateNoteTitle = async (noteId: string, newTitle: string) => {
    const target = notes.find((n) => n.id === noteId);
    if (!target) return;
    const updatedDoc = { ...target.document, title: newTitle };
    const res = await authedFetch(`/api/notes/${encodeURIComponent(noteId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: newTitle, document: updatedDoc }),
    });
    if (res.ok) {
      const data = await res.json();
      setNotes((prev) => prev.map((n) => (n.id === noteId ? data.note : n)));
    }
  };

  const handleRenameNoteSpeaker = async (
    noteId: string,
    oldSpeaker: string,
    newSpeaker: string,
  ) => {
    const target = notes.find((n) => n.id === noteId);
    if (!target) return;
    const nextSegs = target.segments.map((s) =>
      s.speaker === oldSpeaker ? { ...s, speaker: newSpeaker } : s,
    );
    const nextSpeakers = Array.from(new Set(nextSegs.map((s) => s.speaker)));
    const nextRaw = nextSegs
      .map((s) => `[${formatTimer(s.startSec)} – ${formatTimer(s.endSec)}] ${s.speaker}: ${s.text}`)
      .join("\n");

    const escapedOld = oldSpeaker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const speakerRegex = new RegExp(`(^|\\n|\\[|\\s)${escapedOld}(?=\\s*:)`, "g");
    const nextActionItems = (target.document.actionItems || []).map((item) =>
      item.owner === oldSpeaker ? { ...item, owner: newSpeaker } : item,
    );
    const nextCleaned =
      typeof target.document.cleanedTranscript === "string"
        ? target.document.cleanedTranscript.replace(speakerRegex, `$1${newSpeaker}`)
        : target.document.cleanedTranscript;
    const nextDoc = {
      ...target.document,
      actionItems: nextActionItems,
      cleanedTranscript: nextCleaned,
    };

    const res = await authedFetch(`/api/notes/${encodeURIComponent(noteId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        segments: nextSegs,
        speakers: nextSpeakers,
        rawTranscript: nextRaw,
        document: nextDoc,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setNotes((prev) => prev.map((n) => (n.id === noteId ? data.note : n)));
    }
  };

  const handleToggleNoteComplete = async (noteId: string) => {
    const target = notes.find((n) => n.id === noteId);
    if (!target) return;
    const res = await authedFetch(`/api/notes/${encodeURIComponent(noteId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ completed: !target.completed }),
    });
    if (res.ok) {
      const data = await res.json();
      setNotes((prev) => prev.map((n) => (n.id === noteId ? data.note : n)));
    }
  };

  const handleToggleActionDone = async (noteId: string, idx: number) => {
    const target = notes.find((n) => n.id === noteId);
    if (!target) return;
    const nextActions = target.document.actionItems.map((item, i) =>
      i === idx ? { ...item, done: !item.done } : item,
    );
    const nextDoc = { ...target.document, actionItems: nextActions };
    const res = await authedFetch(`/api/notes/${encodeURIComponent(noteId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ document: nextDoc }),
    });
    if (res.ok) {
      const data = await res.json();
      setNotes((prev) => prev.map((n) => (n.id === noteId ? data.note : n)));
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    const res = await authedFetch(`/api/notes/${encodeURIComponent(noteId)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setNotes((prev) => prev.filter((n) => n.id !== noteId));
    }
  };

  const handleResummarizeNote = useCallback(
    async (note: NoteRecord, newMode: OutputMode) => {
      setIsResummarizing(true);
      setErrorMessage(null);
      try {
        const updatedDoc = await callGeminiSummarize(
          note.rawTranscript,
          newMode,
          note.durationSeconds,
          note.speakers,
          note.languageLabel,
        );
        const res = await authedFetch(`/api/notes/${encodeURIComponent(note.id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            outputMode: newMode,
            category: updatedDoc.category || note.category,
            document: updatedDoc,
            outlineHighlights: updatedDoc.outlineHighlights?.length
              ? updatedDoc.outlineHighlights
              : note.outlineHighlights,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          setNotes((prev) => prev.map((n) => (n.id === note.id ? data.note : n)));
        }
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : "Failed to re-format note.");
      } finally {
        setIsResummarizing(false);
      }
    },
    [authedFetch, callGeminiSummarize],
  );

  const handleAddFolder = async (name: string) => {
    const res = await authedFetch("/api/folders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    if (res.ok) {
      const d = await res.json();
      setFolders((prev) => [...prev, d.folder]);
    }
  };

  const handleAddContact = async (name: string) => {
    const res = await authedFetch("/api/contacts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    if (res.ok) {
      const d = await res.json();
      setContacts((prev) => [...prev, d.contact]);
    }
  };

  const handleRemoveContact = async (id: string) => {
    const res = await authedFetch(`/api/contacts/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setContacts((prev) => prev.filter((c) => c.id !== id));
    }
  };

  const handleUpdatePreferences = async (patch: {
    selectedStyleId?: string;
    workspacePath?: string;
  }): Promise<{ ok: boolean; error?: string }> => {
    const res = await authedFetch("/api/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: d?.error || "Could not update preferences." };
    }
    if (d?.user) setUser(d.user);
    return { ok: true };
  };

  const handleUpdateAccount = async (patch: {
    displayName: string;
    username: string;
    email: string;
    jobTitle: string;
    bio: string;
  }): Promise<{ ok: boolean; error?: string }> => {
    const res = await authedFetch("/api/account", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: d?.error || "Failed to update account" };
    if (d?.user) setUser(d.user);
    return { ok: true };
  };

  const handleChangePassword = async (
    currentPassword: string,
    newPassword: string,
  ): Promise<{ ok: boolean; error?: string }> => {
    const res = await authedFetch("/api/account/password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: d?.error || "Failed to change password" };
    return { ok: true };
  };

  // Load authenticated user's profile photo securely via Bearer token
  useEffect(() => {
    if (!token || !user?.hasAvatar) {
      setAvatarUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;

    fetch("/api/account/avatar", {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (cancelled || !blob) return;
        objectUrl = URL.createObjectURL(blob);
        setAvatarUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return objectUrl;
        });
      })
      .catch(() => {
        // Fallback to initials silently
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [token, user?.hasAvatar, user?.avatarVersion]);

  const handleUploadAvatar = async (file: File): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await authedFetch("/api/account/avatar", {
        method: "POST",
        headers: { "Content-Type": file.type || "image/jpeg" },
        body: file,
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, error: d?.error || "Could not upload photo." };
      if (d?.user) setUser(d.user);
      return { ok: true };
    } catch {
      return { ok: false, error: "Connection error while uploading photo." };
    }
  };

  const handleRemoveAvatar = async (): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await authedFetch("/api/account/avatar", { method: "DELETE" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, error: d?.error || "Could not remove photo." };
      if (d?.user) setUser(d.user);
      return { ok: true };
    } catch {
      return { ok: false, error: "Connection error while removing photo." };
    }
  };

  // AI Transcription Correction Diffs handlers
  const handleSuggestCorrections = async (noteId: string) => {
    setCheckingCorrections(true);
    setErrorMessage(null);
    try {
      const res = await authedFetch(`/api/notes/${encodeURIComponent(noteId)}/suggest-corrections`, {
        method: "POST",
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d?.error || "Could not analyze transcript for typos.");
      if (d?.note) {
        setNotes((prev) => prev.map((n) => (n.id === noteId ? d.note : n)));
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "AI correction check failed.");
    } finally {
      setCheckingCorrections(false);
    }
  };

  const handleApplyCorrection = async (
    noteId: string,
    correctionId: string,
    action: "accept" | "reject",
  ) => {
    const target = notes.find((n) => n.id === noteId);
    if (!target) return;
    const corr = target.corrections.find((c) => c.id === correctionId);
    if (!corr) return;

    const nextSegs =
      action === "accept"
        ? target.segments.map((s) =>
            s.id === corr.segmentId
              ? { ...s, text: s.text.replace(corr.originalText, corr.suggestedText) }
              : s,
          )
        : target.segments;

    const nextCorrections = target.corrections.map((c) =>
      c.id === correctionId ? { ...c, status: action === "accept" ? ("accepted" as const) : ("rejected" as const) } : c,
    );
    const nextRaw = nextSegs
      .map((s) => `[${formatTimer(s.startSec)} – ${formatTimer(s.endSec)}] ${s.speaker}: ${s.text}`)
      .join("\n");
    const nextWordCount = countWords(nextSegs.map((s) => s.text).join(" "));

    const res = await authedFetch(`/api/notes/${encodeURIComponent(noteId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        segments: nextSegs,
        corrections: nextCorrections,
        rawTranscript: nextRaw,
        wordCount: nextWordCount,
      }),
    });
    if (res.ok) {
      const d = await res.json();
      if (d?.note) setNotes((prev) => prev.map((n) => (n.id === noteId ? d.note : n)));
    }
  };

  const handleBulkCorrections = async (noteId: string, action: "accept_all" | "reject_all") => {
    const target = notes.find((n) => n.id === noteId);
    if (!target) return;
    let nextSegs = target.segments.map((s) => ({ ...s }));
    const nextCorrections = target.corrections.map((c) => {
      if (c.status !== "pending") return c;
      if (action === "accept_all") {
        nextSegs = nextSegs.map((s) =>
          s.id === c.segmentId
            ? { ...s, text: s.text.replace(c.originalText, c.suggestedText) }
            : s,
        );
        return { ...c, status: "accepted" as const };
      }
      return { ...c, status: "rejected" as const };
    });

    const nextRaw = nextSegs
      .map((s) => `[${formatTimer(s.startSec)} – ${formatTimer(s.endSec)}] ${s.speaker}: ${s.text}`)
      .join("\n");
    const nextWordCount = countWords(nextSegs.map((s) => s.text).join(" "));

    const res = await authedFetch(`/api/notes/${encodeURIComponent(noteId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        segments: nextSegs,
        corrections: nextCorrections,
        rawTranscript: nextRaw,
        wordCount: nextWordCount,
      }),
    });
    if (res.ok) {
      const d = await res.json();
      if (d?.note) setNotes((prev) => prev.map((n) => (n.id === noteId ? d.note : n)));
    }
  };

  // GraphRAG actions
  const handleIndexNoteGraph = async (noteId: string) => {
    setIndexingNoteId(noteId);
    try {
      const res = await authedFetch(`/api/graph/index/${encodeURIComponent(noteId)}`, {
        method: "POST",
      });
      if (res.ok) {
        const d = await res.json();
        if (d?.graph) setGraphData(d.graph);
        setNotes((prev) =>
          prev.map((n) => (n.id === noteId ? { ...n, graphIndexedAt: new Date().toISOString() } : n)),
        );
      }
    } finally {
      setIndexingNoteId(null);
    }
  };

  const handleRebuildGraph = async (force = false) => {
    setGraphRebuilding(true);
    try {
      const res = await authedFetch("/api/graph/rebuild", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force }),
      });
      if (res.ok) {
        const d = await res.json();
        if (d?.graph) setGraphData(d.graph);
        const notesRes = await authedFetch("/api/notes");
        if (notesRes.ok) {
          const nd = await notesRes.json();
          if (Array.isArray(nd.notes)) setNotes(nd.notes);
        }
      }
    } finally {
      setGraphRebuilding(false);
    }
  };

  const refreshChatSessions = useCallback(async () => {
    const res = await authedFetch("/api/chat/sessions");
    if (res.ok) {
      const d = await res.json();
      if (Array.isArray(d.sessions)) setChatSessions(d.sessions);
    }
  }, [authedFetch]);

  const handleSelectChatSession = async (sessionId: string) => {
    if (sessionId === activeChatSessionId && !chatMessagesLoading) return;
    setActiveChatSessionId(sessionId);
    setChatThinkingSteps([]);
    setChatMessagesLoading(true);
    try {
      const res = await authedFetch(`/api/chat/messages?sessionId=${encodeURIComponent(sessionId)}`);
      if (res.ok) {
        const d = await res.json();
        setChatMessages(Array.isArray(d.messages) ? d.messages : []);
      }
    } finally {
      setChatMessagesLoading(false);
    }
  };

  const handleNewChatSession = () => {
    setActiveChatSessionId(null);
    setChatMessages([]);
    setChatThinkingSteps([]);
    setErrorMessage(null);
  };

  const handleRenameChatSession = async (sessionId: string, title: string) => {
    const res = await authedFetch(`/api/chat/sessions/${encodeURIComponent(sessionId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    });
    if (res.ok) {
      setChatSessions((prev) =>
        prev.map((s) => (s.id === sessionId ? { ...s, title } : s)),
      );
    }
  };

  const handleDeleteChatSession = async (sessionId: string) => {
    const res = await authedFetch(`/api/chat/sessions/${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
    });
    if (!res.ok) return;
    const remaining = chatSessions.filter((s) => s.id !== sessionId);
    setChatSessions(remaining);
    if (activeChatSessionId === sessionId) {
      if (remaining.length > 0) {
        await handleSelectChatSession(remaining[0].id);
      } else {
        setActiveChatSessionId(null);
        setChatMessages([]);
      }
    }
  };

  // Streaming Meeting Assistant chat handler with multi-session support + distinct red error cards
  const handleSendChatMessage = async (query: string, taggedNoteIds: string[]) => {
    const tempId = `temp-user-${Date.now()}`;
    const optimisticUserMsg: ChatMessageItem = {
      id: tempId,
      sessionId: activeChatSessionId,
      role: "user",
      content: query,
      taggedNoteIds,
      citations: [],
      graphContext: {},
      createdAt: new Date().toISOString(),
    };

    const isIndonesian =
      /\b(apa|siapa|kapan|dimana|di mana|bagaimana|gimana|kenapa|berapa|mana|yang|dan|atau|dari|untuk|dengan|rapat|meeting|catatan|status|perkembangan|progres|proyek|tolong|jelaskan|ringkas|rangkum|ada|sudah|belum|bisa|ini|itu|saya|aku|kita)\b/i.test(query);

    setActiveView("home");
    setChatMessages((prev) => [...prev, optimisticUserMsg]);
    setChatThinkingSteps([
      {
        id: "send",
        status: "active",
        label: isIndonesian ? "Memproses pertanyaan..." : "Processing your question...",
      },
    ]);
    setChatSending(true);
    setErrorMessage(null);

    let streamedErrorHandled = false;

    const upsertStep = (next: ChatProgressStep) => {
      setChatThinkingSteps((prev) => {
        const cleaned = prev.map((s) =>
          s.id === "send" && next.id !== "send" ? { ...s, status: "done" as const } : s,
        );
        const idx = cleaned.findIndex((s) => s.id === next.id);
        if (idx >= 0) {
          const copy = [...cleaned];
          copy[idx] = next;
          return copy;
        }
        return [...cleaned, next];
      });
    };

    try {
      const res = await authedFetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query,
          taggedNoteIds,
          sessionId: activeChatSessionId || undefined,
        }),
      });

      const contentType = res.headers.get("content-type") || "";
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d?.error || "Could not send message.");
      }

      if (!contentType.includes("ndjson") || !res.body) {
        const d = await res.json().catch(() => ({}));
        setChatMessages((prev) => [
          ...prev.filter((m) => m.id !== tempId),
          ...(d.userMessage ? [d.userMessage] : [optimisticUserMsg]),
          ...(d.assistantMessage ? [d.assistantMessage] : []),
        ]);
        await refreshChatSessions();
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      let receivedDone = false;
      const processLine = (rawLine: string) => {
        const line = rawLine.trim();
        if (!line) return;
        let evt: {
          type?: string;
          session?: ChatSessionItem;
          userMessage?: ChatMessageItem;
          assistantMessage?: ChatMessageItem;
          errorMessage?: ChatMessageItem;
          step?: ChatProgressStep;
          error?: string;
        };
        try {
          evt = JSON.parse(line);
        } catch {
          return;
        }

        if (evt.type === "session" && evt.session) {
          const s = evt.session;
          setActiveChatSessionId(s.id);
          setChatSessions((prev) => {
            const exists = prev.some((x) => x.id === s.id);
            if (exists) {
              return [s, ...prev.filter((x) => x.id !== s.id)];
            }
            return [s, ...prev];
          });
        } else if (evt.type === "user" && evt.userMessage) {
          const realUser = evt.userMessage;
          setChatMessages((prev) => prev.map((m) => (m.id === tempId ? realUser : m)));
        } else if (evt.type === "step" && evt.step) {
          upsertStep(evt.step);
        } else if (evt.type === "done" && evt.assistantMessage) {
          receivedDone = true;
          const realUser = evt.userMessage;
          const realAssistant = evt.assistantMessage;
          setChatMessages((prev) => {
            const hasRealUser = realUser && prev.some((m) => m.id === realUser.id);
            const updated = hasRealUser
              ? prev
              : prev.map((m) => (m.id === tempId && realUser ? realUser : m));
            return [...updated, realAssistant];
          });
        } else if (evt.type === "error") {
          streamedErrorHandled = true;
          const errText = evt.error || "Could not prepare an answer.";
          const errCard: ChatMessageItem = evt.errorMessage
            ? { ...evt.errorMessage, isError: true }
            : {
                id: `err-assistant-${Date.now()}`,
                sessionId: activeChatSessionId,
                role: "assistant",
                content: errText,
                isError: true,
                taggedNoteIds: [],
                citations: [],
                graphContext: {},
                createdAt: new Date().toISOString(),
              };
          setChatMessages((prev) => [...prev, errCard]);
          throw new Error(errText);
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const rawLine of lines) {
          processLine(rawLine);
        }
      }

      if (buffer.trim()) {
        processLine(buffer);
      }

      if (!receivedDone && !streamedErrorHandled) {
        throw new Error("Connection closed before the answer finished. Please try again.");
      }
      await refreshChatSessions();
    } catch (err) {
      if (!streamedErrorHandled) {
        const msg = err instanceof Error ? err.message : "Could not send message.";
        setChatMessages((prev) => [
          ...prev,
          {
            id: `err-assistant-${Date.now()}`,
            sessionId: activeChatSessionId,
            role: "assistant",
            content: msg,
            isError: true,
            taggedNoteIds: [],
            citations: [],
            graphContext: {},
            createdAt: new Date().toISOString(),
          },
        ]);
      }
      refreshChatSessions().catch(() => {});
    } finally {
      setChatSending(false);
      setChatThinkingSteps([]);
    }
  };

  const handleRetryChatMessage = (errorMsgId: string) => {
    if (chatSending) return;
    const idx = chatMessages.findIndex((m) => m.id === errorMsgId);
    if (idx < 0) return;
    for (let i = idx - 1; i >= 0; i--) {
      if (chatMessages[i].role === "user") {
        const target = chatMessages[i];
        handleSendChatMessage(target.content, target.taggedNoteIds || []);
        return;
      }
    }
  };

  const handleClearChat = async () => {
    const url = activeChatSessionId
      ? `/api/chat/messages?sessionId=${encodeURIComponent(activeChatSessionId)}`
      : "/api/chat/messages";
    const res = await authedFetch(url, { method: "DELETE" });
    if (res.ok) {
      setChatMessages([]);
      await refreshChatSessions();
    }
  };

  const handleLogout = async () => {
    try {
      await authedFetch("/api/auth/logout", { method: "POST" });
    } catch {
      // ignore network error on logout
    }
    engineRef.current?.stopRecording().catch(() => {});
    setToken(null);
    setUser(null);
    setNotes([]);
    setFolders([]);
    setContacts([]);
    setChatSessions([]);
    setActiveChatSessionId(null);
    setChatMessages([]);
    setGraphData(null);
    setSegments([]);
    setOutlineItems([]);
    setOpenedNoteId(null);
    setEngineStatus("idle");
  };

  // Keyboard shortcuts
  useEffect(() => {
    if (!user) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
        return;
      }
      if (e.key === "Escape") {
        if (searchOpen) setSearchOpen(false);
        else if (openedNoteId) setOpenedNoteId(null);
        else if (langMenuOpen) setLangMenuOpen(false);
        else if (contactsPopoverOpen) setContactsPopoverOpen(false);
        else if (engineStatus === "recording" || engineStatus === "paused") handleDiscard();
        return;
      }
      if (!inInput && e.code === "Space" && !openedNoteId && !searchOpen && activeView === "recordings") {
        e.preventDefault();
        if (engineStatus === "recording" || engineStatus === "paused") handleTogglePause();
        else if (engineStatus === "idle" || engineStatus === "ready" || engineStatus === "error") {
          handleStartRecording();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activeView,
    contactsPopoverOpen,
    engineStatus,
    handleDiscard,
    handleStartRecording,
    handleTogglePause,
    langMenuOpen,
    openedNoteId,
    searchOpen,
    user,
  ]);

  const openedNote = useMemo(
    () => notes.find((n) => n.id === openedNoteId) || null,
    [notes, openedNoteId],
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return notes;
    return notes.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.rawTranscript.toLowerCase().includes(q) ||
        n.speakers.some((s) => s.toLowerCase().includes(q)) ||
        n.category.toLowerCase().includes(q),
    );
  }, [notes, searchQuery]);

  const activeFolder = useMemo(() => {
    if (!activeView.startsWith("folder:")) return undefined;
    return folders.find((f) => f.id === activeView.slice("folder:".length));
  }, [activeView, folders]);

  const isBusy =
    engineStatus === "downloading_model" ||
    engineStatus === "transcribing_file" ||
    engineStatus === "summarizing";
  const isLive = engineStatus === "recording" || engineStatus === "paused";

  const statusPill = useMemo(() => {
    if (engineStatus === "recording") {
      return { bg: "bg-[#FDECEB]", text: "text-[#E04F45]", dot: "bg-[#E04F45] animate-pulse", label: "Recording" };
    }
    if (engineStatus === "paused") {
      return { bg: "bg-[#FFF3D6]", text: "text-[#8A5A00]", dot: "bg-[#D99B1C]", label: "Paused" };
    }
    if (engineStatus === "downloading_model") {
      return { bg: "bg-[#E4E2FC]", text: "text-[#4F46BA]", dot: "bg-[#7E74EE] animate-pulse", label: `Preparing ${downloadPct}%` };
    }
    if (engineStatus === "transcribing_file") {
      return { bg: "bg-[#E4E2FC]", text: "text-[#4F46BA]", dot: "bg-[#7E74EE] animate-pulse", label: `Transcribing ${fileProgressPct}%` };
    }
    if (engineStatus === "summarizing") {
      return { bg: "bg-[#EFE9FD]", text: "text-[#6D33CC]", dot: "bg-[#6D33CC] animate-pulse", label: "Summarizing" };
    }
    if (toolsetReady) {
      return { bg: "bg-[#E3F6EE]", text: "text-[#107C41]", dot: "bg-[#107C41]", label: "Ready" };
    }
    return { bg: "bg-[#F0EFFD]", text: "text-[#55536A]", dot: "bg-[#7F7C94]", label: "Idle" };
  }, [downloadPct, engineStatus, fileProgressPct, toolsetReady]);

  const renderTranscriptText = (text: string) => {
    if (!showFillerStrike) return stripFillerWords(text);
    const { chunks } = splitFillerWords(text);
    return chunks.map((chunk, i) =>
      chunk.isFiller ? (
        <span key={i} className="text-[#A3A6AF] line-through decoration-[#A3A6AF]/80">
          {chunk.text}
        </span>
      ) : (
        <React.Fragment key={i}>{chunk.text}</React.Fragment>
      ),
    );
  };

  // Show Home / Login / Register screen until authenticated
  if (!user || !token) {
    return (
      <AuthScreen
        onAuthenticated={(newToken, newUser) => {
          setToken(newToken);
          setUser(newUser);
        }}
      />
    );
  }

  const userInitials =
    user.displayName
      .split(/\s+/)
      .map((p) => p[0] || "")
      .join("")
      .slice(0, 2)
      .toUpperCase() || user.username.slice(0, 2).toUpperCase();

  return (
    <div className="h-screen w-screen overflow-hidden flex fluent-bg">
      {/* Full-height left Sidebar flush to viewport edge (NO bezel!) */}
      <Sidebar
        user={user}
        avatarUrl={avatarUrl}
        activeView={activeView}
        onSelectView={setActiveView}
        onNewRecording={handleStartRecording}
        onOpenSearch={() => setSearchOpen(true)}
        folders={folders}
        onAddFolder={handleAddFolder}
        notes={notes}
        isRecordingLive={engineStatus === "recording"}
        onLogout={handleLogout}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      {/* Main full-screen workspace */}
      <div className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
        {/* Top Bar */}
        <header className="px-4 sm:px-6 lg:px-7 py-3.5 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden w-10 h-10 rounded-full soft-pill-card flex items-center justify-center text-[#242424] shrink-0"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="soft-pill-card h-[42px] w-full max-w-[380px] rounded-full px-4 flex items-center justify-between gap-3 text-left hover:shadow-[0_6px_20px_rgba(79,70,186,0.1)] transition-shadow cursor-pointer"
            >
              <span className="flex items-center gap-2.5 text-[13px] text-[#7F7C94] truncate">
                <Search className="w-[15px] h-[15px] text-[#7F7C94] shrink-0" strokeWidth={1.9} />
                <span className="truncate">Search notes, people, topics</span>
              </span>
              <span className="hidden sm:inline-flex bg-[#F0EFFD] text-[#4F46BA] text-[10.5px] font-medium px-2 py-[3px] rounded-[7px] shrink-0 leading-none">
                ⌘K
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 relative">
            <button
              type="button"
              onClick={() => setLangMenuOpen((v) => !v)}
              className="soft-pill-card h-[38px] rounded-full px-3.5 flex items-center gap-2 text-[12.5px] font-medium text-[#424242] hover:bg-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <Globe className="w-[14px] h-[14px] text-[#4F46BA] shrink-0" strokeWidth={1.9} />
              <span className="hidden sm:inline">{selectedLangOption.label}</span>
              <span className="sm:hidden">Auto</span>
            </button>

            {langMenuOpen && (
              <div className="absolute right-12 top-11 w-60 soft-card rounded-[16px] p-1.5 z-40 max-h-72 overflow-y-auto">
                <div className="px-2.5 py-1.5 text-[10.5px] font-medium text-[#7F7C94]">
                  Speech language
                </div>
                {LANGUAGE_OPTIONS.map((opt) => {
                  const active = opt.id === selectedLangId;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setSelectedLangId(opt.id);
                        setDetectedLangLabel(null);
                        setLangMenuOpen(false);
                      }}
                      className={`w-full px-2.5 py-2 rounded-[10px] text-[12.5px] flex items-center justify-between transition-colors cursor-pointer ${
                        active
                          ? "bg-[#E4E2FC] text-[#4F46BA] font-semibold"
                          : "text-[#424242] hover:bg-[#F3F2FE]"
                      }`}
                    >
                      <span className="truncate">{opt.label}</span>
                      {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Authenticated user profile avatar */}
            <button
              type="button"
              onClick={() => setTopProfileOpen((v) => !v)}
              className="rounded-full shrink-0 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#7E74EE]/30"
              title={`${user.displayName} (@${user.username})`}
            >
              <UserAvatar
                displayName={user.displayName}
                username={user.username}
                avatarUrl={avatarUrl}
                sizeClass="w-9 h-9"
                textClass="text-[12px]"
              />
            </button>

            {topProfileOpen && (
              <div className="absolute right-0 top-11 w-48 soft-card rounded-[14px] p-1.5 z-40">
                <div className="px-3 py-2 border-b border-[#7E74EE]/12">
                  <div className="text-[12.5px] font-semibold text-[#242424] truncate">
                    {user.displayName}
                  </div>
                  <div className="text-[11px] text-[#7F7C94] truncate">@{user.username}</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setTopProfileOpen(false);
                    setActiveView("account");
                  }}
                  className="w-full text-left px-3 py-2 rounded-[9px] text-[12.5px] text-[#32313F] hover:bg-[#F3F2FE] cursor-pointer mt-1"
                >
                  Account
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTopProfileOpen(false);
                    setActiveView("settings");
                  }}
                  className="w-full text-left px-3 py-2 rounded-[9px] text-[12.5px] text-[#32313F] hover:bg-[#F3F2FE] cursor-pointer"
                >
                  Settings
                </button>
                <div className="h-px bg-[#7E74EE]/12 my-1" />
                <button
                  type="button"
                  onClick={() => {
                    setTopProfileOpen(false);
                    handleLogout();
                  }}
                  className="w-full text-left px-3 py-2 rounded-[9px] text-[12.5px] text-[#C42B3E] hover:bg-[#FDECEE] flex items-center gap-2 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign out
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Scrollable Workspace Content */}
        <main className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-7 pb-6">
          <div className="flex flex-col xl:flex-row gap-5 items-stretch min-h-full">
            {/* Center Column */}
            <div className="flex-1 min-w-0 flex flex-col gap-5">
              {/* First-load TinyASR download confirmation banner */}
              {showDownloadPrompt && !toolsetReady && (
                <div className="soft-card rounded-[18px] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 border border-[#7E74EE]/18">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-[11px] bg-[#E4E2FC] text-[#4F46BA] flex items-center justify-center shrink-0">
                      <Download className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-semibold text-[#242424]">
                        Prepare speech recognition now?
                      </div>
                      <p className="text-[12px] text-[#55536A] mt-0.5">
                        Downloads the language pack (~31 MB) once so your first recording starts instantly.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowDownloadPrompt(false)}
                      className="h-8 px-3 rounded-full text-[12px] font-medium text-[#55536A] hover:bg-[#F0EFFD] cursor-pointer"
                    >
                      Later
                    </button>
                    <button
                      type="button"
                      onClick={handlePrepareTinyAsr}
                      className="fluent-btn-primary h-8 px-4 rounded-full text-[12px] font-medium cursor-pointer"
                    >
                      Download & prepare
                    </button>
                  </div>
                </div>
              )}

              {activeView === "home" ? (
                <HomeChatView
                  userName={user.displayName}
                  notes={notes}
                  sessions={chatSessions}
                  activeSessionId={activeChatSessionId}
                  messages={chatMessages}
                  messagesLoading={chatMessagesLoading}
                  isSending={chatSending}
                  thinkingSteps={chatThinkingSteps}
                  onSelectSession={handleSelectChatSession}
                  onNewSession={handleNewChatSession}
                  onRenameSession={handleRenameChatSession}
                  onDeleteSession={handleDeleteChatSession}
                  onSendMessage={handleSendChatMessage}
                  onRetryMessage={handleRetryChatMessage}
                  onClearChat={handleClearChat}
                  onOpenNoteById={(id) => setOpenedNoteId(id)}
                  onStartRecording={handleStartRecording}
                  onOpenGraph={() => {
                    loadGraph();
                    setActiveView("graph");
                  }}
                  initialPrompt={chatPrefill.prompt}
                  initialTaggedIds={chatPrefill.taggedIds}
                  onConsumeInitial={() => setChatPrefill({})}
                />
              ) : activeView === "recordings" ? (
                <>
                  {/* Hero Recorder Card */}
                  <section
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragOver(true);
                    }}
                    onDragLeave={() => setIsDragOver(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDragOver(false);
                      const file = e.dataTransfer.files?.[0];
                      if (file) handleUploadFile(file);
                    }}
                    className={`soft-card rounded-[24px] px-6 sm:px-8 py-6 flex flex-col justify-between transition-all relative ${
                      isDragOver ? "ring-2 ring-[#7E74EE] bg-[#F8F7FE]" : ""
                    }`}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="audio/*,video/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadFile(f);
                        e.target.value = "";
                      }}
                    />

                    {/* Status row */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3.5">
                        <span
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-semibold ${statusPill.bg} ${statusPill.text}`}
                        >
                          <span className={`w-[6px] h-[6px] rounded-full ${statusPill.dot}`} />
                          {statusPill.label}
                        </span>
                        <span className="text-[26px] sm:text-[28px] font-bold tracking-[-0.03em] text-[#242424] tabular-nums leading-none">
                          {formatTimer(elapsedSec)}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setLangMenuOpen((v) => !v)}
                          className="bg-[#F0EFFD] hover:bg-[#E4E2FC] text-[#55536A] text-[11.5px] font-medium px-3 py-1 rounded-full transition-colors cursor-pointer whitespace-nowrap"
                        >
                          {activeLanguageBadge}
                        </button>
                        <span className="bg-[#F0EFFD] text-[#55536A] text-[11.5px] font-medium px-3 py-1 rounded-full whitespace-nowrap tabular-nums">
                          {uniqueActiveSpeakers.length}{" "}
                          {uniqueActiveSpeakers.length === 1 ? "speaker" : "speakers"}
                        </span>
                      </div>
                    </div>

                    {/* Model download progress bar */}
                    {downloadLabel && (
                      <div className="mt-4 rounded-[12px] bg-[#F3F2FE] border border-[#7E74EE]/15 px-3.5 py-2.5 space-y-1.5 text-[12px] text-[#4F46BA]">
                        <div className="flex items-center justify-between gap-3">
                          <span className="inline-flex items-center gap-2 truncate">
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                            <span className="truncate">
                              Downloading language pack ({downloadLabel})...
                            </span>
                          </span>
                          <span className="font-semibold tabular-nums shrink-0">{downloadPct}%</span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-[#E4E2FC] overflow-hidden">
                          <div
                            className="h-full bg-[#7E74EE] rounded-full transition-[width] duration-150"
                            style={{ width: `${downloadPct}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {/* Error banner */}
                    {errorMessage && (
                      <div className="mt-4 rounded-[12px] bg-[#FDECEE] border border-[#C42B3E]/15 px-3.5 py-2.5 flex items-start justify-between gap-3 text-[12.5px] text-[#C42B3E]">
                        <span className="flex items-start gap-2">
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                          <span>{errorMessage}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setErrorMessage(null)}
                          className="text-[#C42B3E]/70 hover:text-[#C42B3E] cursor-pointer shrink-0"
                          aria-label="Dismiss error"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    {/* Real live waveform */}
                    <div className="my-5">
                      <WaveformVisualizer
                        isRecording={engineStatus === "recording"}
                        isPaused={engineStatus === "paused"}
                        liveBars={liveBars}
                      />
                    </div>

                    {/* Real timestamped speaker-segmented transcript */}
                    <div className="min-h-[160px] max-h-[280px] overflow-y-auto space-y-2.5 pr-1">
                      {segments.length === 0 && !partialText ? (
                        <div className="py-10 text-center">
                          <p className="text-[15px] font-medium text-[#55536A]">
                            {engineStatus === "recording"
                              ? "Listening..."
                              : engineStatus === "transcribing_file"
                                ? `Transcribing audio file (${fileProgressPct}%)...`
                                : "No recording active"}
                          </p>
                          <p className="text-[12.5px] text-[#7F7C94] mt-1">
                            Click the microphone button or drop an audio/video file here. Speech segments cut automatically on pauses with timestamps.
                          </p>
                        </div>
                      ) : (
                        <>
                          {segments.map((seg) => (
                            <div
                              key={seg.id}
                              className="rounded-[13px] bg-[#F8F7FE] border border-[#7E74EE]/10 px-3.5 py-2.5"
                            >
                              <div className="flex items-center justify-between gap-2 mb-1">
                                {editingLiveSpeaker === seg.speaker ? (
                                  <form
                                    onSubmit={(e) => {
                                      e.preventDefault();
                                      handleRenameLiveSpeaker(seg.speaker, liveSpeakerDraft);
                                    }}
                                  >
                                    <input
                                      type="text"
                                      autoFocus
                                      value={liveSpeakerDraft}
                                      onChange={(e) => setLiveSpeakerDraft(e.target.value)}
                                      onBlur={() => handleRenameLiveSpeaker(seg.speaker, liveSpeakerDraft)}
                                      onKeyDown={(e) => {
                                        if (e.key === "Escape") setEditingLiveSpeaker(null);
                                      }}
                                      className="h-6 px-2 rounded-[6px] bg-white border border-[#7E74EE]/35 text-[12px] font-semibold text-[#242424] focus:outline-none focus:ring-2 focus:ring-[#7E74EE]/20 w-36"
                                    />
                                  </form>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingLiveSpeaker(seg.speaker);
                                      setLiveSpeakerDraft(seg.speaker);
                                    }}
                                    title="Click to rename speaker"
                                    className="group inline-flex items-center gap-1 text-[12px] font-semibold text-[#242424] hover:text-[#4F46BA] cursor-pointer"
                                  >
                                    {seg.speaker}
                                    <Pencil className="w-2.5 h-2.5 opacity-0 group-hover:opacity-100 transition-opacity" />
                                  </button>
                                )}
                                <span className="text-[11px] font-medium tabular-nums text-[#7F7C94] bg-white px-2 py-0.5 rounded-full border border-[#7E74EE]/12">
                                  {formatTimer(seg.startSec)} – {formatTimer(seg.endSec)}
                                </span>
                              </div>
                              <p className="text-[15.5px] leading-[1.52] text-[#32313F]">
                                {renderTranscriptText(seg.text)}
                              </p>
                            </div>
                          ))}

                          {partialText && (
                            <div className="rounded-[13px] bg-[#F3F2FE]/70 px-3.5 py-2.5">
                              <span className="text-[11px] font-medium text-[#7F7C94] block mb-0.5">
                                Speaking...
                              </span>
                              <p className="text-[15.5px] leading-[1.5] text-[#55536A]">
                                {partialText}
                              </p>
                            </div>
                          )}
                        </>
                      )}
                    </div>

                    {/* Refinement chips */}
                    <div className="flex flex-wrap items-center gap-2 mt-5 relative">
                      <button
                        type="button"
                        onClick={() => setShowFillerStrike((v) => !v)}
                        className="bg-[#FFF3D6] hover:bg-[#FDE8B8] text-[#8A5A00] text-[11.5px] font-semibold px-3 py-1 rounded-full transition-colors cursor-pointer whitespace-nowrap tabular-nums"
                      >
                        {fillerCount} filler {fillerCount === 1 ? "word" : "words"} removed
                      </button>
                      <button
                        type="button"
                        onClick={() => setSmartPunctuation((v) => !v)}
                        className={`text-[11.5px] font-medium px-3 py-1 rounded-full transition-colors cursor-pointer whitespace-nowrap ${
                          smartPunctuation
                            ? "bg-[#F0EFFD] text-[#55536A] hover:bg-[#E4E2FC]"
                            : "bg-[#F7F6FE] text-[#8A889B] line-through"
                        }`}
                      >
                        Smart punctuation
                      </button>
                      <button
                        type="button"
                        onClick={() => setContactsPopoverOpen((v) => !v)}
                        className="bg-[#F0EFFD] hover:bg-[#E4E2FC] text-[#55536A] text-[11.5px] font-medium px-3 py-1 rounded-full transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Names spelled from your contacts ({contacts.length})
                      </button>

                      {contactsPopoverOpen && (
                        <div className="absolute left-0 bottom-9 w-72 soft-card rounded-[16px] p-3.5 z-30 space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[12.5px] font-semibold text-[#242424]">
                              Contact spelling dictionary
                            </span>
                            <button
                              type="button"
                              onClick={() => setContactsPopoverOpen(false)}
                              className="text-[#7F7C94] hover:text-[#242424] cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          {contacts.length === 0 ? (
                            <p className="text-[11.5px] text-[#7F7C94]">
                              Add names to improve spelling accuracy in your notes and summaries.
                            </p>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {contacts.map((c) => (
                                <span
                                  key={c.id}
                                  className="text-[11.5px] bg-[#ECEBFE] text-[#4F46BA] px-2.5 py-0.5 rounded-full"
                                >
                                  {c.name}
                                </span>
                              ))}
                            </div>
                          )}
                          <form
                            onSubmit={async (e) => {
                              e.preventDefault();
                              const name = quickContact.trim();
                              if (name) {
                                await handleAddContact(name);
                                setQuickContact("");
                              }
                            }}
                            className="flex gap-1.5"
                          >
                            <input
                              type="text"
                              value={quickContact}
                              onChange={(e) => setQuickContact(e.target.value)}
                              placeholder="Add name..."
                              className="flex-1 h-8 px-2.5 rounded-[9px] bg-[#F7F6FE] border border-[#7E74EE]/18 text-[12px] text-[#242424] placeholder:text-[#8A889B] focus:outline-none focus:ring-2 focus:ring-[#7E74EE]/25"
                            />
                            <button
                              type="submit"
                              className="fluent-btn-primary h-8 px-2.5 rounded-[9px] cursor-pointer"
                              aria-label="Add contact"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </form>
                        </div>
                      )}
                    </div>

                    {/* Transport Controls */}
                    <div className="flex flex-col items-center mt-6">
                      <div className="flex items-center justify-center gap-5">
                        <button
                          type="button"
                          onClick={handleDiscard}
                          disabled={isBusy}
                          title="Discard recording (Esc)"
                          aria-label="Discard recording"
                          className="w-[46px] h-[46px] rounded-full bg-[#F0EFFD] hover:bg-[#E4E2FC] text-[#4F46BA] flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40"
                        >
                          <X className="w-[18px] h-[18px]" strokeWidth={1.8} />
                        </button>

                        {isLive ? (
                          <button
                            type="button"
                            onClick={handleStopAndSummarize}
                            title="Stop recording & create summary"
                            aria-label="Stop recording and summarize"
                            className={`relative w-[72px] h-[72px] rounded-full text-white flex items-center justify-center active:scale-[0.97] transition-all cursor-pointer ${
                              engineStatus === "recording"
                                ? "bg-[#DC4C42] hover:bg-[#C63D34] shadow-[0_14px_34px_rgba(220,76,66,0.42)] ring-4 ring-[#DC4C42]/25"
                                : "bg-[#D97706] hover:bg-[#C26904] shadow-[0_14px_30px_rgba(217,119,6,0.32)] ring-4 ring-[#D97706]/20"
                            }`}
                          >
                            {engineStatus === "recording" && (
                              <span className="absolute inset-0 rounded-full bg-[#DC4C42]/30 animate-ping pointer-events-none" />
                            )}
                            <Square className="w-[19px] h-[19px] fill-white relative z-10" strokeWidth={2} />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={handleStartRecording}
                            disabled={isBusy}
                            title="Start recording"
                            aria-label="Start recording"
                            className="fluent-btn-primary w-[72px] h-[72px] rounded-full active:scale-[0.97] flex items-center justify-center transition-all cursor-pointer disabled:opacity-60"
                          >
                            {isBusy ? (
                              <Loader2 className="w-[22px] h-[22px] animate-spin" />
                            ) : (
                              <Mic className="w-[22px] h-[22px]" strokeWidth={2} />
                            )}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={handleTogglePause}
                          disabled={isBusy}
                          title={engineStatus === "paused" ? "Resume (Space)" : "Pause (Space)"}
                          aria-label={engineStatus === "paused" ? "Resume recording" : "Pause recording"}
                          className="w-[46px] h-[46px] rounded-full bg-[#F0EFFD] hover:bg-[#E4E2FC] text-[#4F46BA] flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40"
                        >
                          {engineStatus === "paused" ? (
                            <Play className="w-[17px] h-[17px] ml-0.5" strokeWidth={1.8} />
                          ) : (
                            <Pause className="w-[17px] h-[17px]" strokeWidth={1.8} />
                          )}
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 mt-4 text-[11.5px] text-[#7F7C94]">
                        <span>
                          {isLive
                            ? "Press space to pause · Esc to discard"
                            : "Press space to record · Esc to clear"}
                        </span>
                        <span aria-hidden="true">·</span>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => fileInputRef.current?.click()}
                          className="inline-flex items-center gap-1 hover:text-[#4F46BA] transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <Upload className="w-3 h-3" />
                          Upload audio / video
                        </button>
                        {!isLive && segments.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={handleStopAndSummarize}
                              className="inline-flex items-center gap-1 text-[#4F46BA] font-medium hover:underline cursor-pointer disabled:opacity-50"
                            >
                              <Sparkles className="w-3 h-3" />
                              Summarize now
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </section>

                  {/* Recent recordings (real empty state when none exist) */}
                  <section className="flex flex-col gap-3">
                    <h2 className="text-[14.5px] font-semibold tracking-[-0.01em] text-[#242424] px-1">
                      Recent recordings
                    </h2>

                    {dataLoading ? (
                      <div className="soft-card rounded-[20px] p-6 text-center text-[13px] text-[#7F7C94]">
                        Loading your recordings...
                      </div>
                    ) : notes.length === 0 ? (
                      <div className="soft-card rounded-[20px] px-6 py-8 text-center">
                        <p className="text-[14px] font-semibold text-[#242424]">
                          No recordings yet
                        </p>
                        <p className="text-[12.5px] text-[#7F7C94] mt-1">
                          Your completed meetings, phone calls, and podcast summaries will appear here.
                        </p>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2.5">
                        {notes.slice(0, 6).map((note) => {
                          const timeStr = new Date(note.createdAt).toLocaleTimeString([], {
                            hour: "numeric",
                            minute: "2-digit",
                          });
                          return (
                            <div
                              key={note.id}
                              onClick={() => setOpenedNoteId(note.id)}
                              className={`soft-card rounded-[20px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-4 hover:shadow-[0_12px_30px_rgba(79,70,186,0.12)] transition-all cursor-pointer ${
                                note.completed ? "bg-[#F7F6FE]/80 shadow-none border-[#7E74EE]/10" : ""
                              }`}
                            >
                              <div className="flex items-center gap-3.5 min-w-0">
                                <div
                                  className={`w-10 h-10 rounded-[12px] bg-[#F3F2FE] flex items-center justify-center shrink-0 ${
                                    note.completed ? "opacity-55" : ""
                                  }`}
                                >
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
                                    className={`text-[14.5px] font-semibold leading-snug truncate ${
                                      note.completed ? "text-[#8A889B]" : "text-[#242424]"
                                    }`}
                                  >
                                    {note.title}
                                  </div>
                                  <div className="flex items-center gap-2 text-[11.5px] text-[#7F7C94] tabular-nums mt-0.5">
                                    <Clock className="w-3 h-3 shrink-0" />
                                    <span>
                                      {timeStr} · {formatDurationShort(note.durationSeconds)}
                                    </span>
                                    <span className="bg-[#ECEBFE] text-[#4F46BA] text-[10.5px] font-medium px-2 py-[1px] rounded-full">
                                      {note.category}
                                    </span>
                                    <span className="hidden sm:inline">
                                      {note.segments.length} seg
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleToggleNoteComplete(note.id);
                                }}
                                aria-label={note.completed ? "Mark incomplete" : "Mark complete"}
                                className={`w-[24px] h-[24px] rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                                  note.completed
                                    ? "bg-[#7E74EE] text-white"
                                    : "border-[1.5px] border-[#C9C5EF] bg-white hover:border-[#7E74EE]"
                                }`}
                              >
                                {note.completed && <Check className="w-3 h-3" strokeWidth={2.8} />}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                </>
              ) : activeView === "notes" ? (
                <NotesLibraryView
                  title="All Notes"
                  notes={notes}
                  onOpenNote={(n) => setOpenedNoteId(n.id)}
                  onToggleComplete={handleToggleNoteComplete}
                  onDeleteNote={handleDeleteNote}
                />
              ) : activeView === "graph" ? (
                <GraphRagView
                  graph={graphData}
                  isLoading={graphLoading}
                  isRebuilding={graphRebuilding}
                  onRefresh={loadGraph}
                  onRebuild={handleRebuildGraph}
                  onOpenNoteById={(id) => setOpenedNoteId(id)}
                  onAskAboutEntity={(prompt, noteIds) => {
                    setChatPrefill({ prompt, taggedIds: noteIds });
                    setActiveView("home");
                  }}
                />
              ) : activeView === "styles" ? (
                <StylesView
                  styles={WRITING_STYLES}
                  selectedStyleId={user.selectedStyleId}
                  onSelectStyle={(id) => handleUpdatePreferences({ selectedStyleId: id })}
                />
              ) : activeView === "devices" ? (
                <DevicesView
                  selectedMicId={selectedMicId}
                  selectedSpeakerId={selectedSpeakerId}
                  onChangeMicId={setSelectedMicId}
                  onChangeSpeakerId={setSelectedSpeakerId}
                />
              ) : activeView === "integrations" ? (
                <IntegrationsView
                  onPreloadModel={handlePreloadModel}
                  loadedModels={loadedModels}
                  downloadingFile={downloadingFile}
                  downloadPct={downloadPct}
                />
              ) : activeView === "account" ? (
                <AccountView
                  user={user}
                  avatarUrl={avatarUrl}
                  onUploadAvatar={handleUploadAvatar}
                  onRemoveAvatar={handleRemoveAvatar}
                  onUpdateAccount={handleUpdateAccount}
                  onChangePassword={handleChangePassword}
                  onLogout={handleLogout}
                />
              ) : activeView === "settings" ? (
                <SettingsView
                  contacts={contacts}
                  onAddContact={handleAddContact}
                  onRemoveContact={handleRemoveContact}
                  smartPunctuation={smartPunctuation}
                  onChangeSmartPunctuation={setSmartPunctuation}
                  showFillerStrike={showFillerStrike}
                  onChangeShowFillerStrike={setShowFillerStrike}
                  workspacePath={user.workspacePath || user.defaultWorkspacePath || ""}
                  defaultWorkspacePath={user.defaultWorkspacePath || ""}
                  onSaveWorkspacePath={(nextPath) =>
                    handleUpdatePreferences({ workspacePath: nextPath })
                  }
                  onOpenAccount={() => setActiveView("account")}
                  onOpenDevices={() => setActiveView("devices")}
                />
              ) : (
                <NotesLibraryView
                  title={activeFolder?.name || "Folder"}
                  folder={activeFolder}
                  notes={notes.filter((n) => activeFolder && n.folderId === activeFolder.id)}
                  onOpenNote={(n) => setOpenedNoteId(n.id)}
                  onToggleComplete={handleToggleNoteComplete}
                  onDeleteNote={handleDeleteNote}
                />
              )}
            </div>

            {/* Right Panel (only on Recordings view so Chat & GraphRAG get full breathing room) */}
            {activeView === "recordings" && (
              <RightPanel
                outputMode={outputMode}
                onChangeOutputMode={setOutputMode}
                outlineItems={outlineItems}
                isRecording={engineStatus === "recording"}
                isOutlineLoading={isOutlineLoading}
              />
            )}
          </div>
        </main>
      </div>

      {/* Editable Document Modal with Oscilloscope Segmented Player & AI Correction Diffs */}
      {openedNote && (
        <DocumentModal
          note={openedNote}
          token={token}
          speakerDeviceId={selectedSpeakerId}
          onClose={() => setOpenedNoteId(null)}
          onDelete={handleDeleteNote}
          onUpdateTitle={handleUpdateNoteTitle}
          onRenameSpeaker={handleRenameNoteSpeaker}
          onToggleActionDone={handleToggleActionDone}
          onResummarize={handleResummarizeNote}
          onSuggestCorrections={handleSuggestCorrections}
          onApplyCorrection={handleApplyCorrection}
          onBulkCorrections={handleBulkCorrections}
          onIndexGraph={handleIndexNoteGraph}
          isResummarizing={isResummarizing}
          isCheckingCorrections={checkingCorrections}
          isIndexingGraph={indexingNoteId === openedNote.id}
        />
      )}

      {/* Quick Search Modal */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] bg-[#2E295E]/25 backdrop-blur-[3px] p-4"
          onClick={() => setSearchOpen(false)}
        >
          <div
            className="soft-card rounded-[22px] w-full max-w-[520px] overflow-hidden bg-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[#7E74EE]/12">
              <Search className="w-4 h-4 text-[#7F7C94] shrink-0" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search notes, people, topics..."
                className="flex-1 text-[14px] text-[#242424] placeholder:text-[#8A889B] focus:outline-none bg-transparent"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="text-[11px] text-[#4F46BA] bg-[#F0EFFD] px-2 py-0.5 rounded-[6px] cursor-pointer"
              >
                Esc
              </button>
            </div>

            <div className="max-h-[320px] overflow-y-auto p-2 space-y-1">
              {searchResults.length === 0 ? (
                <div className="py-8 text-center text-[13px] text-[#7F7C94]">
                  No matching notes found.
                </div>
              ) : (
                searchResults.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      setOpenedNoteId(n.id);
                      setSearchOpen(false);
                      setSearchQuery("");
                    }}
                    className="w-full px-3 py-2.5 rounded-[12px] hover:bg-[#F3F2FE] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-semibold text-[#242424] truncate">
                        {n.title}
                      </div>
                      <div className="text-[11.5px] text-[#7F7C94] truncate">
                        {n.speakers.join(", ")} · {n.category}
                      </div>
                    </div>
                    <span className="text-[11px] text-[#7F7C94] tabular-nums shrink-0">
                      {formatDurationShort(n.durationSeconds)}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
