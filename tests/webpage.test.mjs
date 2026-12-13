import assert from "node:assert/strict";
import { test } from "node:test";
import {
  extractWebpageText,
  parseReadableArticle,
  WebpageExtractionError,
} from "../lib/webpage.ts";

test("extracts article text without page navigation", () => {
  const articleText =
    "Photosynthesis converts light energy into chemical energy in plants. " +
    "Chlorophyll absorbs sunlight, and the plant uses that energy to turn " +
    "water and carbon dioxide into glucose and oxygen. This process supports " +
    "most food chains and helps regulate atmospheric carbon dioxide. ".repeat(2);
  const html = `<html><body><nav>Home About Contact</nav><article>
    <h1>How Photosynthesis Works</h1><p>${articleText}</p>
    </article></body></html>`;

  const result = parseReadableArticle(html, "https://example.com/article");

  assert.match(result, /How Photosynthesis Works/);
  assert.match(result, /Chlorophyll absorbs sunlight/);
  assert.doesNotMatch(result, /Home About Contact/);
});

test("rejects pages without readable article content", () => {
  assert.throws(
    () =>
      parseReadableArticle(
        "<html><body><p>Please sign in to continue.</p></body></html>",
        "https://example.com/login",
      ),
    WebpageExtractionError,
  );
});

test("rejects private network destinations before making a request", async () => {
  await assert.rejects(
    extractWebpageText("http://127.0.0.1/"),
    WebpageExtractionError,
  );
});
