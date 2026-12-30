export type OutputMode =
  | "meeting_notes"
  | "todo_list"
  | "email"
  | "clean_transcript"
  | "phone_call"
  | "podcast_radio"
  | "interview_qa";

export type SidebarView =
  | "home"
  | "notes"
  | "recordings"
  | "graph"
  | "styles"
  | "devices"
  | "integrations"
  | "settings"
  | "account"
  | `folder:${string}`;

export type NoteCategory = "Meeting" | "Calls" | "Podcasts" | "Journal" | "Email";

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  email: string;
  jobTitle: string;
  bio: string;
  selectedStyleId: string;
  hasAvatar?: boolean;
  avatarVersion?: string | null;
  workspacePath?: string;
  defaultWorkspacePath?: string;
  createdAt?: string;
}

export interface WordToken {
  text: string;
  start: number;
  join?: boolean;
}

export interface TranscriptSegment {
  id: string;
  speaker: string;
  text: string;
  startSec: number;
  endSec: number;
  words?: WordToken[];
}

export interface TranscriptCorrection {
  id: string;
  segmentId: string;
  originalText: string;
  suggestedText: string;
  reason: string;
  status: "pending" | "accepted" | "rejected";
}

export interface OutlineHighlight {
  text: string;
  tag: "Decision" | "Deadline" | "Owner";
  badgeLabel: string;
}

export interface ActionItem {
  task: string;
  owner: string;
  dueDate: string;
  priority: "High" | "Medium" | "Low";
  done?: boolean;
}

export interface AgendaTopic {
  topic: string;
  summary: string;
  timestampLabel?: string;
}

export interface QaPair {
  question: string;
  answer: string;
}

export interface SpeakerNameMapping {
  originalLabel: string;
  realName: string;
}

export interface FormattedDocument {
  title: string;
  category: NoteCategory;
  executiveSummary: string;
  cleanedTranscript: string;
  agendaTopics: AgendaTopic[];
  keyDecisions: string[];
  keyQuotes?: string[];
  qaPairs?: QaPair[];
  actionItems: ActionItem[];
  openQuestions: string[];
  nextSteps: string[];
  outlineHighlights: OutlineHighlight[];
  speakerNamesMap?: SpeakerNameMapping[];
  emailSubject?: string;
  emailBody?: string;
}

export interface NoteRecord {
  id: string;
  folderId: string;
  title: string;
  category: NoteCategory;
  outputMode: OutputMode;
  languageLabel: string;
  durationSeconds: number;
  wordCount: number;
  fillerWordsRemoved: number;
  completed: boolean;
  speakers: string[];
  segments: TranscriptSegment[];
  rawTranscript: string;
  outlineHighlights: OutlineHighlight[];
  document: FormattedDocument;
  corrections: TranscriptCorrection[];
  graphIndexedAt: string | null;
  hasAudio: boolean;
  workspaceFolder?: string | null;
  source: "tinyasr_mic" | "tinyasr_file";
  createdAt: string;
  updatedAt: string;
}

export interface FolderItem {
  id: string;
  userId?: string;
  name: string;
  icon: "briefcase" | "phone" | "radio" | "notepad" | "mail" | "folder";
  createdAt?: string;
}

export interface ContactItem {
  id: string;
  name: string;
  createdAt?: string;
}

export interface WritingStyle {
  id: string;
  name: string;
  description: string;
  instruction: string;
}

export interface TinyAsrModelInfo {
  file: string;
  name: string;
  langs: string[];
  mb: number;
}

export interface LanguageOption {
  id: string;
  label: string;
  shortLabel: string;
  modelFile?: string;
  langCode?: string;
}

export type EngineStatus =
  | "idle"
  | "downloading_model"
  | "ready"
  | "recording"
  | "paused"
  | "transcribing_file"
  | "summarizing"
  | "error";

// GraphRAG types
export type GraphEntityType =
  | "person"
  | "topic"
  | "project"
  | "decision"
  | "action"
  | "organization"
  | "term";

export interface GraphEntityNode {
  id: string;
  name: string;
  canonicalName: string;
  type: GraphEntityType;
  description: string;
  communityId: string;
  degree: number;
  noteIds: string[];
}

export interface GraphEdgeItem {
  id: string;
  sourceEntityId: string;
  targetEntityId: string;
  relationType: string;
  weight: number;
  evidence: string;
  noteIds: string[];
}

export interface GraphCommunityItem {
  id: string;
  label: string;
  summary: string;
  entityCount: number;
  color: string;
}

export interface GraphNoteNode {
  id: string;
  title: string;
  category: NoteCategory;
  createdAt: string;
  entityIds: string[];
}

export interface GraphPayload {
  entities: GraphEntityNode[];
  edges: GraphEdgeItem[];
  communities: GraphCommunityItem[];
  notes: GraphNoteNode[];
  stats: {
    totalNotes: number;
    indexedNotes: number;
    unindexedNotes: number;
    entityCount: number;
    edgeCount: number;
    communityCount: number;
    crossMeetingEdges: number;
  };
}

export interface ChatCitation {
  noteId: string;
  title: string;
  category: string;
  timestampLabel?: string;
  excerpt: string;
}

export interface ChatGraphContext {
  seedEntities?: string[];
  connectedRelations?: string[];
  communities?: string[];
  bridgedNotes?: string[];
  mode?: "tagged" | "cross_meeting";
}

export interface ChatSessionItem {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
  lastMessagePreview?: string;
}

export interface ChatMessageItem {
  id: string;
  sessionId?: string | null;
  role: "user" | "assistant";
  content: string;
  isError?: boolean;
  taggedNoteIds: string[];
  citations: ChatCitation[];
  graphContext: ChatGraphContext;
  createdAt: string;
}

export interface ChatProgressStep {
  id: string;
  label: string;
  status: "active" | "done";
}
