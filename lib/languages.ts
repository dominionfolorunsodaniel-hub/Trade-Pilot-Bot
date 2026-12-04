export const LANGUAGES = ["English", "Nigerian Pidgin", "Yoruba", "Hausa", "Igbo"] as const;
export type Language = (typeof LANGUAGES)[number];
export const asLanguage = (v: unknown): Language => LANGUAGES.find((l) => l === v) ?? "English";
