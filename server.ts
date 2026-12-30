import express, { type Request, type Response, type NextFunction } from "express";
import fs from "fs";
import path from "path";
import os from "os";
import crypto from "crypto";
import dotenv from "dotenv";
import { Readable } from "stream";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { GoogleGenAI } from "@google/genai";
import { AUDIO_DIR, AVATARS_DIR, db, ensureDataDirs } from "./src/db/index";
import { chatMessages, chatSessions, contacts, folders, notes, sessions, users } from "./src/db/schema";
import {
  getGraphPayload,
  indexNoteIntoGraph,
  recomputeCommunitiesAndDegrees,
  retrieveGraphRagContext,
} from "./src/lib/graphRag";
import { createInteractionWithFallback, getSafeAiError } from "./src/lib/gemini";
import {
  DEFAULT_WORKSPACE_DIR,
  buildMeetingFolderName,
  checkWorkspaceWritable,
  deleteMeetingFolder,
  readMeetingFiles,
  resolveMeetingAudioPath,
  resolveUserWorkspaceRoot,
  validateAndPrepareWorkspace,
  writeMeetingAudio,
  writeMeetingFiles,
} from "./src/lib/workspace";
import type { FormattedDocument, OutlineHighlight, TranscriptCorrection, TranscriptSegment } from "./src/types";

dotenv.config();
ensureDataDirs();

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === "production";

app.use(express.json({ limit: "4mb" }));

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

const TINYASR_UPSTREAM = "https://raw.githubusercontent.com/dkaraush/tinyasr/main/models";
const CACHE_DIR = path.resolve(os.tmpdir(), "notulenin-tinyasr-cache");

const ALLOWED_TINYASR_MODELS = new Set([
  "tinylid.bin.gz",
  "silero_vad.onnx.gz",
  "tinypar.tpar.gz",
  "id-ms.tzf.gz",
  "en-ru-uk.tzf.gz",
  "en-es-it-pt.tzf.gz",
  "fr-de.tzf.gz",
  "zh.tzf.gz",
  "ja.tzf.gz",
  "ko.tzf.gz",
  "vi.tzf.gz",
  "th-lo.tzf.gz",
  "ar.tzf.gz",
  "hi-mr-ur.tzf.gz",
  "tr-az.tzf.gz",
  "pl-cs-sk.tzf.gz",
  "nl-sv-no-da-is-af.tzf.gz",
  "bg-sr-hr-bs-sl-mk.tzf.gz",
  "hu-fi-et.tzf.gz",
  "ro-sq.tzf.gz",
  "el.tzf.gz",
  "he.tzf.gz",
  "fa.tzf.gz",
  "uz.tzf.gz",
  "en-km.tzf.gz",
  "my.tzf.gz",
  "kk-ky.tzf.gz",
  "gu-bn-pa-si-or-as.tzf.gz",
  "ta-te-kn-ml.tzf.gz",
  "ka-hy.tzf.gz",
  "yue.tzf.gz",
  "lt-lv.tzf.gz",
  "ku.tzf.gz",
  "tt-ba.tzf.gz",
  "mn.tzf.gz",
  "tg.tzf.gz",
  "tk.tzf.gz",
  "am.tzf.gz",
  "be.tzf.gz",
  "bn.tzf.gz",
]);

const ALLOWED_MODES = new Set([
  "meeting_notes",
  "todo_list",
  "email",
  "clean_transcript",
  "phone_call",
  "podcast_radio",
  "interview_qa",
]);

const ALLOWED_AUDIO_EXT: Record<string, string> = {
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/mp4": "m4a",
  "audio/m4a": "m4a",
  "audio/x-m4a": "m4a",
  "audio/webm": "webm",
  "video/webm": "webm",
  "audio/ogg": "ogg",
  "video/mp4": "mp4",
};

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

// Password hashing using scrypt + random salt
function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function createSession(userId: string): string {
  const token = crypto.randomBytes(32).toString("hex");
  const now = Date.now();
  db.insert(sessions)
    .values({
      id: crypto.randomUUID(),
      userId,
      tokenHash: hashToken(token),
      expiresAt: now + SESSION_TTL_MS,
      createdAt: new Date(now).toISOString(),
    })
    .run();
  return token;
}

interface AuthedUser {
  id: string;
  username: string;
  displayName: string;
  email: string;
  jobTitle: string;
  bio: string;
  selectedStyleId: string;
  hasAvatar: boolean;
  avatarVersion: string | null;
  workspacePath: string;
  defaultWorkspacePath: string;
  createdAt: string;
}

function serializeUser(row: {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  jobTitle: string | null;
  bio: string | null;
  selectedStyleId: string;
  avatarFileName: string | null;
  workspacePath?: string | null;
  createdAt: string;
}): AuthedUser {
  return {
    id: row.id,
    username: row.username,
    displayName: row.displayName,
    email: row.email || "",
    jobTitle: row.jobTitle || "",
    bio: row.bio || "",
    selectedStyleId: row.selectedStyleId,
    hasAvatar: Boolean(row.avatarFileName),
    avatarVersion: row.avatarFileName || null,
    workspacePath: resolveUserWorkspaceRoot(row.workspacePath),
    defaultWorkspacePath: DEFAULT_WORKSPACE_DIR,
    createdAt: row.createdAt,
  };
}

function detectImageFormat(buf: Buffer): { ext: string; mime: string } | null {
  if (buf.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: "png", mime: "image/png" };
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }
  // GIF: GIF87a or GIF89a
  const head6 = buf.subarray(0, 6).toString("ascii");
  if (head6 === "GIF87a" || head6 === "GIF89a") {
    return { ext: "gif", mime: "image/gif" };
  }
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { ext: "webp", mime: "image/webp" };
  }
  return null;
}

interface AuthedRequest extends Request {
  user?: AuthedUser;
  sessionToken?: string;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  const now = Date.now();
  const sessionRow = db
    .select()
    .from(sessions)
    .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, now)))
    .get();

  if (!sessionRow) {
    res.status(401).json({ error: "Session expired or invalid" });
    return;
  }

  const userRow = db
    .select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      email: users.email,
      jobTitle: users.jobTitle,
      bio: users.bio,
      selectedStyleId: users.selectedStyleId,
      avatarFileName: users.avatarFileName,
      workspacePath: users.workspacePath,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.id, sessionRow.userId))
    .get();

  if (!userRow) {
    res.status(401).json({ error: "Account not found" });
    return;
  }

  req.user = serializeUser(userRow);
  req.sessionToken = token;
  next();
}

function ensureDefaultFoldersForUser(userId: string): void {
  const existing = db.select().from(folders).where(eq(folders.userId, userId)).all();
  if (existing.length > 0) return;
  const now = new Date().toISOString();
  const defaults = [
    { name: "Meetings", icon: "briefcase" },
    { name: "Calls", icon: "phone" },
    { name: "Podcasts", icon: "radio" },
    { name: "Journal", icon: "notepad" },
    { name: "Emails", icon: "mail" },
  ];
  for (const d of defaults) {
    db.insert(folders)
      .values({
        id: crypto.randomUUID(),
        userId,
        name: d.name,
        icon: d.icon,
        createdAt: now,
      })
      .run();
  }
}

function getUserWorkspaceRoot(userId: string): string {
  const row = db
    .select({ workspacePath: users.workspacePath })
    .from(users)
    .where(eq(users.id, userId))
    .get();
  return resolveUserWorkspaceRoot(row?.workspacePath);
}

