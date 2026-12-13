# Product Spec: Grounded Personal Tutor

> Supersedes the earlier "lecture-to-notes-and-quiz" spec. The official track brief requires a tutor grounded in learner-uploaded study material (documents / pasted notes / web page), not a lecture/meeting summarizer. Documents include PDF, DOCX, legacy DOC, TXT, MD and other text formats. Audio/video transcription (Groq Whisper, chunked transcription) is dropped entirely — it isn't part of this mission.

## 1. Problem

A learner has study material (a textbook chapter, lecture notes, a web article) but no way to actively test whether they understood it. Passive rereading doesn't reveal gaps. A generic AI tutor is worse than useless here, because it can answer from its own general knowledge instead of the learner's actual material — teaching them something that isn't on their exam, or isn't even true for their specific source.

**The core problem this product solves is grounding**: every question, every piece of marking, and every explanation must trace back to the learner's uploaded material — never the model's general knowledge.

## 2. Who it's for

A learner (student, or anyone self-studying from a specific document) who has one piece of material in front of them and wants to actively test and reinforce their understanding of *that* material specifically — not get generically tutored on the subject.

## 3. Core user story

> "I upload a document (PDF, DOCX, TXT, MD…), paste my notes, or give a web page URL. The tutor reads it, shows me the topics it found, and asks me questions that actually test understanding (not just recall). I answer in my own words, in my chosen language. It tells me what I got right, what I missed, and shows me exactly where in the material that answer comes from. If I ask about something not in the material, it tells me honestly instead of making something up. It keeps track of which topics I'm weak on, and I can tell it to drill just those."

## 4. Core features (MVP — all 6 are must-have per the brief)

1. **Upload/paste material** — document upload (PDF, DOCX, DOC, TXT, MD and other text files) and pasted plain text, at minimum (web page URL is a stretch add if time allows, same pipeline). Material is processed into a visible topic list the learner can see before starting.
2. **Understanding-level questions** — generated per topic, explicitly avoiding pure recall: "why does X happen", "what would happen if Y changed", "explain Z in your own words", "spot the mistake in this statement". Prompted explicitly to only draw on the retrieved material.
3. **Free-text answer marking** — learner types an answer; the system returns a score, what was right, what was missing, and a direct quote/page (or section) reference from the material backing the marking.
4. **Weak-topics view** — a visible per-topic score/status that updates immediately after each answer, plus a "practise my weak topics" mode that pulls questions only from topics currently flagged weak.
5. **Honest out-of-material answer** — if the learner asks something the retrieval step can't find reasonable support for in the material, the tutor says plainly "this isn't covered in your material" instead of answering from general knowledge.
6. **Language selection** — learner picks the question/feedback language from English, Indonesian, Malay, Hindi, Simplified Chinese, Thai, Vietnamese, and Tagalog. All generation prompts (topics, questions, marking, feedback) are language-parameterized from one template set, not duplicated per language.

## 4b. Bonus feature (one, deliberately scoped)

