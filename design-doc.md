# Design Doc: Grounded Personal Tutor

Translates `requirements.md` into an actual system shape: architecture, request flows, prompt design, folder structure, and UI screens. This is what you build against.

> **Update**: deploying to **Vercel**, with session storage backed by **Upstash Redis** (free tier, no card required) instead of an in-memory `Map`. Render's free tier repeatedly required card verification even on the $0 plan (a known, common complaint, not something specific to this account), so we moved off it. Going to Vercel reopens the original concern that made us pick Render in the first place — Vercel serverless functions aren't guaranteed to keep an in-memory `Map` alive across requests or instances — so Upstash Redis replaces the Map rather than being deployed alongside it. See section 2 for the full design.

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
        Store[(Upstash Redis session store,\nkeyed by session id, TTL-expiring)]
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

**Why one Next.js app**: a single Vercel deploy target, API routes double as the backend, and the session store is backed by Upstash Redis (free tier, no card, confirmed well within quota for this app's scale — see NFR3) so session state reliably survives serverless cold starts and multiple function instances. No separate backend service, no separate vector DB service.

## 2. Session store design

A session is identified by a session ID (random UUID set in a cookie on first visit, no login). The session's data (material, chunks, topics, question/attempt history) is stored as one JSON value in Upstash Redis per session ID, via the `@upstash/redis` REST client (HTTP-based, which is exactly why it works reliably from serverless functions — no persistent TCP connection to manage).

**Why not an in-memory `Map`**: that was the original plan, paired with Render (a single long-lived Node process) specifically because an in-memory Map only behaves predictably when the same process serves every request in a session. Two things changed that:
- Render's free tier kept requiring card verification even on the $0 plan — a known, common issue, not fixable by reselecting a plan.
- Moving to Vercel serverless reintroduces the original problem an in-memory Map has there: functions can cold-start or scale across instances, so a Map isn't guaranteed to survive between two requests in the same session.

Upstash Redis's free tier (confirmed: no card required, 500K commands/month, 250MB storage, 10,000 commands/sec throughput) resolves both: no signup friction, and state now lives outside any single function instance's memory.

**Interface shape** (what `/lib/sessionStore.ts` must expose — all async now, unlike the old Map version):

```ts
function getSessionId(request: Request): string // reads/generates the session cookie value
async function getOrCreateSession(sessionId: string): Promise<Session> // Redis GET, or a fresh empty Session if none exists
async function saveSession(session: Session): Promise<void> // Redis SET, with a TTL (e.g. 24h, refreshed on every save)
function withSessionCookie(response: Response, sessionId: string, request: Request): Response // unchanged — sets/refreshes the cookie on the outgoing response
```

**Critical implementation note, since this changes a pattern every route relies on**: a `Session` object read from Redis is a plain deserialized value, not a live reference the way a Map's stored object was. Code that does `session.questions[id] = question` and returns a response **without** an explicit `await saveSession(session)` afterward will silently lose that change on the next request. Every route that mutates session state (`/api/material`, `/api/question`, `/api/answer`, `/api/ask`'s nothing-to-mutate path is the exception) must call `getOrCreateSession` with `await`, mutate, then `await saveSession(session)` before responding. This is the single most important behavior change builder agents need to carry into Track A/B/C's route code — treat it as part of the frozen Stage 0 contract, not an implementation detail left to each track's discretion.

**TTL**: set (and refresh on every `saveSession`) to something like 24 hours. This keeps the "no login, ephemeral session" intent from FR8.2 intact — a session that's abandoned expires on its own — while still surviving a realistic judge-testing window (upload → several Q&A rounds → language switch, all well under 24h). The explicit "delete my material" action (FR8.1) remains the immediate, learner-initiated way to clear a session; the TTL is the automatic backstop for abandoned ones.

**Storage footprint sanity check**: a `Chunk`'s embedding is a 3072-dimensional float vector; as JSON text that's roughly 20-30KB per chunk. An 80-120 chunk document (a 10-20pg PDF) is therefore roughly 2-3MB of embeddings per session, comfortably within Upstash's 10MB per-request cap and far under the 250MB total free-tier storage for the handful of concurrent sessions a hackathon demo will see. Not a concern at this scale, but worth knowing if you're ever tempted to embed a much larger document.

