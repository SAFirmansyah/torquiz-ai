import assert from "node:assert/strict";
import test from "node:test";
import { parseMarking } from "../lib/marking.ts";

const sourceChunk = {
  id: "chunk-1",
  text: "Plants use sunlight to make food through photosynthesis.",
  embedding: [],
  location: { page: 2 },
  topicIds: ["topic-1"],
};

test("accepts a marking with a verified source quote", () => {
  const outcome = parseMarking(
    {
      score: 80,
      right: "You identified the process.",
      missing: "You did not explain its role.",
      citation: {
        chunkId: "chunk-1",
        quote: "Plants use sunlight to make food through photosynthesis.",
      },
    },
    [sourceChunk],
  );

  assert.equal(outcome.ok, true);
  if (!outcome.ok) return;
  assert.equal(outcome.result.citation.location.page, 2);
});

test("rejects a marking without a citation", () => {
  const outcome = parseMarking(
    {
      score: 80,
      right: "You identified the process.",
      missing: "You did not explain its role.",
      citation: null,
    },
    [sourceChunk],
  );

  assert.deepEqual(outcome, { ok: false });
});

test("rejects a marking when the citation field is omitted", () => {
  const outcome = parseMarking(
    {
      score: 80,
      right: "You identified the process.",
      missing: "You did not explain its role.",
    },
    [sourceChunk],
  );

  assert.deepEqual(outcome, { ok: false });
});

test("rejects citations that cannot be verified against a source chunk", () => {
  const outcome = parseMarking(
    {
      score: 80,
      right: "You identified the process.",
      missing: "You did not explain its role.",
      citation: { chunkId: "chunk-1", quote: "Plants make food from water." },
    },
    [sourceChunk],
  );

  assert.deepEqual(outcome, { ok: false });
});