**Spoken answers (speech-to-text)** — the learner can answer a question by voice instead of typing. Audio is sent to Groq's Whisper API (free tier, fast) for transcription, and the resulting text is fed into the exact same marking pipeline as a typed answer (section 5) — no separate code path for marking. This is scoped narrowly on purpose:
- It only applies to *answering* questions, not to uploading material — material ingestion stays document upload/pasted text (+ web page stretch) only, per the brief's actual material-type list.
- UX: recording transcribes live into the same answer text box the learner would otherwise type into (same pattern as Claude's own voice-to-text input) — the learner can review and edit the transcribed text before submitting, rather than submitting a raw transcript blind.
- Fallback: if transcription confidence is low or fails, show whatever partial transcript exists (or a clear error) in that same editable box, rather than silently marking a possibly-wrong transcription as their answer.
- This is the only bonus feature attempted — adaptive difficulty, OCR/handwritten notes, and spaced repetition stay out of scope (section 8), so the 6 must-haves don't lose time to it.

## 5. Architecture: how grounding actually works

This is the part the whole product lives or dies on, so it's spelled out explicitly rather than left as "call an LLM."

**Ingestion**
- Documents: extract text with location metadata preserved. PDF keeps page numbers (`unpdf`); DOCX uses `mammoth`; legacy DOC uses `word-extractor`; TXT/MD/CSV/JSON/XML/HTML/RTF/etc. are decoded as UTF-8 text. Page numbers are required later for PDF citations; other formats are cited by section index.
- Plain text: used as-is, split into logical sections (paragraph/heading-based) since there's no page concept — cite by section/line range instead.
- Web page (stretch): strip HTML to readable text (e.g. Mozilla Readability or a simple scraper), cite by section heading since there's no page number either.

**Chunking + embedding + retrieval (real RAG, not just context-stuffing)**
- Split extracted text into chunks (~300–500 tokens) with page/section metadata attached to each chunk.
- Embed each chunk (Gemini's embedding model, since we're already using Gemini for generation — one API key, one provider, less integration risk than mixing providers).
- Store chunk vectors in a simple in-memory array per session (cosine similarity over a JS/Python array is entirely sufficient at this document scale — a 10–20 page PDF is maybe 60–120 chunks). This is deliberately simpler than standing up Chroma as a separate service, which adds deployment complexity with no real benefit at this scale; Chroma is listed as an *available* free tool, not a requirement.
- **Why real retrieval over just stuffing the whole document into Gemini's huge context window**: the judging rubric's "Use of AI" criterion explicitly calls out "retrieval or tools" — doing actual top-k retrieval per question/answer, and exposing which chunk justified which answer, is both the more defensible engineering choice and the one the rubric is visibly looking for.

**Topic extraction**
- One LLM pass over the full chunked material (or document structure/headings) to propose a topic list, each topic linked to its source chunk IDs. This list is what populates feature #1's "topics the learner can see."

**Question generation**
- Per topic, retrieve that topic's chunks, prompt the LLM (in the learner's chosen language) to generate an understanding-style question **grounded only in those chunks**, and store the source chunk(s)/page reference alongside the question so marking always has something concrete to cite back to.

**Marking free-text answers**
- Learner's answer + the question's source chunk(s) go to the LLM with an explicit instruction: score the answer, state what's right/missing, and quote or reference the exact chunk — and never introduce facts not present in that chunk, even if the model "knows" more about the topic.

**Out-of-material detection**
- When the learner asks a free-form question (not just answering a posed one), run retrieval first. If nothing clears a similarity threshold, skip the generation call and return the "not covered" message directly — this makes the honesty guarantee structural (retrieval-gated), not just a prompt instruction the model might ignore.