## 3. Request flows

### 3.1 Upload material
1. Learner uploads a document (PDF, DOCX, DOC, TXT, MD, …), one or more photos/scans of notes, pastes text, or submits a web page URL — selects language either way.
2. `POST /api/material` (or `POST /api/material/url` for the URL path): `await getOrCreateSession()` → dispatch extraction by source type —
   - PDF → `lib/pdf.ts`
   - DOCX/DOC/plain-text family → `lib/document.ts`
   - Image(s) → `lib/ocr.ts`: each image sent to a vision-capable Gemini generation call with a transcription instruction ("transcribe exactly what is written, preserving structure; output only the transcribed text"); each image's result becomes one "page" of text in upload order (FR1.9)
   - URL → `lib/webpage.ts`: fetch the page, strip to readable text (Readability-style extraction), discard navigation/boilerplate

   Then, regardless of source: chunk (~300–500 tokens) → embed each chunk via Gemini embeddings (batched — NFR3) → run one topic-extraction LLM call over the chunk set → store `Chunk[]` and `Topic[]` on the session object → `await saveSession(session)`.
3. Response: topic list rendered in the UI (learner sees this before any question starts).
4. Failure paths: extraction yields empty/garbage text → return a typed error (`{ error: "unreadable" }`) → UI shows FR-Fallback1 message, no topics rendered, no save needed since nothing changed. Image-specific: an empty/mostly-garbled transcription is treated the same way per-image (FR-Fallback7) — in a multi-image upload, successfully-transcribed images still proceed to chunking. URL-specific: an unreachable URL, timeout, or non-article response fails the same way (FR-Fallback8).

### 3.2 Ask for a question (now batched — FR2.1)
1. Learner picks a topic (or "practise weak topics" mode, which internally restricts to topics with `status === "weak"`).
2. `POST /api/question { topicId, mode }`: `await getOrCreateSession()` → look up topic's `chunkIds` → fetch those `Chunk.text` → collect any questions already asked for this topic this session, to pass as an exclusion list (FR2.6) → one Gemini call requests a **batch of up to 5 structured questions**, each explicitly assigned one of the 4 styles round-robin (FR2.2 — the model is told which style to use for each slot, not left to choose) → parse the structured JSON array → store all returned `Question`s (each with its own `sourceChunkIds`) on the session → `await saveSession(session)` → return `{ questions: Question[] }` to the UI.
3. The client caches this batch and serves questions one at a time (instant, no round-trip) until exhausted, then repeats step 2 for a fresh batch — this is what makes "next question" feel instant most of the time while still only costing one Gemini call per 5 questions (NFR3).
4. All questions remain free-text only (FR2.5) — no multiple-choice, even mixed into a batch. This was a deliberate decision: the brief's must-have feature #3 requires free-text marking specifically, which is where this app's actual grounded-reasoning engineering lives; MC would need none of that machinery and would dilute the demo for no rubric benefit.

### 3.3 Submit an answer (typed or voice)
1. If voice: learner records; `POST /api/transcribe` streams/returns transcript text into the answer box live; learner can edit.
2. Learner submits (same button, same payload shape regardless of input method — `answerSource` is just metadata for analytics/debugging, not branching logic).
3. `POST /api/answer { questionId, answerText }`: `await getOrCreateSession()` → look up the `Question.sourceChunkIds` → fetch those chunks' text → prompt Gemini (marking template, section 5) with **only** that chunk text + the answer → parse structured response `{ score, right, missing, citation }`.
4. Update `Topic.attempts` tally and recompute `status` (FR4.2 rule) on the session object → `await saveSession(session)` → return `Attempt` + updated topic status to UI → weak-topics view re-renders immediately (no reload, client-side state update from the response).
5. Failure path: structured output fails to parse twice → return `{ score, right, missing, citation: null }` → UI shows the score/feedback without a citation line rather than fabricating one. Still save the session (the attempt and tally update did happen) before responding.

