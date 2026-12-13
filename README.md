# Torquiz AI

Torquiz AI turns study material into a grounded practice tutor. Add documents,
photo notes, or pasted text; review the topics it finds; answer questions; and
get feedback tied to the source material.

- **Live app:** [torquiz-ai.vercel.app](https://torquiz-ai.vercel.app)
- **YouTube demo:** [Watch the demo](https://youtu.be/oPaUeMXl0Y0)

## What it does

- **Add and organize materials.** Upload a PDF, DOCX, legacy DOC, supported
  UTF-8 text file, or JPEG/PNG notes, or paste text. Each upload becomes its
  own material in your session library. Switch between materials without
  losing their topics, questions, or answer history.
- **Study by topic.** Torquiz AI extracts a topic list and displays it as
  tabs. Generate up to five understanding-focused, free-text questions per
  batch. Questions and their feedback stay under the same topic when you
  switch tabs.
- **Get grounded feedback.** After you answer, see your score, your submitted
  answer, terms that match the material, what was right, what was missing, and
  a source citation when one can be verified.
- **Review weak topics.** Topic statuses update as you answer. Use weak-topic
  practice to focus on topics that need more work.
- **Ask about your material.** The separate Ask box retrieves relevant
  passages and shows verified citations when available. If the material does
  not support an answer, it responds that the topic is not covered.
- **Switch languages.** Choose English, Indonesian, Malay, Hindi, Simplified
  Chinese, Thai, Vietnamese, or Tagalog. Changing the language also translates
  saved questions across your materials while preserving their IDs and answer
  history.
- **Use voice or text.** Type an answer or record one. Voice transcripts appear
  in the editable answer box and use the same marking flow as typed answers.
- **Choose a theme.** Switch between light and dark mode; the preference is
  saved in the browser.
- **Manage your library.** Add another material or delete one selected
  material and its quiz history without deleting the others.

## Supported material

- **Documents:** PDF, DOCX, legacy DOC, and UTF-8 text formats such as TXT,
  Markdown, CSV, TSV, JSON, XML, HTML, RTF, LOG, YAML, TEX, SRT, and VTT.
- **Photo notes:** one or more JPEG/PNG images can be uploaded together.
  Gemini transcribes each image before it enters the normal topic and quiz
  pipeline.
- **Pasted text:** paste notes or other text directly.

URL-based material ingestion is currently disabled pending testing. The URL
upload option is not shown, and `POST /api/material/url` returns `410 Gone`
without fetching or storing the URL. Previously saved URL-based materials
remain readable.

## Run locally

Requirements:

- Node.js 20.9 or newer and npm
- A Gemini API key and an Upstash Redis REST database
- A Groq API key if you want to use voice transcription

Install dependencies and create a local environment file:

```bash
npm install
cp .env.example .env.local
```

Set the following values in `.env.local`:

```dotenv
GEMINI_API_KEY=your-gemini-api-key
GROQ_API_KEY=your-groq-api-key
UPSTASH_REDIS_REST_URL=your-upstash-redis-rest-url
UPSTASH_REDIS_REST_TOKEN=your-upstash-redis-rest-token
```

Start the development server:

```bash
npm run dev
```

Open <http://localhost:3000>. Voice recording requires microphone permission
and a secure browser context (`localhost` is supported; deployed sites should
use HTTPS).

## Commands

```bash
npm run dev                         # start the development server
npm run build                       # create a production build
npm run start                       # serve the production build
npm run lint                        # run ESLint
npx tsc --noEmit                    # type-check
node --test tests/*.test.mjs        # run the Node test files
```

The test files import TypeScript modules directly and need a Node release with
native TypeScript type stripping (Node.js 22.18 or newer).

## How it works

Torquiz AI is a Next.js app. Material extraction, question generation, answer
marking, retrieval, and transcription are handled by API routes:

```text
app/
  page.tsx
  api/material/route.ts             list, load, add, select, and delete materials
  api/material/url/route.ts         deprecated; returns 410 Gone
  api/question/route.ts             generate a topic-scoped batch
  api/question/translate/route.ts   translate saved questions on language change
  api/answer/route.ts               mark an answer and update topic progress
  api/ask/route.ts                  retrieve and answer a material question
  api/transcribe/route.ts           transcribe spoken answers
components/                         upload, topic, quiz, feedback, and library UI
lib/                                AI clients, extraction, chunking, retrieval,
                                    prompts, and Redis session storage
types/index.ts                      shared domain and API types
```

There is no account system. A `tutor_session` cookie identifies an anonymous
session. Upstash Redis stores the session library index and each material as a
separate record. Session and material data expire after 24 hours of inactivity;
deleting a material removes its own record and quiz history.

## How AI is used

- **Gemini** creates embeddings, identifies topics, generates up to five
  questions per request, marks answers, translates saved questions, and
  answers supported Ask-box questions. Relevant uploaded text and learner
  prompts are sent to Gemini for these operations.
- **Grounding and retrieval:** question generation and marking receive source
  text from the selected material. Ask-box questions are checked against
  retrieved chunks before answer generation; unsupported questions receive a
  localized “not covered” response without an answer-generation call.
- **Citations:** answer citations are only shown when their quotes can be
  verified against stored source text.
- **Groq Whisper** transcribes voice answers when voice input is used. During
  recording, the app sends cumulative audio periodically and once more when
  recording stops. The transcript remains editable before submission.

## Deployment

The app can be deployed to Vercel, with session data stored in Upstash Redis.
Configure `GEMINI_API_KEY`, `GROQ_API_KEY`, `UPSTASH_REDIS_REST_URL`, and
`UPSTASH_REDIS_REST_TOKEN` in the deployment environment. Groq is only needed
for voice transcription. Build with `npm run build`.

## Limits and notes

- A document upload is limited to 4 MiB. Photo uploads accept up to 10 JPEG/PNG
  images, up to 20 MiB per image and 50 MiB total before client-side
  optimization to fit the server upload limit.
- Scanned or image-only PDFs without an extractable text layer cannot be read;
  upload the pages as JPEG/PNG photos instead.
- URL ingestion is disabled as described above.
- Sessions are anonymous and temporary. There is no account-based or
  cross-device library.
- Voice transcription depends on browser microphone support and Groq
  availability. You can always type your answer instead.
- [`public/sample-material.pdf`](public/sample-material.pdf) is included for
  trying the upload and quiz flow.

## AI-assisted development

I use a three-stage coding-agent workflow:

- **Brainstorm and plan:** Claude (free) helps me explore ideas and plan changes.
- **Build:** I mainly use Subquadratic's **SubQ Savant 1.4** through OpenCode to
  implement the app.
- **Polish:** after the main build is done, I use VS Code's built-in **Copilot
  Fusion** to refine and polish the result.
