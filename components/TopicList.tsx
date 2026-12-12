"use client";

import type { Language, Topic, TopicStatus } from "@/types";
import { COPY } from "./copy";

interface TopicListProps {
  topics: Topic[];
  activeTopicId: string | null;
  onSelect: (topicId: string) => void;
  disabled?: boolean;
  language: Language;
}

const STATUS_STYLES: Record<TopicStatus, string> = {
  unseen:
    "bg-zinc-100 text-zinc-600 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:ring-zinc-700",
  ok: "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-900",
  weak: "bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:ring-rose-900",
};

export function StatusBadge({
  status,
  language,
}: {
  status: TopicStatus;
  language: Language;
}) {
  const copy = COPY[language];
  const label =
    status === "ok"
      ? copy.statusOk
      : status === "weak"
        ? copy.statusWeak
        : copy.statusUnseen;

  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${STATUS_STYLES[status]}`}
    >
      {label}
    </span>
  );
}

export default function TopicList({
  topics,
  activeTopicId,
  onSelect,
  disabled = false,
  language,
}: TopicListProps) {
  const copy = COPY[language];

  return (
    <section className="rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm sm:p-6 dark:border-zinc-800 dark:bg-zinc-900">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
        {copy.topicsTitle}
      </h2>
      {topics.length === 0 ? (
        <p className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">
          {copy.topicsEmpty}
        </p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {topics.map((topic) => {
            const active = topic.id === activeTopicId;
            return (
              <li key={topic.id}>
                <button
                  type="button"
                  onClick={() => onSelect(topic.id)}
                  disabled={disabled}
                  aria-current={active ? "true" : undefined}
                  className={`flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-60 ${
                    active
                      ? "border-indigo-300 bg-indigo-50 dark:border-indigo-800 dark:bg-indigo-950/40"
                      : "border-zinc-200 bg-white hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:bg-zinc-800/60"
                  }`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      {topic.name}
                    </span>
                    <span className="mt-0.5 block text-xs text-zinc-500 dark:text-zinc-400">
                      {topic.attempts.correct +
                        topic.attempts.partial +
                        topic.attempts.wrong}{" "}
                      {copy.attempts}
                    </span>
                  </span>
                  <StatusBadge status={topic.status} language={language} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
