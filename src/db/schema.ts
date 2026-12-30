import { sqliteTable, text, integer, real } from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  username: text("username").notNull().unique(),
  displayName: text("display_name").notNull(),
  email: text("email").notNull().default(""),
  jobTitle: text("job_title").notNull().default(""),
  bio: text("bio").notNull().default(""),
  passwordHash: text("password_hash").notNull(),
  dailyGoalTarget: integer("daily_goal_target").notNull().default(800),
  selectedStyleId: text("selected_style_id").notNull().default("executive-formal"),
  avatarFileName: text("avatar_file_name"),
  avatarMimeType: text("avatar_mime_type"),
  workspacePath: text("workspace_path"),
  createdAt: text("created_at").notNull(),
});

export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: integer("expires_at").notNull(),
  createdAt: text("created_at").notNull(),
});

export const folders = sqliteTable("folders", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  icon: text("icon").notNull().default("folder"),
  createdAt: text("created_at").notNull(),
});

export const contacts = sqliteTable("contacts", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  createdAt: text("created_at").notNull(),
});

export const notes = sqliteTable("notes", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  folderId: text("folder_id").notNull(),
  title: text("title").notNull(),
  category: text("category").notNull().default("Meeting"),
  outputMode: text("output_mode").notNull().default("meeting_notes"),
  languageLabel: text("language_label").notNull().default("Auto"),
  durationSeconds: integer("duration_seconds").notNull().default(0),
  wordCount: integer("word_count").notNull().default(0),
  fillerWordsRemoved: integer("filler_words_removed").notNull().default(0),
  completed: integer("completed", { mode: "boolean" }).notNull().default(false),
  speakersJson: text("speakers_json").notNull().default("[]"),
  segmentsJson: text("segments_json").notNull().default("[]"),
  rawTranscript: text("raw_transcript").notNull().default(""),
  outlineJson: text("outline_json").notNull().default("[]"),
  documentJson: text("document_json").notNull().default("{}"),
  correctionsJson: text("corrections_json").notNull().default("[]"),
  graphIndexedAt: text("graph_indexed_at"),
  audioFileName: text("audio_file_name"),
  audioMimeType: text("audio_mime_type"),
  workspaceFolder: text("workspace_folder"),
  summaryPreview: text("summary_preview").notNull().default(""),
  source: text("source").notNull().default("tinyasr_mic"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const graphEntities = sqliteTable("graph_entities", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  canonicalName: text("canonical_name").notNull(),
  type: text("type").notNull(), // person | topic | project | decision | action | organization | term
  description: text("description").notNull().default(""),
  communityId: text("community_id").notNull().default("c-0"),
  degree: integer("degree").notNull().default(0),
  updatedAt: text("updated_at").notNull(),
});

export const graphEdges = sqliteTable("graph_edges", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  sourceEntityId: text("source_entity_id")
    .notNull()
    .references(() => graphEntities.id, { onDelete: "cascade" }),
  targetEntityId: text("target_entity_id")
    .notNull()
    .references(() => graphEntities.id, { onDelete: "cascade" }),
  relationType: text("relation_type").notNull(),
  weight: real("weight").notNull().default(1),
  evidence: text("evidence").notNull().default(""),
  noteIdsJson: text("note_ids_json").notNull().default("[]"),
  updatedAt: text("updated_at").notNull(),
});

export const graphNoteEntities = sqliteTable("graph_note_entities", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  noteId: text("note_id")
    .notNull()
    .references(() => notes.id, { onDelete: "cascade" }),
  entityId: text("entity_id")
    .notNull()
    .references(() => graphEntities.id, { onDelete: "cascade" }),
  salience: real("salience").notNull().default(1),
});

export const graphCommunities = sqliteTable("graph_communities", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  summary: text("summary").notNull().default(""),
  entityCount: integer("entity_count").notNull().default(0),
  color: text("color").notNull().default("#2B70E0"),
  updatedAt: text("updated_at").notNull(),
});

export const chatSessions = sqliteTable("chat_sessions", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull().default("New chat"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const chatMessages = sqliteTable("chat_messages", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  sessionId: text("session_id"),
  role: text("role").notNull(), // user | assistant
  content: text("content").notNull(),
  isError: integer("is_error", { mode: "boolean" }).notNull().default(false),
  taggedNoteIdsJson: text("tagged_note_ids_json").notNull().default("[]"),
  citationsJson: text("citations_json").notNull().default("[]"),
  graphContextJson: text("graph_context_json").notNull().default("{}"),
  createdAt: text("created_at").notNull(),
});