function migrateLegacyNoteToWorkspace(
  row: typeof notes.$inferSelect,
  workspaceRoot: string,
): typeof notes.$inferSelect {
  const hasHeavyDbContent =
    Boolean(row.rawTranscript && row.rawTranscript.length > 0) ||
    (row.segmentsJson && row.segmentsJson !== "[]") ||
    (row.documentJson && row.documentJson !== "{}") ||
    (row.correctionsJson && row.correctionsJson !== "[]");

  const folderName = row.workspaceFolder || buildMeetingFolderName(row.title, row.id, row.createdAt);

  // Move legacy audio file from data/audio/ into the meeting workspace folder if present
  let nextAudioFileName = row.audioFileName;
  if (row.audioFileName && !resolveMeetingAudioPath(workspaceRoot, folderName, row.audioFileName)) {
    const legacyPath = path.resolve(AUDIO_DIR, path.basename(row.audioFileName));
    if (legacyPath.startsWith(AUDIO_DIR + path.sep) && fs.existsSync(legacyPath)) {
      try {
        const ext = path.extname(legacyPath).replace(".", "") || "wav";
        const buf = fs.readFileSync(legacyPath);
        const saved = writeMeetingAudio(workspaceRoot, folderName, ext, buf);
        if (saved) {
          nextAudioFileName = saved;
          try { fs.unlinkSync(legacyPath); } catch { /* ignore */ }
        }
      } catch {
        // leave audio in legacy location if workspace is temporarily unwritable
      }
    }
  }

  if (row.workspaceFolder && !hasHeavyDbContent && nextAudioFileName === row.audioFileName) {
    return row;
  }

  let speakers: string[] = [];
  let segments: TranscriptSegment[] = [];
  let outlineHighlights: OutlineHighlight[] = [];
  let document: Partial<FormattedDocument> = {};
  let corrections: TranscriptCorrection[] = [];

  try { speakers = JSON.parse(row.speakersJson || "[]"); } catch { speakers = []; }
  try { segments = JSON.parse(row.segmentsJson || "[]"); } catch { segments = []; }
  try { outlineHighlights = JSON.parse(row.outlineJson || "[]"); } catch { outlineHighlights = []; }
  try { document = JSON.parse(row.documentJson || "{}"); } catch { document = {}; }
  try { corrections = JSON.parse(row.correctionsJson || "[]"); } catch { corrections = []; }

  const existingDisk = readMeetingFiles(workspaceRoot, folderName);
  const finalSegments = segments.length > 0 ? segments : (existingDisk?.segments || []);
  const finalSpeakers = speakers.length > 0 ? speakers : (existingDisk?.speakers || []);
  const finalRaw = row.rawTranscript || existingDisk?.rawTranscript || "";
  const finalDoc = Object.keys(document || {}).length > 0 ? document : (existingDisk?.document || {});
  const finalOutline = outlineHighlights.length > 0 ? outlineHighlights : (existingDisk?.outlineHighlights || []);
  const finalCorrections = corrections.length > 0 ? corrections : (existingDisk?.corrections || []);

  const wrote = writeMeetingFiles(workspaceRoot, folderName, {
    id: row.id,
    title: row.title,
    category: row.category,
    outputMode: row.outputMode,
    languageLabel: row.languageLabel,
    durationSeconds: row.durationSeconds,
    wordCount: row.wordCount,
    fillerWordsRemoved: row.fillerWordsRemoved,
    speakers: finalSpeakers,
    segments: finalSegments,
    rawTranscript: finalRaw,
    outlineHighlights: finalOutline,
    document: finalDoc,
    corrections: finalCorrections,
    source: row.source,
    audioFileName: nextAudioFileName,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });

  if (!wrote) return row;

  const summaryPreview = String(finalDoc.executiveSummary || finalRaw || "").slice(0, 260);
  db.update(notes)
    .set({
      workspaceFolder: folderName,
      summaryPreview,
      audioFileName: nextAudioFileName,
      rawTranscript: "",
      segmentsJson: "[]",
      outlineJson: "[]",
      documentJson: "{}",
      correctionsJson: "[]",
    })
    .where(eq(notes.id, row.id))
    .run();

  return {
    ...row,
    workspaceFolder: folderName,
    summaryPreview,
    audioFileName: nextAudioFileName,
    rawTranscript: "",
    segmentsJson: "[]",
    outlineJson: "[]",
    documentJson: "{}",
    correctionsJson: "[]",
  };
}

function serializeNote(row: typeof notes.$inferSelect, workspaceRoot: string) {
  const disk = readMeetingFiles(workspaceRoot, row.workspaceFolder);

  let speakers: string[] = [];
  let segments: TranscriptSegment[] = [];
  let outlineHighlights: OutlineHighlight[] = [];
  let document: Partial<FormattedDocument> = {};
  let corrections: TranscriptCorrection[] = [];

  try { speakers = JSON.parse(row.speakersJson || "[]"); } catch { speakers = []; }
  if (disk) {
    if (disk.speakers.length > 0 && speakers.length === 0) speakers = disk.speakers;
    segments = disk.segments;
    outlineHighlights = disk.outlineHighlights;
    document = disk.document;
    corrections = disk.corrections;
  } else {
    try { segments = JSON.parse(row.segmentsJson || "[]"); } catch { segments = []; }
    try { outlineHighlights = JSON.parse(row.outlineJson || "[]"); } catch { outlineHighlights = []; }
    try { document = JSON.parse(row.documentJson || "{}"); } catch { document = {}; }
    try { corrections = JSON.parse(row.correctionsJson || "[]"); } catch { corrections = []; }
  }

  return {
    id: row.id,
    folderId: row.folderId,
    title: row.title,
    category: row.category,
    outputMode: row.outputMode,
    languageLabel: row.languageLabel,
    durationSeconds: row.durationSeconds,
    wordCount: row.wordCount,
    fillerWordsRemoved: row.fillerWordsRemoved,
    completed: Boolean(row.completed),
    speakers,
    segments,
    rawTranscript: disk ? disk.rawTranscript : row.rawTranscript,
    outlineHighlights,
    document,
    corrections,
    graphIndexedAt: row.graphIndexedAt || null,
    hasAudio: Boolean(row.audioFileName),
    workspaceFolder: row.workspaceFolder || null,
    source: row.source,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function getGeminiError(err: unknown): { status: number; message: string; logLine: string } {
  return getSafeAiError(err);
}

function ensureCacheDir(): void {
  if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR, { recursive: true });
}

// ============================================================================
// Auth Routes (SQLite + scrypt + Bearer session tokens)
// ============================================================================

app.post("/api/auth/register", (req, res) => {
  const rawUsername = typeof req.body?.username === "string" ? req.body.username.trim().toLowerCase() : "";
  const rawDisplayName = typeof req.body?.displayName === "string" ? req.body.displayName.trim() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";

  if (!/^[a-z0-9._-]{3,32}$/.test(rawUsername)) {
    res.status(400).json({ error: "Username must be 3–32 characters (letters, numbers, dot, dash, underscore)." });
    return;
  }
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: "Password must be at least 6 characters." });
    return;
  }

  const existing = db.select({ id: users.id }).from(users).where(eq(users.username, rawUsername)).get();
  if (existing) {
    res.status(409).json({ error: "Username is already taken." });
    return;
  }

  const userId = crypto.randomUUID();
  const displayName = (rawDisplayName || rawUsername).slice(0, 60);
  const now = new Date().toISOString();

  db.insert(users)
    .values({
      id: userId,
      username: rawUsername,
      displayName,
      email: "",
      jobTitle: "",
      bio: "",
      passwordHash: hashPassword(password),
      dailyGoalTarget: 800,
      selectedStyleId: "executive-formal",
      createdAt: now,
    })
    .run();

  ensureDefaultFoldersForUser(userId);
  const token = createSession(userId);

  res.status(201).json({
    token,
    user: {
      id: userId,
      username: rawUsername,
      displayName,
      email: "",
      jobTitle: "",
      bio: "",
      selectedStyleId: "executive-formal",
      hasAvatar: false,
      avatarVersion: null,
      workspacePath: DEFAULT_WORKSPACE_DIR,
      defaultWorkspacePath: DEFAULT_WORKSPACE_DIR,
      createdAt: now,
    },
  });
});

app.post("/api/auth/login", (req, res) => {
  const rawUsername = typeof req.body?.username === "string" ? req.body.username.trim().toLowerCase() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";

  if (!rawUsername || !password) {
    res.status(400).json({ error: "Username and password are required." });
    return;
  }

  const userRow = db.select().from(users).where(eq(users.username, rawUsername)).get();
  if (!userRow || !verifyPassword(password, userRow.passwordHash)) {
    res.status(401).json({ error: "Invalid username or password." });
    return;
  }

  ensureDefaultFoldersForUser(userRow.id);
  const token = createSession(userRow.id);

  res.json({
    token,
    user: serializeUser(userRow),
  });
});

app.post("/api/auth/logout", requireAuth, (req: AuthedRequest, res) => {
  if (req.sessionToken) {
    db.delete(sessions).where(eq(sessions.tokenHash, hashToken(req.sessionToken))).run();
  }
  res.json({ ok: true });
});

app.get("/api/auth/me", requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: req.user });
});

// Account profile management (separated from application settings)
app.patch("/api/account", requireAuth, (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const updates: Partial<typeof users.$inferInsert> = {};

  if (typeof req.body?.username === "string") {
    const cleanUsername = req.body.username.trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,32}$/.test(cleanUsername)) {
      res.status(400).json({ error: "Username must be 3–32 characters (letters, numbers, dot, dash, underscore)." });
      return;
    }
    if (cleanUsername !== req.user!.username) {
      const taken = db.select({ id: users.id }).from(users).where(eq(users.username, cleanUsername)).get();
      if (taken && taken.id !== userId) {
        res.status(409).json({ error: "Username is already taken." });
        return;
      }
      updates.username = cleanUsername;
    }
  }

  if (typeof req.body?.displayName === "string") {
    const dn = req.body.displayName.trim().slice(0, 60);
    if (!dn) {
      res.status(400).json({ error: "Display name cannot be empty." });
      return;
    }
    updates.displayName = dn;
  }

  if (typeof req.body?.email === "string") {
    const em = req.body.email.trim().slice(0, 120);
    if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) {
      res.status(400).json({ error: "Please enter a valid email address." });
      return;
    }
    updates.email = em;
  }

  if (typeof req.body?.jobTitle === "string") {
    updates.jobTitle = req.body.jobTitle.trim().slice(0, 80);
  }

  if (typeof req.body?.bio === "string") {
    updates.bio = req.body.bio.trim().slice(0, 320);
  }

  if (Object.keys(updates).length > 0) {
    db.update(users).set(updates).where(eq(users.id, userId)).run();
  }

  const updated = db
    .select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      email: users.email,
      jobTitle: users.jobTitle,
      bio: users.bio,
      selectedStyleId: users.selectedStyleId,
      avatarFileName: users.avatarFileName,
      workspacePath: users.workspacePath,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.id, userId))
    .get();

  res.json({ user: updated ? serializeUser(updated) : null });
});

