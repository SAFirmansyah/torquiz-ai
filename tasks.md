# Tasks: Grounded Personal Tutor (parallel build plan)

Restructured from the single-track version so 2–3 AI coding agents can work simultaneously with minimal file collisions. Derived from `requirements.md` (FR/NFR numbers) and `design-doc.md` (file paths, architecture).

## Coordination approach (read before assigning agents)

- **Stage 0 is sequential and blocking** — one agent (or you) builds it alone first. Everything else depends on these shared contracts being stable before parallel work starts.
- **After Stage 0, each track owns its own files exclusively.** The track breakdown below is deliberately drawn along file-ownership lines, not just feature lines, so two agents are never editing the same file at the same time.
- **Use one git branch per track** (`git worktree add ../torquiz-track-a track-a`, etc., or just separate branches if agents run sequentially-ish) — even with clean file ownership, running agents directly on the same working directory risks uncommitted-work collisions if two agents touch the repo state (installs, lockfile changes) at once. Merge each track's branch back into `main` as it completes a phase, not all at the end.
- **`package.json`/`package-lock.json` are a shared-risk file** — if two tracks both run `npm install <something>`, whoever merges second will get a lockfile conflict. Front-load all known dependencies in Stage 0 (see below) so mid-build installs are rare; if a track needs a new package, call it out when merging rather than silently resolving the conflict.
- **One integration checkpoint phase at the end** (Phase 6 below) is also sequential — this is where the three tracks' work actually gets wired together and the judge tests run for real, so don't treat any track as "done" until that passes.

## Stage 0 — Shared foundation (single owner, blocking, do this first)

- [ ] `/types/index.ts` — full `Session`, `Chunk`, `Topic`, `Question`, `Attempt` types (requirements.md section 3). Treat as frozen after this stage — later additive changes only, and only by one person, to avoid merge churn across tracks.
- [ ] `/lib/sessionStore.ts` — `Map<sessionId, Session>` + get-or-create-session helper. Also frozen after Stage 0.
- [ ] `/lib/gemini.ts` — Gemini client wrapper: exported `GENERATION_MODEL` constant (`gemini-3.1-flash-lite`), a `generate()` helper, and a batching `embedBatch()` helper (NFR3 — never one embedding call per chunk).
- [ ] `/lib/groq.ts` — Groq Whisper client wrapper (just the client setup + a `transcribe()` function signature; the actual recording UI comes later in Track C).
- [ ] Install all known dependencies up front: `@google/genai`, `groq-sdk`, PDF parsing lib (e.g. `pdf-parse`/`unpdf`), and anything Track C knows it'll need for audio recording in the browser — commit the resulting `package-lock.json` once, cleanly, before tracks fork.
- [ ] Write a one-page **API contract** (can live at the top of this file or as its own `api-contract.md`) listing each endpoint's exact request/response JSON shape, copied from design-doc.md section 4 — this is what lets Track C build UI against routes that don't exist yet.
- [ ] Commit and merge to `main` before starting the tracks below.

## Track A — Ingestion & Retrieval
**Owns**: `/lib/pdf.ts`, `/lib/chunking.ts`, `/lib/retrieval.ts`, `/lib/prompts/ingestion.ts`, `/lib/prompts/ask.ts`, `/app/api/material/route.ts`, `/app/api/ask/route.ts`.
**Reads but never edits**: `/types`, `/lib/sessionStore.ts`, `/lib/gemini.ts` from Stage 0.

- [ ] `/lib/pdf.ts` — extract text + page numbers from an uploaded PDF
- [ ] `/lib/chunking.ts` — split text into ~300–500 token chunks with page/section metadata
- [ ] `/lib/prompts/ingestion.ts` — topic-extraction prompt template (language-parameterized)
- [ ] `/app/api/material/route.ts` POST — upload/paste → extract → chunk → `embedBatch()` → topic extraction → store in session → return `{ topics }` (FR1)
- [ ] `/app/api/material/route.ts` DELETE — clear session material/chunks/topics/history (FR8)
- [ ] Fallback: unreadable/scanned PDF → typed error, no topic extraction attempted (FR1.8, FR-Fallback1)
- [ ] `/lib/retrieval.ts` — cosine similarity top-k over a session's chunk embeddings
- [ ] `/lib/prompts/ask.ts` — free-form "ask anything" grounding prompt + the fixed "not covered" strings (English + Indonesian)
- [ ] `/app/api/ask/route.ts` POST — embed question → retrieve → below-threshold returns fixed message with **no generation call**; above-threshold calls generation scoped to retrieved chunks only (FR5)
- [ ] Pick an initial similarity threshold; flag it clearly as "needs tuning against real material" for the integration phase
- [ ] **Self-test** (no UI needed yet — call routes directly via curl/Postman/a script): upload the README sample PDF, confirm topics come back sensible; upload a second unrelated PDF, confirm topics differ; ask an out-of-scope question, confirm the "not covered" message fires without a generation call in the logs

