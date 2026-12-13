# Tasks: Grounded Personal Tutor (parallel build plan)

Restructured from the single-track version so 2–3 AI coding agents can work simultaneously with minimal file collisions. Derived from `requirements.md` (FR/NFR numbers) and `design-doc.md` (file paths, architecture).

> **Update**: Stage 0 now includes Upstash Redis setup (replacing the in-memory `Map` plan) and deployment moves to Vercel (replacing Render, which kept requiring card verification even on its free plan). See design-doc.md section 2 for the full rationale and the async `sessionStore.ts` interface shape every route must follow.

> **URL ingestion status**: URL-based material uploads are deferred pending testing. The upload UI no longer offers the URL tab, and `POST /api/material/url` returns `410 Gone` without fetching or storing anything. Existing URL-sourced materials remain readable; the extractor and its tests are retained but inactive.

## Status note (current progress, for whoever picks this up)

- Gemini API key: created, sanity-tested (generation on `gemini-3.1-flash-lite` and embeddings on `gemini-embedding-2` both confirmed working on the free tier, no billing required).
- Groq API key: created; client initializes correctly; not yet tested against real audio.
- Upstash Redis: account created, database created, REST credentials confirmed working (`set`/`get` sanity test passed) — no card required.
- Repo: Next.js scaffold done, flattened so the app root is the git repo root, pushed to GitHub.
- A first pass of `/app/api/question/route.ts` and `/lib/prompts/tutor.ts` already exists from early exploratory work (single-question-per-call, with a style-rotation/exclusion-list fix for an earlier repeated-question bug) and has been confirmed working live — questions now vary correctly. **This still needs to be upgraded to the batched design below** (5 questions per call instead of 1) — the existing style/exclusion logic is the right foundation and mostly carries over, it just needs to produce an array in one call instead of one question per call.

## Coordination approach (read before assigning agents)

- **Stage 0 is sequential and blocking** — one agent (or you) builds it alone first. Everything else depends on these shared contracts being stable before parallel work starts.
- **After Stage 0, each track owns its own files exclusively.** The track breakdown below is deliberately drawn along file-ownership lines, not just feature lines, so two agents are never editing the same file at the same time.
- **Use one git branch per track** (`git worktree add ../torquiz-track-a track-a`, etc., or just separate branches if agents run sequentially-ish) — even with clean file ownership, running agents directly on the same working directory risks uncommitted-work collisions if two agents touch the repo state (installs, lockfile changes) at once. Merge each track's branch back into `main` as it completes a phase, not all at the end.
- **`package.json`/`package-lock.json` are a shared-risk file** — if two tracks both run `npm install <something>`, whoever merges second will get a lockfile conflict. Front-load all known dependencies in Stage 0 (see below) so mid-build installs are rare; if a track needs a new package, call it out when merging rather than silently resolving the conflict.
- **One integration checkpoint phase at the end** (Phase 6 below) is also sequential — this is where the three tracks' work actually gets wired together and the judge tests run for real, so don't treat any track as "done" until that passes.
- **Redis persistence rule**: material-record mutations use `await saveMaterial(session, material)` and session-index mutations use `await saveSession(session)` before returning. Each route must persist the state it changes.

## Multi-material expansion (implemented)

- [x] Store a lightweight session library index and each material's chunks, topics, questions, and attempts under a separate Redis key; refresh their TTLs with session activity.
- [x] Migrate existing single-material Redis sessions into a one-item library on first access.
- [x] Add list/detail/active-selection/per-material-delete behavior to `/api/material`.
- [x] Scope question generation, answer marking, retrieval, weak-topic status, and Ask Material to an explicit `materialId`.
- [x] Add a material library/switcher and add-another-material UI while retaining each material's questions and feedback when switching.
- [x] Update the smoke and judge scripts for material-scoped API requests and multi-material deletion behavior.

These updates supersede the single-material session and delete-all assumptions in the earlier track checklists below.

## Stage 0 — Shared foundation (single owner, blocking, do this first)

