"use client";

import type { Language, Question } from "@/types";
import { COPY } from "./copy";

interface QuestionCardProps {
  question: Question;
  language: Language;
  questionNumber: number;
}

export default function QuestionCard({
  question,
  language,
  questionNumber,
}: QuestionCardProps) {
  const copy = COPY[language];

  return (
    <section
      aria-labelledby={`question-heading-${question.id}`}
      className="rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm sm:p-6 dark:border-zinc-800 dark:bg-zinc-900"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2
          id={`question-heading-${question.id}`}
          className="text-sm font-semibold text-zinc-600 dark:text-zinc-400"
        >
          {copy.questionTitle}
        </h2>
        <span className="ml-auto rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300">
          {questionNumber}
        </span>
      </div>
      <p className="mt-3 max-w-prose text-lg leading-8 font-medium text-pretty text-zinc-900 dark:text-zinc-50">
        {question.text}
      </p>
    </section>
  );
}
