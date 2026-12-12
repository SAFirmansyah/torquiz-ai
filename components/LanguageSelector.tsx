"use client";

import type { Language } from "@/types";

interface LanguageSelectorProps {
  language: Language;
  onChange: (language: Language) => void;
  disabled?: boolean;
  label: string;
}

const OPTIONS: { value: Language; label: string }[] = [
  { value: "en", label: "English" },
  { value: "id", label: "Indonesia" },
];

/** Segmented English / Indonesian control. Used on upload and in the header. */
export default function LanguageSelector({
  language,
  onChange,
  disabled = false,
  label,
}: LanguageSelectorProps) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex items-center rounded-full border border-zinc-200 bg-zinc-100 p-1 text-xs font-medium dark:border-zinc-700 dark:bg-zinc-800"
    >
      {OPTIONS.map((option) => {
        const selected = option.value === language;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            disabled={disabled}
            aria-pressed={selected}
            className={`rounded-full px-3 py-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-60 ${
              selected
                ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-950 dark:text-zinc-50"
                : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