- [x] Gemini API key created and sanity-tested (generation + embeddings, free tier confirmed)
- [x] Groq API key created
- [x] Upstash Redis account + database created, REST credentials sanity-tested
- [ ] `/types/index.ts` — full `Session`, `Chunk`, `Topic`, `Question`, `Attempt` types (requirements.md section 3). Treat as frozen after this stage — later additive changes only, and only by one person, to avoid merge churn across tracks.
- [ ] `/lib/redis.ts` — Upstash client wrapper (`new Redis({ url, token })` from env vars) — new file, mirrors `gemini.ts`/`groq.ts` in scope.
- [ ] `/lib/sessionStore.ts` — **rewrite to the async Redis-backed interface** (design-doc.md section 2): `getSessionId(request)`, `async getOrCreateSession(sessionId)`, `async saveSession(session)` with a TTL (e.g. 24h, refreshed on save), `withSessionCookie(...)` unchanged. If an in-memory-Map version already exists in the repo from earlier work, this replaces it — not an additive change. Treat as frozen after Stage 0, same as types.
- [ ] `/lib/gemini.ts` — Gemini client wrapper: exported `GENERATION_MODEL` constant (`gemini-3.1-flash-lite`), a `generate()` helper accepting an options object (including `temperature`), and a batching `embedBatch()` helper (NFR3 — never one embedding call per chunk). *(Already exists from earlier work — verify it matches this spec rather than rebuilding.)*
- [ ] `/lib/groq.ts` — Groq Whisper client wrapper (just the client setup + a `transcribe()` function signature; the actual recording UI comes later in Track C).
- [ ] Install required dependencies up front: `@google/genai`, `groq-sdk`, `@upstash/redis`, PDF parsing lib (e.g. `pdf-parse`/`unpdf`), a DOCX/DOC parsing lib (for the expanded document-type support in FR1.1), and anything Track C knows it'll need for audio recording in the browser — commit the resulting `package-lock.json` once, cleanly, before tracks fork. URL extraction dependencies are retained only for possible reactivation.
- [ ] Write a one-page **API contract** (can live at the top of this file or as its own `api-contract.md`) listing each endpoint's exact request/response JSON shape, copied from design-doc.md section 4 — this is what lets Track C build UI against routes that don't exist yet.
- [ ] Commit and merge to `main` before starting the tracks below.

## Track A — Ingestion & Retrieval
**Owns**: `/lib/pdf.ts`, `/lib/document.ts`, `/lib/ocr.ts` (new), `/lib/webpage.ts` (deprecated, retained), `/lib/chunking.ts`, `/lib/retrieval.ts`, `/lib/prompts/ingestion.ts`, `/lib/prompts/ask.ts`, `/app/api/material/route.ts`, `/app/api/material/url/route.ts` (deprecated; returns 410), `/app/api/ask/route.ts`.
**Reads but never edits**: `/types`, `/lib/sessionStore.ts`, `/lib/redis.ts`, `/lib/gemini.ts` from Stage 0.

