# Requirements Doc: Grounded Personal Tutor

Derived from `product-spec.md`. This doc breaks the spec down into concrete functional requirements (FR), non-functional requirements (NFR), the data model, and API surface — the level needed to start building against, not just agreeing on direction.

> **Update**: session storage is now Redis-backed (Upstash, free tier), not in-memory — see design-doc.md section 2 for the full rationale (Render's free tier required card verification; Vercel serverless can't reliably keep an in-memory `Map` alive across requests). This changes FR1.5 and FR8.2 below, and the data model's storage description in section 3. No FR/NFR numbering changed, only wording.

## 1. Functional Requirements

### FR1 — Material ingestion
- FR1.1: Learner can upload a document file (drag-drop or file picker): PDF, DOCX, legacy DOC, and plain-text formats such as TXT, MD, CSV, TSV, JSON, XML, HTML, RTF, YAML, TEX, SRT or VTT.
- FR1.2: Learner can paste plain text into a textarea instead of uploading.
- FR1.3: Learner can submit a web page URL; server fetches the page and extracts readable text (promoted from stretch to committed — now actively being built).
- FR1.4: On ingestion, server extracts text with location metadata — page number for PDF, paragraph/section index for DOCX/DOC/plain-text files, pasted text and web pages; image index for photographed/scanned notes (FR1.9).
- FR1.5: Server chunks extracted text (~300–500 tokens/chunk) and embeds each chunk, storing vectors + location metadata in the session store (Redis-backed via Upstash — see design-doc.md section 2).
- FR1.6: Server runs one topic-extraction LLM call over the chunked material and returns a topic list, each topic linked to its supporting chunk ID(s).
- FR1.7: Topic list is displayed to the learner before any questions start (satisfies "processed into topics the learner can see").
- FR1.8: If extraction yields no usable text (e.g. scanned/image-only PDF, unsupported binary file), show an explicit error and do not proceed to topic extraction (see FR-Fallback1).
- FR1.9 (bonus, from the brief's official "stand out" list): Learner can upload one or more photos/scans of handwritten or printed notes (JPEG/PNG). Server sends each image to Gemini's multimodal vision capability with a transcription instruction, then feeds the resulting text through the same chunking/embedding/topic-extraction pipeline as any other text source (FR1.5–FR1.7) — OCR is purely a front-end-of-pipeline concern, not a parallel system. Each image is treated as one "page" for citation purposes (location.page = image index in upload order), consistent with how PDF pages are cited.
- FR1.10: If a photo's transcription comes back empty, clearly garbled (e.g. mostly non-linguistic noise), or fails outright, treat it the same as FR1.8 — show an explicit "couldn't read this clearly, try a clearer photo or paste your notes" error and do not proceed to topic extraction for that image (see FR-Fallback7). A partially-readable multi-image upload should still proceed using whatever images transcribed successfully, rather than failing the whole upload over one bad photo.

### FR2 — Question generation
- FR2.1: For a given topic, server retrieves that topic's associated chunks and generates a **batch of up to 5 questions in a single call**, all grounded only in those chunks. The client serves them to the learner one at a time from this prefetched batch (instant "next question," no per-question round-trip) and requests a new batch only once the current one is exhausted or the learner switches topic/mode.
- FR2.2: Questions must be understanding-level, not recall-level — each one uses one of: "why", "what would happen if", "explain in your own words", "spot the mistake". Across one batch, styles are explicitly assigned by the caller (round-robin across the 4 styles, e.g. questions 1–4 take one style each and question 5 repeats the first), not left for the model to choose — this is what guarantees variety within a single batch, superseding the old per-request rotation approach now that multiple questions come back at once.
- FR2.3: Each generated question stores its source chunk ID(s) for later use in marking.
- FR2.4: Question text and all learner-facing text for it are generated in the learner's selected language (FR6).
- FR2.5: All generated questions are **free-text only — no multiple-choice format**. This is deliberate: the brief's must-have feature #3 specifically requires marking of free-text answers (score, right, missing, citation), which is the actual grounded-reasoning engineering this app is judged on; multiple-choice would need none of that and would dilute the demo without adding rubric value. Do not introduce MC questions even as a subset of a batch.
- FR2.6: If the learner exhausts a topic's current batch and requests another, the new batch's generation call is given the previous batch's question texts for that topic as an exclusion list, so a second batch doesn't repeat the first.

### FR3 — Answer input and marking
- FR3.1: Learner can type a free-text answer in a text box.
- FR3.2: Learner can instead record a spoken answer; audio is sent to Groq Whisper for transcription, and the transcribed text streams into the same text box live, editable before submission (same UX pattern as Claude's voice input) — see FR7 for full bonus-feature requirements.
- FR3.3: On submission, server sends the answer + the question's source chunk(s) to the LLM, with an explicit instruction to mark only against those chunks (never general knowledge).
- FR3.4: Marking response includes: a score, what was right, what was missing, and a direct quote or page/section reference from the source chunk(s).
- FR3.5: If the LLM's structured marking output fails to parse or omits a citation, retry once with the same input; if it still fails, show the score without a fabricated citation (never invent one) — see FR-Fallback4.

### FR4 — Weak-topics tracking
- FR4.1: Each topic maintains a running tally of attempt outcomes (correct / partial / wrong) for the current session.
- FR4.2: A topic is flagged "weak" when: majority of its attempts are wrong/partial, OR the two most recent attempts on it were both wrong (matches judge test #5 exactly — must visibly update after exactly two wrong answers on one topic).
- FR4.3: Weak-topics view updates immediately after each marked answer, without requiring a page reload.
- FR4.4: A "practise my weak topics" mode restricts question generation (FR2) to only topics currently flagged weak.

### FR5 — Out-of-material honesty
- FR5.1: Learner can ask a free-form question (not just answer a posed question).
- FR5.2: Server runs retrieval against the question first; if no chunk clears a similarity threshold (value TBD during build, start conservative and tune against test material), skip the generation call entirely and return a fixed "this isn't covered in your material" response in the learner's selected language.
- FR5.3: If retrieval does clear the threshold, answer normally using only the retrieved chunk(s), same grounding rule as FR3.3.

### FR6 — Language selection
- FR6.1: Learner selects a language (English or Indonesian) at or before material upload; selection is changeable at any time during the session.
- FR6.2: All learner-facing generated text — topic names, questions, marking feedback, out-of-material message, UI copy where feasible — respects the selected language.
- FR6.3: Changing language mid-session does not require re-uploading material; only new generations (new questions, new marking) use the newly selected language — this must be demonstrably visible to pass judge test #4.

### FR7 — Spoken answers (bonus)
- FR7.1: Learner can start/stop a voice recording from the answer input area.
- FR7.2: Audio streams or is sent in short segments to Groq Whisper; partial/live transcript populates the answer text box as it comes in.
- FR7.3: Learner can edit the transcribed text before submitting — submission always goes through the same text box and the same marking pipeline as FR3, with no separate "voice answer" code path.
- FR7.4: If transcription fails or returns empty, show a clear inline message in the text box area (not a silent blank) and let the learner type manually instead.

### FR8 — Data control
- FR8.1: Learner has a visible "delete my material" action that clears uploaded content, chunks/embeddings, topic list, and weak-topic history for the current session.
- FR8.2: Session data (material, chunks, topics, weak-topic tallies) lives only in the Redis-backed session store, keyed by a client-held session token — no account/login, nothing identifies the learner across sessions. Each session key carries a TTL (e.g. 24h, refreshed on activity) so abandoned sessions expire automatically rather than accumulating indefinitely; this is in addition to, not instead of, the explicit delete action in FR8.1.

## 2. Non-Functional Requirements

- NFR1 — **Grounding integrity**: no LLM call involved in question generation or marking may run without explicit chunk context attached; this is an architectural rule, not just a prompt convention, so it should be enforced in code (e.g. a single function that always requires chunk IDs as a parameter) rather than left to prompt discipline alone.
- NFR2 — **Live demo reliability**: the deployed app must handle a judge uploading an arbitrary 10–20 page PDF or other supported document (FR1) without crashing, within a reasonable wait (define a target, e.g. under ~30–60s for ingestion+topic extraction, before the hackathon deadline based on real testing). This budget now includes one or more Redis round-trips per request (session read + save-back after mutation) — negligible individually, but worth including when timing ingestion specifically, since it chunks+embeds+saves in one request.
- NFR3 — **Free-tier survivability**: confirmed from the actual AI Studio console (not public docs, which don't publish current numbers): Gemini generation models (`gemini-3.1-flash-lite` and `gemini-3.5-flash-lite`) are capped at **15 RPM / 250K TPM / 500 RPD** on the free tier — identical for both, so model choice is a quality/speed decision, not a quota one. Gemini embeddings have a larger budget (~100 RPM / 30K TPM / ~1K RPD). Design implications, not just a "check later" note:
  - Generation calls must be issued serially, never in parallel (e.g. never `Promise.all` across multiple topics' question-generation calls) — 15 RPM is low enough that concurrent calls will trigger 429s.
  - Batching question generation (FR2.1 — 5 questions per call instead of 1) directly helps this budget: a full topic's worth of questions now costs 1 generation request instead of 5, which matters more than it sounds given the 500 RPD ceiling.
  - Embedding calls must be batched (multiple chunks per API call, not one call per chunk) — a single 20-page PDF can produce 80–120 chunks, which would burn most of the embedding RPM/RPD budget in one upload if embedded one-at-a-time.
  - 500 generation requests/day is enough for a demo and judge testing, but tight enough to actively monitor during development — repeated manual testing while building can burn through it faster than expected, so check the AI Studio usage dashboard periodically while developing, not just before submission.
  - If a limit is hit despite this, show a graceful "rate limited, try again shortly" message rather than a raw error.
  - Upstash Redis's free tier (500K commands/month, 10,000 commands/sec throughput, 250MB storage, confirmed no card required) is not expected to be a constraint at hackathon scale — one session read + one save-back per mutating request is well within this, so Redis is not the bottleneck; Gemini's 15 RPM remains the tightest constraint in the system.
- NFR4 — **No fabricated citations**: anywhere a citation is shown, it must trace to an actual stored chunk — never a generated-looking but unverified string.
- NFR5 — **Readable, committed-incrementally code**: per the engineering rubric criterion, commit history should show real incremental progress, not one final commit.

## 3. Data model (session-scoped, stored in Upstash Redis — one JSON value per session key, TTL-expiring)

```
Session {
  id: string                  // client-held token, no login
  language: "en" | "id"
  material: {
    sourceType: "pdf" | "text" | "url" | "image"  // non-PDF documents are ingested as "text"; photos/scans as "image" (FR1.9)
    rawText: string
    chunks: Chunk[]
  }
  topics: Topic[]
  history: Attempt[]
}

Chunk {
  id: string
  text: string
  embedding: number[]
  location: { page?: number, section?: string }
  topicIds: string[]
}

Topic {
  id: string
  name: string
  chunkIds: string[]
  status: "unseen" | "ok" | "weak"
  attempts: { correct: number, partial: number, wrong: number }
}

Question {
  id: string
  topicId: string
  text: string
  sourceChunkIds: string[]
  language: "en" | "id"
}

Attempt {
  questionId: string
  topicId: string
  answerText: string
  answerSource: "typed" | "voice"
  score: number
  whatWasRight: string
  whatWasMissing: string
  citation: { chunkId: string, quote: string, location: object }
  timestamp: string
}
```

**Note for implementers**: unlike an in-memory `Map`, a `Session` read from Redis is a plain deserialized object, not a live reference — mutating it in route code does **not** persist automatically. Every code path that changes `session.*` (adding a question, recording an attempt, updating topic status, clearing material) must explicitly write the session back (e.g. `await saveSession(session)`) before the response is returned. See design-doc.md section 2 for the exact interface shape.

## 4. API surface (indicative — adjust to actual framework conventions during build)

- `POST /api/material` — upload a document (PDF/DOCX/DOC/TXT/MD/…), one or more images (JPEG/PNG, routed through OCR — FR1.9), or plain text → returns `{ topics: Topic[] }`, stores chunks/embeddings in session.
- `POST /api/material/url` — submit a web page URL → same response shape as above (FR1.3, now committed, not stretch).
- `DELETE /api/material` — clears all session material/topics/history (FR8).
- `POST /api/question` — body `{ topicId, mode: "normal" | "weak-practice" }` → returns `{ questions: Question[] }`, a batch of up to 5 free-text questions (FR2.1), styles assigned round-robin, excluding any questions already asked for this topic (FR2.6).
- `POST /api/answer` — body `{ questionId, answerText }` → runs marking → returns `Attempt` (score/right/missing/citation) and updated `Topic.status`.
- `POST /api/ask` — body `{ questionText }` → free-form question → retrieval-gated answer or "not covered" response (FR5).
- `POST /api/transcribe` — body: audio chunk/stream → returns partial/final transcript text (FR7), consumed client-side to populate the answer box live.

## 5. Fallback requirements (mirrors spec section 7, stated as testable conditions)

- FR-Fallback1: Upload a scanned/image-only PDF or unsupported binary → system shows "couldn't read this as text, try a text-based PDF, DOCX/DOC, TXT/MD file or paste your notes" and does not proceed.
- FR-Fallback2: Ask a question with no supporting chunk above threshold → system returns the "not covered" message, never a hallucinated answer.
- FR-Fallback3: Upload very short material → topic list shows fewer topics rather than forcing a minimum count.
- FR-Fallback4: Marking call's structured output fails twice → system shows the score without a citation rather than inventing one.
- FR-Fallback5: Voice transcription fails/returns empty → text box shows a clear inline message, learner can still type.
- FR-Fallback6: A batch generation call returns fewer than 5 valid questions (e.g. short material, partial parse failure) → serve whatever was returned rather than blocking or retrying indefinitely; only treat it as a hard failure if the batch comes back completely empty.
- FR-Fallback7: An uploaded photo's OCR transcription is empty, mostly garbled, or fails → show "couldn't read this clearly, try a clearer photo or paste your notes" for that image and do not proceed to topic extraction on it; if other images in the same multi-image upload transcribed successfully, proceed using those rather than failing the whole upload (FR1.10).
- FR-Fallback8: A submitted URL is unreachable, times out, or returns non-article content (e.g. a login wall, a non-HTML file) → show "couldn't read that page, try pasting the text directly" and do not proceed to topic extraction.

## 6. Acceptance criteria (tie back to the 5 official judge tests)

1. Upload README's sample PDF → answer 5 questions (mix of good/bad answers) → each gets a score + right/missing + citation that matches the actual source text.
2. Upload an unseen 10–20pg document (PDF or another supported format) → generated questions are verifiably about that document's content (spot-check against the extracted topics).
3. Ask a question clearly outside the uploaded material → get the "not covered" message, not a general-knowledge answer.
4. Switch language mid-session → next generated question and its marking feedback are in the new language.
5. Deliberately answer two questions on the same topic incorrectly → that topic's status visibly flips to "weak" without a page reload.

All six must pass as a manual pre-submission checklist, not just be "implemented in code." Run this checklist against the **deployed Vercel link**, not just localhost — see design-doc.md section 7.

**Bonus-path checks (not part of the official 5, but worth a manual pass before submitting)**: upload a real photo of handwritten notes and confirm it produces sensible topics/questions (FR1.9/FR1.10); submit a real web page URL and confirm the same (FR1.3/FR-Fallback8). If either behaves unreliably under real testing, it's better to quietly leave that input option out of the demo video than to show a bonus feature failing on camera.
