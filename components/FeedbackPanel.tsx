"use client";

import type { Attempt, Language } from "@/types";
import { COPY } from "./copy";
import { formatLocation } from "./format";

interface FeedbackPanelProps {
  attempt: Attempt;
  language: Language;
}

function scoreTone(score: number): {
  bar: string;
  text: string;
  ring: string;
} {
  if (score >= 70) {
    return {
      bar: "bg-emerald-500",
      text: "text-emerald-700 dark:text-emerald-300",
      ring: "ring-emerald-200 dark:ring-emerald-900",
    };
  }
  if (score >= 40) {
    return {
      bar: "bg-amber-500",
      text: "text-amber-700 dark:text-amber-300",
      ring: "ring-amber-200 dark:ring-amber-900",
    };
  }
  return {
    bar: "bg-rose-500",
    text: "text-rose-700 dark:text-rose-300",
    ring: "ring-rose-200 dark:ring-rose-900",
  };
}

export default function FeedbackPanel({
  attempt,
  language,
}: FeedbackPanelProps) {
  const copy = COPY[language];
  const tone = scoreTone(attempt.score);
  const citationLocation = attempt.citation
    ? formatLocation(attempt.citation.location, copy)
    : null;

  return (
    <section
      aria-labelledby="feedback-heading"
      className="rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm sm:p-6 dark:border-zinc-800 dark:bg-zinc-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2
          id="feedback-heading"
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

      <div
        role="meter"
        aria-label={copy.score}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={attempt.score}
        className="mt-3 h-2 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800"
      >
        <div
          className={`h-full rounded-full transition-[width] duration-500 ${tone.bar}`}
          style={{ width: `${Math.min(100, Math.max(0, attempt.score))}%` }}
        />
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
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