- [x] **Before building OCR**: sent a real handwritten-note photo to `gemini-3.5-flash-lite` with a plain transcription prompt and no app code; it returned substantial text.
- [ ] `/lib/pdf.ts` — extract text + page numbers from an uploaded PDF
- [ ] `/lib/document.ts` — dispatch extraction for DOCX/DOC/plain-text-family formats (TXT, MD, CSV, TSV, JSON, XML, HTML, RTF, YAML, TEX, SRT, VTT per FR1.1), producing paragraph/section location metadata (FR1.4)
- [x] `/lib/ocr.ts` (bonus, FR1.9) — send each uploaded image to the generation model with the OCR transcription prompt (design-doc.md section 4); treat each image as one "page" in upload order; a partially-failed multi-image upload still proceeds with whatever transcribed successfully (FR-Fallback7)
- [x] `/lib/webpage.ts` — legacy URL extractor retained but inactive; URL ingestion is deferred pending testing
- [x] `/app/api/material/url/route.ts` POST — deprecated endpoint returning `410 Gone`; it does not fetch or ingest URLs
- [ ] `/lib/chunking.ts` — split text into ~300–500 token chunks with page/section metadata
- [ ] `/lib/prompts/ingestion.ts` — topic-extraction prompt template (language-parameterized)
- [x] `/app/api/material/route.ts` POST — extract, chunk, embed, and append a separate material record via `saveMaterial` (FR1, FR1.11)
- [x] `/app/api/material/route.ts` GET/PATCH/DELETE — list/detail materials, select active ID, and delete one material without clearing others (FR8)
- [ ] Fallback: unreadable/scanned PDF or unsupported binary → typed error, no topic extraction attempted, no save needed (FR1.8, FR-Fallback1)
- [ ] `/lib/retrieval.ts` — cosine similarity top-k over a session's chunk embeddings
- [x] `/lib/prompts/ask.ts` — free-form "ask anything" grounding prompt + fixed "not covered" strings for every supported language
- [ ] `/app/api/ask/route.ts` POST — `await getOrCreateSession()` (read-only, no save needed) → embed question → retrieve → below-threshold returns fixed message with **no generation call**; above-threshold calls generation scoped to retrieved chunks only (FR5)
- [ ] Pick an initial similarity threshold; flag it clearly as "needs tuning against real material" for the integration phase
- [ ] **Self-test** (no UI needed yet — call routes directly via curl/Postman/a script): upload the README sample PDF, confirm topics come back sensible; upload a second unrelated PDF, confirm topics differ; ask an out-of-scope question, confirm the "not covered" message fires without a generation call in the logs; confirm a second request against the same session cookie still sees the uploaded material (proves the Redis save/read round-trip actually works, not just that the first request succeeded)
- [ ] **Self-test (OCR)**: upload 2-3 real photos of handwritten/printed notes (including at least one imperfect one — angled, slightly blurry) and confirm sensible topics come out; confirm a fully-unreadable image triggers FR-Fallback7 rather than silently producing garbage topics
- [ ] **Self-test (URL; deferred)**: only test a real and invalid URL after URL ingestion is re-enabled

## Track B — Tutoring Loop
**Owns**: `/lib/prompts/tutor.ts`, `/app/api/question/route.ts`, `/app/api/answer/route.ts`.
**Reads but never edits**: `/types`, `/lib/sessionStore.ts`, `/lib/redis.ts`, `/lib/gemini.ts` from Stage 0.
**Depends on**: Track A's `Chunk`/`Topic` shape existing in the session (already frozen in Stage 0 types, so Track B can build against the *type*, not against Track A's actual running code, until integration).
**Starting point**: an early version of `/lib/prompts/tutor.ts` and `/app/api/question/route.ts` already exists (see Status note above), including the question-style-rotation and exclusion-list fix. Routes now require `materialId` and load/save only the selected material.

