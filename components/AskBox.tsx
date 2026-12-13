"use client";

import { useEffect, useRef, useState } from "react";
import type { AskResponse, Language } from "@/types";
import { postJson } from "./api";
import { COPY, errorMessage } from "./copy";
import { formatLocation } from "./format";

interface AskBoxProps {
  language: Language;
  materialId: string;
  disabled?: boolean;
  onAskingChange: (asking: boolean) => void;
}

type AskMessage =
  | { id: number; role: "user"; text: string }
  | { id: number; role: "assistant"; response: AskResponse };

export default function AskBox({
  language,
  materialId,
  disabled = false,
  onAskingChange,
}: AskBoxProps) {
  const copy = COPY[language];

  const [questionText, setQuestionText] = useState("");
  const [messages, setMessages] = useState<AskMessage[]>([]);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nextMessageId = useRef(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [asking, messages]);

  async function handleSubmit(
    event: React.FormEvent<HTMLFormElement>,
  ): Promise<void> {
    event.preventDefault();
    const text = questionText.trim();
    if (text.length === 0 || asking || disabled) return;

    const userMessageId = ++nextMessageId.current;
    setMessages((previous) => [
      ...previous,
      { id: userMessageId, role: "user", text },
    ]);
    setQuestionText("");
    setAsking(true);
    onAskingChange(true);
    setError(null);
    try {
      const result = await postJson<AskResponse>("/api/ask", {
        materialId,
        questionText: text,
        language,
      });
      const assistantMessageId = ++nextMessageId.current;
      setMessages((previous) => [
        ...previous,
        { id: assistantMessageId, role: "assistant", response: result },
      ]);
    } catch (askError) {
      setError(errorMessage(askError, copy));
    } finally {
      setAsking(false);
      onAskingChange(false);
    }
  }

  return (
    <section
      aria-labelledby="ask-heading"
      className="rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm sm:p-6 dark:border-zinc-800 dark:bg-zinc-900"
    >
      <h2
        id="ask-heading"
        className="text-sm font-semibold text-zinc-600 dark:text-zinc-400"
      >
        {copy.askTitle}
      </h2>

      {messages.length > 0 || asking ? (
        <div
          role="log"
          aria-label={copy.askTitle}
          className="mt-4 flex max-h-80 flex-col gap-3 overflow-y-auto rounded-2xl bg-zinc-50 p-3 dark:bg-zinc-950/40"
        >
          {messages.map((message) =>
            message.role === "user" ? (
              <div key={message.id} className="flex justify-end">
                <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-indigo-600 px-4 py-2.5 text-sm leading-6 text-white">
                  {message.text}
                </p>
              </div>
            ) : (
              <div key={message.id} className="flex justify-start">
                {message.response.covered ? (
                  <div className="max-w-[92%] rounded-2xl rounded-bl-md bg-white p-4 text-sm leading-7 text-zinc-800 shadow-sm dark:bg-zinc-900 dark:text-zinc-200">
                    <p className="max-w-prose whitespace-pre-wrap text-pretty">
                      {message.response.answer}
                    </p>
                    {message.response.citations.length > 0 ? (
                      <ul className="mt-3 flex flex-col gap-2">
                        {message.response.citations.map((citation) => {
                          const location = formatLocation(
                            citation.location,
                            copy,
                          );
                          return (
                            <li
                              key={`${message.id}-${citation.chunkId}-${citation.quote}`}
                              className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs dark:border-zinc-800 dark:bg-zinc-950"
                            >
                              {location ? (
                                <span className="font-semibold text-zinc-500 dark:text-zinc-400">
                                  {location}
                                </span>
                              ) : null}
                              <blockquote className="mt-1 max-w-prose border-l-2 border-zinc-300 pl-3 leading-6 text-pretty text-zinc-700 italic dark:border-zinc-700 dark:text-zinc-300">
                                “{citation.quote}”
                              </blockquote>
                            </li>
                          );
                        })}
                      </ul>
                    ) : null}
                  </div>
                ) : (
                  <p className="max-w-[92%] rounded-2xl rounded-bl-md bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-800 ring-1 ring-inset ring-amber-100 dark:bg-amber-950/40 dark:text-amber-300 dark:ring-amber-900">
                    {message.response.answer || copy.notCovered}
                  </p>
                )}
              </div>
            ),
          )}
          {asking ? (
            <p
              role="status"
              className="flex w-fit items-center gap-2 rounded-2xl rounded-bl-md bg-white px-4 py-2.5 text-sm text-zinc-500 shadow-sm dark:bg-zinc-900 dark:text-zinc-400"
            >
              <span
                aria-hidden
                className="size-3 animate-spin rounded-full border-2 border-zinc-300 border-t-indigo-600 dark:border-zinc-700 dark:border-t-indigo-400"
              />
              {copy.asking}
            </p>
          ) : null}
          <div ref={messagesEndRef} />
        </div>
      ) : null}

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
            disabled={asking || disabled}
            className="min-w-0 flex-1 rounded-full border border-zinc-300 bg-white px-4 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
          />
          <button
            type="submit"
            disabled={asking || disabled || questionText.trim().length === 0}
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
    </section>
  );
}
