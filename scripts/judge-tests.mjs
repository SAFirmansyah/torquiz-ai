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
  const materialId = upload.body?.materialId;
  const topic = upload.body?.topics?.[0];
  if (!topic || !materialId) return;

  // Two questions on the same topic, both answered badly -> topic must flip weak.
  let lastTopic = topic;
  for (let i = 1; i <= 2; i++) {
    const q = await json("/api/question", { materialId, topicId: topic.id, language: "en" });
    const generatedQuestion = q.body?.questions?.[0];
    check(q.status === 200 && generatedQuestion?.id, `question ${i} generated`, `status ${q.status}`);
    if (!generatedQuestion) return;
    const marked = await json("/api/answer", {
      materialId,
      questionId: generatedQuestion.id,
      answerText: "Bananas are yellow and I have no idea.",
      language: "en",
    });
    check(marked.status === 200, `wrong answer ${i} marked`, `status ${marked.status}`);
    lastTopic = marked.body?.topic ?? lastTopic;
    console.log(`       score ${marked.body?.attempt?.score}, status ${lastTopic.status}`);
  }
  check(lastTopic.status === "weak", "topic flips to weak after two wrong answers", `status ${lastTopic.status}`);

  const weakQ = await json("/api/question", { materialId, mode: "weak-practice", language: "en" });
  check(weakQ.status === 200 && weakQ.body?.questions?.[0]?.topicId === topic.id, "weak-practice question restricted to weak topic", `status ${weakQ.status}`);

  // Language switch mid-session: next question + marking use Indonesian.
  const idQ = await json("/api/question", { materialId, topicId: topic.id, language: "id" });
  const indonesianQuestion = idQ.body?.questions?.[0];
  check(idQ.status === 200 && indonesianQuestion?.language === "id", "question language switches to Indonesian", `status ${idQ.status}`);
  if (indonesianQuestion) {
    console.log(`       Q(id): ${indonesianQuestion.text}`);
    const idMark = await json("/api/answer", {
      materialId,
      questionId: indonesianQuestion.id,
      answerText: "Saya tidak tahu jawabannya.",
      language: "id",
    });
    check(idMark.status === 200, "Indonesian marking works", `status ${idMark.status}`);
    console.log(`       feedback(id): ${idMark.body?.attempt?.whatWasRight?.slice(0, 120)}`);
  }

  const ask = await json("/api/ask", { materialId, questionText: "How does attention work in a transformer?", language: "en" });
  check(ask.status === 200 && ask.body?.covered === true, "in-material ask is answered", `status ${ask.status}`);

  await api(`/api/material?materialId=${encodeURIComponent(materialId)}`, { method: "DELETE" });
  console.log(failures ? `\n${failures} check(s) failed` : "\nall judge checks passed");
  process.exitCode = failures ? 1 : 0;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
