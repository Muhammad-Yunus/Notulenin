import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import fs from "fs";
import path from "path";
import * as schema from "./schema";

export const DATA_DIR = path.resolve(process.cwd(), "data");
export const AUDIO_DIR = path.resolve(DATA_DIR, "audio");
export const AVATARS_DIR = path.resolve(DATA_DIR, "avatars");
export const DB_PATH = path.resolve(DATA_DIR, "notulenin.db");

export function ensureDataDirs(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(AUDIO_DIR)) fs.mkdirSync(AUDIO_DIR, { recursive: true });
  if (!fs.existsSync(AVATARS_DIR)) fs.mkdirSync(AVATARS_DIR, { recursive: true });
}

ensureDataDirs();

const sqlite = new Database(DB_PATH);
sqlite.pragma("journal_mode = WAL");
sqlite.pragma("foreign_keys = ON");

function ensureColumn(table: string, column: string, definition: string): void {
  const cols = sqlite.pragma(`table_info(${table})`) as { name: string }[];
  if (!cols.some((c) => c.name === column)) {
    sqlite.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

// Safe idempotent schema creation matching Drizzle schema definitions
sqlite.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    job_title TEXT NOT NULL DEFAULT '',
    bio TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    daily_goal_target INTEGER NOT NULL DEFAULT 800,
    selected_style_id TEXT NOT NULL DEFAULT 'executive-formal',
    avatar_file_name TEXT,
    avatar_mime_type TEXT,
    workspace_path TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS folders (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    icon TEXT NOT NULL DEFAULT 'folder',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS contacts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS notes (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    folder_id TEXT NOT NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Meeting',
    output_mode TEXT NOT NULL DEFAULT 'meeting_notes',
    language_label TEXT NOT NULL DEFAULT 'Auto',
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    word_count INTEGER NOT NULL DEFAULT 0,
    filler_words_removed INTEGER NOT NULL DEFAULT 0,
    completed INTEGER NOT NULL DEFAULT 0,
    speakers_json TEXT NOT NULL DEFAULT '[]',
    segments_json TEXT NOT NULL DEFAULT '[]',
    raw_transcript TEXT NOT NULL DEFAULT '',
    outline_json TEXT NOT NULL DEFAULT '[]',
    document_json TEXT NOT NULL DEFAULT '{}',
    corrections_json TEXT NOT NULL DEFAULT '[]',
    graph_indexed_at TEXT,
    audio_file_name TEXT,
    audio_mime_type TEXT,
    workspace_folder TEXT,
    summary_preview TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT 'tinyasr_mic',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS graph_entities (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    canonical_name TEXT NOT NULL,
    type TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    community_id TEXT NOT NULL DEFAULT 'c-0',
    degree INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS graph_edges (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    source_entity_id TEXT NOT NULL REFERENCES graph_entities(id) ON DELETE CASCADE,
    target_entity_id TEXT NOT NULL REFERENCES graph_entities(id) ON DELETE CASCADE,
    relation_type TEXT NOT NULL,
    weight REAL NOT NULL DEFAULT 1,
    evidence TEXT NOT NULL DEFAULT '',
    note_ids_json TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS graph_note_entities (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
    entity_id TEXT NOT NULL REFERENCES graph_entities(id) ON DELETE CASCADE,
    salience REAL NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS graph_communities (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    entity_count INTEGER NOT NULL DEFAULT 0,
    color TEXT NOT NULL DEFAULT '#2B70E0',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS chat_sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT 'New chat',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS chat_messages (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    session_id TEXT,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    is_error INTEGER NOT NULL DEFAULT 0,
    tagged_note_ids_json TEXT NOT NULL DEFAULT '[]',
    citations_json TEXT NOT NULL DEFAULT '[]',
    graph_context_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_graph_entities_user ON graph_entities(user_id);
  CREATE INDEX IF NOT EXISTS idx_graph_edges_user ON graph_edges(user_id);
  CREATE INDEX IF NOT EXISTS idx_graph_note_entities_user ON graph_note_entities(user_id);
  CREATE INDEX IF NOT EXISTS idx_chat_sessions_user ON chat_sessions(user_id);
  CREATE INDEX IF NOT EXISTS idx_chat_messages_user ON chat_messages(user_id);
`);

// Backfill new columns safely on pre-existing SQLite databases
ensureColumn("users", "email", "TEXT NOT NULL DEFAULT ''");
ensureColumn("users", "job_title", "TEXT NOT NULL DEFAULT ''");
ensureColumn("users", "bio", "TEXT NOT NULL DEFAULT ''");
ensureColumn("users", "avatar_file_name", "TEXT");
ensureColumn("users", "avatar_mime_type", "TEXT");
ensureColumn("users", "workspace_path", "TEXT");
ensureColumn("notes", "corrections_json", "TEXT NOT NULL DEFAULT '[]'");
ensureColumn("notes", "graph_indexed_at", "TEXT");
ensureColumn("notes", "workspace_folder", "TEXT");
ensureColumn("notes", "summary_preview", "TEXT NOT NULL DEFAULT ''");
ensureColumn("chat_messages", "session_id", "TEXT");
ensureColumn("chat_messages", "is_error", "INTEGER NOT NULL DEFAULT 0");
sqlite.exec(`CREATE INDEX IF NOT EXISTS idx_chat_messages_session ON chat_messages(session_id);`);

export const db = drizzle(sqlite, { schema });
export { sqlite };