// Upload user profile photo to confined data/avatars/ folder (mapping only stored in DB)
app.post(
  "/api/account/avatar",
  requireAuth,
  express.raw({ type: ["image/*"], limit: "5mb" }),
  (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const buf = req.body as Buffer;
    if (!Buffer.isBuffer(buf) || buf.length === 0) {
      res.status(400).json({ error: "Please choose an image file to upload." });
      return;
    }
    if (buf.length > 5 * 1024 * 1024) {
      res.status(413).json({ error: "Image must be 5 MB or smaller." });
      return;
    }

    const detected = detectImageFormat(buf);
    if (!detected) {
      res.status(400).json({ error: "Only JPG, PNG, WebP, or GIF images are supported." });
      return;
    }

    ensureDataDirs();
    const safeUserPrefix = userId.replace(/[^a-zA-Z0-9_-]/g, "");
    const fileName = `${safeUserPrefix}_${crypto.randomUUID()}.${detected.ext}`;
    const fullPath = path.resolve(AVATARS_DIR, fileName);
    if (!fullPath.startsWith(AVATARS_DIR + path.sep)) {
      res.status(400).json({ error: "Invalid file path." });
      return;
    }

    const existingRow = db
      .select({ avatarFileName: users.avatarFileName })
      .from(users)
      .where(eq(users.id, userId))
      .get();

    // Write new photo first so user never loses existing photo on write error
    fs.writeFileSync(fullPath, buf);

    // Clean up old file safely
    if (existingRow?.avatarFileName) {
      const oldPath = path.resolve(AVATARS_DIR, path.basename(existingRow.avatarFileName));
      if (oldPath.startsWith(AVATARS_DIR + path.sep) && oldPath !== fullPath && fs.existsSync(oldPath)) {
        try { fs.unlinkSync(oldPath); } catch { /* ignore */ }
      }
    }

    db.update(users)
      .set({ avatarFileName: fileName, avatarMimeType: detected.mime })
      .where(eq(users.id, userId))
      .run();

    const updated = db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        email: users.email,
        jobTitle: users.jobTitle,
        bio: users.bio,
        selectedStyleId: users.selectedStyleId,
        avatarFileName: users.avatarFileName,
        workspacePath: users.workspacePath,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.id, userId))
      .get();

    res.json({ ok: true, user: updated ? serializeUser(updated) : null });
  },
);

// Serve authenticated user's profile photo from confined data/avatars/ folder
app.get("/api/account/avatar", requireAuth, (req: AuthedRequest, res) => {
  const row = db
    .select({ avatarFileName: users.avatarFileName, avatarMimeType: users.avatarMimeType })
    .from(users)
    .where(eq(users.id, req.user!.id))
    .get();

  if (!row?.avatarFileName) {
    res.status(404).json({ error: "No profile photo uploaded." });
    return;
  }

  const safeName = path.basename(row.avatarFileName);
  const fullPath = path.resolve(AVATARS_DIR, safeName);
  if (!fullPath.startsWith(AVATARS_DIR + path.sep) || !fs.existsSync(fullPath)) {
    res.status(404).json({ error: "Profile photo not found." });
    return;
  }

  res.setHeader("Content-Type", row.avatarMimeType || "image/jpeg");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store");
  fs.createReadStream(fullPath).pipe(res);
});

// Remove authenticated user's profile photo
app.delete("/api/account/avatar", requireAuth, (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const existingRow = db
    .select({ avatarFileName: users.avatarFileName })
    .from(users)
    .where(eq(users.id, userId))
    .get();

  if (existingRow?.avatarFileName) {
    const oldPath = path.resolve(AVATARS_DIR, path.basename(existingRow.avatarFileName));
    if (oldPath.startsWith(AVATARS_DIR + path.sep) && fs.existsSync(oldPath)) {
      try { fs.unlinkSync(oldPath); } catch { /* ignore */ }
    }
  }

  db.update(users)
    .set({ avatarFileName: null, avatarMimeType: null })
    .where(eq(users.id, userId))
    .run();

  const updated = db
    .select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      email: users.email,
      jobTitle: users.jobTitle,
      bio: users.bio,
      selectedStyleId: users.selectedStyleId,
      avatarFileName: users.avatarFileName,
      workspacePath: users.workspacePath,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.id, userId))
    .get();

  res.json({ ok: true, user: updated ? serializeUser(updated) : null });
});

app.post("/api/account/password", requireAuth, (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const currentPassword = typeof req.body?.currentPassword === "string" ? req.body.currentPassword : "";
  const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";

  if (!currentPassword || newPassword.length < 6 || newPassword.length > 128) {
    res.status(400).json({ error: "Enter your current password and a new password (at least 6 characters)." });
    return;
  }

  const row = db.select().from(users).where(eq(users.id, userId)).get();
  if (!row || !verifyPassword(currentPassword, row.passwordHash)) {
    res.status(401).json({ error: "Current password is incorrect." });
    return;
  }

  db.update(users).set({ passwordHash: hashPassword(newPassword) }).where(eq(users.id, userId)).run();
  res.json({ ok: true });
});

app.get("/api/workspace", requireAuth, (req: AuthedRequest, res) => {
  const root = getUserWorkspaceRoot(req.user!.id);
  res.json({
    workspacePath: root,
    defaultWorkspacePath: DEFAULT_WORKSPACE_DIR,
    writable: checkWorkspaceWritable(root),
  });
});

app.patch("/api/preferences", requireAuth, (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const updates: Partial<typeof users.$inferInsert> = {};

  if (typeof req.body?.selectedStyleId === "string" && req.body.selectedStyleId.length <= 60) {
    updates.selectedStyleId = req.body.selectedStyleId;
  }

  if ("workspacePath" in (req.body || {})) {
    const rawWs = typeof req.body.workspacePath === "string" ? req.body.workspacePath.trim() : "";
    if (!rawWs) {
      const check = validateAndPrepareWorkspace(DEFAULT_WORKSPACE_DIR);
      if (!check.ok) {
        res.status(400).json({ error: check.error });
        return;
      }
      updates.workspacePath = null;
    } else {
      const check = validateAndPrepareWorkspace(rawWs);
      if (!check.ok) {
        res.status(400).json({ error: check.error });
        return;
      }
      updates.workspacePath = check.resolved;
    }
  }

  if (Object.keys(updates).length > 0) {
    db.update(users).set(updates).where(eq(users.id, userId)).run();
  }

  const updated = db
    .select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      email: users.email,
      jobTitle: users.jobTitle,
      bio: users.bio,
      selectedStyleId: users.selectedStyleId,
      avatarFileName: users.avatarFileName,
      workspacePath: users.workspacePath,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.id, userId))
    .get();

  res.json({ user: updated ? serializeUser(updated) : null });
});

// ============================================================================
// Folders & Contacts Routes (SQLite + Drizzle)
// ============================================================================

app.get("/api/folders", requireAuth, (req: AuthedRequest, res) => {
  const rows = db.select().from(folders).where(eq(folders.userId, req.user!.id)).all();
  res.json({ folders: rows });
});

app.post("/api/folders", requireAuth, (req: AuthedRequest, res) => {
  const name = typeof req.body?.name === "string" ? req.body.name.trim().slice(0, 40) : "";
  if (!name) {
    res.status(400).json({ error: "Folder name is required." });
    return;
  }
  const row = {
    id: crypto.randomUUID(),
    userId: req.user!.id,
    name,
    icon: "folder",
    createdAt: new Date().toISOString(),
  };
  db.insert(folders).values(row).run();
  res.status(201).json({ folder: row });
});

app.get("/api/contacts", requireAuth, (req: AuthedRequest, res) => {
  const rows = db.select().from(contacts).where(eq(contacts.userId, req.user!.id)).all();
  res.json({ contacts: rows });
});

app.post("/api/contacts", requireAuth, (req: AuthedRequest, res) => {
  const name = typeof req.body?.name === "string" ? req.body.name.trim().slice(0, 80) : "";
  if (!name) {
    res.status(400).json({ error: "Contact name is required." });
    return;
  }
  const row = {
    id: crypto.randomUUID(),
    userId: req.user!.id,
    name,
    createdAt: new Date().toISOString(),
  };
  db.insert(contacts).values(row).run();
  res.status(201).json({ contact: row });
});

app.delete("/api/contacts/:id", requireAuth, (req: AuthedRequest, res) => {
  const id = String(req.params.id || "");
  db.delete(contacts).where(and(eq(contacts.id, id), eq(contacts.userId, req.user!.id))).run();
  res.json({ ok: true });
});

// ============================================================================
// Notes CRUD + Audio Upload / Streaming (Workspace folder + slim SQLite index)
// ============================================================================

app.get("/api/notes", requireAuth, (req: AuthedRequest, res) => {
  const workspaceRoot = getUserWorkspaceRoot(req.user!.id);
  const rows = db
    .select()
    .from(notes)
    .where(eq(notes.userId, req.user!.id))
    .orderBy(desc(notes.createdAt))
    .all();

  const hydrated = rows.map((row) => {
    const migrated = migrateLegacyNoteToWorkspace(row, workspaceRoot);
    return serializeNote(migrated, workspaceRoot);
  });
  res.json({ notes: hydrated });
});

