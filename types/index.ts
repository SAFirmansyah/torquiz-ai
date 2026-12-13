// Shared domain types for the Grounded Personal Tutor.
// Frozen after Stage 0: later changes must be additive only.

export type Language =
  | "en"
  | "id"
  | "ms"
  | "hi"
  | "zh-CN"
  | "th"
  | "vi"
  | "tl";

/** "url" remains for previously saved materials; new URL ingestion is disabled. */
export type SourceType = "pdf" | "text" | "url" | "image";

export type AnswerSource = "typed" | "voice";

export type TopicStatus = "unseen" | "ok" | "weak";

export interface ChunkLocation {
  /** 1-based page number for PDF material. */
  page?: number;
  /** Section/paragraph index for pasted text, web pages or PDF fallback. */
  section?: string;
}

export interface Chunk {
  id: string;
  text: string;
  embedding: number[];
  location: ChunkLocation;
  topicIds: string[];
}

export interface TopicAttempts {
  correct: number;
  partial: number;
  wrong: number;
}

export interface Topic {
  id: string;
  materialId: string;
  name: string;
  chunkIds: string[];
  status: TopicStatus;
  attempts: TopicAttempts;
}

export interface Question {
  id: string;
  materialId: string;
  topicId: string;
  text: string;
  sourceChunkIds: string[];
  language: Language;
  translations?: Partial<Record<Language, string>>;
}

export interface Citation {
  chunkId: string;
  quote: string;
  location: ChunkLocation;
}

export interface Attempt {
  questionId: string;
  materialId: string;
  topicId: string;
  answerText: string;
  answerSource: AnswerSource;
  score: number;
  whatWasRight: string;
  whatWasMissing: string;
  citation: Citation | null;
  timestamp: string;
}

export interface SessionMaterial {
  id: string;
  name: string;
  createdAt: string;
  sourceType: SourceType;
  rawText: string;
  chunks: Chunk[];
  topics: Topic[];
  questions: Record<string, Question>;
  history: Attempt[];
  pageCount?: number;
}

export interface Session {
  id: string;
  language: Language;
  materials: MaterialSummary[];
  activeMaterialId: string | null;
}

// --- API response helpers -------------------------------------------------

export interface MaterialSummary {
  materialId: string;
  name: string;
  sourceType: SourceType;
  createdAt: string;
  chunkCount: number;
  topicCount: number;
}

export interface MaterialLibraryResponse {
  materials: MaterialSummary[];
  activeMaterialId: string | null;
  language: Language;
}

export interface MaterialResponse {
  materialId: string;
  name: string;
  createdAt: string;
  questions: Question[];
  history: Attempt[];
  sourceTextByTopic: Record<string, string>;
  topics: Topic[];
  chunkCount: number;
  pageCount?: number;
  skippedImageIndexes?: number[];
  sourceType: SourceType;
}

export interface QuestionResponse {
  questions: Question[];
  topic: Topic;
  sourceText: string;
}

export interface QuestionTranslationResponse {
  questionsByMaterial: Record<string, Question[]>;
}

export interface AnswerResponse {
  attempt: Omit<Attempt, "citation"> & { citation: Citation };
  topic: Topic;
}

export interface AskResponse {
  covered: boolean;
  answer: string;
  citations: Citation[];
}

export interface TranscribeResponse {
  text: string;
}

export interface ApiError {
  error:
    | "unreadable"
    | "image_unreadable"
    | "url_unreadable"
    | "file_too_large"
    | "no_material"
    | "not_found"
    | "rate_limited"
    | "citation_unavailable"
    | "transcription_failed"
    | "bad_request"
    | "deprecated"
    | "no_weak_topics"
    | "internal";
  message: string;
}
