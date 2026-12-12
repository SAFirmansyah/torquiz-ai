"use client";

import { useId, useState } from "react";
import type { Language, MaterialResponse } from "@/types";
import { postForm } from "./api";
import { COPY, errorMessage } from "./copy";
import LanguageSelector from "./LanguageSelector";

interface UploadFormProps {
  language: Language;
  onLanguageChange: (language: Language) => void;
  onUploaded: (result: MaterialResponse) => void;
  disabled?: boolean;
}

type UploadMode = "file" | "text";

// TODO(user): keep in sync with Vercel's serverless request-body limit.
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

// Hint list only; the server decides what it can actually read.
const ACCEPTED_FILE_TYPES =
  ".pdf,.doc,.docx,.txt,.md,.markdown,.csv,.tsv,.json,.xml,.html,.htm,.rtf,.log,.yaml,.yml,.tex,.srt,.vtt,application/pdf,text/*,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export default function UploadForm({
  language,
  onLanguageChange,
  onUploaded,
  disabled = false,
}: UploadFormProps) {
  const copy = COPY[language];
  const fileInputId = useId();

  const [mode, setMode] = useState<UploadMode>("file");
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [dragging, setDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function acceptFile(candidate: File | undefined): void {
    if (!candidate) return;
    if (candidate.size > MAX_UPLOAD_BYTES) {
      setError(copy.fileTooLarge);
      return;
    }
    setError(null);
    setFile(candidate);
  }

  function handleDrop(event: React.DragEvent<HTMLDivElement>): void {
    event.preventDefault();
    setDragging(false);
    acceptFile(event.dataTransfer.files[0]);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (submitting) return;

    const form = new FormData();
    if (mode === "file") {
      if (!file) {
        setError(copy.materialRequired);
        return;
      }
      form.append("file", file);
    } else {
      if (text.trim().length === 0) {
        setError(copy.materialRequired);
        return;
      }
      form.append("text", text.trim());
    }
    form.append("language", language);

    setSubmitting(true);
    setError(null);
    try {
      const result = await postForm<MaterialResponse>("/api/material", form);
      onUploaded(result);
    } catch (submitError) {
      setError(errorMessage(submitError, copy));
    } finally {
      setSubmitting(false);
    }
  }

  const busy = submitting || disabled;

  return (
    <section className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            {copy.uploadTitle}
          </h1>
          <p className="mt-2 max-w-md text-sm leading-6 text-zinc-600 dark:text-zinc-400">
            {copy.uploadHint}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <span className="text-[11px] font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
            {copy.languageLabel}
          </span>
          <LanguageSelector
            language={language}
            onChange={onLanguageChange}
            disabled={busy}
            label={copy.languageLabel}
          />
        </div>
      </div>

      <div
        role="tablist"
        aria-label={copy.uploadTitle}
        className="mt-6 inline-flex rounded-xl bg-zinc-100 p-1 text-sm font-medium dark:bg-zinc-800"
      >
        {(
          [
            { value: "file", label: copy.tabFile },
            { value: "text", label: copy.tabText },
          ] as const
        ).map((tab) => (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={mode === tab.value}
            onClick={() => {
              setMode(tab.value);
              setError(null);
            }}
            disabled={busy}
            className={`rounded-lg px-4 py-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-60 ${
              mode === tab.value
                ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-950 dark:text-zinc-50"
                : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-4" noValidate>
        {mode === "file" ? (
          <div
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={`rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
              dragging
                ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40"
                : "border-zinc-300 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-950/40"
            }`}
          >
            <input
              id={fileInputId}
              type="file"
              accept={ACCEPTED_FILE_TYPES}
              className="sr-only"
              disabled={busy}
              onChange={(event) => {
                acceptFile(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
            <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
              {copy.dropTitle}
            </p>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              {copy.dropHint}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
              <label
                htmlFor={fileInputId}
                className={`inline-flex cursor-pointer items-center rounded-full bg-zinc-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-zinc-700 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-indigo-500 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-200 ${
                  busy ? "pointer-events-none opacity-60" : ""
                }`}
              >
                {copy.chooseFile}
              </label>
              <a
                href="/sample-material.pdf"
                target="_blank"
                rel="noreferrer"
                className="text-xs font-medium text-indigo-600 underline-offset-4 hover:underline dark:text-indigo-400"
              >
                {copy.trySample}
              </a>
            </div>
            {file ? (
              <div className="mt-5 inline-flex max-w-full items-center gap-2 rounded-full border border-zinc-200 bg-white px-3 py-1.5 text-xs text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
                <span className="truncate">{file.name}</span>
                <button
                  type="button"
                  onClick={() => setFile(null)}
                  disabled={busy}
                  className="font-medium text-zinc-500 hover:text-zinc-900 disabled:opacity-60 dark:hover:text-zinc-100"
                >
                  {copy.removeFile}
                </button>
              </div>
            ) : null}
          </div>
        ) : (
          <div>
            <label
              htmlFor="material-text"
              className="text-sm font-medium text-zinc-800 dark:text-zinc-200"
            >
              {copy.pasteLabel}
            </label>
            <textarea
              id="material-text"
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder={copy.pastePlaceholder}
              disabled={busy}
              rows={9}
              className="mt-2 w-full resize-y rounded-2xl border border-zinc-300 bg-white px-4 py-3 text-sm leading-6 text-zinc-900 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </div>
        )}

        {error ? (
          <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
            {error}
          </p>
        ) : null}

        <div className="flex items-center justify-end">
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-full bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? (
              <>
                <span
                  aria-hidden
                  className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                />
                {copy.uploading}
              </>
            ) : (
              copy.submitMaterial
            )}
          </button>
        </div>
      </form>
    </section>
  );
}