app.post("/api/notes", requireAuth, (req: AuthedRequest, res) => {
  const body = req.body || {};
  const workspaceRoot = getUserWorkspaceRoot(req.user!.id);
  const title = typeof body.title === "string" && body.title.trim() ? body.title.trim().slice(0, 180) : "Untitled recording";
  const category = typeof body.category === "string" ? body.category.slice(0, 32) : "Meeting";
  const outputMode = ALLOWED_MODES.has(body.outputMode) ? String(body.outputMode) : "meeting_notes";
  const folderId = typeof body.folderId === "string" && body.folderId.trim() ? body.folderId.trim() : "";
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const languageLabel = typeof body.languageLabel === "string" ? body.languageLabel.slice(0, 60) : "Auto";
  const durationSeconds = typeof body.durationSeconds === "number" ? Math.max(0, Math.round(body.durationSeconds)) : 0;
  const wordCount = typeof body.wordCount === "number" ? Math.max(0, Math.round(body.wordCount)) : 0;
  const fillerWordsRemoved = typeof body.fillerWordsRemoved === "number" ? Math.max(0, Math.round(body.fillerWordsRemoved)) : 0;
  const speakers = Array.isArray(body.speakers) ? body.speakers : [];
  const segments: TranscriptSegment[] = Array.isArray(body.segments) ? body.segments : [];
  const rawTranscript = typeof body.rawTranscript === "string" ? body.rawTranscript : "";
  const outlineHighlights: OutlineHighlight[] = Array.isArray(body.outlineHighlights) ? body.outlineHighlights : [];
  const document: Partial<FormattedDocument> = body.document && typeof body.document === "object" ? body.document : {};
  const corrections: TranscriptCorrection[] = Array.isArray(body.corrections) ? body.corrections : [];
  const source = body.source === "tinyasr_file" ? "tinyasr_file" : "tinyasr_mic";
  const workspaceFolder = buildMeetingFolderName(title, id, now);
  const summaryPreview = String(document.executiveSummary || rawTranscript || "").slice(0, 260);

  const wrote = writeMeetingFiles(workspaceRoot, workspaceFolder, {
    id,
    title,
    category,
    outputMode,
    languageLabel,
    durationSeconds,
    wordCount,
    fillerWordsRemoved,
    speakers,
    segments,
    rawTranscript,
    outlineHighlights,
    document,
    corrections,
    source,
    audioFileName: null,
    createdAt: now,
    updatedAt: now,
  });

  // Store lightweight link/index row in SQLite; keep heavy text/audio in the workspace folder
  const row = {
    id,
    userId: req.user!.id,
    folderId,
    title,
    category,
    outputMode,
    languageLabel,
    durationSeconds,
    wordCount,
    fillerWordsRemoved,
    completed: Boolean(body.completed),
    speakersJson: JSON.stringify(speakers),
    segmentsJson: wrote ? "[]" : JSON.stringify(segments),
    rawTranscript: wrote ? "" : rawTranscript,
    outlineJson: wrote ? "[]" : JSON.stringify(outlineHighlights),
    documentJson: wrote ? "{}" : JSON.stringify(document),
    correctionsJson: wrote ? "[]" : JSON.stringify(corrections),
    graphIndexedAt: null,
    audioFileName: null,
    audioMimeType: null,
    workspaceFolder: wrote ? workspaceFolder : null,
    summaryPreview,
    source,
    createdAt: now,
    updatedAt: now,
  };

  db.insert(notes).values(row).run();
  res.status(201).json({ note: serializeNote(row, workspaceRoot) });
});

app.patch("/api/notes/:id", requireAuth, (req: AuthedRequest, res) => {
  const id = String(req.params.id || "");
  const workspaceRoot = getUserWorkspaceRoot(req.user!.id);
  const existingRaw = db
    .select()
    .from(notes)
    .where(and(eq(notes.id, id), eq(notes.userId, req.user!.id)))
    .get();

  if (!existingRaw) {
    res.status(404).json({ error: "Note not found" });
    return;
  }

  const existing = migrateLegacyNoteToWorkspace(existingRaw, workspaceRoot);
  const currentFull = serializeNote(existing, workspaceRoot);
  const body = req.body || {};
  const now = new Date().toISOString();

  const nextTitle = typeof body.title === "string" && body.title.trim() ? body.title.trim().slice(0, 180) : currentFull.title;
  const nextCategory = typeof body.category === "string" ? body.category.slice(0, 32) : currentFull.category;
  const nextMode = ALLOWED_MODES.has(body.outputMode) ? String(body.outputMode) : currentFull.outputMode;
  const nextCompleted = typeof body.completed === "boolean" ? body.completed : currentFull.completed;
  const nextFolderId = typeof body.folderId === "string" ? body.folderId.slice(0, 80) : currentFull.folderId;
  const nextSpeakers = Array.isArray(body.speakers) ? body.speakers : currentFull.speakers;
  const nextSegments = Array.isArray(body.segments) ? body.segments : currentFull.segments;
  const nextRawTranscript = typeof body.rawTranscript === "string" ? body.rawTranscript : currentFull.rawTranscript;
  const nextOutline = Array.isArray(body.outlineHighlights) ? body.outlineHighlights : currentFull.outlineHighlights;
  const nextDocument = body.document && typeof body.document === "object" ? body.document : currentFull.document;
  const nextCorrections = Array.isArray(body.corrections) ? body.corrections : currentFull.corrections;
  const nextWordCount = typeof body.wordCount === "number" ? Math.max(0, Math.round(body.wordCount)) : currentFull.wordCount;

  const folderName = existing.workspaceFolder || buildMeetingFolderName(nextTitle, id, existing.createdAt);
  const wrote = writeMeetingFiles(workspaceRoot, folderName, {
    id,
    title: nextTitle,
    category: nextCategory,
    outputMode: nextMode,
    languageLabel: existing.languageLabel,
    durationSeconds: existing.durationSeconds,
    wordCount: nextWordCount,
    fillerWordsRemoved: existing.fillerWordsRemoved,
    speakers: nextSpeakers,
    segments: nextSegments,
    rawTranscript: nextRawTranscript,
    outlineHighlights: nextOutline,
    document: nextDocument,
    corrections: nextCorrections,
    source: existing.source,
    audioFileName: existing.audioFileName,
    createdAt: existing.createdAt,
    updatedAt: now,
  });

  const summaryPreview = String((nextDocument as Partial<FormattedDocument>)?.executiveSummary || nextRawTranscript || "").slice(0, 260);
  const updates: Partial<typeof notes.$inferInsert> = {
    title: nextTitle,
    category: nextCategory,
    outputMode: nextMode,
    completed: nextCompleted,
    folderId: nextFolderId,
    speakersJson: JSON.stringify(nextSpeakers),
    wordCount: nextWordCount,
    workspaceFolder: wrote ? folderName : existing.workspaceFolder,
    summaryPreview,
    rawTranscript: wrote ? "" : nextRawTranscript,
    segmentsJson: wrote ? "[]" : JSON.stringify(nextSegments),
    outlineJson: wrote ? "[]" : JSON.stringify(nextOutline),
    documentJson: wrote ? "{}" : JSON.stringify(nextDocument),
    correctionsJson: wrote ? "[]" : JSON.stringify(nextCorrections),
    updatedAt: now,
  };

  db.update(notes).set(updates).where(and(eq(notes.id, id), eq(notes.userId, req.user!.id))).run();

  const updated = db
    .select()
    .from(notes)
    .where(and(eq(notes.id, id), eq(notes.userId, req.user!.id)))
    .get();

  res.json({ note: updated ? serializeNote(updated, workspaceRoot) : null });
});

app.delete("/api/notes/:id", requireAuth, (req: AuthedRequest, res) => {
  const id = String(req.params.id || "");
  const workspaceRoot = getUserWorkspaceRoot(req.user!.id);
  const existing = db
    .select()
    .from(notes)
    .where(and(eq(notes.id, id), eq(notes.userId, req.user!.id)))
    .get();

  if (!existing) {
    res.status(404).json({ error: "Note not found" });
    return;
  }

  deleteMeetingFolder(workspaceRoot, existing.workspaceFolder);

  if (existing.audioFileName) {
    const safeName = path.basename(existing.audioFileName);
    const fullPath = path.resolve(AUDIO_DIR, safeName);
    if (fullPath.startsWith(AUDIO_DIR + path.sep) && fs.existsSync(fullPath)) {
      try { fs.unlinkSync(fullPath); } catch { /* ignore */ }
    }
  }

  db.delete(notes).where(and(eq(notes.id, id), eq(notes.userId, req.user!.id))).run();
  recomputeCommunitiesAndDegrees(req.user!.id);
  res.json({ ok: true });
});

// Upload audio file directly into the meeting's workspace folder
app.post(
  "/api/notes/:id/audio",
  requireAuth,
  express.raw({ type: ["audio/*", "video/*", "application/octet-stream"], limit: "60mb" }),
  (req: AuthedRequest, res) => {
    const id = String(req.params.id || "");
    const workspaceRoot = getUserWorkspaceRoot(req.user!.id);
    const existingRaw = db
      .select()
      .from(notes)
      .where(and(eq(notes.id, id), eq(notes.userId, req.user!.id)))
      .get();

    if (!existingRaw) {
      res.status(404).json({ error: "Note not found" });
      return;
    }

    const existing = migrateLegacyNoteToWorkspace(existingRaw, workspaceRoot);
    const buf = req.body as Buffer;
    if (!Buffer.isBuffer(buf) || buf.length === 0) {
      res.status(400).json({ error: "Empty audio payload" });
      return;
    }

    const rawMime = String(req.headers["content-type"] || "audio/wav").split(";")[0].trim().toLowerCase();
    const ext = ALLOWED_AUDIO_EXT[rawMime] || "wav";
    const mimeType = ALLOWED_AUDIO_EXT[rawMime] ? rawMime : "audio/wav";
    const folderName = existing.workspaceFolder || buildMeetingFolderName(existing.title, id, existing.createdAt);

    const savedAudioName = writeMeetingAudio(workspaceRoot, folderName, ext, buf, existing.audioFileName);
    if (!savedAudioName) {
      res.status(500).json({ error: "Could not save audio file to your workspace folder." });
      return;
    }

    const now = new Date().toISOString();
    db.update(notes)
      .set({
        workspaceFolder: folderName,
        audioFileName: savedAudioName,
        audioMimeType: mimeType,
        updatedAt: now,
      })
      .where(and(eq(notes.id, id), eq(notes.userId, req.user!.id)))
      .run();

    res.json({ ok: true, hasAudio: true });
  },
);

