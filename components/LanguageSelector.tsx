"use client";

import { useId } from "react";
import type { Language } from "@/types";
import { isLanguage, LANGUAGE_OPTIONS } from "@/lib/languages";

interface LanguageSelectorProps {
  language: Language;
  onChange: (language: Language) => void;
  disabled?: boolean;
  label: string;
}

/** Native language dropdown used in the header. */
export default function LanguageSelector({
  language,
  onChange,
  disabled = false,
  label,
}: LanguageSelectorProps) {
  const selectId = useId();

  return (
    <div className="relative">
      <label htmlFor={selectId} className="sr-only">
        {label}
      </label>
      <select
        id={selectId}
        aria-label={label}
        value={language}
        onChange={(event) => {
          const value = event.currentTarget.value;
          if (isLanguage(value)) onChange(value);
        }}
        disabled={disabled}
        className="appearance-none rounded-full border border-zinc-300 bg-white py-1.5 pl-3 pr-8 text-xs font-medium text-zinc-700 transition-colors hover:border-indigo-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-indigo-800"
      >
        {LANGUAGE_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        fill="none"
        className="pointer-events-none absolute right-3 top-1/2 size-3 -translate-y-1/2 text-zinc-500 dark:text-zinc-400"
      >
        <path
          d="m5 7.5 5 5 5-5"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
