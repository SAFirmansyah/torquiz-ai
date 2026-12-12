"use client";

import { useState } from "react";
import type { AskResponse, Language } from "@/types";
import { postJson } from "./api";
import { COPY, errorMessage } from "./copy";
import { formatLocation } from "./format";

interface AskBoxProps {
  language: Language;
}

export default function AskBox({ language }: AskBoxProps) {
  const copy = COPY[language];

  const [questionText, setQuestionText] = useState("");
  const [response, setResponse] = useState<AskResponse | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(
    event: React.FormEvent<HTMLFormElement>,
  ): Promise<void> {
    event.preventDefault();
    const text = questionText.trim();
    if (text.length === 0 || asking) return;

    setAsking(true);
    setError(null);
    try {
      const result = await postJson<AskResponse>("/api/ask", {
        questionText: text,
        language,
      });
      setResponse(result);
    } catch (askError) {
      setError(errorMessage(askError, copy));
      setResponse(null);
    } finally {
      setAsking(false);
    }
  }

  return (
    <section
      aria-labelledby="ask-heading"
      className="rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm sm:p-6 dark:border-zinc-800 dark:bg-zinc-900"
    >
      <h2
        id="ask-heading"
        className="text-sm font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400"
      >
        {copy.askTitle}
      </h2>

      <form onSubmit={handleSubmit} className="mt-3 flex flex-col gap-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <label htmlFor="ask-text" className="sr-only">
            {copy.askTitle}
          </label>
          <input
            id="ask-text"
            type="text"
            value={questionText}
            onChange={(event) => setQuestionText(event.target.value)}
            placeholder={copy.askPlaceholder}
            disabled={asking}
            className="min-w-0 flex-1 rounded-full border border-zinc-300 bg-white px-4 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
          />
          <button
            type="submit"
            disabled={asking || questionText.trim().length === 0}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-zinc-900 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-zinc-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            {asking ? (
              <>
                <span
                  aria-hidden
                  className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white dark:border-zinc-400 dark:border-t-zinc-900"
                />
                {copy.asking}
              </>
            ) : (
              copy.ask
            )}
          </button>
        </div>
      </form>

      {error ? (
        <p
          role="alert"
          className="mt-3 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
        >
          {error}
        </p>
      ) : null}

      <div aria-live="polite" className="mt-3">
        {response ? (
          response.covered ? (
            <div className="rounded-2xl bg-zinc-50 p-4 dark:bg-zinc-950/60">
              <p className="text-sm leading-6 whitespace-pre-wrap text-zinc-800 dark:text-zinc-200">
                {response.answer}
              </p>
              {response.citations.length > 0 ? (
                <ul className="mt-3 flex flex-col gap-2">
                  {response.citations.map((citation) => {
                    const location = formatLocation(citation.location, copy);
                    return (
                      <li
                        key={`${citation.chunkId}-${citation.quote}`}
                        className="rounded-xl border border-zinc-200 bg-white p-3 text-xs dark:border-zinc-800 dark:bg-zinc-900"
                      >
                        {location ? (
                          <span className="font-semibold text-zinc-500 dark:text-zinc-400">
                            {location}
                          </span>
                        ) : null}
                        <blockquote className="mt-1 border-l-2 border-zinc-300 pl-3 leading-5 text-zinc-700 italic dark:border-zinc-700 dark:text-zinc-300">
                          “{citation.quote}”
                        </blockquote>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>
          ) : (
            <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800 ring-1 ring-inset ring-amber-100 dark:bg-amber-950/40 dark:text-amber-300 dark:ring-amber-900">
              {response.answer || copy.notCovered}
            </p>
          )
        ) : null}
      </div>
    </section>
  );
}