### 3.4 Free-form question ("is X covered?")
1. Learner types a question into a separate "ask anything about your material" input (distinct from answering a posed question).
2. `POST /api/ask { questionText }`: `await getOrCreateSession()` (read-only here — no mutation, no save needed) → embed the question → cosine-similarity against all stored chunk embeddings → if max similarity < threshold, **skip the Gemini call entirely** and return the fixed "not covered" message (in the selected language) → if above threshold, call Gemini with only the top-k retrieved chunks and the question, same grounding rule as marking.
3. This is the structural enforcement of FR5 — the gate happens before any generation call exists, not as a hope that the model says the right thing.

### 3.5 Delete material
1. Learner clicks "delete my material" → `DELETE /api/material` → `await getOrCreateSession()` → clear that session's `material`, `chunks`, `topics`, `history` on the object → `await saveSession(session)` (or, equivalently, delete the Redis key outright and let the next request create a fresh empty session — either is fine, pick one and be consistent) → UI resets to the upload screen.

## 4. Prompt design (templates, parameterized by language)

All prompts are parameterized by `{language}` ("English" or "Indonesian") and never mix languages in output. Keep these as versioned template strings/functions, not scattered inline strings, so language and grounding rules stay centrally auditable — this also makes NFR1 (grounding enforced structurally) easier to verify: every one of these functions requires `chunks` as a parameter, so there's no code path that calls Gemini for generation/marking without passing material context.

- **Topic extraction**: input = all chunks (or chunk summaries if the document is large); instruction = "identify the distinct topics covered in this material; for each, list which chunk IDs support it; do not add topics not evidenced in the text."
- **Question generation (batched, FR2.1)**: input = one topic's chunk text, an ordered list of required styles for this batch (e.g. `["why", "what-if", "explain", "spot-mistake", "why"]` for a 5-question batch — assigned by the caller, round-robin, not chosen by the model), and the list of previously-asked questions for this topic (across any earlier batches) to avoid repeating; instruction = "write one question per style listed, in order, each answerable only from this text, in {language}; do not ask about anything not stated here; do not repeat or closely rephrase any of the previously-asked questions; every question must be free-text — never offer multiple-choice options." Output as structured JSON: an array of `{ style, text }` objects, one per requested style, which the route then turns into full `Question` records with `sourceChunkIds` attached. Call with a higher temperature (e.g. 0.9) than the default — low temperature plus an otherwise-identical prompt is what caused the original repeated-question bug, and still matters even with explicit style assignment, since temperature affects phrasing variety within a style too.
- **Marking**: input = question + chunk text + learner's answer; instruction = "score the answer from 0–100 using ONLY the provided text as ground truth, even if you know more about this topic elsewhere; state what was right, what was missing, and quote the exact sentence(s) from the text that support your marking; respond in {language}; output as structured JSON: `{score, right, missing, citation}`." Keep this at the default (lower) temperature — marking should be consistent and strict, not creative.
- **Free-form answer (ask)**: input = question + top-k retrieved chunks; instruction = "answer only using the provided text; if the provided text doesn't address the question, say so explicitly rather than answering from general knowledge; respond in {language}."
- **Out-of-material fixed message**: not an LLM call — a static string per language ("This isn't covered in your uploaded material." / Indonesian equivalent), returned directly by the retrieval gate (section 3.4).
- **OCR transcription (FR1.9)**: input = one image; instruction = "transcribe exactly what is written in this image, preserving line breaks and structure where meaningful; output only the transcribed text, nothing else — no commentary, no description of the image." Not language-parameterized the way the other prompts are — transcribe in whatever language the handwriting/print actually is, since that's the source material's own language, independent of the learner's selected UI/question language. Lower temperature (default/low) — this is a faithful-reproduction task, not a generative one.

## 5. UI screens / component breakdown

1. **Upload screen** — file picker for one document or up to 10 JPEG/PNG photos (20 MB each, 50 MB total). Photos are optimized client-side to fit within the 4 MB server request limit. The screen also has a paste-text textarea, URL tab, and language selector. Documents, photos, and pasted text submit to `/api/material`; URLs submit to `/api/material/url`.
2. **Topic overview** — list of topics from the response, each showing `status` (unseen/ok/weak) as a badge. Entry point to "start a topic" or "practise weak topics".
3. **Question/Answer screen** — question text, a progress indicator (e.g. "Question 2 of 5" — reflects the client-side prefetched batch, section 3.2), answer text box (typed or voice-populated, per 3.3), submit button, mic button (toggles recording, streams to `/api/transcribe`). When the batch is exhausted, the "next question" action transparently fetches a new batch rather than the learner noticing a mode change.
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
  redis.ts                (Upstash Redis client wrapper — new)
  chunking.ts             (text splitting + metadata)
  retrieval.ts            (cosine similarity top-k)
  prompts.ts              (all prompt templates, section 4)
  sessionStore.ts         (Upstash Redis-backed session store; async get/save, TTL — was an in-memory Map)
  pdf.ts                  (PDF text + page extraction)
  document.ts             (DOCX/DOC/plain-text extraction dispatch)
  ocr.ts                  (image transcription via Gemini vision — new)
  webpage.ts              (URL fetch + readable-text extraction — new)
