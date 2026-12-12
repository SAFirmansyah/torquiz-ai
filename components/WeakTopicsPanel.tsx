"use client";

import type { Language, Topic } from "@/types";
import { COPY } from "./copy";
import { StatusBadge } from "./TopicList";

interface WeakTopicsPanelProps {
  topics: Topic[];
  language: Language;
  onPracticeWeak: () => void;
  disabled?: boolean;
  practising?: boolean;
}

export default function WeakTopicsPanel({
  topics,
  language,
  onPracticeWeak,
  disabled = false,
  practising = false,
}: WeakTopicsPanelProps) {
  const copy = COPY[language];
  const weakCount = topics.filter((topic) => topic.status === "weak").length;
  const busy = disabled || practising;

  return (
    <section className="rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
          {copy.weakTitle}
        </h2>
        <span
          aria-live="polite"
          className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
        >
          {weakCount}
        </span>
      </div>
      <p className="mt-1 text-xs leading-5 text-zinc-500 dark:text-zinc-400">
        {copy.weakHint}
      </p>

      {topics.length === 0 ? (
        <p className="mt-4 text-sm text-zinc-500 dark:text-zinc-400">
          {copy.topicsEmpty}
        </p>
      ) : (
        <ul className="mt-4 flex flex-col gap-2">
          {topics.map((topic) => (
            <li
              key={topic.id}
              className="flex items-center justify-between gap-2 text-sm"
            >
              <span className="min-w-0 flex-1 truncate text-zinc-700 dark:text-zinc-300">
                {topic.name}
              </span>
              <StatusBadge status={topic.status} language={language} />
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        onClick={onPracticeWeak}
        disabled={busy || weakCount === 0}
        className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-300 dark:hover:bg-indigo-950"
      >
        {practising ? (
          <>
            <span
              aria-hidden
              className="size-4 animate-spin rounded-full border-2 border-indigo-300 border-t-indigo-700 dark:border-indigo-800 dark:border-t-indigo-300"
            />
            {copy.generatingQuestion}
          </>
        ) : weakCount === 0 ? (
          copy.noWeak
        ) : (
          copy.practiseWeak
        )}
      </button>
    </section>
  );
}