// Stream audio with HTTP Range support from the meeting's workspace folder
app.get("/api/audio/:id", requireAuth, (req: AuthedRequest, res) => {
  const id = String(req.params.id || "");
  const workspaceRoot = getUserWorkspaceRoot(req.user!.id);
  const existing = db
    .select()
    .from(notes)
    .where(and(eq(notes.id, id), eq(notes.userId, req.user!.id)))
    .get();

  if (!existing || !existing.audioFileName) {
    res.status(404).json({ error: "Audio not found" });
    return;
  }

  let fullPath = resolveMeetingAudioPath(workspaceRoot, existing.workspaceFolder, existing.audioFileName);
  if (!fullPath) {
    // Fallback for unmigrated legacy audio path
    const safeName = path.basename(existing.audioFileName);
    const legacyPath = path.resolve(AUDIO_DIR, safeName);
    if (legacyPath.startsWith(AUDIO_DIR + path.sep) && fs.existsSync(legacyPath)) {
      fullPath = legacyPath;
    }
  }
  if (!fullPath) {
    res.status(404).json({ error: "Audio file missing in workspace folder" });
    return;
  }

  const stat = fs.statSync(fullPath);
  const totalSize = stat.size;
  const contentType = existing.audioMimeType || "audio/wav";
  const range = req.headers.range;

  if (range) {
    const parts = range.replace(/bytes=/, "").split("-");
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : totalSize - 1;
    if (Number.isNaN(start) || start >= totalSize || end >= totalSize || start > end) {
      res.status(416).setHeader("Content-Range", `bytes */${totalSize}`).end();
      return;
    }
    const chunkSize = end - start + 1;
    res.writeHead(206, {
      "Content-Range": `bytes ${start}-${end}/${totalSize}`,
      "Accept-Ranges": "bytes",
      "Content-Length": chunkSize,
      "Content-Type": contentType,
      "Cache-Control": "private, no-store",
    });
    fs.createReadStream(fullPath, { start, end }).pipe(res);
  } else {
    res.writeHead(200, {
      "Content-Length": totalSize,
      "Accept-Ranges": "bytes",
      "Content-Type": contentType,
      "Cache-Control": "private, no-store",
    });
    fs.createReadStream(fullPath).pipe(res);
  }
});

// ============================================================================
// TinyASR Official Model Proxy (allowlisted)
// ============================================================================

app.get("/api/tinyasr/models/:file", async (req, res) => {
  const file = path.basename(String(req.params.file || ""));
  if (!ALLOWED_TINYASR_MODELS.has(file)) {
    res.status(400).json({ error: "Unsupported language pack." });
    return;
  }

  try {
    ensureCacheDir();
    const localPath = path.resolve(CACHE_DIR, file);
    if (!localPath.startsWith(CACHE_DIR + path.sep)) {
      res.status(400).json({ error: "Invalid file path" });
      return;
    }

    if (fs.existsSync(localPath)) {
      const stat = fs.statSync(localPath);
      if (stat.size > 0) {
        res.setHeader("Content-Type", "application/octet-stream");
        res.setHeader("Content-Length", String(stat.size));
        res.setHeader("Cache-Control", "public, max-age=604800, immutable");
        fs.createReadStream(localPath).pipe(res);
        return;
      }
    }

    const upstreamUrl = `${TINYASR_UPSTREAM}/${encodeURIComponent(file)}`;
    const upstream = await fetch(upstreamUrl);
    if (!upstream.ok || !upstream.body) {
      res.status(upstream.status || 502).json({ error: `Failed to download language pack (${upstream.status})` });
      return;
    }

    const contentLength = upstream.headers.get("content-length");
    res.setHeader("Content-Type", "application/octet-stream");
    if (contentLength) res.setHeader("Content-Length", contentLength);
    res.setHeader("Cache-Control", "public, max-age=604800, immutable");

    const tmpPath = `${localPath}.${Date.now()}.tmp`;
    const fileStream = fs.createWriteStream(tmpPath);
    const nodeStream = Readable.fromWeb(upstream.body as unknown as import("stream/web").ReadableStream);

    let failed = false;
    nodeStream.on("data", (chunk) => {
      if (!failed) fileStream.write(chunk);
      res.write(chunk);
    });
    nodeStream.on("end", () => {
      fileStream.end(() => {
        if (!failed) {
          try { fs.renameSync(tmpPath, localPath); } catch { /* ignore */ }
        }
      });
      res.end();
    });
    nodeStream.on("error", () => {
      failed = true;
      fileStream.destroy();
      try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch { /* ignore */ }
      if (!res.headersSent) res.status(502).json({ error: "Connection interrupted while downloading language pack." });
      else res.end();
    });
  } catch (err) {
    console.error("TinyASR proxy error:", err);
    if (!res.headersSent) res.status(502).json({ error: "Unable to download language pack right now." });
  }
});

// ============================================================================
// Gemini Helium AI Routes (Real-time Outline & Structured Summarization)
// ============================================================================

app.post("/api/outline", requireAuth, async (req: AuthedRequest, res) => {
  try {
    const transcript = typeof req.body?.transcript === "string" ? req.body.transcript.trim() : "";
    const language = typeof req.body?.language === "string" ? req.body.language.slice(0, 40) : "Auto";
    if (!transcript || transcript.length < 15) {
      res.json({ items: [] });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: "GEMINI_API_KEY is not configured on the server." });
      return;
    }

    const interaction = await createInteractionWithFallback(ai, {
      system_instruction:
        "You extract concise real-time highlights from a live audio transcript. " +
        "Return 1 to 4 ultra-concise highlights (max 8 words each) strictly grounded in what was spoken. " +
        "Match the language of the transcript (Indonesian if Indonesian, English if English). " +
        "Also include detectedNames if any speaker explicitly introduced themselves (e.g., 'perkenalkan nama saya Yunus' or 'my name is John Doe').",
      input: `Language hint: ${language}\n\nTranscript so far:\n${transcript.slice(-6000)}`,
      generation_config: { thinking_level: "minimal" },
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            items: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  text: { type: "string" },
                  tag: { type: "string", enum: ["Decision", "Deadline", "Owner"] },
                  badgeLabel: { type: "string" },
                },
                required: ["text", "tag", "badgeLabel"],
              },
            },
            detectedNames: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  originalLabel: { type: "string" },
                  realName: { type: "string" },
                },
                required: ["originalLabel", "realName"],
              },
            },
          },
          required: ["items"],
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{"items":[]}');
    res.json({
      items: Array.isArray(parsed.items) ? parsed.items.slice(0, 5) : [],
      detectedNames: Array.isArray(parsed.detectedNames) ? parsed.detectedNames : [],
    });
  } catch (err) {
    const { status, message } = getGeminiError(err);
    res.status(status).json({ error: message });
  }
});

