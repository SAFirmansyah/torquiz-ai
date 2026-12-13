"use client";

import { useId, useState } from "react";
import type { Language, MaterialResponse } from "@/types";
import { postForm, postJson } from "./api";
import { COPY, errorMessage } from "./copy";
import {
  MAX_SOURCE_PHOTO_BYTES,
  MAX_SOURCE_PHOTO_UPLOAD_BYTES,
  PhotoPreparationError,
  preparePhotosForUpload,
} from "./photoCompression";

interface UploadFormProps {
  language: Language;
  onUploaded: (result: MaterialResponse) => void;
  onSubmittingChange: (submitting: boolean) => void;
  disabled?: boolean;
}

type UploadMode = "file" | "text" | "url";

// TODO(user): keep in sync with Vercel's serverless request-body limit.
const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024;
const MAX_FILE_COUNT = 10;

// Hint list only; the server decides what it can actually read.
const ACCEPTED_FILE_TYPES =
  ".pdf,.doc,.docx,.txt,.md,.markdown,.csv,.tsv,.json,.xml,.html,.htm,.rtf,.log,.yaml,.yml,.tex,.srt,.vtt,.jpg,.jpeg,.png,application/pdf,text/*,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/jpeg,image/png";

function isImageFile(file: File): boolean {
  return (
    file.type === "image/jpeg" ||
    file.type === "image/png" ||
    /\.(?:jpe?g|png)$/i.test(file.name)
  );
}

export default function UploadForm({
  language,
  onUploaded,
  onSubmittingChange,
  disabled = false,
}: UploadFormProps) {
  const copy = COPY[language];
  const fileInputId = useId();

  const [mode, setMode] = useState<UploadMode>("file");
  const [files, setFiles] = useState<File[]>([]);
  const [materialName, setMaterialName] = useState("");
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [dragging, setDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [preparingPhotos, setPreparingPhotos] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function acceptFiles(candidates: File[]): void {
    if (candidates.length === 0) return;
    const nextFiles = [...files];
    for (const candidate of candidates) {
      const alreadyAdded = nextFiles.some(
        (file) =>
          file.name === candidate.name &&
          file.size === candidate.size &&
          file.lastModified === candidate.lastModified,
      );
      if (!alreadyAdded) nextFiles.push(candidate);
    }

    if (nextFiles.length > MAX_FILE_COUNT) {
      setError(copy.tooManyFiles);
      return;
    }
    if (nextFiles.length > 1 && nextFiles.some((file) => !isImageFile(file))) {
      setError(copy.multipleImagesOnly);
      return;
    }
    const isPhotoUpload = nextFiles.every(isImageFile);
    if (isPhotoUpload) {
      if (
        nextFiles.some((file) => file.size > MAX_SOURCE_PHOTO_BYTES) ||
        nextFiles.reduce((total, file) => total + file.size, 0) >
          MAX_SOURCE_PHOTO_UPLOAD_BYTES
      ) {
        setError(copy.photoSizeLimit);
        return;
      }
    } else if (nextFiles[0].size > MAX_DOCUMENT_BYTES) {
      setError(copy.fileTooLarge);
      return;
    }
    setError(null);
    setFiles(nextFiles);
  }

  function handleDrop(event: React.DragEvent<HTMLDivElement>): void {
    event.preventDefault();
    setDragging(false);
    acceptFiles(Array.from(event.dataTransfer.files));
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (submitting || disabled) return;

    if (mode === "url") {
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(url.trim());
      } catch {
        setError(copy.invalidUrl);
        return;
      }
      if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
        setError(copy.invalidUrl);
        return;
      }
    }

    if (mode === "file") {
      if (files.length === 0) {
        setError(copy.materialRequired);
        return;
      }
    } else if (mode === "text") {
      if (text.trim().length === 0) {
        setError(copy.materialRequired);
        return;
      }
    }

    setSubmitting(true);
    onSubmittingChange(true);
    setError(null);
    try {
      let result: MaterialResponse;
      if (mode === "url") {
        result = await postJson<MaterialResponse>("/api/material/url", {
          url: url.trim(),
          language,
          name: materialName.trim(),
        });
      } else if (mode === "text") {
        const form = new FormData();
        form.append("text", text.trim());
        form.append("language", language);
        form.append("name", materialName.trim());
        result = await postForm<MaterialResponse>("/api/material", form);
      } else {
        const form = new FormData();
        let uploadFiles = files;
        if (files.every(isImageFile)) {
          setPreparingPhotos(true);
          uploadFiles = await preparePhotosForUpload(files);
          setPreparingPhotos(false);
        }
        for (const file of uploadFiles) form.append("file", file);
        form.append("language", language);
        form.append("name", materialName.trim());
        result = await postForm<MaterialResponse>("/api/material", form);
      }
      onUploaded(result);
    } catch (submitError) {
      setError(
        submitError instanceof PhotoPreparationError
          ? copy.photoCompressionFailed
          : errorMessage(submitError, copy),
      );
    } finally {
      setPreparingPhotos(false);
      setSubmitting(false);
      onSubmittingChange(false);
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
            { value: "url", label: copy.tabUrl },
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
        <div>
          <label
            htmlFor="material-name"
            className="text-sm font-medium text-zinc-800 dark:text-zinc-200"
          >
            {copy.materialNameLabel}
          </label>
          <input
            id="material-name"
            type="text"
            value={materialName}
            onChange={(event) => setMaterialName(event.target.value)}
            placeholder={copy.materialNamePlaceholder}
            maxLength={160}
            disabled={busy}
            className="mt-2 w-full rounded-2xl border border-zinc-300 bg-white px-4 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
          />
        </div>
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
              multiple
              className="sr-only"
              disabled={busy}
              onChange={(event) => {
                acceptFiles(Array.from(event.target.files ?? []));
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
            {files.length > 0 ? (
              <ul className="mt-5 flex flex-wrap justify-center gap-2">
                {files.map((file, index) => (
                  <li
                    key={`${file.name}-${file.lastModified}-${index}`}
                    className="inline-flex max-w-full items-center gap-2 rounded-full border border-zinc-200 bg-white px-3 py-1.5 text-xs text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                  >
                    <span className="max-w-56 truncate">{file.name}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setFiles((previous) =>
                          previous.filter((_, fileIndex) => fileIndex !== index),
                        )
                      }
                      disabled={busy}
                      className="font-medium text-zinc-500 hover:text-zinc-900 disabled:opacity-60 dark:hover:text-zinc-100"
                    >
                      {copy.removeFile}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : mode === "text" ? (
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
        ) : (
          <div>
            <label
              htmlFor="material-url"
              className="text-sm font-medium text-zinc-800 dark:text-zinc-200"
            >
              {copy.urlLabel}
            </label>
            <input
              id="material-url"
              type="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder={copy.urlPlaceholder}
              disabled={busy}
              className="mt-2 w-full rounded-2xl border border-zinc-300 bg-white px-4 py-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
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
                {preparingPhotos ? copy.preparingPhotos : copy.uploading}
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
