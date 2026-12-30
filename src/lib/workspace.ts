import fs from "fs";
import os from "os";
import path from "path";
import type {
  FormattedDocument,
  OutlineHighlight,
  TranscriptCorrection,
  TranscriptSegment,
} from "../types";

export const DEFAULT_WORKSPACE_DIR = path.resolve(os.homedir(), "notulenin_workspace");

export interface MeetingFilesPayload {
  id: string;
  title: string;
  category: string;
  outputMode: string;
  languageLabel: string;
  durationSeconds: number;
  wordCount: number;
  fillerWordsRemoved: number;
  speakers: string[];
  segments: TranscriptSegment[];
  rawTranscript: string;
  outlineHighlights: OutlineHighlight[];
  document: Partial<FormattedDocument>;
  corrections: TranscriptCorrection[];
  source: string;
  audioFileName?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MeetingFilesReadResult {
  rawTranscript: string;
  segments: TranscriptSegment[];
  document: Partial<FormattedDocument>;
  outlineHighlights: OutlineHighlight[];
  corrections: TranscriptCorrection[];
  speakers: string[];
}

export function resolveUserWorkspaceRoot(customPath?: string | null): string {
  const raw = typeof customPath === "string" ? customPath.trim() : "";
  if (!raw || raw.includes("\0")) return DEFAULT_WORKSPACE_DIR;
  try {
    return path.resolve(raw);
  } catch {
    return DEFAULT_WORKSPACE_DIR;
  }
}

export function validateAndPrepareWorkspace(
  inputPath: string,
): { ok: true; resolved: string } | { ok: false; error: string } {
  const raw = inputPath.trim();
  if (!raw) {
    return { ok: false, error: "Workspace folder path cannot be empty." };
  }
  if (raw.includes("\0")) {
    return { ok: false, error: "Workspace folder path contains invalid characters." };
  }
  if (!path.isAbsolute(raw)) {
    return {
      ok: false,
      error: "Please enter a full folder path (for example: C:\\Users\\Name\\notulenin_workspace or /home/name/notulenin_workspace).",
    };
  }
  const resolved = path.resolve(raw);
  try {
    fs.mkdirSync(resolved, { recursive: true });
    const probe = path.join(resolved, `.notulenin_write_test_${Date.now()}`);
    fs.writeFileSync(probe, "ok", "utf8");
    fs.unlinkSync(probe);
    return { ok: true, resolved };
  } catch {
    return {
      ok: false,
      error: "Cannot create or write to that folder. Check the path and folder permissions.",
    };
  }
}

function ensureDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function slugifyTitle(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return slug || "meeting";
}

export function buildMeetingFolderName(title: string, noteId: string, createdAt: string): string {
  const datePart = /^\d{4}-\d{2}-\d{2}/.test(createdAt)
    ? createdAt.slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  const shortId = noteId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8) || "note";
  return `${datePart}_${slugifyTitle(title)}_${shortId}`;
}

export function getMeetingFolderPath(workspaceRoot: string, folderName: string): string | null {
  const root = path.resolve(workspaceRoot);
  const safeFolder = path.basename(folderName);
  if (!safeFolder || safeFolder === "." || safeFolder === "..") return null;
  const full = path.resolve(root, safeFolder);
  if (!full.startsWith(root + path.sep)) return null;
  return full;
}