app.post("/api/summarize", requireAuth, async (req: AuthedRequest, res) => {
  try {
    const rawTranscript = typeof req.body?.transcript === "string" ? req.body.transcript.trim() : "";
    if (!rawTranscript) {
      res.status(400).json({ error: "Transcript is empty." });
      return;
    }
    if (rawTranscript.length > 200_000) {
      res.status(413).json({ error: "Transcript exceeds maximum supported length." });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: "GEMINI_API_KEY is not configured on the server." });
      return;
    }

    const mode = ALLOWED_MODES.has(req.body?.outputMode) ? String(req.body.outputMode) : "meeting_notes";
    const language = typeof req.body?.language === "string" ? req.body.language.slice(0, 60) : "Auto";
    const style = typeof req.body?.style === "string" ? req.body.style.slice(0, 120) : "Executive Formal";
    const speakers = Array.isArray(req.body?.speakers)
      ? req.body.speakers.filter((s: unknown): s is string => typeof s === "string").slice(0, 20)
      : [];
    const contactsList = Array.isArray(req.body?.contacts)
      ? req.body.contacts.filter((c: unknown): c is string => typeof c === "string").slice(0, 50)
      : [];
    const durationSeconds = typeof req.body?.durationSeconds === "number" ? Math.max(0, Math.round(req.body.durationSeconds)) : 0;

    const modePrompts: Record<string, string> = {
      meeting_notes:
        "Produce valid, publication-ready Meeting Minutes (Notulen Rapat) with executiveSummary, agendaTopics, keyDecisions, actionItems (task, owner, dueDate, priority), openQuestions, and nextSteps. category='Meeting'.",
      todo_list:
        "Produce a crisp actionable To-do List derived strictly from the transcript. One concrete task per actionItem with owner, dueDate, and priority. category='Meeting'.",
      email:
        "Produce a ready-to-send follow-up Email recapping key points, decisions, and next steps. Fill emailSubject and emailBody cleanly. category='Email'.",
      clean_transcript:
        "Polish punctuation, capitalization, paragraph flow, and remove verbal fillers while faithfully preserving every spoken detail in cleanedTranscript. category='Journal'.",
      phone_call:
        "Produce a structured Phone Call Summary (Ringkasan Telepon): caller context, main discussion points in agendaTopics, agreements in keyDecisions, promised callbacks/follow-ups in actionItems, and nextSteps. category='Calls'.",
      podcast_radio:
        "Produce a structured Podcast / Radio / YouTube Audio Summary: engaging episode executiveSummary, chapter breakdown with timestamps in agendaTopics (include timestamp cues if present), memorable keyQuotes, key takeaways in keyDecisions, and openQuestions/topics for further listening. category='Podcasts'.",
      interview_qa:
        "Produce a structured Interview / Q&A Digest: concise overview in executiveSummary, clear question-and-answer pairs in qaPairs, notable quotes in keyQuotes, and follow-up items in actionItems. category='Meeting'.",
    };

    const systemInstruction =
      `You are Notulenin's expert executive secretary and audio editor. ` +
      `Transform the timestamped speech-to-text transcript (from Telegram TinyASR) into a valid, clearly structured, readable document. ` +
      `Respond in the SAME dominant language as the transcript (if Indonesian, write fluent formal Bahasa Indonesia; if English, write crisp English). ` +
      `Style tone: ${style}. ` +
      `Known contact names for spelling reference: ${contactsList.length ? contactsList.join(", ") : "none"}. ` +
      `${modePrompts[mode] || modePrompts.meeting_notes} ` +
      `Also inspect if any 'Unknown X' speaker explicitly introduced themselves (e.g., 'nama saya Yunus' or 'my name is John Doe') and return those mappings in speakerNamesMap so the UI can replace Unknown X cleanly. ` +
      `Never invent facts, names, dates, or numbers not present in the transcript. Use "TBD" / "Belum ditentukan" if unspecified.`;

    const interaction = await createInteractionWithFallback(ai, {
      system_instruction: systemInstruction,
      input:
        `Output mode: ${mode}\n` +
        `Language: ${language}\n` +
        `Duration: ${durationSeconds}s\n` +
        `Current speaker labels: ${speakers.join(", ") || "Unknown 1"}\n\n` +
        `Timestamped Transcript:\n${rawTranscript}`,
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            title: { type: "string" },
            category: { type: "string", enum: ["Meeting", "Calls", "Podcasts", "Journal", "Email"] },
            executiveSummary: { type: "string" },
            cleanedTranscript: { type: "string" },
            agendaTopics: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  topic: { type: "string" },
                  summary: { type: "string" },
                  timestampLabel: { type: "string" },
                },
                required: ["topic", "summary"],
              },
            },
            keyDecisions: { type: "array", items: { type: "string" } },
            keyQuotes: { type: "array", items: { type: "string" } },
            qaPairs: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  question: { type: "string" },
                  answer: { type: "string" },
                },
                required: ["question", "answer"],
              },
            },
            actionItems: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  task: { type: "string" },
                  owner: { type: "string" },
                  dueDate: { type: "string" },
                  priority: { type: "string", enum: ["High", "Medium", "Low"] },
                },
                required: ["task", "owner", "dueDate", "priority"],
              },
            },
            openQuestions: { type: "array", items: { type: "string" } },
            nextSteps: { type: "array", items: { type: "string" } },
            outlineHighlights: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  text: { type: "string" },
                  tag: { type: "string", enum: ["Decision", "Deadline", "Owner"] },
                  badgeLabel: { type: "string" },
                },
                required: ["text", "tag", "badgeLabel"],
              },
            },
            speakerNamesMap: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  originalLabel: { type: "string" },
                  realName: { type: "string" },
                },
                required: ["originalLabel", "realName"],
              },
            },
            emailSubject: { type: "string" },
            emailBody: { type: "string" },
          },
          required: [
            "title",
            "category",
            "executiveSummary",
            "cleanedTranscript",
            "agendaTopics",
            "keyDecisions",
            "actionItems",
            "openQuestions",
            "nextSteps",
            "outlineHighlights",
          ],
        },
      },
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      res.status(502).json({ error: "Could not generate a summary. Please try again." });
      return;
    }

    res.json({ document: JSON.parse(text) });
  } catch (err) {
    const { status, message, logLine } = getGeminiError(err);
    console.error("Summarize error:", logLine);
    res.status(status).json({ error: message });
  }
});

// ============================================================================
// AI Transcription Correction Diffs (Accept / Reject review like a code editor)
// ============================================================================

app.post("/api/notes/:id/suggest-corrections", requireAuth, async (req: AuthedRequest, res) => {
  try {
    const noteId = String(req.params.id || "");
    const workspaceRoot = getUserWorkspaceRoot(req.user!.id);
    const existingRaw = db
      .select()
      .from(notes)
      .where(and(eq(notes.id, noteId), eq(notes.userId, req.user!.id)))
      .get();

    if (!existingRaw) {
      res.status(404).json({ error: "Note not found" });
      return;
    }
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: "GEMINI_API_KEY is not configured on the server." });
      return;
    }

    const existing = migrateLegacyNoteToWorkspace(existingRaw, workspaceRoot);
    const currentFull = serializeNote(existing, workspaceRoot);
    const segments = currentFull.segments;
    if (segments.length === 0) {
      res.json({ note: currentFull, corrections: [] });
      return;
    }

    const userContacts = db
      .select({ name: contacts.name })
      .from(contacts)
      .where(eq(contacts.userId, req.user!.id))
      .all()
      .map((c) => c.name);

    const segmentBlock = segments
      .slice(0, 120)
      .map((s) => `[segmentId=${s.id}] ${s.speaker}: ${s.text}`)
      .join("\n");

    const interaction = await createInteractionWithFallback(ai, {
      system_instruction:
        "You are an expert speech-to-text proofreader for Telegram TinyASR transcripts. " +
        "Identify real ASR typos, misheard Indonesian/English words, mangled technical/business terms, or misspelled contact names. " +
        "For each correction, return the EXACT originalText substring appearing verbatim inside that segmentId and the corrected suggestedText (keep each diff concise: 1 to 6 words, NOT rewriting entire paragraphs). " +
        "Do NOT invent stylistic rewrites for already-correct sentences. Only flag genuine errors or clear term mismatches. " +
        `Known contact names for spelling reference: ${userContacts.length ? userContacts.join(", ") : "none"}. ` +
        "Write the short reason in the same language as the transcript.",
      input: `Language hint: ${existing.languageLabel}\n\nSegments:\n${segmentBlock}`,
      generation_config: { thinking_level: "minimal" },
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            corrections: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  segmentId: { type: "string" },
                  originalText: { type: "string" },
                  suggestedText: { type: "string" },
                  reason: { type: "string" },
                },
                required: ["segmentId", "originalText", "suggestedText", "reason"],
              },
            },
          },
          required: ["corrections"],
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{"corrections":[]}');
    const segMap = new Map(segments.map((s) => [s.id, s]));

    // Validate every suggested diff actually appears verbatim inside the referenced segment
    const validCorrections: TranscriptCorrection[] = (Array.isArray(parsed.corrections) ? parsed.corrections : [])
      .filter((c: { segmentId?: string; originalText?: string; suggestedText?: string }) => {
        if (!c?.segmentId || !c?.originalText || !c?.suggestedText) return false;
        const seg = segMap.get(c.segmentId);
        if (!seg) return false;
        if (c.originalText.trim() === c.suggestedText.trim()) return false;
        return seg.text.includes(c.originalText);
      })
      .slice(0, 40)
      .map((c: { segmentId: string; originalText: string; suggestedText: string; reason?: string }) => ({
        id: crypto.randomUUID(),
        segmentId: c.segmentId,
        originalText: c.originalText,
        suggestedText: c.suggestedText,
        reason: (c.reason || "ASR correction").slice(0, 140),
        status: "pending" as const,
      }));

    const now = new Date().toISOString();
    const folderName = existing.workspaceFolder || buildMeetingFolderName(existing.title, noteId, existing.createdAt);
    const wrote = writeMeetingFiles(workspaceRoot, folderName, {
      id: noteId,
      title: currentFull.title,
      category: currentFull.category,
      outputMode: currentFull.outputMode,
      languageLabel: currentFull.languageLabel,
      durationSeconds: currentFull.durationSeconds,
      wordCount: currentFull.wordCount,
      fillerWordsRemoved: currentFull.fillerWordsRemoved,
      speakers: currentFull.speakers,
      segments: currentFull.segments,
      rawTranscript: currentFull.rawTranscript,
      outlineHighlights: currentFull.outlineHighlights,
      document: currentFull.document,
      corrections: validCorrections,
      source: currentFull.source,
      audioFileName: existing.audioFileName,
      createdAt: existing.createdAt,
      updatedAt: now,
    });

    db.update(notes)
      .set({
        workspaceFolder: wrote ? folderName : existing.workspaceFolder,
        correctionsJson: wrote ? "[]" : JSON.stringify(validCorrections),
        updatedAt: now,
      })
      .where(and(eq(notes.id, noteId), eq(notes.userId, req.user!.id)))
      .run();

    const updated = db
      .select()
      .from(notes)
      .where(and(eq(notes.id, noteId), eq(notes.userId, req.user!.id)))
      .get();

    res.json({ note: updated ? serializeNote(updated, workspaceRoot) : null, corrections: validCorrections });
  } catch (err) {
    const { status, message, logLine } = getGeminiError(err);
    console.error("Suggest corrections error:", logLine);
    res.status(status).json({ error: message });
  }
});

