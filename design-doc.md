# Design Doc: Grounded Personal Tutor

Translates `requirements.md` into an actual system shape: architecture, request flows, prompt design, folder structure, and UI screens. This is what you build against.

## 1. High-level architecture

```mermaid
flowchart TB
    subgraph Browser
        UI[Next.js pages/components]
        Rec[Voice recorder]
    end

    subgraph "Next.js app (Vercel)"
        API_material["/api/material"]
        API_question["/api/question"]
        API_answer["/api/answer"]
        API_ask["/api/ask"]
        API_transcribe["/api/transcribe"]
        Store[(In-memory session store,\nkeyed by session id)]
    end

    subgraph External
        Gemini[Gemini API\ngeneration + embeddings]
        Groq[Groq Whisper API\nspeech-to-text]
    end

    UI -- upload document/text --> API_material
    API_material -- extract, chunk, embed --> Gemini
    API_material -- store chunks/topics --> Store
    UI -- request question --> API_question
    API_question -- read chunks --> Store
    API_question -- generate --> Gemini
    UI -- submit typed/voice answer --> API_answer
    API_answer -- read source chunks --> Store
    API_answer -- mark --> Gemini
    API_answer -- update tally --> Store
    UI -- free-form question --> API_ask
    API_ask -- retrieval --> Store
    API_ask -. only if above threshold .-> Gemini
    Rec -- audio --> API_transcribe
    API_transcribe --> Groq
    API_transcribe -- live text --> UI
```

