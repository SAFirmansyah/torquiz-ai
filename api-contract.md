# API Contract (Stage 0)

All routes live in the Next.js app (`/app/api/...`) and share one
Redis-backed session, identified by the `tutor_session` cookie. The first response that needs
a session sets the cookie (`Set-Cookie: tutor_session=...`); clients must send
cookies on subsequent requests (`fetch(..., { credentials: "same-origin" })`).

All request/response bodies are JSON unless noted. Errors use HTTP status codes
plus:

```json
{ "error": "unreadable", "message": "Human-readable explanation" }
```

Error codes: `unreadable`, `no_material`, `not_found`, `rate_limited`,
`transcription_failed`, `bad_request`, `no_weak_topics`, `internal`.

Types are defined in `/types/index.ts` (`Session`, `Chunk`, `Topic`,
`Question`, `Attempt`, `Citation`, ...).

## POST /api/material

`Content-Type: multipart/form-data`

| field      | type            | required | notes                            |
| ---------- | --------------- | -------- | -------------------------------- |
| `file`     | document file   | one of   | `file` or `text` must be present  |
| `text`     | string          | one of   | pasted material                  |
| `language` | `"en" \| "id"`  | no       | defaults to `en`                 |

Accepted `file` types: PDF (page-aware), DOCX, legacy DOC, and UTF-8 text files
such as TXT, MD, CSV, TSV, JSON, XML, HTML, RTF, YAML, TEX, SRT and VTT. Unknown
binary files are rejected with `422 unreadable`.

Process: extract text (+ page/section metadata) → chunk → `embedBatch()` →
one topic-extraction generation call → store chunks/topics on the session.

Success `200`:

```json
{
  "topics": [
    {
      "id": "topic-1",
      "name": "Topic name",
      "chunkIds": ["chunk-1", "chunk-2"],
      "status": "unseen",
      "attempts": { "correct": 0, "partial": 0, "wrong": 0 }
    }
  ],
  "chunkCount": 12,
  "pageCount": 4,
  "sourceType": "pdf"
}
```

(`pageCount` is present for PDFs only. `sourceType` is `pdf` or `text`.)

Failure `422` when no usable text could be extracted:

```json
{ "error": "unreadable", "message": "..." }
```

`429` → `{ "error": "rate_limited", "message": "..." }`.

## DELETE /api/material

Clears material, chunks, topics, questions and history for the session.

Success `200`: `{ "ok": true }`

## POST /api/question

```json
{ "topicId": "topic-1", "mode": "normal", "language": "en" }
```

- `topicId` is required for `mode: "normal"` (ignored/allowed for
  `"weak-practice"`).
- `mode`: `"normal" | "weak-practice"` (default `"normal"`).
- `language` is optional; when present it updates the session language.

Success `200`:

```json
{
  "question": {
    "id": "q-...",
    "topicId": "topic-1",
    "text": "Why ...?",
    "sourceChunkIds": ["chunk-1"],
    "language": "en"
  },
  "topic": { "...": "Topic" }
}
```

Errors: `400 bad_request`, `404 not_found`, `409 no_weak_topics`,
`400 no_material`, `429 rate_limited`.

## POST /api/answer

```json
{ "questionId": "q-...", "answerText": "...", "answerSource": "typed" }
```

`answerSource` is `"typed" | "voice"` and defaults to `"typed"`; it is metadata
only, both paths go through the same marking pipeline.

Success `200`:

```json
{
  "attempt": {
    "questionId": "q-...",
    "topicId": "topic-1",
    "answerText": "...",
    "answerSource": "typed",
    "score": 72,
    "whatWasRight": "...",
    "whatWasMissing": "...",
    "citation": {
      "chunkId": "chunk-1",
      "quote": "Exact sentence from the source chunk",
      "location": { "page": 2 }
    },
    "timestamp": "2026-01-01T00:00:00.000Z"
  },
  "topic": { "...": "Topic with updated status" }
}
```

`citation` is `null` when structured marking output could not be parsed after
two attempts (never fabricated). Errors: `400 bad_request`, `404 not_found`,
`429 rate_limited`.

## POST /api/ask

Free-form question about the material.

```json
{ "questionText": "Is X covered?", "language": "en" }
```

Retrieval runs first. If the best chunk similarity is below the threshold, no
generation call is made and the fixed message is returned.

Success `200` (not covered):

```json
{
  "covered": false,
  "answer": "This isn't covered in your uploaded material.",
  "citations": []
}
```

Success `200` (covered): `covered: true`, grounded answer text, and citations
for the chunks used.

Errors: `400 no_material`, `429 rate_limited`.

## POST /api/transcribe

`Content-Type: multipart/form-data`

| field      | type      | required | notes                  |
| ---------- | --------- | -------- | ---------------------- |
| `audio`    | audio blob| yes      | webm/wav/mp3/m4a/...   |
| `language` | string    | no       | ISO-639-1 hint         |

Success `200`: `{ "text": "transcribed text" }`

Failure `422`: `{ "error": "transcription_failed", "message": "..." }`
(empty transcript or Groq error) — the UI shows this inline and lets the
learner type instead.
