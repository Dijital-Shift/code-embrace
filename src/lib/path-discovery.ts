import { PATH_TEMPLATES, type PathTemplate } from "./path-templates";

const aliases: Record<string, string> = {
  "no-drunkenness": "alcohol drinking beer wine drunk sober",
  "no-cannabis": "weed marijuana pot smoking",
  "no-smoking": "smoking tobacco nicotine cigarettes vaping",
  "no-lustful-looking": "porn pornography lust looking sexual",
  "no-fornication": "sex sexual intimacy",
  "no-corrupt-speech": "cursing swearing profanity language",
  "rule-your-spirit": "anger angry temper rage",
  "pray-three-times-daily": "prayer praying",
  "exercise-daily": "workout exercise fitness training",
};

export function searchPaths(query: string): PathTemplate[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return PATH_TEMPLATES.filter((t) => {
    const text = `${t.title} ${t.description} ${t.category} ${aliases[t.id] ?? ""}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

export const FIRST_PATH_IDS = ["no-lustful-looking", "no-drunkenness", "no-cannabis", "no-smoking", "no-corrupt-speech", "no-fornication", "meditate-scripture", "pray-three-times-daily", "exercise-daily"];

/** Offer intake only to newly registered members without a personal Path. */
export function needsFirstPath(createdAt: string, titles: string[], now: number): boolean {
  const age = now - Date.parse(createdAt);
  return Number.isFinite(age) && age >= 0 && age < 86_400_000 && titles.every((title) => title === "Send Scripture");
}