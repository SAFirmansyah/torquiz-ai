import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isLanguage,
  LANGUAGE_OPTIONS,
  transcriptionLanguageCode,
} from "../lib/languages.ts";

test("supports the configured languages and excludes unrequested locales", () => {
  const expected = ["en", "id", "ms", "hi", "zh-CN", "th", "vi", "tl"];

  assert.deepEqual(
    LANGUAGE_OPTIONS.map((option) => option.value),
    expected,
  );
  for (const language of expected) assert.equal(isLanguage(language), true);
  for (const language of ["ja", "ko", "fr", "zh-TW"]) {
    assert.equal(isLanguage(language), false);
  }
});

test("maps Simplified Chinese to Whisper's supported language hint", () => {
  assert.equal(transcriptionLanguageCode("zh-CN"), "zh");
});
