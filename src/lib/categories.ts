export const CATEGORIES = [
  { slug: "technology", label: "Technology" },
  { slug: "music", label: "Music" },
  { slug: "gaming", label: "Gaming" },
  { slug: "education", label: "Education" },
  { slug: "entertainment", label: "Entertainment" },
  { slug: "news", label: "News" },
  { slug: "sports", label: "Sports" },
  { slug: "comedy", label: "Comedy" },
  { slug: "science", label: "Science" },
  { slug: "howto", label: "How-to & Style" },
  { slug: "travel", label: "Travel" },
  { slug: "film", label: "Film & Animation" },
] as const;

export type CategorySlug = (typeof CATEGORIES)[number]["slug"];

export const CATEGORY_SLUGS = CATEGORIES.map((category) => category.slug);

const LABELS = new Map(
  CATEGORIES.map((category) => [category.slug, category.label]),
);

export function categoryLabel(slug: string | null | undefined) {
  if (!slug) return "General";
  return LABELS.get(slug as CategorySlug) ?? slug;
}

export function isCategorySlug(value: string): value is CategorySlug {
  return CATEGORY_SLUGS.includes(value as CategorySlug);
}

const MAX_TAGS = 12;
const MAX_TAG_LENGTH = 32;

export function normalizeTag(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_TAG_LENGTH);
}

export function normalizeTags(values: string[]) {
  const seen = new Set<string>();
  for (const value of values) {
    const tag = normalizeTag(value);
    if (tag) seen.add(tag);
    if (seen.size >= MAX_TAGS) break;
  }
  return [...seen];
}