function formatTimerLabel(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

function renderMinutesMarkdown(payload: MeetingFilesPayload): string {
  const doc = payload.document || {};
  const lines: string[] = [
    `# ${payload.title}`,
    "",
    `- **Date**: ${payload.createdAt}`,
    `- **Category**: ${payload.category}`,
    `- **Duration**: ${formatTimerLabel(payload.durationSeconds)}`,
    `- **Language**: ${payload.languageLabel}`,
    `- **Speakers**: ${payload.speakers.length ? payload.speakers.join(", ") : "Unknown 1"}`,
    "",
  ];

  if (doc.executiveSummary) {
    lines.push("## Summary", "", doc.executiveSummary, "");
  }
  if (payload.outputMode === "email" && doc.emailBody) {
    lines.push("## Email Draft", "", `**Subject:** ${doc.emailSubject || payload.title}`, "", doc.emailBody, "");
  }
  if (doc.keyDecisions && doc.keyDecisions.length > 0) {
    lines.push("## Key Decisions", "", ...doc.keyDecisions.map((d) => `- ${d}`), "");
  }
  if (doc.actionItems && doc.actionItems.length > 0) {
    lines.push(
      "## Action Items",
      "",
      ...doc.actionItems.map(
        (a) => `- [${a.done ? "x" : " "}] ${a.task} (Owner: ${a.owner}, Due: ${a.dueDate}, Priority: ${a.priority})`,
      ),
      "",
    );
  }
  if (doc.agendaTopics && doc.agendaTopics.length > 0) {
    lines.push("## Discussion Points", "");
    for (const t of doc.agendaTopics) {
      lines.push(`### ${t.timestampLabel ? `[${t.timestampLabel}] ` : ""}${t.topic}`, "", t.summary, "");
    }
  }
  if (doc.keyQuotes && doc.keyQuotes.length > 0) {
    lines.push("## Notable Quotes", "", ...doc.keyQuotes.map((q) => `> "${q}"`), "");
  }
  if (doc.qaPairs && doc.qaPairs.length > 0) {
    lines.push("## Q&A", "");
    for (const qa of doc.qaPairs) {
      lines.push(`**Q:** ${qa.question}`, `**A:** ${qa.answer}`, "");
    }
  }
  if (doc.openQuestions && doc.openQuestions.length > 0) {
    lines.push("## Open Questions", "", ...doc.openQuestions.map((q) => `- ${q}`), "");
  }
  if (doc.nextSteps && doc.nextSteps.length > 0) {
    lines.push("## Next Steps", "", ...doc.nextSteps.map((s) => `- ${s}`), "");
  }
  if (payload.rawTranscript) {
    lines.push("## Transcript", "", payload.rawTranscript, "");
  }

  return lines.join("\n").trim() + "\n";
}

export function writeMeetingFiles(
  workspaceRoot: string,
  folderName: string,
  payload: MeetingFilesPayload,
): boolean {
  const dir = getMeetingFolderPath(workspaceRoot, folderName);
  if (!dir) return false;
  ensureDir(dir);

  const transcriptText =
    payload.rawTranscript ||
    payload.segments
      .map((s) => `[${formatTimerLabel(s.startSec)} – ${formatTimerLabel(s.endSec)}] ${s.speaker}: ${s.text}`)
      .join("\n");

  const safePayload: MeetingFilesPayload = {
    ...payload,
    rawTranscript: transcriptText,
  };

  fs.writeFileSync(path.join(dir, "transcript.txt"), transcriptText, "utf8");
  fs.writeFileSync(path.join(dir, "minutes.md"), renderMinutesMarkdown(safePayload), "utf8");
  fs.writeFileSync(
    path.join(dir, "segments.json"),
    JSON.stringify(
      {
        speakers: payload.speakers,
        segments: payload.segments,
        corrections: payload.corrections,
      },
      null,
      2,
    ),
    "utf8",
  );
  fs.writeFileSync(
    path.join(dir, "document.json"),
    JSON.stringify(
      {
        document: payload.document,
        outlineHighlights: payload.outlineHighlights,
      },
      null,
      2,
    ),
    "utf8",
  );
  fs.writeFileSync(
    path.join(dir, "metadata.json"),
    JSON.stringify(
      {
        id: payload.id,
        title: payload.title,
        category: payload.category,
        outputMode: payload.outputMode,
        languageLabel: payload.languageLabel,
        durationSeconds: payload.durationSeconds,
        wordCount: payload.wordCount,
        fillerWordsRemoved: payload.fillerWordsRemoved,
        speakers: payload.speakers,
        source: payload.source,
        audioFileName: payload.audioFileName || null,
        createdAt: payload.createdAt,
        updatedAt: payload.updatedAt,
      },
      null,
      2,
    ),
    "utf8",
  );

  return true;
}

export function readMeetingFiles(
  workspaceRoot: string,
  folderName?: string | null,
): MeetingFilesReadResult | null {
  if (!folderName) return null;
  const dir = getMeetingFolderPath(workspaceRoot, folderName);
  if (!dir || !fs.existsSync(dir)) return null;

  let rawTranscript = "";
  let segments: TranscriptSegment[] = [];
  let corrections: TranscriptCorrection[] = [];
  let speakers: string[] = [];
  let document: Partial<FormattedDocument> = {};
  let outlineHighlights: OutlineHighlight[] = [];

  try {
    const tPath = path.join(dir, "transcript.txt");
    if (fs.existsSync(tPath)) rawTranscript = fs.readFileSync(tPath, "utf8");
  } catch { /* ignore */ }

  try {
    const sPath = path.join(dir, "segments.json");
    if (fs.existsSync(sPath)) {
      const parsed = JSON.parse(fs.readFileSync(sPath, "utf8"));
      if (Array.isArray(parsed.segments)) segments = parsed.segments;
      if (Array.isArray(parsed.corrections)) corrections = parsed.corrections;
      if (Array.isArray(parsed.speakers)) speakers = parsed.speakers;
    }
  } catch { /* ignore */ }

  try {
    const dPath = path.join(dir, "document.json");
    if (fs.existsSync(dPath)) {
      const parsed = JSON.parse(fs.readFileSync(dPath, "utf8"));
      if (parsed.document && typeof parsed.document === "object") document = parsed.document;
      if (Array.isArray(parsed.outlineHighlights)) outlineHighlights = parsed.outlineHighlights;
    }
  } catch { /* ignore */ }

  return {
    rawTranscript,
    segments,
    corrections,
    speakers,
    document,
    outlineHighlights,
  };
}

export function writeMeetingAudio(
  workspaceRoot: string,
  folderName: string,
  ext: string,
  buffer: Buffer,
  previousAudioFileName?: string | null,
): string | null {
  const dir = getMeetingFolderPath(workspaceRoot, folderName);
  if (!dir) return null;
  ensureDir(dir);

  const safeExt = ext.replace(/[^a-z0-9]/gi, "").toLowerCase() || "wav";
  const fileName = `audio.${safeExt}`;
  const fullPath = path.resolve(dir, fileName);
  if (!fullPath.startsWith(dir + path.sep)) return null;

  fs.writeFileSync(fullPath, buffer);

  if (previousAudioFileName && previousAudioFileName !== fileName) {
    const oldPath = path.resolve(dir, path.basename(previousAudioFileName));
    if (oldPath.startsWith(dir + path.sep) && fs.existsSync(oldPath)) {
      try { fs.unlinkSync(oldPath); } catch { /* ignore */ }
    }
  }
  return fileName;
}

export function resolveMeetingAudioPath(
  workspaceRoot: string,
  folderName?: string | null,
  audioFileName?: string | null,
): string | null {
  if (!folderName || !audioFileName) return null;
  const dir = getMeetingFolderPath(workspaceRoot, folderName);
  if (!dir) return null;
  const safeName = path.basename(audioFileName);
  const fullPath = path.resolve(dir, safeName);
  if (!fullPath.startsWith(dir + path.sep)) return null;
  if (!fs.existsSync(fullPath)) return null;
  return fullPath;
}

export function deleteMeetingFolder(workspaceRoot: string, folderName?: string | null): void {
  if (!folderName) return;
  const dir = getMeetingFolderPath(workspaceRoot, folderName);
  if (!dir || !fs.existsSync(dir)) return;
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // ignore cleanup error
  }
}

export function checkWorkspaceWritable(workspaceRoot: string): boolean {
  try {
    ensureDir(workspaceRoot);
    fs.accessSync(workspaceRoot, fs.constants.W_OK | fs.constants.R_OK);
    return true;
  } catch {
    return false;
  }
}
