#!/usr/bin/env node
// Judge-test checks that need real LLM calls: weak-topic flip (test #5) and
// language switch (test #4). Run against a dev server: node scripts/judge-tests.mjs

import { readFile } from "node:fs/promises";

const BASE = (process.argv[2] ?? "http://localhost:3000").replace(/\/$/, "");
let cookie = "";
let failures = 0;

function check(condition, name, detail = "") {
  if (condition) console.log(`  ok   ${name}`);
  else {
    failures += 1;
    console.error(`  FAIL ${name}${detail ? `: ${detail}` : ""}`);
  }
}

async function api(path, init = {}) {
  const headers = new Headers(init.headers);
  if (cookie) headers.set("cookie", cookie);
  const res = await fetch(`${BASE}${path}`, { ...init, headers });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie) cookie = setCookie.split(";")[0];
  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status, body };
}

function json(path, payload, method = "POST") {
  return api(path, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
}

async function main() {
  console.log(`Judge tests against ${BASE}`);

  const form = new FormData();
  form.set("file", new Blob([await readFile("public/sample-material.pdf")], { type: "application/pdf" }), "sample.pdf");
  form.set("language", "en");
  const upload = await api("/api/material", { method: "POST", body: form });
  check(upload.status === 200 && upload.body?.topics?.length > 0, "upload sample PDF", `status ${upload.status}`);
  const topic = upload.body?.topics?.[0];
  if (!topic) return;

  // Two questions on the same topic, both answered badly -> topic must flip weak.
  let lastTopic = topic;
  for (let i = 1; i <= 2; i++) {
    const q = await json("/api/question", { topicId: topic.id, language: "en" });
    check(q.status === 200 && q.body?.question?.id, `question ${i} generated`, `status ${q.status}`);
    if (!q.body?.question) return;
    const marked = await json("/api/answer", {
      questionId: q.body.question.id,
      answerText: "Bananas are yellow and I have no idea.",
      language: "en",
    });
    check(marked.status === 200, `wrong answer ${i} marked`, `status ${marked.status}`);
    lastTopic = marked.body?.topic ?? lastTopic;
    console.log(`       score ${marked.body?.attempt?.score}, status ${lastTopic.status}`);
  }
  check(lastTopic.status === "weak", "topic flips to weak after two wrong answers", `status ${lastTopic.status}`);

  const weakQ = await json("/api/question", { mode: "weak-practice", language: "en" });
  check(weakQ.status === 200 && weakQ.body?.question?.topicId === topic.id, "weak-practice question restricted to weak topic", `status ${weakQ.status}`);

  // Language switch mid-session: next question + marking use Indonesian.
  const idQ = await json("/api/question", { topicId: topic.id, language: "id" });
  check(idQ.status === 200 && idQ.body?.question?.language === "id", "question language switches to Indonesian", `status ${idQ.status}`);
  if (idQ.body?.question) {
    console.log(`       Q(id): ${idQ.body.question.text}`);
    const idMark = await json("/api/answer", {
      questionId: idQ.body.question.id,
      answerText: "Saya tidak tahu jawabannya.",
      language: "id",
    });
    check(idMark.status === 200, "Indonesian marking works", `status ${idMark.status}`);
    console.log(`       feedback(id): ${idMark.body?.attempt?.whatWasRight?.slice(0, 120)}`);
  }

  const ask = await json("/api/ask", { questionText: "How does attention work in a transformer?", language: "en" });
  check(ask.status === 200 && ask.body?.covered === true, "in-material ask is answered", `status ${ask.status}`);

  await api("/api/material", { method: "DELETE" });
  console.log(failures ? `\n${failures} check(s) failed` : "\nall judge checks passed");
  process.exitCode = failures ? 1 : 0;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