## Track B — Tutoring Loop
**Owns**: `/lib/prompts/tutor.ts`, `/app/api/question/route.ts`, `/app/api/answer/route.ts`.
**Reads but never edits**: `/types`, `/lib/sessionStore.ts`, `/lib/gemini.ts` from Stage 0.
**Depends on**: Track A's `Chunk`/`Topic` shape existing in the session (already frozen in Stage 0 types, so Track B can build against the *type*, not against Track A's actual running code, until integration).

- [ ] `/lib/prompts/tutor.ts` — question-generation prompt (why/what-if/explain/spot-the-mistake, language-parameterized) and marking prompt (score/right/missing/citation structured output, language-parameterized)
- [ ] `/app/api/question/route.ts` POST `{ topicId, mode }` — retrieve topic's chunk IDs from session, generate one question, store with `sourceChunkIds` (FR2)
- [ ] `/app/api/answer/route.ts` POST `{ questionId, answerText }` — fetch source chunks, marking call scoped only to those chunks, parse structured `{ score, right, missing, citation }` (FR3)
- [ ] Fallback: structured output fails to parse twice → return score without a fabricated citation (FR3.5, FR-Fallback4)
- [ ] Weak-topics logic inside `/app/api/answer/route.ts` — update attempt tally, recompute `status` per FR4.2 (majority wrong/partial, OR last two attempts both wrong)
- [ ] `mode: "weak-practice"` support in `/app/api/question/route.ts` — restrict to `status === "weak"` topics (FR4.4)
- [ ] **Self-test**: using hand-constructed fake session data matching the frozen types (don't wait on Track A's real pipeline), confirm question generation and marking both work end-to-end and respect the language parameter

## Track C — Frontend, Voice Bonus, Infra
**Owns**: all of `/components`, `/app/page.tsx`, `/app/api/transcribe/route.ts`, Render deployment, README, demo video.
**Reads but never edits**: `/types`, the Stage 0 API contract doc, `/lib/groq.ts`.

- [ ] Build all UI components against the **Stage 0 API contract**, using hardcoded fixture JSON matching the agreed response shapes — don't wait for Track A/B's real endpoints to exist:
  - [ ] `UploadForm` (PDF + paste text + language selector)
  - [ ] `TopicList` (topic badges with status)
  - [ ] `QuestionCard` + `AnswerBox` (typed input first; voice input added once this component exists)
  - [ ] `FeedbackPanel` (score/right/missing/citation)
  - [ ] `WeakTopicsPanel` (reactive topic statuses + "practise weak topics" button)
  - [ ] `AskBox` (separate free-form input)
  - [ ] Delete-material control
- [ ] `/app/api/transcribe/route.ts` — send recorded audio to Groq Whisper via `/lib/groq.ts`, return transcript text (FR7)
- [ ] Mic button + live recording UI inside `AnswerBox` — transcript streams into the same text box as typed answers, editable before submit (matches the Claude-voice-input UX pattern)
- [ ] Fallback: transcription fails/empty → clear inline message in the box (FR7.4, FR-Fallback5)
- [ ] Wire language selector state through to every API call site (final `fetch` calls will point at Track A/B's real routes once merged)
- [ ] Set up Render deployment (standalone Node service, per design-doc.md section 7) — can start this anytime, independent of app code being finished
- [ ] Draft README structure (what it does, how to run, how AI is used) — fill in specifics once the merged app is stable
- [ ] **Self-test**: full UI click-through using fixture data, confirm every screen renders correctly and the voice-to-text UX works end-to-end against the real Groq transcription call

## Phase 6 — Integration checkpoint (sequential, after A/B/C merge)

- [ ] Merge all three track branches into `main`, resolve any import-path mismatches between Track C's fixture assumptions and Track A/B's real response shapes
- [ ] Swap Track C's fixture `fetch` calls for the real endpoints
- [ ] Re-check NFR3 across the merged code: confirm no path fires parallel generation calls; confirm embedding calls are batched
- [ ] Tune the Track A similarity threshold against real test material now that the full pipeline is wired
- [ ] Walk through all 5 fallback conditions (requirements.md section 5) manually
- [ ] Run all 5 official judge tests end-to-end on the merged app, locally first:
  1. Upload README sample PDF, answer 5 questions (judge test #1)
  2. Upload a second unseen PDF, confirm grounded questions (judge test #2)
  3. Ask something out-of-material, confirm honest refusal (judge test #3)
  4. Switch language mid-session (judge test #4)
  5. Two wrong answers on one topic, confirm weak-topics view updates (judge test #5)
- [ ] Deploy merged `main` to Render, re-run all 5 judge tests against the **live link**
- [ ] Finalize README, commit the sample PDF, record the demo video
- [ ] Submit; confirm repo stays public and the live link stays up until results are announced
