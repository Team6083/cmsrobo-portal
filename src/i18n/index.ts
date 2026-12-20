import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import en from "./locales/en.json";
import zhTW from "./locales/zh-TW.json";

export const LANGUAGES = ["en", "zh-TW"] as const;
export type Language = (typeof LANGUAGES)[number];

const STORAGE_KEY = "language";

function isLanguage(value: unknown): value is Language {
  return LANGUAGES.includes(value as Language);
}

/** The language picked in the account menu, else the browser's first supported one, else English. */
export function detectLanguage(): Language {
  if (typeof navigator === "undefined") return "en";
  const saved = localStorage.getItem(STORAGE_KEY);
  if (isLanguage(saved)) return saved;
  for (const tag of navigator.languages ?? [navigator.language]) {
    const lower = tag.toLowerCase();
    if (lower.startsWith("en")) return "en";
    if (lower.startsWith("zh")) return "zh-TW";
  }
  return "en";
}

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, "zh-TW": { translation: zhTW } },
  // index.html is rendered at build time in English; the browser's language
  // is applied after hydration (see root.tsx).
  lng: "en",
  fallbackLng: "en",
  supportedLngs: LANGUAGES,
  interpolation: { escapeValue: false },
});

/** Switches the language and remembers it on this browser. */
export function setLanguage(language: string) {
  if (!isLanguage(language)) return;
  localStorage.setItem(STORAGE_KEY, language);
  void i18n.changeLanguage(language);
}

export const LANGUAGE_OPTIONS = [
  { value: "en", label: "English" },
  { value: "zh-TW", label: "繁體中文" },
];

export default i18n;
