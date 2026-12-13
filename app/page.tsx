"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  AnswerResponse,
  Attempt,
  Language,
  MaterialResponse,
  Question,
  QuestionResponse,
  Topic,
} from "@/types";
import { postJson, requestJson } from "@/components/api";
import { COPY, errorMessage } from "@/components/copy";
import LanguageSelector from "@/components/LanguageSelector";
import UploadForm from "@/components/UploadForm";
import TopicList from "@/components/TopicList";
import WeakTopicsPanel from "@/components/WeakTopicsPanel";
import QuestionCard from "@/components/QuestionCard";
import AnswerBox from "@/components/AnswerBox";
import FeedbackPanel from "@/components/FeedbackPanel";
import AskBox from "@/components/AskBox";

type QuestionMode = "normal" | "weak-practice";

const THEME_STORAGE_KEY = "torquiz-theme";

function upsertTopic(list: Topic[], topic: Topic): Topic[] {
  const index = list.findIndex((item) => item.id === topic.id);
  if (index === -1) return [...list, topic];
  const next = [...list];
  next[index] = topic;
  return next;
}

export default function Home() {
  const [language, setLanguage] = useState<Language>("en");
  const [material, setMaterial] = useState<MaterialResponse | null>(null);
  const [topics, setTopics] = useState<Topic[]>([]);

  const [activeTopicId, setActiveTopicId] = useState<string | null>(null);
  const [mode, setMode] = useState<QuestionMode>("normal");
  const [questionsByTopic, setQuestionsByTopic] = useState<
    Record<string, Question[]>
  >({});
  const [sourceTextByTopic, setSourceTextByTopic] = useState<
    Record<string, string>
  >({});
  const [attempts, setAttempts] = useState<Record<string, Attempt>>({});
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});
  const [questionLoading, setQuestionLoading] = useState(false);
  const [questionError, setQuestionError] = useState<string | null>(null);

  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const copy = COPY[language];

  useEffect(() => {
    const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
    const shouldUseDark =
      savedTheme === "dark" ||
      (savedTheme !== "light" &&
        window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", shouldUseDark);
  }, []);

  function toggleTheme(): void {
    const isDark = document.documentElement.classList.toggle("dark");
    window.localStorage.setItem(
      THEME_STORAGE_KEY,
      isDark ? "dark" : "light",
    );
  }

  function resetToUpload(): void {
    setMaterial(null);
    setTopics([]);
    setActiveTopicId(null);
    setMode("normal");
    setQuestionsByTopic({});
    setSourceTextByTopic({});
    setAttempts({});
    setAnswerDrafts({});
    setQuestionError(null);
    setConfirmingDelete(false);
    setDeleteError(null);
  }

  function handleUploaded(result: MaterialResponse): void {
    setMaterial(result);
    setTopics(result.topics);
    setActiveTopicId(null);
    setQuestionsByTopic({});
    setSourceTextByTopic({});
    setAttempts({});
    setAnswerDrafts({});
    setQuestionError(null);
  }

  async function startQuestion(
    topicId: string | null,
    nextMode: QuestionMode,
  ): Promise<void> {
    if (questionLoading) return;

    setMode(nextMode);
    setActiveTopicId(topicId);
    setQuestionError(null);
    if (
      nextMode === "normal" &&
      topicId &&
      (questionsByTopic[topicId]?.length ?? 0) > 0
    ) {
      return;
    }

    await generateQuestionBatch(topicId, nextMode);
  }

  async function generateQuestionBatch(
    topicId: string | null,
    nextMode: QuestionMode,
  ): Promise<void> {
    if (questionLoading) return;
    setMode(nextMode);
    setQuestionError(null);
    setQuestionLoading(true);

    try {
      const response = await postJson<QuestionResponse>("/api/question", {
        ...(nextMode === "normal" && topicId ? { topicId } : {}),
        mode: nextMode,
        language,
      });
      setQuestionsByTopic((previous) => ({
        ...previous,
        [response.topic.id]: [
          ...(previous[response.topic.id] ?? []),
          ...response.questions,
        ],
      }));
      setSourceTextByTopic((previous) => ({
        ...previous,
        [response.topic.id]: response.sourceText,
      }));
      setActiveTopicId(response.topic.id);
      setTopics((previous) => upsertTopic(previous, response.topic));
    } catch (error) {
      setQuestionError(errorMessage(error, copy));
    } finally {
      setQuestionLoading(false);
    }
  }

  function handleAnswered(response: AnswerResponse): void {
    setAttempts((previous) => ({
      ...previous,
      [response.attempt.questionId]: response.attempt,
    }));
    setTopics((previous) => upsertTopic(previous, response.topic));
  }

  const handleDraftChange = useCallback(
    (questionId: string, answer: string) => {
      setAnswerDrafts((previous) => ({ ...previous, [questionId]: answer }));
    },
    [],
  );

  function handleNextBatch(): void {
    void generateQuestionBatch(
      mode === "weak-practice" ? null : activeTopicId,
      mode,
    );
  }

  async function handleDelete(): Promise<void> {
    setDeleting(true);
    setDeleteError(null);
    try {
      await requestJson<{ ok: boolean }>("/api/material", { method: "DELETE" });
      resetToUpload();
    } catch (error) {
      setDeleteError(errorMessage(error, copy));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col bg-zinc-50 dark:bg-zinc-950">
      <header className="border-b border-zinc-200 bg-white/80 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/80">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <span
              aria-hidden
              className="flex size-9 items-center justify-center rounded-2xl bg-indigo-600 text-sm font-bold text-white"
            >
              T
            </span>
            <div>
              <p className="text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                Torquiz AI
              </p>
              <p className="hidden text-xs text-zinc-500 sm:block dark:text-zinc-400">
                {copy.tagline}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={copy.toggleTheme}
              className="inline-flex items-center gap-2 rounded-full border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:border-indigo-300 hover:text-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-indigo-800 dark:hover:text-zinc-100"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                className="size-4 dark:hidden"
              >
                <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.7" />
                <path
                  d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                />
              </svg>
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                className="hidden size-4 dark:block"
              >
                <path
                  d="M20.2 15.1A8.5 8.5 0 0 1 8.9 3.8 8.6 8.6 0 1 0 20.2 15.1Z"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="hidden sm:inline">{copy.themeLabel}</span>
            </button>
            <LanguageSelector
              language={language}
              onChange={setLanguage}
              label={copy.languageLabel}
              disabled={deleting}
            />
            {material ? (
              confirmingDelete ? (
                <div className="flex items-center gap-2 rounded-full border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs dark:border-rose-900 dark:bg-rose-950/40">
                  <span className="font-medium text-rose-700 dark:text-rose-300">
                    {copy.confirmDelete}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleDelete()}
                    disabled={deleting}
                    className="rounded-full bg-rose-600 px-2.5 py-1 font-semibold text-white hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {deleting ? copy.deleting : copy.delete}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(false)}
                    disabled={deleting}
                    className="font-medium text-rose-700 hover:underline disabled:opacity-60 dark:text-rose-300"
                  >
                    {copy.cancel}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(true)}
                  className="rounded-full border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:border-rose-300 hover:text-rose-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-rose-800 dark:hover:text-rose-400"
                >
                  {copy.deleteMaterial}
                </button>
              )
            ) : null}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {deleteError ? (
          <p
            role="alert"
            className="mb-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
          >
            {deleteError}
          </p>
        ) : null}

        {!material ? (
          <div className="mx-auto max-w-2xl">
            <UploadForm
              language={language}
              onUploaded={handleUploaded}
            />
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="flex min-w-0 flex-col gap-6">
              <div>
                <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                  <span className="rounded-full bg-zinc-200 px-2 py-0.5 font-semibold tracking-wide uppercase dark:bg-zinc-800">
                    {material.sourceType === "pdf"
                      ? "PDF"
                      : material.sourceType === "url"
                        ? copy.sourceUrl
                        : material.sourceType === "image"
                          ? copy.sourceImage
                          : "Text"}
                  </span>
                  <span>
                    {material.chunkCount} {copy.chunks}
                  </span>
                  {typeof material.pageCount === "number" ? (
                    <span>
                      · {material.pageCount} {copy.pages}
                    </span>
                  ) : null}
                </div>
                {material.skippedImageIndexes?.length ? (
                  <p
                    role="status"
                    className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200"
                  >
                    {copy.skippedImages.replace(
                      "{indexes}",
                      material.skippedImageIndexes.join(", "),
                    )}
                  </p>
                ) : null}
                <TopicList
                  topics={topics}
                  activeTopicId={activeTopicId}
                  onSelect={(topicId) => void startQuestion(topicId, "normal")}
                  disabled={questionLoading}
                  language={language}
                />
              </div>

              {questionError ? (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
                >
                  <span>{questionError}</span>
                  <button
                    type="button"
                    onClick={() =>
                      void generateQuestionBatch(
                        mode === "weak-practice" ? null : activeTopicId,
                        mode,
                      )
                    }
                    className="rounded-full bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
                  >
                    {copy.retry}
                  </button>
                </div>
              ) : null}

              {questionLoading && activeTopicId === null ? (
                <div
                  role="status"
                  className="flex items-center gap-3 rounded-2xl border border-zinc-200 bg-white p-5 text-sm text-zinc-500 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
                >
                  <span
                    aria-hidden
                    className="size-4 animate-spin rounded-full border-2 border-zinc-300 border-t-indigo-600 dark:border-zinc-700 dark:border-t-indigo-400"
                  />
                  {copy.generatingQuestion}
                </div>
              ) : null}

              {topics.map((topic) => {
                const topicQuestions = questionsByTopic[topic.id] ?? [];
                const topicAllAnswered =
                  topicQuestions.length > 0 &&
                  topicQuestions.every((question) => attempts[question.id]);
                return (
                  <div
                    key={topic.id}
                    id={`topic-panel-${topic.id}`}
                    role="tabpanel"
                    aria-labelledby={`topic-tab-${topic.id}`}
                    hidden={topic.id !== activeTopicId}
                    className={`flex-col gap-5 ${topic.id === activeTopicId ? "flex" : "hidden"}`}
                  >
                    {topicQuestions.map((question, index) => (
                      <div key={question.id} className="flex flex-col gap-3">
                        <QuestionCard
                          question={question}
                          language={language}
                          questionNumber={index + 1}
                        />
                        {attempts[question.id] ? (
                          <FeedbackPanel
                            attempt={attempts[question.id]}
                            language={language}
                            sourceText={sourceTextByTopic[topic.id] ?? ""}
                          />
                        ) : (
                          <AnswerBox
                            question={question}
                            language={language}
                            initialAnswer={answerDrafts[question.id] ?? ""}
                            onDraftChange={handleDraftChange}
                            onAnswered={handleAnswered}
                          />
                        )}
                      </div>
                    ))}
                    {topic.id === activeTopicId && topicAllAnswered ? (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={handleNextBatch}
                          disabled={questionLoading}
                          className="rounded-full bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {copy.nextQuestion}
                        </button>
                      </div>
                    ) : null}
                    {topic.id === activeTopicId && questionLoading ? (
                      <p
                        role="status"
                        className="flex items-center gap-2 text-sm text-zinc-500 dark:text-zinc-400"
                      >
                        <span
                          aria-hidden
                          className="size-3 animate-spin rounded-full border-2 border-zinc-300 border-t-indigo-600 dark:border-zinc-700 dark:border-t-indigo-400"
                        />
                        {copy.generatingQuestion}
                      </p>
                    ) : null}
                    {topic.id === activeTopicId &&
                    topicQuestions.length === 0 &&
                    !questionLoading ? (
                      <p className="rounded-2xl border border-dashed border-zinc-300 bg-white/60 p-5 text-sm text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900/40 dark:text-zinc-400">
                        {copy.pickTopic}
                      </p>
                    ) : null}
                  </div>
                );
              })}
              {topics.length > 0 && activeTopicId === null ? (
                <div className="rounded-3xl border border-dashed border-zinc-300 bg-white/60 p-6 text-sm text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900/40 dark:text-zinc-400">
                  {copy.pickTopic}
                </div>
              ) : null}

            </div>

            <aside className="flex flex-col gap-6 lg:sticky lg:top-6 lg:self-start">
              <WeakTopicsPanel
                topics={topics}
                language={language}
                onPracticeWeak={() => void startQuestion(null, "weak-practice")}
                disabled={questionLoading}
                practising={questionLoading && mode === "weak-practice"}
              />
              <AskBox language={language} />
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}