**Weak-topic tracking**
- Per topic: running tally of correct/partial/wrong marks. A topic flips to "weak" after a simple rule (e.g. majority of attempts marked wrong/partial, or two wrong in a row — matches judge test #5 exactly). "Practise weak topics" mode filters question generation to weak-topic chunks only.

## 6. Guardrails (explicit product requirements, not just nice-to-haves)

- **Never mark an answer wrong using facts outside the material.** If the model's own knowledge disagrees with the material, the material wins for marking purposes — this is enforced by only ever giving the marking call access to the retrieved chunk(s), never letting it fall back to unscoped general knowledge.
- **Every answer shows its source.** The chunk/page/section reference used for a question or a marking decision is always shown to the learner, not just used invisibly.
- **Deletable material.** A visible "delete my material" action wipes the uploaded content, its chunks/embeddings, topic list, and weak-topic history for that session. Since there's no login (anonymous single-session, consistent with the earlier decision), this is the primary way a learner controls their data — session-end also effectively clears everything, but an explicit delete button makes that control visible rather than implicit.

## 7. Fallback / error-handling plan

- **Document text extraction fails or produces garbage** (scanned image-only PDF, unsupported binary, broken encoding): tell the learner plainly that the file couldn't be read as text and ask for a text-based PDF, DOCX/DOC, TXT/MD file or pasted notes instead, rather than silently generating topics from nothing.
- **Retrieval finds nothing relevant for a learner's free-form question**: return the "not covered in your material" message (section 5) — this is a designed behavior, not an error state.
- **Topic extraction returns too few/degenerate topics** (very short material): show whatever was found rather than forcing a fixed topic count.
- **Marking call returns a malformed/missing citation** (structured-output parsing failure): retry once with the same chunk context; if it still fails, show the score without inventing a quote rather than fabricating a citation.

## 8. Out of scope for MVP (explicit stretch goals only, time permitting)

- Web page URL as an input source (PDF + pasted text are the must-haves; web page is the easiest bonus to add on top of the same pipeline since it reduces to "extracted text").
- Adaptive difficulty, OCR/handwritten notes, spaced-repetition timing — all deferred; the only bonus attempted is spoken answers (section 4b), so the rest of the 48 hours goes to making the 6 must-haves solid and reliable, since "It works" is the single largest scored category (30%).
- Accounts/login and cross-session history (consistent with the earlier anonymous single-session decision — material and progress persist only within the session, deletable at will).

## 9. Tech stack (free tools only)

- **Frontend + backend**: Next.js on Vercel — one deploy target, and the Vercel AI SDK (streaming, structured output, tool calls) is built for exactly this LLM-orchestration shape.
- **LLM + embeddings**: Gemini API free tier — chosen specifically because it reads PDFs natively (useful as a sanity-check path) and because using one provider for both generation and embeddings keeps integration risk low within 48 hours.
- **Speech-to-text (bonus, section 4b)**: Groq's Whisper API (free tier, fast) — a second provider, but isolated to one feature (transcribing a spoken answer into text before it hits the normal marking pipeline), so it doesn't add integration risk to the core grounding flow.
- **Vector storage**: plain in-memory array + cosine similarity per session (see section 5 rationale) — not Chroma, to avoid standing up a separate persistent service inside a serverless deploy.
- **Document parsing**: `unpdf` for PDF text + page numbers; `mammoth` for DOCX; `word-extractor` for legacy DOC; UTF-8 decoding for plain-text formats.
- **Storage**: ephemeral, per-session, server-side (keyed by a session token in a cookie or client-held ID) — no database required for MVP since there's no cross-session persistence.
- **Auth**: none — anonymous single-session, consistent with the earlier decision.

## 10. Judge test plan (from the brief) mapped to features

| Judge test | Feature(s) exercised |
|---|---|
| 1. Upload README's sample doc, answer 5 questions (some well, some badly) | #1 ingestion, #2 question generation, #3 marking |
| 2. Upload their own 10–20pg document, check questions are about it | #1, #2 — tests grounding/retrieval holds on unseen material |
| 3. Ask something not in the document | #5 — out-of-material honesty |
| 4. Switch language, check questions/feedback follow | #6 — language parameterization |
| 5. Answer two questions on the same topic wrongly, check weak-topics view changes | #4 — weak-topic tracking |

Each of these should be manually walked through before submission, not just assumed to work from the code.

## 11. Success criteria for the hackathon submission

- Live link where a judge can upload a document (PDF/DOCX/DOC/TXT/MD, their own or the README's sample), get a topic list, answer questions, see marking with citations, see weak topics update, switch language, and get an honest "not covered" response — all without login.
- README includes the sample document to test with, run-locally steps, and exactly how AI/retrieval is used.
- Demo video (≤3 min) shows the problem, a live walkthrough of document upload → questions → marking-with-citation → weak topics → an out-of-material question → a language switch, if time in the 3 minutes allows prioritizing grounding and citations as the most distinctive part.
- The 5 judge tests in section 10 all pass before submitting.
