import type { Language } from "@/types";

export interface LanguageOption {
  value: Language;
  label: string;
  promptName: string;
  transcriptionCode: string;
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  {
    value: "en",
    label: "English",
    promptName: "English",
    transcriptionCode: "en",
  },
  {
    value: "id",
    label: "Bahasa Indonesia",
    promptName: "Indonesian",
    transcriptionCode: "id",
  },
  {
    value: "ms",
    label: "Bahasa Melayu",
    promptName: "Malay",
    transcriptionCode: "ms",
  },
  {
    value: "hi",
    label: "हिन्दी",
    promptName: "Hindi",
    transcriptionCode: "hi",
  },
  {
    value: "zh-CN",
    label: "简体中文",
    promptName: "Simplified Chinese",
    transcriptionCode: "zh",
  },
  {
    value: "th",
    label: "ไทย",
    promptName: "Thai",
    transcriptionCode: "th",
  },
  {
    value: "vi",
    label: "Tiếng Việt",
    promptName: "Vietnamese",
    transcriptionCode: "vi",
  },
  {
    value: "tl",
    label: "Tagalog",
    promptName: "Tagalog",
    transcriptionCode: "tl",
  },
];

function getLanguageOption(language: Language): LanguageOption {
  const option = LANGUAGE_OPTIONS.find((item) => item.value === language);
  if (!option) {
    throw new Error(`Missing language configuration for "${language}".`);
  }
  return option;
}

export function isLanguage(value: unknown): value is Language {
  return (
    typeof value === "string" &&
    LANGUAGE_OPTIONS.some((option) => option.value === value)
  );
}

export function languageName(language: Language): string {
  return getLanguageOption(language).promptName;
}

export function transcriptionLanguageCode(language: Language): string {
  return getLanguageOption(language).transcriptionCode;
}