/types
  index.ts                (Session, Chunk, Topic, Question, Attempt — from requirements.md section 3)
README.md
```

## 7. Deployment plan

- Host the Next.js app on **Vercel** (standard serverless deployment — no special config needed now that the session store doesn't depend on a single long-lived process).
- Environment variables, set in Vercel's project settings (never committed, `.env*` in `.gitignore` from commit one):
  - `GEMINI_API_KEY`
  - `GROQ_API_KEY`
  - `UPSTASH_REDIS_REST_URL`
  - `UPSTASH_REDIS_REST_TOKEN`
  - Check whether Vercel's own Storage/Integrations tab offers native Upstash provisioning (it has historically existed) — if so, it can create the database and set these last two automatically; otherwise set them manually from the Upstash console's Details tab, same values used in local `.env.local`.
- Smoke-test the deployed link in an incognito window before submission (upload → question → answer → citation → weak topic → language switch → out-of-material) — this is the section 6 acceptance checklist from requirements.md, run against the live URL, not just localhost.

## 8. Open implementation risk to watch

- Gemini/Groq free-tier rate limits under concurrent judge testing (NFR3) — test with a rapid-fire sequence of calls before the deadline, not just one slow manual pass, since judges may hit the app faster than you did while building.
- **Confirmed free-tier numbers (from AI Studio console, not public docs)**: generation (`gemini-3.1-flash-lite` / `gemini-3.5-flash-lite`) is capped at 15 RPM / 250K TPM / 500 RPD, identical for both models; embeddings get a larger budget (~100 RPM / 30K TPM / ~1K RPD). Two concrete build rules follow from this:
  - All generation calls (`lib/gemini.ts`) must be invoked one at a time — never fan out parallel calls across topics/questions, since 15 RPM will 429 under concurrency.
  - Chunk embedding (`lib/chunking.ts` → `lib/gemini.ts`) must batch multiple chunks per request rather than one request per chunk, since a single long document can otherwise consume most of the embedding quota in one upload.
  - Keep the model name behind one exported constant (e.g. `GENERATION_MODEL` in `lib/gemini.ts`) rather than inlined per call site, so swapping between `gemini-3.1-flash-lite` and `gemini-3.5-flash-lite` (or up to `gemini-3.8-flash` if output quality demands it) during testing stays a one-line change.
- **Session save-back is now a required pattern, not automatic.** The single most likely new bug class after this architecture change: a route mutates `session.*` and returns a response without `await saveSession(session)` first, so the change silently doesn't persist. Code review every route touching session state against this specifically.
- **Upstash free-tier quota (500K commands/month) is not expected to be a real constraint** at this app's scale (a handful of sessions, a few reads/writes per request) — Gemini's 15 RPM remains the binding constraint in the system, not Redis.
- **OCR adds generation calls that compete with the same 15 RPM budget.** A multi-image upload (e.g. 5 photographed pages) costs 5 generation calls just for transcription, before topic extraction even runs — issue these serially like everything else, and be aware a large multi-image upload could meaningfully eat into the RPD budget faster than a single PDF upload would.
- **OCR model preflight passed.** One genuine handwritten-note photo was accepted by `gemini-3.5-flash-lite` and returned a substantial transcription. Multi-image quality and unreadable-image fallback still need the Track A self-test.
- **OCR quality is the one genuinely unpredictable part of this build.** Unlike every other input path (PDF, DOCX, plain text, web pages), handwriting legibility varies widely; see tasks.md's self-test step and omit the feature from a demo if real-image results are unreliable.
