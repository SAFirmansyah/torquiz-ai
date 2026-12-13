# Torquiz

A grounded personal tutor: upload a PDF or paste your notes, get a topic map,
practise understanding-level questions, and receive feedback that cites the
exact page or section it came from.

> Deployed app: **TODO(user): add the Vercel URL here**
> Demo video: **TODO(user): add the demo video link here**

## Features

- **Material ingestion** — drag-and-drop a document (PDF, DOCX, DOC, TXT, MD,
  CSV, JSON, XML, HTML, RTF, …) or paste text. The server extracts text with
  page/section metadata, chunks and embeds it, then groups it into topics (FR1).
- **Topic map** — every topic shows an `unseen` / `ok` / `weak` badge.
- **Tutoring loop** — pick a topic to get a generated question, answer it in
  your own words, and get a score plus "what was right", "what was missing"
  and a verified citation (FR2, FR3).
- **Weak-topics tracking** — statuses update live after each answer, and
  "practise my weak topics" restricts new questions to weak topics (FR4).
- **Ask anything** — a separate free-form box over your material; questions
  with no supporting chunk get an honest "not covered" reply instead of a
  hallucinated answer (FR5).
- **Eight languages** — switch between English, Indonesian, Malay, Hindi,
  Simplified Chinese, Thai, Vietnamese, and Tagalog at any time (FR6).
- **Spoken answers (bonus)** — record with the mic; the cumulative recording is
  transcribed every few seconds and the transcript lands in the same editable
  textarea as typing. Submission always uses the normal marking pipeline
  (FR7).
- **Delete material** — clears the session's material, topics, questions and
  history and returns to the upload screen (FR8).

## Setup

Requirements: Node.js 20+, a Gemini API key, a Groq API key, and an Upstash Redis database (free tier, no card).

```bash
npm install
cp .env.example .env.local
# then edit .env.local:
#   GEMINI_API_KEY=...
#   GROQ_API_KEY=...
#   UPSTASH_REDIS_REST_URL=...
#   UPSTASH_REDIS_REST_TOKEN=...
npm run dev
```

Open <http://localhost:3000>. The microphone only works on `localhost` or an
HTTPS origin, so voice input needs a secure context in production.

## Run / build

```bash
npm run dev     # development server
npm run build   # production build
npm run start   # production server (respects $PORT)
```

## Architecture

```
app/
  page.tsx                  single-page client UI (upload → topics → Q&A)
  api/material/route.ts     POST upload/paste, DELETE reset
  api/question/route.ts     POST generate a question
  api/answer/route.ts       POST mark an answer + update topic status
  api/ask/route.ts          POST free-form question (retrieval-gated)
  api/transcribe/route.ts   POST audio → Groq Whisper transcript
components/                 UploadForm, TopicList, QuestionCard, AnswerBox,
                            FeedbackPanel, WeakTopicsPanel, AskBox, copy/i18n
lib/                        Gemini + Groq clients, chunking, retrieval, PDF and
                            DOCX/DOC/text extraction, prompts, session store
types/index.ts              shared domain types
```

There is no account or login. A `tutor_session` cookie identifies a `Session`
stored as one JSON value in **Upstash Redis** (`lib/redis.ts` +
`lib/sessionStore.ts`), with a 24h TTL refreshed on every save. This works from
Vercel's serverless functions because Redis lives outside any single instance.
The explicit "delete material" action removes the session key immediately.

## How AI is used

- **Gemini** (`lib/gemini.ts`):
  - embeddings for each chunk (batched, never one call per chunk);
  - one topic-extraction call per upload;
  - one question-generation call per topic;
  - one marking call per answer (retried once only if structured output fails
    to parse, then shown without a citation rather than inventing one);
  - one grounded answer call per free-form question, skipped entirely when
    retrieval finds nothing above the similarity threshold.
- **Groq Whisper** (`lib/groq.ts`): speech-to-text for spoken answers. The UI
  sends the cumulative audio blob every few seconds and once more on stop; the
  transcript is fully editable and goes through the same answer endpoint.

Every generation call is grounded in retrieved chunk text passed explicitly by
the caller. Free-tier rate limits are respected by keeping generation calls
serial and showing a "rate limited, try again shortly" message on 429.

## Deployment (Vercel + Upstash Redis)

Deploy the Next.js app to **Vercel** (standard serverless). Session state lives
in Upstash Redis, so no single-process constraint applies.

- Build: `npm run build` (Vercel detects Next.js automatically)
- Environment variables in Vercel project settings (never committed):
  `GEMINI_API_KEY`, `GROQ_API_KEY`, `UPSTASH_REDIS_REST_URL`,
  `UPSTASH_REDIS_REST_TOKEN`
- Upstash: create a free Redis database and copy the REST URL/token from its
  Details tab (Vercel's Storage/Integrations tab may provision it automatically).

Notes:

- Sessions expire 24h after the last activity, or immediately via "delete
  material".
- Vercel limits serverless request bodies (4.5 MB by default), so very large
  uploads can be rejected by the platform before reaching the app.
- Smoke-test the deployed URL in an incognito window: upload → question →
  answer → citation → weak topic → language switch → out-of-material.

## Sample material

`public/sample-material.pdf` is bundled for quick demos and is linked from the
upload screen. **TODO(user): replace it with the final sample PDF if the
content changes.**

## Known limits

- Sessions are anonymous and expire after 24h of inactivity (or on delete) by
  design (FR8.2). Writes are last-write-wins: two concurrent requests on the
  same session can overwrite each other's changes.
- Uploads are capped at 4 MB to stay under Vercel's serverless request-body
  limit.
- Documents must contain a text layer. Scanned/image-only PDFs and unsupported
  binary files show an explicit "couldn't read this as text" message.
- Supported uploads: PDF, DOCX, legacy DOC, and UTF-8 text formats (TXT, MD,
  CSV, TSV, JSON, XML, HTML, RTF, YAML, TEX, SRT, VTT, …).
- Voice transcription depends on Groq availability; failures show an inline
  message and you can always type instead.
