"use client";

import type { Attempt, Language } from "@/types";
import { COPY } from "./copy";
import { formatLocation } from "./format";

interface FeedbackPanelProps {
  attempt: Attempt;
  language: Language;
  sourceText: string;
}

const COMMON_WORDS = new Set(
  "about after again all also am an and any are as at be because been before being but by can could did do does doing down during each for from further had has have having he her here hers herself him himself his how i if in into is it its itself just me more most my myself no nor not now of off on once only or other our ours ourselves out over own same she should so some such than that the their theirs them themselves then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours yourself yourselves yang dan di dari dalam untuk pada dengan ini itu tidak oleh karena terhadap sebagai juga atau akan adalah".split(
    " ",
  ),
);

function normalizeWord(word: string): string {
  return word.toLocaleLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

function sourceWords(sourceText: string): Set<string> {
  return new Set(
    (sourceText.match(/[\p{L}\p{N}]+/gu) ?? [])
      .map(normalizeWord)
      .filter((word) => word.length > 2 && !COMMON_WORDS.has(word)),
  );
}

function scoreTone(score: number): {
  text: string;
  ring: string;
} {
  if (score >= 70) {
    return {
      text: "text-emerald-700 dark:text-emerald-300",
      ring: "ring-emerald-200 dark:ring-emerald-900",
    };
  }
  if (score >= 40) {
    return {
      text: "text-amber-700 dark:text-amber-300",
      ring: "ring-amber-200 dark:ring-amber-900",
    };
  }
  return {
    text: "text-rose-700 dark:text-rose-300",
    ring: "ring-rose-200 dark:ring-rose-900",
  };
}

export default function FeedbackPanel({
  attempt,
  language,
  sourceText,
}: FeedbackPanelProps) {
  const copy = COPY[language];
  const tone = scoreTone(attempt.score);
  const relevantWords = sourceWords(sourceText);
  const answerParts = attempt.answerText.split(/([\p{L}\p{N}]+)/gu);
  const citationLocation = attempt.citation
    ? formatLocation(attempt.citation.location, copy)
    : null;

  return (
    <section
      aria-labelledby={`feedback-heading-${attempt.questionId}`}
      className="rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm sm:p-6 dark:border-zinc-800 dark:bg-zinc-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2
          id={`feedback-heading-${attempt.questionId}`}
          className="text-sm font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400"
        >
          {copy.feedbackTitle}
        </h2>
        <div className="flex items-baseline gap-2">
          <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            {copy.score}
          </span>
          <span className={`text-3xl font-semibold tabular-nums ${tone.text}`}>
            {attempt.score}
          </span>
          <span className="text-sm text-zinc-400 dark:text-zinc-500">/ 100</span>
        </div>
      </div>

      <div className="mt-4 rounded-2xl border border-indigo-100 bg-indigo-50/50 p-4 dark:border-indigo-900/60 dark:bg-indigo-950/20">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-indigo-700 dark:text-indigo-300">
          {copy.answerLabel}
        </h3>
        <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-zinc-800 dark:text-zinc-200">
          {answerParts.map((part, index) =>
            relevantWords.has(normalizeWord(part)) ? (
              <mark
                key={index}
                className="rounded-sm bg-emerald-200 px-0.5 text-emerald-950 dark:bg-emerald-800 dark:text-emerald-50"
              >
                {part}
              </mark>
            ) : (
              <span key={index}>{part}</span>
            ),
          )}
        </p>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {attempt.whatWasRight ? (
          <div className="rounded-2xl bg-emerald-50/70 p-4 ring-1 ring-inset ring-emerald-100 dark:bg-emerald-950/30 dark:ring-emerald-900">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
              {copy.whatWasRight}
            </h3>
            <p className="mt-2 text-sm leading-6 text-zinc-800 dark:text-zinc-200">
              {attempt.whatWasRight}
            </p>
          </div>
        ) : null}
        {attempt.whatWasMissing ? (
          <div className="rounded-2xl bg-amber-50/70 p-4 ring-1 ring-inset ring-amber-100 dark:bg-amber-950/30 dark:ring-amber-900">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
              {copy.whatWasMissing}
            </h3>
            <p className="mt-2 text-sm leading-6 text-zinc-800 dark:text-zinc-200">
              {attempt.whatWasMissing}
            </p>
          </div>
        ) : null}
      </div>

      {/* FR3.5 / NFR4: no citation block at all when the server could not
          verify one. Never invent a source. */}
      {attempt.citation ? (
        <figure className="mt-5 rounded-2xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950/60">
          <figcaption className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
            <span>{copy.citation}</span>
            {citationLocation ? (
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-medium normal-case tracking-normal ring-1 ring-inset ${tone.ring} ${tone.text}`}
              >
                {citationLocation}
              </span>
            ) : null}
          </figcaption>
          <blockquote className="mt-2 border-l-2 border-zinc-300 pl-3 text-sm leading-6 text-zinc-700 italic dark:border-zinc-700 dark:text-zinc-300">
            “{attempt.citation.quote}”
          </blockquote>
        </figure>
      ) : null}
    </section>
  );
}
