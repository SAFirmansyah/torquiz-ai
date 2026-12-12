"use client";

import type { Language, Question, Topic } from "@/types";
import { COPY } from "./copy";

interface QuestionCardProps {
  question: Question;
  topic: Topic | undefined;
  mode: "normal" | "weak-practice";
  language: Language;
}

export default function QuestionCard({
  question,
  topic,
  mode,
  language,
}: QuestionCardProps) {
  const copy = COPY[language];

  return (
    <section
      aria-labelledby="question-heading"
      className="rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm sm:p-6 dark:border-zinc-800 dark:bg-zinc-900"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2
          id="question-heading"
          className="text-sm font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400"
        >
          {copy.questionTitle}
        </h2>
        {mode === "weak-practice" ? (
          <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-inset ring-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:ring-rose-900">
            {copy.weakModeBadge}
          </span>
        ) : null}
        {topic ? (
          <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
            {topic.name}
          </span>
        ) : null}
      </div>
      <p className="mt-4 text-lg leading-8 font-medium text-zinc-900 dark:text-zinc-50">
        {question.text}
      </p>
    </section>
  );
}