// ============================================================================
// GraphRAG Knowledge Graph APIs (Entity Extraction + Community Detection)
// ============================================================================

app.get("/api/graph", requireAuth, (req: AuthedRequest, res) => {
  res.json(getGraphPayload(req.user!.id));
});

app.post("/api/graph/index/:noteId", requireAuth, async (req: AuthedRequest, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: "GEMINI_API_KEY is not configured on the server." });
      return;
    }
    const noteId = String(req.params.noteId || "");
    const result = await indexNoteIntoGraph(ai, req.user!.id, noteId);
    res.json({ ...result, graph: getGraphPayload(req.user!.id) });
  } catch (err) {
    const { status, message, logLine } = getGeminiError(err);
    console.error("Graph index error:", logLine);
    res.status(status).json({ error: message });
  }
});

app.post("/api/graph/rebuild", requireAuth, async (req: AuthedRequest, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: "GEMINI_API_KEY is not configured on the server." });
      return;
    }
    const force = Boolean(req.body?.force);
    const userNotes = db.select().from(notes).where(eq(notes.userId, req.user!.id)).all();
    const toIndex = force ? userNotes : userNotes.filter((n) => !n.graphIndexedAt);

    let indexedCount = 0;
    for (const n of toIndex.slice(0, 15)) {
      await indexNoteIntoGraph(ai, req.user!.id, n.id);
      indexedCount++;
    }
    recomputeCommunitiesAndDegrees(req.user!.id);

    res.json({
      indexedCount,
      graph: getGraphPayload(req.user!.id),
    });
  } catch (err) {
    const { status, message, logLine } = getGeminiError(err);
    console.error("Graph rebuild error:", logLine);
    res.status(status).json({ error: message });
  }
});

// ============================================================================
// Multi-Session Meeting Assistant Chat APIs (Cross-meeting + @tagged focus)
// ============================================================================

function deriveChatTitle(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "New chat";
  return clean.length > 52 ? `${clean.slice(0, 52).trim()}…` : clean;
}

function serializeChatMessage(r: typeof chatMessages.$inferSelect) {
  let taggedNoteIds: string[] = [];
  let citations = [];
  let graphContext = {};
  try { taggedNoteIds = JSON.parse(r.taggedNoteIdsJson || "[]"); } catch { taggedNoteIds = []; }
  try { citations = JSON.parse(r.citationsJson || "[]"); } catch { citations = []; }
  try { graphContext = JSON.parse(r.graphContextJson || "{}"); } catch { graphContext = {}; }
  return {
    id: r.id,
    sessionId: r.sessionId || null,
    role: r.role,
    content: r.content,
    isError: Boolean(r.isError),
    taggedNoteIds,
    citations,
    graphContext,
    createdAt: r.createdAt,
  };
}

function migrateOrphanChatMessages(userId: string): void {
  const orphans = db
    .select()
    .from(chatMessages)
    .where(and(eq(chatMessages.userId, userId), isNull(chatMessages.sessionId)))
    .all()
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  if (orphans.length === 0) return;

  const firstUser = orphans.find((m) => m.role === "user");
  const sessionId = crypto.randomUUID();
  const createdAt = orphans[0].createdAt || new Date().toISOString();
  const updatedAt = orphans[orphans.length - 1].createdAt || createdAt;
  db.insert(chatSessions)
    .values({
      id: sessionId,
      userId,
      title: firstUser ? deriveChatTitle(firstUser.content) : "Previous chat",
      createdAt,
      updatedAt,
    })
    .run();

  db.update(chatMessages)
    .set({ sessionId })
    .where(and(eq(chatMessages.userId, userId), isNull(chatMessages.sessionId)))
    .run();
}

function getSerializedSessions(userId: string) {
  migrateOrphanChatMessages(userId);
  const sessRows = db
    .select()
    .from(chatSessions)
    .where(eq(chatSessions.userId, userId))
    .orderBy(desc(chatSessions.updatedAt))
    .all();

  const allMsgs = db
    .select({
      sessionId: chatMessages.sessionId,
      content: chatMessages.content,
      createdAt: chatMessages.createdAt,
      isError: chatMessages.isError,
    })
    .from(chatMessages)
    .where(eq(chatMessages.userId, userId))
    .all()
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const countBySession = new Map<string, number>();
  const lastPreviewBySession = new Map<string, string>();
  for (const m of allMsgs) {
    if (!m.sessionId) continue;
    countBySession.set(m.sessionId, (countBySession.get(m.sessionId) || 0) + 1);
    if (!m.isError) {
      lastPreviewBySession.set(m.sessionId, m.content.replace(/\s+/g, " ").trim().slice(0, 72));
    }
  }

  return sessRows.map((s) => ({
    id: s.id,
    title: s.title,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
    messageCount: countBySession.get(s.id) || 0,
    lastMessagePreview: lastPreviewBySession.get(s.id) || "",
  }));
}

app.get("/api/chat/sessions", requireAuth, (req: AuthedRequest, res) => {
  res.json({ sessions: getSerializedSessions(req.user!.id) });
});

app.post("/api/chat/sessions", requireAuth, (req: AuthedRequest, res) => {
  const rawTitle = typeof req.body?.title === "string" ? req.body.title.trim() : "";
  const now = new Date().toISOString();
  const row = {
    id: crypto.randomUUID(),
    userId: req.user!.id,
    title: rawTitle ? deriveChatTitle(rawTitle) : "New chat",
    createdAt: now,
    updatedAt: now,
  };
  db.insert(chatSessions).values(row).run();
  res.status(201).json({
    session: {
      id: row.id,
      title: row.title,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      messageCount: 0,
      lastMessagePreview: "",
    },
  });
});

app.patch("/api/chat/sessions/:id", requireAuth, (req: AuthedRequest, res) => {
  const id = String(req.params.id || "");
  const title = typeof req.body?.title === "string" ? req.body.title.trim().slice(0, 80) : "";
  if (!title) {
    res.status(400).json({ error: "Session title cannot be empty." });
    return;
  }
  const existing = db
    .select()
    .from(chatSessions)
    .where(and(eq(chatSessions.id, id), eq(chatSessions.userId, req.user!.id)))
    .get();
  if (!existing) {
    res.status(404).json({ error: "Chat session not found." });
    return;
  }
  db.update(chatSessions)
    .set({ title })
    .where(and(eq(chatSessions.id, id), eq(chatSessions.userId, req.user!.id)))
    .run();

  res.json({
    session: {
      id: existing.id,
      title,
      createdAt: existing.createdAt,
      updatedAt: existing.updatedAt,
    },
  });
});

app.delete("/api/chat/sessions/:id", requireAuth, (req: AuthedRequest, res) => {
  const id = String(req.params.id || "");
  const existing = db
    .select({ id: chatSessions.id })
    .from(chatSessions)
    .where(and(eq(chatSessions.id, id), eq(chatSessions.userId, req.user!.id)))
    .get();
  if (!existing) {
    res.status(404).json({ error: "Chat session not found." });
    return;
  }
  db.delete(chatMessages)
    .where(and(eq(chatMessages.userId, req.user!.id), eq(chatMessages.sessionId, id)))
    .run();
  db.delete(chatSessions)
    .where(and(eq(chatSessions.id, id), eq(chatSessions.userId, req.user!.id)))
    .run();
  res.json({ ok: true });
});

app.get("/api/chat/messages", requireAuth, (req: AuthedRequest, res) => {
  migrateOrphanChatMessages(req.user!.id);
  const sessionId = typeof req.query.sessionId === "string" ? req.query.sessionId.trim() : "";

  const rows = sessionId
    ? db
        .select()
        .from(chatMessages)
        .where(and(eq(chatMessages.userId, req.user!.id), eq(chatMessages.sessionId, sessionId)))
        .all()
    : db
        .select()
        .from(chatMessages)
        .where(eq(chatMessages.userId, req.user!.id))
        .all();

  rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  res.json({
    messages: rows.map(serializeChatMessage),
  });
});

app.delete("/api/chat/messages", requireAuth, (req: AuthedRequest, res) => {
  const sessionId = typeof req.query.sessionId === "string" ? req.query.sessionId.trim() : "";
  if (sessionId) {
    db.delete(chatMessages)
      .where(and(eq(chatMessages.userId, req.user!.id), eq(chatMessages.sessionId, sessionId)))
      .run();
  } else {
    db.delete(chatMessages).where(eq(chatMessages.userId, req.user!.id)).run();
  }
  res.json({ ok: true });
});

