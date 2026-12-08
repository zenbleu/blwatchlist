import type { GenreTag } from '@/types';

export const DEFAULT_GENRE_NAMES: readonly string[] = [
  'Drama',
  'Slice of Life',
  'Family',
  'Coming of Age',
  'Historical',
  'Medical',
  'Political',
  'Comedy',
  'School',
  'Workplace',
  'Entertainment Industry',
  'Music',
  'Dance',
  'Sports',
  'Action',
  'Crime',
  'Mystery',
  'Psychological',
  'Horror',
  'Fantasy',
  'Supernatural',
  'Sci-Fi',
];

/**
 * Legacy genre IDs that were absorbed or merged into the uncategorized 22-genre set.
 * Remapping preserves existing user assignments across IndexedDB loads and JSON imports.
 */
export const MERGED_GENRE_ID_MAP: Readonly<Record<string, string>> = {
  'genre-university': 'genre-school',
  'genre-academic': 'genre-school',
  'genre-youth': 'genre-school',
  'genre-martial-arts': 'genre-action',
  'genre-detective': 'genre-crime',
  'genre-legal': 'genre-crime',
  'genre-suspense': 'genre-mystery',
  'genre-survival': 'genre-horror',
  'genre-magic': 'genre-fantasy',
  'genre-paranormal': 'genre-supernatural',
  'genre-science-fiction': 'genre-sci-fi',
  'genre-post-apocalyptic': 'genre-sci-fi',
};

const CURATED_GENRE_PALETTE = [
  '#F43F5E', // Drama — rose
  '#10B981', // Slice of Life — emerald
  '#F59E0B', // Family — amber
  '#FB7185', // Coming of Age — coral pink
  '#D97706', // Historical — ochre gold
  '#06B6D4', // Medical — cyan
  '#64748B', // Political — slate blue
  '#FACC15', // Comedy — warm yellow
  '#3B82F6', // School — sky blue
  '#6366F1', // Workplace — indigo
  '#EC4899', // Entertainment Industry — magenta
  '#A855F7', // Music — violet
  '#E879F9', // Dance — orchid
  '#22C55E', // Sports — vibrant green
  '#EF4444', // Action — crimson
  '#EA580C', // Crime — burnt orange
  '#8B5CF6', // Mystery — deep purple
  '#14B8A6', // Psychological — teal
  '#DC2626', // Horror — blood red
  '#C084FC', // Fantasy — lavender
  '#38BDF8', // Supernatural — ethereal blue
  '#2DD4BF', // Sci-Fi — aqua mint
] as const;

function slugify(value: string): string {
  return value
    .normalize('NFKD')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '');
}

export function previewGenreColor(name: string): string {
  const colorHash = [...name.trim()].reduce(
    (hash, character) => (hash * 31 + character.charCodeAt(0)) % 360,
    17,
  );
  return `hsl(${colorHash} 74% 68%)`;
}

export const DEFAULT_GENRE_TAGS: GenreTag[] = DEFAULT_GENRE_NAMES.map((name, index) => ({
  id: `genre-${slugify(name)}`,
  name,
  color: CURATED_GENRE_PALETTE[index % CURATED_GENRE_PALETTE.length],
}));

export function normalizeGenreName(name: string): string {
  return name.trim().toLocaleLowerCase();
}

/**
 * Maps legacy/absorbed genre IDs on an entry to their merged canonical IDs
 * and removes duplicates while keeping original order.
 */
export function migrateEntryGenreIds(
  genreIds: readonly string[] | undefined,
): string[] | undefined {
  if (!Array.isArray(genreIds)) return undefined;
  const seen = new Set<string>();
  const migrated: string[] = [];

  for (const rawId of genreIds) {
    if (typeof rawId !== 'string') continue;
    const trimmed = rawId.trim();
    if (!trimmed) continue;
    const canonical = MERGED_GENRE_ID_MAP[trimmed] ?? trimmed;
    if (!seen.has(canonical)) {
      seen.add(canonical);
      migrated.push(canonical);
    }
  }

  return migrated;
}

export function createCustomGenreTag(
  name: string,
  existingTags: readonly GenreTag[],
): GenreTag {
  const trimmed = name.trim();
  const baseId = `custom-${slugify(trimmed) || 'genre'}`;
  let id = baseId;
  let suffix = 2;
  while (existingTags.some((tag) => tag.id === id)) {
    id = `${baseId}-${suffix}`;
    suffix += 1;
  }

  return {
    id,
    name: trimmed,
    color: previewGenreColor(trimmed),
    custom: true,
  };
}
