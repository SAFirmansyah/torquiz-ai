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
    <section aria-label={copy.topicsTitle}>
      <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-500 dark:text-zinc-400">
        {copy.topicsTitle}
      </h2>
      {topics.length === 0 ? (
        <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
          {copy.topicsEmpty}
        </p>
      ) : (
        <div
          role="tablist"
          aria-orientation="horizontal"
          aria-label={copy.topicsTitle}
          className="mt-2 flex gap-1 overflow-x-auto border-b border-zinc-200 pb-px dark:border-zinc-800"
        >
          {topics.map((topic, index) => {
            const active = topic.id === activeTopicId;
            return (
              <button
                key={topic.id}
                id={`topic-tab-${topic.id}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`topic-panel-${topic.id}`}
                onClick={() => onSelect(topic.id)}
                onKeyDown={(event) => {
                  let nextIndex: number | null = null;
                  if (event.key === "ArrowRight") {
                    nextIndex = (index + 1) % topics.length;
                  } else if (event.key === "ArrowLeft") {
                    nextIndex = (index - 1 + topics.length) % topics.length;
                  } else if (event.key === "Home") {
                    nextIndex = 0;
                  } else if (event.key === "End") {
                    nextIndex = topics.length - 1;
                  }
                  if (nextIndex !== null) {
                    event.preventDefault();
                    const nextTopic = topics[nextIndex];
                    document
                      .getElementById(`topic-tab-${nextTopic.id}`)
                      ?.focus();
                    onSelect(nextTopic.id);
                  }
                }}
                disabled={disabled}
                className={`flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-60 sm:px-4 ${
                  active
                    ? "border-indigo-600 text-indigo-700 dark:border-indigo-400 dark:text-indigo-300"
                    : "border-transparent text-zinc-600 hover:border-zinc-300 hover:text-zinc-900 dark:text-zinc-400 dark:hover:border-zinc-700 dark:hover:text-zinc-100"
                }`}
              >
                <span className="max-w-52 truncate font-medium">
                  {topic.name}
                </span>
                <StatusBadge status={topic.status} language={language} />
                <span className="sr-only">
                  {topic.attempts.correct +
                    topic.attempts.partial +
                    topic.attempts.wrong}{" "}
                  {copy.attempts}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