app.post("/api/chat", requireAuth, async (req: AuthedRequest, res) => {
  const query = typeof req.body?.query === "string" ? req.body.query.trim() : "";
  const requestedSessionId = typeof req.body?.sessionId === "string" ? req.body.sessionId.trim() : "";
  const taggedNoteIds = Array.isArray(req.body?.taggedNoteIds)
    ? req.body.taggedNoteIds.filter((x: unknown): x is string => typeof x === "string").slice(0, 12)
    : [];

  if (!query) {
    res.status(400).json({ error: "Message cannot be empty." });
    return;
  }
  if (query.length > 4000) {
    res.status(400).json({ error: "Message is too long." });
    return;
  }
  if (!process.env.GEMINI_API_KEY) {
    res.status(500).json({ error: "Service is temporarily unavailable." });
    return;
  }

  // Stream real-time NDJSON progress events so UI responds instantaneously
  const isIndonesian = /[a-z]/i.test(query) &&
    /\b(apa|siapa|kapan|dimana|di mana|bagaimana|gimana|kenapa|berapa|mana|yang|dan|atau|dari|untuk|dengan|rapat|meeting|catatan|status|perkembangan|progres|proyek|tolong|jelaskan|ringkas|rangkum|ada|sudah|belum|bisa|ini|itu|saya|aku|kita)\b/i.test(query);

  res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  if (typeof res.flushHeaders === "function") res.flushHeaders();

  const emit = (payload: Record<string, unknown>) => {
    if (!res.writableEnded && !res.destroyed) {
      res.write(`${JSON.stringify(payload)}\n`);
    }
  };

  let activeSessionId = "";

  try {
    const nowUser = new Date().toISOString();

    // Reuse existing session owned by user, or auto-create a fresh one
    let sessionRow = requestedSessionId
      ? db
          .select()
          .from(chatSessions)
          .where(and(eq(chatSessions.id, requestedSessionId), eq(chatSessions.userId, req.user!.id)))
          .get()
      : undefined;

    if (!sessionRow) {
      const newSession = {
        id: crypto.randomUUID(),
        userId: req.user!.id,
        title: deriveChatTitle(query),
        createdAt: nowUser,
        updatedAt: nowUser,
      };
      db.insert(chatSessions).values(newSession).run();
      sessionRow = newSession;
    } else {
      const nextTitle = sessionRow.title === "New chat" ? deriveChatTitle(query) : sessionRow.title;
      db.update(chatSessions)
        .set({ title: nextTitle, updatedAt: nowUser })
        .where(and(eq(chatSessions.id, sessionRow.id), eq(chatSessions.userId, req.user!.id)))
        .run();
      sessionRow = { ...sessionRow, title: nextTitle, updatedAt: nowUser };
    }
    activeSessionId = sessionRow.id;

    emit({
      type: "session",
      session: {
        id: sessionRow.id,
        title: sessionRow.title,
        createdAt: sessionRow.createdAt,
        updatedAt: sessionRow.updatedAt,
        messageCount: 1,
        lastMessagePreview: query.slice(0, 72),
      },
    });

    const userMsgRow = {
      id: crypto.randomUUID(),
      userId: req.user!.id,
      sessionId: activeSessionId,
      role: "user",
      content: query,
      isError: false,
      taggedNoteIdsJson: JSON.stringify(taggedNoteIds),
      citationsJson: "[]",
      graphContextJson: "{}",
      createdAt: nowUser,
    };
    db.insert(chatMessages).values(userMsgRow).run();

    const serializedUserMsg = serializeChatMessage(userMsgRow);

    emit({ type: "user", userMessage: serializedUserMsg });
    emit({
      type: "step",
      step: {
        id: "search",
        status: "active",
        label: taggedNoteIds.length > 0
          ? (isIndonesian ? `Membuka ${taggedNoteIds.length} catatan yang ditandai...` : `Opening ${taggedNoteIds.length} tagged meeting(s)...`)
          : (isIndonesian ? "Mencari catatan rapat yang relevan..." : "Searching relevant meetings..."),
      },
    });

    // Real retrieval across meeting records and cross-meeting connections
    const retrieval = retrieveGraphRagContext(req.user!.id, query, taggedNoteIds);
    const matchedCount = retrieval.candidateNotes.length;
    const topicCount = retrieval.graphContext.seedEntities?.length || 0;
    const linkCount = retrieval.graphContext.connectedRelations?.length || 0;

    emit({
      type: "step",
      step: {
        id: "search",
        status: "done",
        label: isIndonesian
          ? `Menemukan ${matchedCount} catatan relevan`
          : `Found ${matchedCount} relevant meeting${matchedCount === 1 ? "" : "s"}`,
      },
    });

    if (topicCount > 0 || linkCount > 0) {
      emit({
        type: "step",
        step: {
          id: "topics",
          status: "done",
          label: isIndonesian
            ? `Memeriksa ${topicCount} topik & ${linkCount} keterkaitan antar rapat`
            : `Checked ${topicCount} topic${topicCount === 1 ? "" : "s"} & ${linkCount} cross-meeting link${linkCount === 1 ? "" : "s"}`,
        },
      });
    }

    emit({
      type: "step",
      step: {
        id: "compose",
        status: "active",
        label: isIndonesian ? "Menyusun jawaban singkat & fokus..." : "Preparing a concise answer...",
      },
    });

    // Recent chat turns strictly scoped to this session (excluding error cards)
    const historyRows = db
      .select()
      .from(chatMessages)
      .where(and(eq(chatMessages.userId, req.user!.id), eq(chatMessages.sessionId, activeSessionId)))
      .all()
      .filter((h) => !h.isError)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .slice(-7, -1);

    const historyText = historyRows
      .map((h) => `${h.role === "user" ? "User" : "Assistant"}: ${h.content.slice(0, 400)}`)
      .join("\n");

    const interaction = await createInteractionWithFallback(ai, {
      system_instruction:
        "You are Notulenin's concise meeting assistant. " +
        "Answer in the exact same language as the user (Bahasa Indonesia if Indonesian, English if English). " +
        "STRICT STYLE RULES:\n" +
        "1. Be directly to the point — start immediately with the core answer in sentence 1.\n" +
        "2. For simple questions, keep the reply very short (1–3 crisp sentences or 2–5 short bullet points). Avoid long paragraphs and walls of text.\n" +
        "3. Do NOT ramble, do NOT add filler greetings/intros/outros, and do NOT explain unrelated background (A/B/C/D) the user did not ask for.\n" +
        "4. Use short bullet points with '- ' whenever listing multiple updates, decisions, owners, or tasks.\n" +
        "5. Mention the meeting title briefly in parentheses only where helpful for attribution (never fabricate facts).\n" +
        "6. Never mention internal technologies like GraphRAG, SQLite, TinyASR, or Gemini.\n" +
        "Return citedNoteIds containing only the exact Meeting IDs actually used in your answer.",
      input:
        `${historyText ? `CONVERSATION HISTORY:\n${historyText}\n\n` : ""}` +
        `${retrieval.contextText}\n\n` +
        `USER QUESTION:\n${query}`,
      generation_config: { thinking_level: "minimal" },
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            answer: { type: "string" },
            citedNoteIds: { type: "array", items: { type: "string" } },
          },
          required: ["answer", "citedNoteIds"],
        },
      },
    });

    emit({
      type: "step",
      step: {
        id: "compose",
        status: "done",
        label: isIndonesian ? "Selesai menyusun jawaban" : "Answer ready",
      },
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{"answer":"","citedNoteIds":[]}');
    const answerText = (
      parsed.answer ||
      (isIndonesian ? "Tidak ada informasi yang cocok di catatan Anda." : "No matching information found in your meetings.")
    ).trim();
    const citedSet = new Set<string>(Array.isArray(parsed.citedNoteIds) ? parsed.citedNoteIds : []);

    const citations = retrieval.candidateNotes
      .filter((cn) => citedSet.size === 0 || citedSet.has(cn.id))
      .slice(0, 5)
      .map((cn) => ({
        noteId: cn.id,
        title: cn.title,
        category: cn.category,
        timestampLabel: cn.timestampLabel,
        excerpt: cn.excerpt,
      }));

    const nowAssistant = new Date().toISOString();
    const assistantMsgRow = {
      id: crypto.randomUUID(),
      userId: req.user!.id,
      sessionId: activeSessionId,
      role: "assistant",
      content: answerText,
      isError: false,
      taggedNoteIdsJson: JSON.stringify(taggedNoteIds),
      citationsJson: JSON.stringify(citations),
      graphContextJson: JSON.stringify(retrieval.graphContext),
      createdAt: nowAssistant,
    };
    db.insert(chatMessages).values(assistantMsgRow).run();
    db.update(chatSessions)
      .set({ updatedAt: nowAssistant })
      .where(and(eq(chatSessions.id, activeSessionId), eq(chatSessions.userId, req.user!.id)))
      .run();

    emit({
      type: "done",
      userMessage: serializedUserMsg,
      assistantMessage: serializeChatMessage(assistantMsgRow),
    });
    res.end();
  } catch (err) {
    const { message, logLine } = getGeminiError(err);
    console.error("Chat error:", logLine);
    let errorMessage;
    if (activeSessionId) {
      const nowErr = new Date().toISOString();
      const errRow = {
        id: crypto.randomUUID(),
        userId: req.user!.id,
        sessionId: activeSessionId,
        role: "assistant",
        content: message,
        isError: true,
        taggedNoteIdsJson: "[]",
        citationsJson: "[]",
        graphContextJson: "{}",
        createdAt: nowErr,
      };
      try {
        db.insert(chatMessages).values(errRow).run();
        errorMessage = serializeChatMessage(errRow);
      } catch {
        // ignore secondary DB failure
      }
    }
    emit({ type: "error", error: message, errorMessage });
    if (!res.writableEnded && !res.destroyed) res.end();
  }
});

// Clean JSON error handler for body-parser / raw upload errors
app.use((err: { type?: string; status?: number; message?: string }, _req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  if (err?.type === "entity.too.large" || err?.status === 413) {
    res.status(413).json({ error: "Uploaded file or request is too large." });
    return;
  }
  if (err?.type === "entity.parse.failed") {
    res.status(400).json({ error: "Invalid request payload." });
    return;
  }
  res.status(typeof err?.status === "number" ? err.status : 500).json({
    error: "Something went wrong while processing your request.",
  });
});

async function start() {
  if (!isProduction) {
    const { createServer } = await import("vite");
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.resolve(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Notulenin server listening on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
