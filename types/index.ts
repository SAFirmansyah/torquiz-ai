// Shared domain types for the Grounded Personal Tutor.
// Frozen after Stage 0: later changes must be additive only.

export type Language = "en" | "id";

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
  name: string;
  chunkIds: string[];
  status: TopicStatus;
  attempts: TopicAttempts;
}

export interface Question {
  id: string;
  topicId: string;
  text: string;
  sourceChunkIds: string[];
  language: Language;
}

export interface Citation {
  chunkId: string;
  quote: string;
  location: ChunkLocation;
}

export interface Attempt {
  questionId: string;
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
  sourceType: SourceType;
  rawText: string;
  chunks: Chunk[];
}

export interface Session {
  id: string;
  language: Language;
  material: SessionMaterial | null;
  topics: Topic[];
  history: Attempt[];
  /** Questions generated during this session, keyed by id (needed to mark answers). */
  questions: Record<string, Question>;
}

// --- API response helpers -------------------------------------------------

export interface MaterialResponse {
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

export interface AnswerResponse {
  attempt: Attempt;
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
    | "transcription_failed"
    | "bad_request"
    | "no_weak_topics"
    | "internal";
  message: string;
}