- [ ] `/lib/prompts/tutor.ts` — **batched** question-generation prompt (requests up to 5 free-text questions in one call, each assigned a style round-robin by the caller — FR2.1/FR2.2/FR2.5 — structured JSON array output, not a single string) and marking prompt (score/right/missing/citation structured output, language-parameterized)
- [x] `/app/api/question/route.ts` POST `{ materialId, topicId, mode }` — retrieve topic chunks and prior questions only from that material; save the batch with `saveMaterial` (FR2)
- [x] `/app/api/question/translate/route.ts` — translate saved questions across materials on language change while preserving IDs and attempts (FR6.3)
- [x] Language selector updates existing question text and session language; disables conflicting quiz mutations during translation and restores the previous language on failure (FR6.3)
- [ ] Fallback: batch comes back with fewer than 5 valid questions → serve what was returned; only error if the batch is completely empty (FR-Fallback6)
- [x] `/app/api/answer/route.ts` POST `{ materialId, questionId, answerText }` — fetch chunks and update history/tallies only within that material; save with `saveMaterial` (FR3)
- [ ] Fallback: structured output fails to parse twice → return score without a fabricated citation; still save the session, since the attempt/tally update already happened (FR3.5, FR-Fallback4)
- [ ] Weak-topics logic inside `/app/api/answer/route.ts` — update attempt tally, recompute `status` per FR4.2 (majority wrong/partial, OR last two attempts both wrong)
- [ ] `mode: "weak-practice"` support in `/app/api/question/route.ts` — restrict to `status === "weak"` topics (FR4.4)
- [ ] **Self-test**: using hand-constructed fake session data matching the frozen types (don't wait on Track A's real pipeline), confirm a single `/api/question` call returns up to 5 genuinely distinct, free-text-only questions covering different styles, and that marking respects the language parameter
- [ ] **Self-test (batch exhaustion)**: request a second batch for the same topic after "using up" the first (simulate by calling again with the first batch's questions already in session history) and confirm the second batch doesn't repeat the first — this replaces the old per-single-question repeat test, same underlying risk
- [ ] **Self-test (Redis-specific)**: confirm that a second request for the same topic in a *new* HTTP call actually sees the first batch's questions in its exclusion list — if the exclusion list is always empty regardless of prior batches, the session save-back is missing somewhere

## Track C — Frontend, Voice Bonus, Infra
**Owns**: all of `/components`, `/app/page.tsx`, `/app/api/transcribe/route.ts`, Vercel deployment, README, demo video.
**Reads but never edits**: `/types`, the Stage 0 API contract doc, `/lib/groq.ts`.

- [ ] Build all UI components against the **Stage 0 API contract**, using hardcoded fixture JSON matching the agreed response shapes — don't wait for Track A/B's real endpoints to exist:
  - [x] `UploadForm` (document upload across the supported formats in FR1.1, image upload for OCR per FR1.9, paste text, + language selector)
  - [ ] `TopicList` (topic badges with status)
  - [ ] `QuestionCard` + `AnswerBox` — serves one question at a time from the client-cached batch of up to 5 returned by `/api/question` (show a "Question N of 5" progress indicator), transparently fetching a new batch on exhaustion; typed input first, voice input added once this component exists
  - [ ] `FeedbackPanel` (score/right/missing/citation)
  - [ ] `WeakTopicsPanel` (reactive topic statuses + "practise weak topics" button)
  - [ ] `AskBox` (separate free-form input)
  - [ ] Delete-material control
- [ ] `/app/api/transcribe/route.ts` — send recorded audio to Groq Whisper via `/lib/groq.ts`, return transcript text (FR7)
- [ ] Mic button + live recording UI inside `AnswerBox` — transcript streams into the same text box as typed answers, editable before submit (matches the Claude-voice-input UX pattern)
- [ ] Fallback: transcription fails/empty → clear inline message in the box (FR7.4, FR-Fallback5)
- [x] Wire language selector state through to every API call site, including the supported locale codes
- [ ] Set up **Vercel** deployment (standard serverless, per design-doc.md section 7) — can start this anytime, independent of app code being finished. Set `GEMINI_API_KEY`, `GROQ_API_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` in Vercel's project environment variables (check whether Vercel's Storage tab offers native Upstash provisioning first — may set the last two automatically).
- [ ] Draft README structure (what it does, how to run, how AI is used) — fill in specifics once the merged app is stable
- [ ] **Self-test**: full UI click-through using fixture data, confirm every screen renders correctly and the voice-to-text UX works end-to-end against the real Groq transcription call

## Phase 6 — Integration checkpoint (sequential, after A/B/C merge)

- [ ] Merge all three track branches into `main`, resolve any import-path mismatches between Track C's fixture assumptions and Track A/B's real response shapes
- [ ] Swap Track C's fixture `fetch` calls for the real endpoints
- [ ] Re-check NFR3 across the merged code: confirm no path fires parallel generation calls; confirm embedding calls are batched
- [ ] **Audit every route for session persistence** — confirm material changes use `saveMaterial` and index changes use `saveSession` before returning.
- [ ] Tune the Track A similarity threshold against real test material now that the full pipeline is wired
- [ ] Walk through the supported fallback conditions in requirements.md section 5 manually; URL ingestion is disabled and excluded
- [ ] Run the OCR bonus-path checks from requirements.md section 6 (real handwritten photo)
- [ ] Run all 5 official judge tests end-to-end on the merged app, locally first:
  1. Upload README sample PDF, answer 5 questions (judge test #1)
  2. Upload a second unseen PDF, confirm grounded questions (judge test #2)
  3. Ask something out-of-material, confirm honest refusal (judge test #3)
  4. Switch language mid-session (judge test #4)
  5. Two wrong answers on one topic, confirm weak-topics view updates (judge test #5)
- [ ] Deploy merged `main` to **Vercel**, re-run all 5 judge tests against the **live link**
- [ ] Finalize README, commit the sample PDF, record the demo video
- [ ] Submit; confirm repo stays public and the live link stays up until results are announced
