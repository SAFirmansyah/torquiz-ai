#!/usr/bin/env node
// End-to-end smoke test for the Grounded Personal Tutor API.
// Usage: node scripts/smoke-test.mjs [baseUrl] [--pdf public/sample-material.pdf]
//
// It uses one cookie-backed session, so run it against a fresh server or accept
// that it reuses the session it creates.

import { readFile } from "node:fs/promises";
import { basename } from "node:path";

const args = process.argv.slice(2);
const pdfFlag = args.indexOf("--pdf");
const pdfPath = pdfFlag !== -1 ? args[pdfFlag + 1] : null;
if (pdfFlag !== -1) args.splice(pdfFlag, 2);
const BASE = (args[0] ?? process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");

let cookie = "";
let failures = 0;

function pass(name, extra = "") {
  console.log(`  ok   ${name}${extra ? ` (${extra})` : ""}`);
}

function fail(name, detail) {
  failures += 1;
  console.error(`  FAIL ${name}: ${detail}`);
}

function check(condition, name, detail) {
  if (condition) pass(name);
  else fail(name, detail);
}

async function api(path, init = {}) {
  const headers = new Headers(init.headers);
  if (cookie) headers.set("cookie", cookie);
  const res = await fetch(`${BASE}${path}`, { ...init, headers });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie) cookie = setCookie.split(";")[0];
  let body = null;
  const text = await res.text();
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

async function uploadMaterial() {
  const form = new FormData();
  if (pdfPath) {
    const bytes = await readFile(pdfPath);
    form.set(
      "file",
      new Blob([bytes], { type: "application/pdf" }),
      basename(pdfPath),
    );
  } else {
    form.set(
      "text",
      "Photosynthesis converts light energy into chemical energy. Chlorophyll in chloroplasts absorbs light, mainly blue and red wavelengths. The light reactions split water, releasing oxygen and producing ATP and NADPH. The Calvin cycle then uses ATP and NADPH to fix carbon dioxide into glucose. Plants can also lose water through stomata during gas exchange.",
    );
  }
  form.set("language", "en");
  return api("/api/material", { method: "POST", body: form });
}

async function main() {
  console.log(`Smoke test against ${BASE}${pdfPath ? ` using ${pdfPath}` : " using pasted text"}`);

  const upload = await uploadMaterial();
  check(upload.status === 200, "material upload", `status ${upload.status}: ${JSON.stringify(upload.body).slice(0, 300)}`);
  const topics = upload.body?.topics ?? [];
  check(topics.length > 0, "topics returned", `got ${topics.length}`);
  if (!topics.length) return;

  const topic = topics[0];
  const question = await json("/api/question", { topicId: topic.id, mode: "normal" });
  check(question.status === 200 && question.body?.question?.text, "question generated", `status ${question.status}: ${JSON.stringify(question.body).slice(0, 300)}`);
  const q = question.body?.question;
  if (!q) return;

  const bad = await json("/api/answer", {
    questionId: q.id,
    answerText: "I do not know.",
    answerSource: "typed",
  });
  check(bad.status === 200 && typeof bad.body?.attempt?.score === "number", "answer marked", `status ${bad.status}: ${JSON.stringify(bad.body).slice(0, 300)}`);
  check(bad.body?.topic !== undefined, "topic status returned");

  const good = await json("/api/answer", {
    questionId: q.id,
    answerText:
      "It is about the material I uploaded, and I am restating the key idea from the source text in my own words.",
    answerSource: "typed",
  });
  check(good.status === 200, "second answer marked", `status ${good.status}`);

  const inScope = await json("/api/ask", { questionText: "What is this material about?", language: "en" });
  check(inScope.status === 200 && typeof inScope.body?.covered === "boolean", "ask in-scope", `status ${inScope.status}: ${JSON.stringify(inScope.body).slice(0, 300)}`);

  const outOfScope = await json("/api/ask", {
    questionText: "Who won the 1998 FIFA World Cup final and what was the score?",
    language: "en",
  });
  check(outOfScope.status === 200 && outOfScope.body?.covered === false, "ask out-of-scope refuses", `status ${outOfScope.status}: ${JSON.stringify(outOfScope.body).slice(0, 300)}`);

  const del = await api("/api/material", { method: "DELETE" });
  check(del.status === 200, "delete material", `status ${del.status}`);

  const afterDelete = await json("/api/ask", { questionText: "anything?", language: "en" });
  check(afterDelete.status === 400, "ask after delete returns no_material", `status ${afterDelete.status}`);

  console.log(failures ? `\n${failures} check(s) failed` : "\nall checks passed");
  process.exitCode = failures ? 1 : 0;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