**Why one Next.js app**: a single Vercel deploy target, API routes double as the backend, and the session store lives in server memory for the duration of the instance (acceptable since there's no cross-session persistence requirement — see NFR/FR8). No separate backend service, no separate vector DB service.

## 2. Session store design

A session store is a plain object keyed by a session ID (random UUID set in a cookie on first visit, no login). For a hackathon-scale deploy (single-ish serverless instance, short-lived demo), an in-memory `Map<sessionId, Session>` on the server is sufficient — **caveat**: Vercel serverless functions can cold-start/scale to multiple instances, so an in-memory Map is not guaranteed to survive between requests in production. Two acceptable approaches, pick one during build:

- **Simplest (recommended for 48h)**: run the backend as a single long-lived Node process (Render, not Vercel serverless) so in-memory state reliably persists across requests within a session. This only affects *deployment*, not the Next.js code itself — Next.js can run as a standalone Node server on Render just as easily as on Vercel.
- **Alternative**: if staying on Vercel serverless, back the session store with a free-tier external store (e.g. Vercel KV / Upstash Redis free tier) instead of a plain Map, so state survives across function invocations.

Given the earlier "free tools only, minimize moving parts" principle, **default to the Render single-process option** — it keeps the data model in section 3 of the requirements doc unchanged and avoids introducing a new storage dependency.

## 3. Request flows

### 3.1 Upload material
1. Learner uploads a document (PDF, DOCX, DOC, TXT, MD, …) or pastes text, selects language.
2. `POST /api/material`: extract text (+page/section metadata) → chunk (~300–500 tokens) → embed each chunk via Gemini embeddings → run one topic-extraction LLM call over the chunk set → store `Chunk[]` and `Topic[]` in `Session`.
3. Response: topic list rendered in the UI (learner sees this before any question starts).
4. Failure path: extraction yields empty/garbage text → return a typed error (`{ error: "unreadable" }`) → UI shows FR-Fallback1 message, no topics rendered.

### 3.2 Ask for a question
1. Learner picks a topic (or "practise weak topics" mode, which internally restricts to topics with `status === "weak"`).
2. `POST /api/question { topicId, mode }`: look up topic's `chunkIds` → fetch those `Chunk.text` → prompt Gemini (template in section 5) for one understanding-level question in the selected language → store `Question` (with `sourceChunkIds`) → return it to the UI.

### 3.3 Submit an answer (typed or voice)
1. If voice: learner records; `POST /api/transcribe` streams/returns transcript text into the answer box live; learner can edit.
2. Learner submits (same button, same payload shape regardless of input method — `answerSource` is just metadata for analytics/debugging, not branching logic).
3. `POST /api/answer { questionId, answerText }`: look up the `Question.sourceChunkIds` → fetch those chunks' text → prompt Gemini (marking template, section 5) with **only** that chunk text + the answer → parse structured response `{ score, right, missing, citation }`.
4. Update `Topic.attempts` tally and recompute `status` (FR4.2 rule) → return `Attempt` + updated topic status to UI → weak-topics view re-renders immediately (no reload, client-side state update from the response).
5. Failure path: structured output fails to parse twice → return `{ score, right, missing, citation: null }` → UI shows the score/feedback without a citation line rather than fabricating one.

### 3.4 Free-form question ("is X covered?")
1. Learner types a question into a separate "ask anything about your material" input (distinct from answering a posed question).
2. `POST /api/ask { questionText }`: embed the question → cosine-similarity against all stored chunk embeddings → if max similarity < threshold, **skip the Gemini call entirely** and return the fixed "not covered" message (in the selected language) → if above threshold, call Gemini with only the top-k retrieved chunks and the question, same grounding rule as marking.
3. This is the structural enforcement of FR5 — the gate happens before any generation call exists, not as a hope that the model says the right thing.

### 3.5 Delete material
1. Learner clicks "delete my material" → `DELETE /api/material` → server clears that session's `material`, `chunks`, `topics`, `history` → UI resets to the upload screen.

## 4. Prompt design (templates, parameterized by language)

All prompts are parameterized by `{language}` ("English" or "Indonesian") and never mix languages in output. Keep these as versioned template strings/functions, not scattered inline strings, so language and grounding rules stay centrally auditable — this also makes NFR1 (grounding enforced structurally) easier to verify: every one of these functions requires `chunks` as a parameter, so there's no code path that calls Gemini for generation/marking without passing material context.

- **Topic extraction**: input = all chunks (or chunk summaries if the document is large); instruction = "identify the distinct topics covered in this material; for each, list which chunk IDs support it; do not add topics not evidenced in the text."
- **Question generation**: input = one topic's chunk text; instruction = "write one question that tests understanding (why / what-if / explain-in-your-own-words / spot-the-mistake), answerable only from this text, in {language}; do not ask about anything not stated here."
- **Marking**: input = question + chunk text + learner's answer; instruction = "score the answer from 0–100 using ONLY the provided text as ground truth, even if you know more about this topic elsewhere; state what was right, what was missing, and quote the exact sentence(s) from the text that support your marking; respond in {language}; output as structured JSON: `{score, right, missing, citation}`."
- **Free-form answer (ask)**: input = question + top-k retrieved chunks; instruction = "answer only using the provided text; if the provided text doesn't address the question, say so explicitly rather than answering from general knowledge; respond in {language}."
- **Out-of-material fixed message**: not an LLM call — a static string per language ("This isn't covered in your uploaded material." / Indonesian equivalent), returned directly by the retrieval gate (section 3.4).

## 5. UI screens / component breakdown

1. **Upload screen** — file picker + paste-text textarea + language selector + (stretch) URL input. Submits to `/api/material`.
2. **Topic overview** — list of topics from the response, each showing `status` (unseen/ok/weak) as a badge. Entry point to "start a topic" or "practise weak topics".
3. **Question/Answer screen** — question text, answer text box (typed or voice-populated, per 3.3), submit button, mic button (toggles recording, streams to `/api/transcribe`).
4. **Feedback panel** — appears after submission: score, right/missing text, citation block (quoted text + page/section reference) — shown inline, not a separate navigation.
5. **Weak-topics view** — always-visible sidebar or tab showing current topic statuses, updating reactively from each `/api/answer` response; a "practise weak topics" button that feeds into the question/answer screen in that restricted mode.
6. **Ask-anything box** — small persistent input ("ask something about your material") separate from the Q&A flow, calling `/api/ask`.
7. **Delete-material control** — visible button (settings area or header), calls `DELETE /api/material`, resets UI to screen 1.

State management: React state/context at the page level is sufficient (no need for Redux/Zustand at this scope) — `Session` summary (topics + statuses) held client-side and refreshed from each API response rather than re-fetched separately.

## 6. Repo / folder structure

```
/app                      (Next.js app router)
  /api/material/route.ts
  /api/material/route.ts (DELETE handler in same file)
  /api/question/route.ts
  /api/answer/route.ts
  /api/ask/route.ts
  /api/transcribe/route.ts
  /page.tsx               (main single-page flow)
/components
  UploadForm.tsx
  TopicList.tsx
  QuestionCard.tsx
  AnswerBox.tsx           (typed + voice input, shared submit path)
  FeedbackPanel.tsx
  WeakTopicsPanel.tsx
  AskBox.tsx
/lib
  gemini.ts               (generation + embedding client wrapper)
  groq.ts                 (whisper transcription client wrapper)
  chunking.ts             (text splitting + metadata)
  retrieval.ts            (cosine similarity top-k)
  prompts.ts              (all prompt templates, section 4)
  sessionStore.ts         (in-memory Map<sessionId, Session>)
  pdf.ts                  (PDF text + page extraction)
  document.ts             (DOCX/DOC/plain-text extraction dispatch)
/types
  index.ts                (Session, Chunk, Topic, Question, Attempt — from requirements.md section 3)
README.md
```

## 7. Deployment plan

- Host the Next.js app as a standalone Node server on Render (see section 2 rationale) rather than Vercel serverless, so the in-memory session store behaves predictably.
- Environment variables: `GEMINI_API_KEY`, `GROQ_API_KEY` set in Render's dashboard, never committed (`.env` in `.gitignore` from commit one).
- Smoke-test the deployed link in an incognito window before submission (upload → question → answer → citation → weak topic → language switch → out-of-material) — this is the section 6 acceptance checklist from requirements.md, run against the live URL, not just localhost.

## 8. Open implementation risk to watch

- Gemini/Groq free-tier rate limits under concurrent judge testing (NFR3) — test with a rapid-fire sequence of calls before the deadline, not just one slow manual pass, since judges may hit the app faster than you did while building.
- **Confirmed free-tier numbers (from AI Studio console, not public docs)**: generation (`gemini-3.1-flash-lite` / `gemini-3.5-flash-lite`) is capped at 15 RPM / 250K TPM / 500 RPD, identical for both models; embeddings get a larger budget (~100 RPM / 30K TPM / ~1K RPD). Two concrete build rules follow from this:
  - All generation calls (`lib/gemini.ts`) must be invoked one at a time — never fan out parallel calls across topics/questions, since 15 RPM will 429 under concurrency.
  - Chunk embedding (`lib/chunking.ts` → `lib/gemini.ts`) must batch multiple chunks per request rather than one request per chunk, since a single long document can otherwise consume most of the embedding quota in one upload.
  - Keep the model name behind one exported constant (e.g. `GENERATION_MODEL` in `lib/gemini.ts`) rather than inlined per call site, so swapping between `gemini-3.1-flash-lite` and `gemini-3.5-flash-lite` (or up to `gemini-3.8-flash` if output quality demands it) during testing stays a one-line change.
