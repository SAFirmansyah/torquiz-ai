"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import type {
  AnswerResponse,
  Language,
  MaterialLibraryResponse,
  MaterialResponse,
  MaterialSummary,
  QuestionResponse,
  QuestionTranslationResponse,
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
  const [materials, setMaterials] = useState<MaterialSummary[]>([]);
  const [materialDetails, setMaterialDetails] = useState<
    Record<string, MaterialResponse>
  >({});
  const [activeMaterialId, setActiveMaterialId] = useState<string | null>(null);
  const [libraryLoading, setLibraryLoading] = useState(true);
  const [loadingMaterialId, setLoadingMaterialId] = useState<string | null>(
    null,
  );
  const [libraryError, setLibraryError] = useState(false);
  const [materialError, setMaterialError] = useState<string | null>(null);
  const [showUpload, setShowUpload] = useState(false);
  const uploadDialogRef = useRef<HTMLDialogElement>(null);
  const [activeTopicId, setActiveTopicId] = useState<string | null>(null);
  const [mode, setMode] = useState<QuestionMode>("normal");
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});
  const [questionLoading, setQuestionLoading] = useState(false);
  const [questionError, setQuestionError] = useState<string | null>(null);
  const [languageUpdating, setLanguageUpdating] = useState(false);
  const [languageError, setLanguageError] = useState<string | null>(null);
  const [answerSubmittingCount, setAnswerSubmittingCount] = useState(0);
  const [uploadSubmitting, setUploadSubmitting] = useState(false);
  const [askSubmitting, setAskSubmitting] = useState(false);

  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const copy = COPY[language];
  const material = activeMaterialId
    ? materialDetails[activeMaterialId] ?? null
    : null;
  const topics = material?.topics ?? [];
  const questionsByTopic: Record<string, MaterialResponse["questions"]> = {};
  for (const question of material?.questions ?? []) {
    (questionsByTopic[question.topicId] ??= []).push(question);
  }
  const attempts = Object.fromEntries(
    (material?.history ?? []).map((attempt) => [
      attempt.questionId,
      attempt,
    ]),
  );
  const sourceTextByTopic = material?.sourceTextByTopic ?? {};

  useEffect(() => {
    const dialog = uploadDialogRef.current;
    if (!dialog) return;
    if (showUpload && !dialog.open) dialog.showModal();
    else if (!showUpload && dialog.open) dialog.close();
  }, [showUpload]);

  useEffect(() => {
    let cancelled = false;
    async function loadLibrary(): Promise<void> {
      try {
        const library =
          await requestJson<MaterialLibraryResponse>("/api/material");
        if (cancelled) return;
        setMaterials(library.materials);
        setLanguage(library.language);
        setActiveMaterialId(library.activeMaterialId);
        if (library.activeMaterialId) {
          setLoadingMaterialId(library.activeMaterialId);
          const detail = await requestJson<MaterialResponse>(
            `/api/material?materialId=${encodeURIComponent(library.activeMaterialId)}`,
          );
          if (!cancelled) {
            setMaterialDetails((previous) => ({
              ...previous,
              [detail.materialId]: detail,
            }));
          }
        }
      } catch {
        if (!cancelled) setLibraryError(true);
      } finally {
        if (!cancelled) {
          setLoadingMaterialId(null);
          setLibraryLoading(false);
        }
      }
    }
    void loadLibrary();
    return () => {
      cancelled = true;
    };
  }, []);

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

  async function handleLanguageChange(nextLanguage: Language): Promise<void> {
    if (
      nextLanguage === language ||
      languageUpdating ||
      answerSubmittingCount > 0 ||
      uploadSubmitting ||
      askSubmitting ||
      questionLoading ||
      loadingMaterialId !== null ||
      deleting
    ) {
      return;
    }

    const previousLanguage = language;
    setLanguage(nextLanguage);
    setLanguageError(null);
    setQuestionError(null);
    setLanguageUpdating(true);
    try {
      const response = await postJson<QuestionTranslationResponse>(
        "/api/question/translate",
        { language: nextLanguage },
      );
      setMaterialDetails((previous) => {
        let next = previous;
        for (const [materialId, questions] of Object.entries(
          response.questionsByMaterial,
        )) {
          const current = previous[materialId];
          if (!current) continue;
          const questionsById = new Map(
            questions.map((question) => [question.id, question]),
          );
          if (next === previous) next = { ...previous };
          next[materialId] = {
            ...current,
            questions: current.questions.map(
              (question) => questionsById.get(question.id) ?? question,
            ),
          };
        }
        return next;
      });
    } catch (error) {
      setLanguage(previousLanguage);
      setLanguageError(errorMessage(error, COPY[previousLanguage]));
    } finally {
      setLanguageUpdating(false);
    }
  }

  function handleUploaded(result: MaterialResponse): void {
    const summary: MaterialSummary = {
      materialId: result.materialId,
      name: result.name,
      sourceType: result.sourceType,
      createdAt: result.createdAt,
      chunkCount: result.chunkCount,
      topicCount: result.topics.length,
    };
    setMaterials((previous) => [
      ...previous.filter((item) => item.materialId !== result.materialId),
      summary,
    ]);
    setMaterialDetails((previous) => ({
      ...previous,
      [result.materialId]: result,
    }));
    setActiveMaterialId(result.materialId);
    setActiveTopicId(null);
    setShowUpload(false);
    setConfirmingDelete(false);
    setQuestionError(null);
    setMaterialError(null);
  }

  async function activateMaterial(materialId: string): Promise<void> {
    if (
      questionLoading ||
      loadingMaterialId ||
      deleting ||
      languageUpdating ||
      answerSubmittingCount > 0 ||
      uploadSubmitting ||
      askSubmitting
    ) return;
    setMaterialError(null);
    setLoadingMaterialId(materialId);
    try {
      let detail = materialDetails[materialId];
      if (!detail) {
        detail = await requestJson<MaterialResponse>(
          `/api/material?materialId=${encodeURIComponent(materialId)}`,
        );
        setMaterialDetails((previous) => ({
          ...previous,
          [materialId]: detail,
        }));
      }
      await requestJson("/api/material", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ materialId }),
      });
      setActiveMaterialId(materialId);
      setActiveTopicId(null);
      setMode("normal");
      setQuestionError(null);
      setConfirmingDelete(false);
      setShowUpload(false);
    } catch (error) {
      setMaterialError(errorMessage(error, copy));
    } finally {
      setLoadingMaterialId(null);
    }
  }

  async function startQuestion(
    topicId: string | null,
    nextMode: QuestionMode,
  ): Promise<void> {
    if (
      questionLoading ||
      languageUpdating ||
      askSubmitting ||
      uploadSubmitting
    ) return;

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
    if (
      questionLoading ||
      languageUpdating ||
      askSubmitting ||
      uploadSubmitting ||
      !activeMaterialId
    ) return;
    const targetMaterialId = activeMaterialId;
    setMode(nextMode);
    setQuestionError(null);
    setQuestionLoading(true);

    try {
      const response = await postJson<QuestionResponse>("/api/question", {
        materialId: targetMaterialId,
        ...(nextMode === "normal" && topicId ? { topicId } : {}),
        mode: nextMode,
        language,
      });
      setMaterialDetails((previous) => {
        const current = previous[targetMaterialId];
        if (!current) return previous;
        return {
          ...previous,
          [targetMaterialId]: {
            ...current,
            questions: [...current.questions, ...response.questions],
            sourceTextByTopic: {
              ...current.sourceTextByTopic,
              [response.topic.id]: response.sourceText,
            },
            topics: upsertTopic(current.topics, response.topic),
          },
        };
      });
      setActiveTopicId(response.topic.id);
    } catch (error) {
      setQuestionError(errorMessage(error, copy));
    } finally {
      setQuestionLoading(false);
    }
  }

  function handleAnswered(response: AnswerResponse): void {
    setMaterialDetails((previous) => {
      const current = previous[response.attempt.materialId];
      if (!current) return previous;
      return {
        ...previous,
        [response.attempt.materialId]: {
          ...current,
          topics: upsertTopic(current.topics, response.topic),
          history: [
            ...current.history.filter(
              (attempt) =>
                attempt.questionId !== response.attempt.questionId,
            ),
            response.attempt,
          ],
        },
      };
    });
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
    if (
      !activeMaterialId ||
      languageUpdating ||
      answerSubmittingCount > 0 ||
      uploadSubmitting ||
      askSubmitting
    ) return;
    setDeleting(true);
    setDeleteError(null);
    setMaterialError(null);
    let nextActiveMaterialId: string | null = null;
    try {
      const result = await requestJson<{
        ok: boolean;
        activeMaterialId: string | null;
      }>(
        `/api/material?materialId=${encodeURIComponent(activeMaterialId)}`,
        { method: "DELETE" },
      );
      setMaterials((previous) =>
        previous.filter((item) => item.materialId !== activeMaterialId),
      );
      setMaterialDetails((previous) => {
        const next = { ...previous };
        delete next[activeMaterialId];
        return next;
      });
      nextActiveMaterialId = result.activeMaterialId;
      setActiveMaterialId(nextActiveMaterialId);
      setActiveTopicId(null);
      setMode("normal");
      setConfirmingDelete(false);
      setQuestionError(null);
    } catch (error) {
      setDeleteError(errorMessage(error, copy));
      return;
    } finally {
      setDeleting(false);
    }

    if (nextActiveMaterialId && !materialDetails[nextActiveMaterialId]) {
      setLoadingMaterialId(nextActiveMaterialId);
      try {
        const detail = await requestJson<MaterialResponse>(
          `/api/material?materialId=${encodeURIComponent(nextActiveMaterialId)}`,
        );
        setMaterialDetails((previous) => ({
          ...previous,
          [detail.materialId]: detail,
        }));
      } catch (error) {
        setMaterialError(errorMessage(error, copy));
      } finally {
        setLoadingMaterialId(null);
      }
    }
  }

  return (
    <div className="flex flex-1 flex-col bg-zinc-50 dark:bg-zinc-950">
      <header className="border-b border-zinc-200 bg-white/80 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/80">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Image
              src="/icon.jpeg"
              alt=""
              width={36}
              height={36}
              className="size-9 rounded-2xl object-cover"
            />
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
              onChange={(value) => void handleLanguageChange(value)}
              label={copy.languageLabel}
              disabled={
                deleting ||
                questionLoading ||
                loadingMaterialId !== null ||
                languageUpdating ||
                answerSubmittingCount > 0 ||
                uploadSubmitting ||
                askSubmitting
              }
            />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {languageUpdating ? (
          <div
            role="status"
            className="mb-4 flex items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-800 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200"
          >
            <span
              aria-hidden
              className="size-4 animate-spin rounded-full border-2 border-indigo-300 border-t-indigo-700 dark:border-indigo-800 dark:border-t-indigo-300"
            />
            {copy.updatingQuestions}
          </div>
        ) : null}
        {languageError ? (
          <p
            role="alert"
            className="mb-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
          >
            {languageError}
          </p>
        ) : null}
        {deleteError ? (
          <p
            role="alert"
            className="mb-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
          >
            {deleteError}
          </p>
        ) : null}
        {libraryError ? (
          <p
            role="alert"
            className="mb-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
          >
            {copy.genericError}
          </p>
        ) : null}

        {libraryLoading ? (
          <div
            role="status"
            className="rounded-2xl border border-zinc-200 bg-white p-5 text-sm text-zinc-500 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
          >
            {copy.loadingMaterials}
          </div>
        ) : materials.length === 0 ? (
          <div className="mx-auto max-w-2xl">
            <UploadForm
              language={language}
              onUploaded={handleUploaded}
              onSubmittingChange={setUploadSubmitting}
              disabled={languageUpdating}
            />
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            <section
              aria-labelledby="materials-heading"
              className="rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2
                  id="materials-heading"
                  className="text-sm font-semibold text-zinc-700 dark:text-zinc-200"
                >
                  {copy.materialsTitle}
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  {material ? (
                    confirmingDelete ? (
                      <div className="flex flex-wrap items-center gap-2 rounded-full border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs dark:border-rose-900 dark:bg-rose-950/40">
                        <span className="font-medium text-rose-700 dark:text-rose-300">
                          {copy.confirmDelete}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleDelete()}
                          disabled={
                            deleting ||
                            languageUpdating ||
                            answerSubmittingCount > 0 ||
                            askSubmitting ||
                            uploadSubmitting
                          }
                          className="rounded-full bg-rose-600 px-2.5 py-1 font-semibold text-white hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {deleting ? copy.deleting : copy.delete}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmingDelete(false)}
                          disabled={
                            deleting ||
                            languageUpdating ||
                            answerSubmittingCount > 0 ||
                            askSubmitting ||
                            uploadSubmitting
                          }
                          className="font-medium text-rose-700 hover:underline disabled:opacity-60 dark:text-rose-300"
                        >
                          {copy.cancel}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmingDelete(true)}
                        disabled={
                          deleting ||
                          languageUpdating ||
                          answerSubmittingCount > 0 ||
                          askSubmitting ||
                          uploadSubmitting
                        }
                        className="rounded-full border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-600 transition-colors hover:border-rose-300 hover:text-rose-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-rose-800 dark:hover:text-rose-400"
                      >
                        {copy.deleteMaterial}
                      </button>
                    )
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setShowUpload(true)}
                    disabled={
                      questionLoading ||
                      deleting ||
                      loadingMaterialId !== null ||
                      languageUpdating ||
                      answerSubmittingCount > 0 ||
                      askSubmitting ||
                      uploadSubmitting
                    }
                    className="rounded-full bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {copy.addAnotherMaterial}
                  </button>
                </div>
              </div>
              <div
                role="list"
                aria-label={copy.switchMaterial}
                className="mt-4 flex gap-2 overflow-x-auto pb-1"
              >
                {materials.map((item) => {
                  const selected = item.materialId === activeMaterialId;
                  return (
                    <div key={item.materialId} role="listitem">
                      <button
                        type="button"
                        aria-pressed={selected}
                        onClick={() => void activateMaterial(item.materialId)}
                        disabled={
                          selected ||
                          questionLoading ||
                          loadingMaterialId !== null ||
                          deleting ||
                          languageUpdating ||
                          answerSubmittingCount > 0 ||
                          askSubmitting ||
                          uploadSubmitting
                        }
                        className={`flex min-w-48 max-w-64 flex-col items-start rounded-2xl border px-4 py-3 text-left transition-colors disabled:cursor-default ${
                          selected
                            ? "border-indigo-300 bg-indigo-50 text-indigo-900 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-100"
                            : "border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-indigo-200 hover:bg-white dark:border-zinc-800 dark:bg-zinc-950/50 dark:text-zinc-300 dark:hover:border-indigo-900"
                        }`}
                      >
                        <span className="w-full truncate text-sm font-semibold">
                          {item.name}
                        </span>
                        <span className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                          {item.topicCount} {copy.topicsTitle.toLowerCase()} ·{" "}
                          {item.chunkCount} {copy.chunks}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>

            {materialError ? (
              <p
                role="alert"
                className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
              >
                {materialError}
              </p>
            ) : null}

            {!material ? (
              <div
                role="status"
                className="rounded-2xl border border-zinc-200 bg-white p-5 text-sm text-zinc-500 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
              >
                {loadingMaterialId
                  ? copy.loadingMaterial
                  : activeMaterialId
                    ? copy.genericError
                    : copy.emptyMaterials}
              </div>
            ) : (
              <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="flex min-w-0 flex-col gap-6">
              <div>
                <h1 className="mb-3 truncate text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                  {material.name}
                </h1>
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
                  disabled={
                    questionLoading ||
                    languageUpdating ||
                    askSubmitting ||
                    uploadSubmitting
                  }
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
                    disabled={
                      questionLoading ||
                      languageUpdating ||
                      askSubmitting ||
                      uploadSubmitting
                    }
                    className="rounded-full bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-60"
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
                            disabled={
                              questionLoading ||
                              languageUpdating ||
                              askSubmitting ||
                              uploadSubmitting
                            }
                            onSubmittingChange={(submitting) => {
                              setAnswerSubmittingCount((count) =>
                                Math.max(0, count + (submitting ? 1 : -1)),
                              );
                            }}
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
                          disabled={
                            questionLoading ||
                            languageUpdating ||
                            askSubmitting ||
                            uploadSubmitting
                          }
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
                disabled={
                  questionLoading ||
                  languageUpdating ||
                  askSubmitting ||
                  uploadSubmitting
                }
                practising={questionLoading && mode === "weak-practice"}
              />
              <AskBox
                key={material.materialId}
                language={language}
                materialId={material.materialId}
                disabled={languageUpdating}
                onAskingChange={setAskSubmitting}
              />
            </aside>
          </div>
            )}
          </div>
        )}
        {materials.length > 0 ? (
          <dialog
            ref={uploadDialogRef}
            aria-label={copy.uploadTitle}
            onCancel={(event) => {
              event.preventDefault();
              setShowUpload(false);
            }}
            onClose={() => setShowUpload(false)}
            className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-y-auto border-0 bg-transparent p-4 text-left backdrop:bg-zinc-950/70 backdrop:backdrop-blur-sm"
          >
            <div
              className="flex min-h-full items-center justify-center"
              onClick={(event) => {
                if (event.target === event.currentTarget) {
                  setShowUpload(false);
                }
              }}
            >
              <div className="w-full max-w-2xl">
                <div className="mb-3 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowUpload(false)}
                    className="rounded-full border border-white/40 bg-zinc-900/80 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                  >
                    {copy.cancel}
                  </button>
                </div>
                <UploadForm
                  language={language}
                  onUploaded={handleUploaded}
                  onSubmittingChange={setUploadSubmitting}
                  disabled={questionLoading || deleting || languageUpdating}
                />
              </div>
            </div>
          </dialog>
        ) : null}
      </main>
    </div>
  );
}
