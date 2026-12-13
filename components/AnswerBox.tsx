"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AnswerResponse,
  Language,
  Question,
  TranscribeResponse,
} from "@/types";
import { postForm, postJson } from "./api";
import { COPY, errorMessage } from "./copy";

interface AnswerBoxProps {
  question: Question;
  language: Language;
  initialAnswer: string;
  disabled?: boolean;
  onDraftChange: (questionId: string, answer: string) => void;
  onSubmittingChange: (submitting: boolean) => void;
  onAnswered: (response: AnswerResponse) => void;
}

// TODO(user): tune the live-transcription interval. Shorter feels more live but
// costs more Whisper requests (and Groq quota); ~4s is the demo default.
const LIVE_TRANSCRIBE_INTERVAL_MS = 4000;
// Ignore tiny blobs (e.g. the first WebM header only) that Whisper rejects.
const MIN_AUDIO_BYTES = 1024;

export default function AnswerBox({
  question,
  language,
  initialAnswer,
  disabled = false,
  onDraftChange,
  onSubmittingChange,
  onAnswered,
}: AnswerBoxProps) {
  const copy = COPY[language];

  const [answerText, setAnswerText] = useState(initialAnswer);
  const [usedVoice, setUsedVoice] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [transcriptionError, setTranscriptionError] = useState<string | null>(
    null,
  );

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sequenceRef = useRef(0);
  const inFlightRef = useRef(false);
  const lastTranscriptRef = useRef("");
  const answerTextRef = useRef(initialAnswer);
  const languageRef = useRef(language);

  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  const transcribeCumulative = useCallback(
    async (isFinal: boolean) => {
      if (chunksRef.current.length === 0) return;
      const blob = new Blob(chunksRef.current, {
        type: recorderRef.current?.mimeType || "audio/webm",
      });
      if (blob.size < MIN_AUDIO_BYTES) return;
      if (!isFinal && inFlightRef.current) return;

      inFlightRef.current = true;
      const sequence = ++sequenceRef.current;
      setTranscribing(true);
      setTranscriptionError(null);

      try {
        const form = new FormData();
        const extension = blob.type.includes("mp4")
          ? "m4a"
          : blob.type.includes("ogg")
            ? "ogg"
            : blob.type.includes("wav")
              ? "wav"
              : "webm";
        form.append("audio", blob, `answer.${extension}`);
        form.append("language", languageRef.current);
        const result = await postForm<TranscribeResponse>(
          "/api/transcribe",
          form,
        );
        if (sequence !== sequenceRef.current) return;

        const transcript = result.text.trim();
        if (transcript.length === 0) {
          if (isFinal) setTranscriptionError(copy.transcriptionFailed);
          return;
        }

        // Replace the previous transcript, but never clobber edits the learner
        // typed since it arrived (FR7.3: fully editable).
        const previous = answerTextRef.current;
        const untouched =
          previous.trim().length === 0 ||
          previous.trim() === lastTranscriptRef.current.trim();
        lastTranscriptRef.current = transcript;
        if (untouched) {
          answerTextRef.current = transcript;
          setAnswerText(transcript);
          onDraftChange(question.id, transcript);
        }
        setUsedVoice(true);
      } catch {
        if (sequence === sequenceRef.current) {
          setTranscriptionError(copy.transcriptionFailed);
        }
      } finally {
        if (sequence === sequenceRef.current) {
          inFlightRef.current = false;
          setTranscribing(false);
        }
      }
    },
    [copy.transcriptionFailed, onDraftChange, question.id],
  );

  // Clean up the microphone and timers if the component unmounts mid-recording.
  useEffect(() => {
    return () => {
      if (intervalRef.current !== null) clearInterval(intervalRef.current);
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        recorder.onstop = null;
        recorder.stop();
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  async function startRecording(): Promise<void> {
    setTranscriptionError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setTranscriptionError(copy.micDenied);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      streamRef.current = stream;
      recorderRef.current = recorder;
      chunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        if (intervalRef.current !== null) {
          clearInterval(intervalRef.current);
          intervalRef.current = null;
        }
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        setIsRecording(false);
        void transcribeCumulative(true);
      };

      // 1s timeslices keep the first WebM header chunk available for every
      // cumulative blob we send while recording.
      recorder.start(1000);
      setIsRecording(true);
      intervalRef.current = setInterval(() => {
        void transcribeCumulative(false);
      }, LIVE_TRANSCRIBE_INTERVAL_MS);
    } catch {
      setTranscriptionError(copy.micDenied);
    }
  }

  function stopRecording(): void {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
  }

  async function handleSubmit(
    event: React.FormEvent<HTMLFormElement>,
  ): Promise<void> {
    event.preventDefault();
    const text = answerText.trim();
    if (text.length === 0 || submitting || isRecording || disabled) return;

    setSubmitting(true);
    onSubmittingChange(true);
    setSubmitError(null);
    try {
      const response = await postJson<AnswerResponse>("/api/answer", {
        materialId: question.materialId,
        questionId: question.id,
        answerText: text,
        answerSource: usedVoice ? "voice" : "typed",
        language,
      });
      onAnswered(response);
    } catch (error) {
      setSubmitError(errorMessage(error, copy));
    } finally {
      setSubmitting(false);
      onSubmittingChange(false);
    }
  }

  return (
    <section
      aria-labelledby={`answer-heading-${question.id}`}
      className="rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm sm:p-6 dark:border-zinc-800 dark:bg-zinc-900"
    >
      <div className="flex items-center justify-between gap-3">
        <label
          id={`answer-heading-${question.id}`}
          htmlFor={`answer-text-${question.id}`}
          className="text-sm font-semibold text-zinc-800 dark:text-zinc-200"
        >
          {copy.answerLabel}
        </label>
        <button
          type="button"
          onClick={() => {
            if (isRecording) stopRecording();
            else void startRecording();
          }}
          disabled={submitting || disabled}
          aria-pressed={isRecording}
          aria-label={isRecording ? copy.stop : copy.record}
          className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-60 ${
            isRecording
              ? "bg-rose-600 text-white hover:bg-rose-500"
              : "border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          }`}
        >
          {isRecording ? (
            <span aria-hidden className="size-2.5 rounded-sm bg-white" />
          ) : (
            <svg
              aria-hidden
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="size-4"
            >
              <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
              <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
              <path d="M12 19v3" />
            </svg>
          )}
          {isRecording ? copy.stop : copy.record}
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-3 flex flex-col gap-3">
        <textarea
          id={`answer-text-${question.id}`}
          value={answerText}
          onChange={(event) => {
            const value = event.target.value;
            answerTextRef.current = value;
            setAnswerText(value);
            onDraftChange(question.id, value);
          }}
          placeholder={copy.answerPlaceholder}
          rows={4}
          disabled={submitting || disabled}
          aria-describedby={`answer-hints-${question.id}`}
          className="w-full resize-y rounded-2xl border border-zinc-300 bg-white px-4 py-3 text-sm leading-7 text-zinc-900 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
        />

        <div id={`answer-hints-${question.id}`} className="flex flex-col gap-1.5">
          {isRecording ? (
            <p className="flex items-center gap-2 text-xs font-medium text-rose-600 dark:text-rose-400">
              <span aria-hidden className="size-2 animate-pulse rounded-full bg-rose-500" />
              {copy.recording}
            </p>
          ) : null}
          {transcribing ? (
            <p className="flex items-center gap-2 text-xs font-medium text-zinc-500 dark:text-zinc-400">
              <span
                aria-hidden
                className="size-3 animate-spin rounded-full border-2 border-zinc-300 border-t-zinc-600 dark:border-zinc-700 dark:border-t-zinc-300"
              />
              {copy.transcribing}
            </p>
          ) : null}
          {transcriptionError ? (
            <p
              role="alert"
              className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
            >
              {transcriptionError}
            </p>
          ) : null}
          <p className="max-w-prose text-xs leading-5 text-zinc-500 dark:text-zinc-400">
            {copy.voiceHint}
          </p>
        </div>

        {submitError ? (
          <p
            role="alert"
            className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
          >
            {submitError}
          </p>
        ) : null}

        <div className="flex items-center justify-end">
          <button
            type="submit"
            disabled={
              submitting ||
              disabled ||
              isRecording ||
              answerText.trim().length === 0
            }
            className="inline-flex items-center gap-2 rounded-full bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? (
              <>
                <span
                  aria-hidden
                  className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                />
                {copy.marking}
              </>
            ) : (
              copy.submitAnswer
            )}
          </button>
        </div>
      </form>
    </section>
  );
}
