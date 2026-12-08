import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  GitBranch,
  Layers,
  Plus,
  Search,
  Settings2,
  Star,
  Tags,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { formatEntryTitle } from '@/lib/entry';
import type { Entry, GenreTag, Status } from '@/types';
import {
  createCustomGenreTag,
  normalizeGenreName,
  previewGenreColor,
} from '@/lib/genres';
import { formatRating, getEpisodeAverage } from '@/lib/rating';
import Poster from '@/components/Poster';
import AnthologyBadges from '@/components/AnthologyBadges';
import GenreChip from '@/components/GenreChip';
import EntryModal from '@/components/EntryModal';
import FranchiseTimeline from '@/components/FranchiseTimeline';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

const HISTORY_COPY =
  "Originating from the 1970s Japanese Shōnen-ai and Yaoi manga subcultures, Boys' Love (BL) has evolved into a massive, multi-billion dollar global phenomenon. Far more than a typical romance category, the genre is celebrated for its highly structured character dynamics, rich emotional frameworks, and creative narrative tropes that explore identity, connection, and the many facets of love.";

type AvailabilityFilter = 'all' | 'tagged' | 'untapped';
type GenreSortMode = 'popular' | 'rating' | 'az';
type DetailStatusFilter = 'ALL' | Status;
type DetailSortMode = 'recent' | 'rating' | 'title' | 'year';

function formatStatusLabel(status: Status): string {
  if (status === 'COMPLETE') return 'Completed';
  if (status === 'ONGOING') return 'Ongoing';
  if (status === 'DROPPED') return 'Dropped';
  return 'Planned';
}

function PosterStack({
  entries,
  accentColor,
}: {
  entries: Entry[];
  accentColor: string;
}) {
  const posters = entries.slice(0, 3);

  if (posters.length === 0) {
    return (
      <div
        className="relative flex h-[76px] w-[104px] shrink-0 items-center justify-center rounded-xl border border-dashed border-white/[0.1] bg-white/[0.02]"
        aria-hidden="true"
      >
        <div
          className="h-9 w-7 rounded border border-white/10"
          style={{ background: `linear-gradient(145deg, color-mix(in srgb, ${accentColor} 18%, #161616), #0d0d0d)` }}
        />
      </div>
    );
  }

  return (
    <div className="relative h-[76px] w-[104px] shrink-0" aria-hidden="true">
      {posters.map((entry, index) => (
        <div
          key={entry.id}
          className="absolute top-1 transition-transform duration-200 group-hover:translate-x-0.5"
          style={{
            left: `${index * 16}px`,
            zIndex: index + 1,
            transform: `rotate(${(index - 1) * 5}deg)`,
          }}
        >
          <Poster
            src={entry.poster}
            title={entry.title}
            size="sm"
            className="border border-black/70 shadow-lg"
          />
        </div>
      ))}
    </div>
  );
}

interface GenreCardStats {
  tag: GenreTag;
  entries: Entry[];
  completedCount: number;
  avgRating: number | null;
}

function GenrePosterCard({
  stats,
  maxCount,
  isComboMode,
  isComboSelected,
  onClick,
}: {
  stats: GenreCardStats;
  maxCount: number;
  isComboMode: boolean;
  isComboSelected: boolean;
  onClick: () => void;
}) {
  const { tag, entries, completedCount, avgRating } = stats;
  const fillPercent = maxCount > 0 && entries.length > 0
    ? Math.max(8, Math.round((entries.length / maxCount) * 100))
    : 0;

  return (
    <button
      type="button"
      onClick={onClick}
      className={`group relative flex min-h-[144px] w-full flex-col justify-between overflow-hidden rounded-2xl border p-4 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E50914] ${
        isComboSelected
          ? 'border-white/40 bg-[#1a1a1a]'
          : 'border-white/[0.08] bg-[#121212] hover:-translate-y-0.5 hover:border-white/20 hover:bg-[#161616]'
      }`}
      aria-label={`${isComboMode ? 'Toggle' : 'Open'} ${tag.name} genre, ${entries.length} ${entries.length === 1 ? 'title' : 'titles'}`}
      aria-pressed={isComboMode ? isComboSelected : undefined}
    >
      {/* Subtle genre tint wash */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 transition-opacity duration-200 ${
          isComboSelected ? 'opacity-100' : 'opacity-55 group-hover:opacity-100'
        }`}
        style={{
          background: `radial-gradient(circle at top right, color-mix(in srgb, ${tag.color} 15%, transparent), transparent 65%)`,
        }}
      />

      <div className="relative z-10 flex w-full items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2.5">
            <span
              className="h-3 w-3 shrink-0 rounded-[4px]"
              style={{ backgroundColor: tag.color }}
              aria-hidden="true"
            />
            <h3 className="truncate text-base font-bold tracking-tight text-white">
              {tag.name}
            </h3>
            {tag.custom && (
              <span className="shrink-0 text-[11px] font-medium text-[#888]">
                Custom
              </span>
            )}
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#999] tabular-nums">
            <span className="font-medium text-white/90">
              {entries.length} {entries.length === 1 ? 'title' : 'titles'}
            </span>
            {entries.length > 0 && (
              <>
                <span aria-hidden="true" className="text-[#555]">·</span>
                <span>{completedCount} completed</span>
              </>
            )}
            {avgRating !== null && (
              <>
                <span aria-hidden="true" className="text-[#555]">·</span>
                <span className="inline-flex items-center gap-1 text-amber-300/90">
                  <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                  {formatRating(avgRating)} avg
                </span>
              </>
            )}
            {entries.length === 0 && (
              <>
                <span aria-hidden="true" className="text-[#555]">·</span>
                <span className="text-[#777]">Not tagged yet</span>
              </>
            )}
          </div>

          <span className="mt-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-white/60 transition-colors group-hover:text-white">
            {isComboMode ? (
              <>
                {isComboSelected ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-white" />
                    Selected in mix
                  </>
                ) : (
                  <>
                    <Plus className="h-3.5 w-3.5" />
                    Add to mix
                  </>
                )}
              </>
            ) : (
              <>
                {entries.length > 0 ? 'Browse titles' : 'Tag titles'}
                <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
              </>
            )}
          </span>
        </div>

        <PosterStack entries={entries} accentColor={tag.color} />
      </div>

      {/* Bottom collection-share hairline bar */}
      <div
        aria-hidden="true"
        className="relative z-10 mt-3 h-[2px] w-full overflow-hidden rounded-full bg-white/[0.06]"
      >
        {fillPercent > 0 && (
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${fillPercent}%`,
              backgroundColor: tag.color,
            }}
          />
        )}
      </div>
    </button>
  );
}

export default function GenresTab() {
  const { state, dispatch } = useApp();
  const [selectedGenreId, setSelectedGenreId] = useState<string | null>(null);
  const [selectedEntry, setSelectedEntry] = useState<Entry | null>(null);
  const [viewMode, setViewMode] = useState<'genres' | 'timeline'>('genres');

  // Interactive explorer controls
  const [genreQuery, setGenreQuery] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState<AvailabilityFilter>('all');
  const [sortMode, setSortMode] = useState<GenreSortMode>('popular');

  // Multi-genre combo filter
  const [comboMode, setComboMode] = useState(false);
  const [comboGenreIds, setComboGenreIds] = useState<string[]>([]);

  // Detail view controls
  const [detailQuery, setDetailQuery] = useState('');
  const [detailStatus, setDetailStatus] = useState<DetailStatusFilter>('ALL');
  const [detailSort, setDetailSort] = useState<DetailSortMode>('recent');

  // Dialog states
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [genreName, setGenreName] = useState('');
  const [genreError, setGenreError] = useState('');
  const [manageDialogOpen, setManageDialogOpen] = useState(false);
  const [deleteGenreConfirm, setDeleteGenreConfirm] = useState<GenreTag | null>(null);

  // Quick-tag entries dialog (inside detail view)
  const [tagEntriesOpen, setTagEntriesOpen] = useState(false);
  const [tagEntriesQuery, setTagEntriesQuery] = useState('');
  const [tagEntriesFilter, setTagEntriesFilter] = useState<'all' | 'tagged' | 'untagged'>('all');

  const ratingByEntryId = useMemo(() => {
    const map = new Map<string, number>();
    for (const fav of state.favorites) {
      if (fav.overallRating > 0) map.set(fav.entryId, fav.overallRating);
    }
    for (const r of state.ratings) {
      if (r.overallRating > 0) map.set(r.entryId, r.overallRating);
    }
    for (const entry of state.entries) {
      if (!map.has(entry.id)) {
        const epAvg = getEpisodeAverage(entry.episodeRatings);
        if (epAvg && epAvg > 0) map.set(entry.id, epAvg);
      }
    }
    return map;
  }, [state.favorites, state.ratings, state.entries]);

  const entriesByGenreId = useMemo(() => {
    const map = new Map<string, Entry[]>();
    for (const tag of state.genreTags) {
      map.set(tag.id, []);
    }
    for (const entry of state.entries) {
      for (const genreId of entry.genres ?? []) {
        const list = map.get(genreId);
        if (list) list.push(entry);
      }
    }
    return map;
  }, [state.entries, state.genreTags]);

  const genreStatsList = useMemo<GenreCardStats[]>(() => {
    return state.genreTags.map((tag) => {
      const entries = entriesByGenreId.get(tag.id) ?? [];
      let completedCount = 0;
      let ratingSum = 0;
      let ratedCount = 0;
      for (const entry of entries) {
        if (entry.status === 'COMPLETE') completedCount += 1;
        const score = ratingByEntryId.get(entry.id);
        if (score != null && score > 0) {
          ratingSum += score;
          ratedCount += 1;
        }
      }
      return {
        tag,
        entries,
        completedCount,
        avgRating: ratedCount > 0 ? ratingSum / ratedCount : null,
      };
    });
  }, [state.genreTags, entriesByGenreId, ratingByEntryId]);

  const maxGenreCount = useMemo(
    () => genreStatsList.reduce((max, item) => Math.max(max, item.entries.length), 0),
    [genreStatsList],
  );

  const taggedTitlesCount = useMemo(
    () => state.entries.filter((entry) => (entry.genres?.length ?? 0) > 0).length,
    [state.entries],
  );

  const customTags = useMemo(
    () => state.genreTags.filter((tag) => tag.custom),
    [state.genreTags],
  );

  const activeGenreCount = useMemo(
    () => genreStatsList.filter((g) => g.entries.length > 0).length,
    [genreStatsList],
  );

  const untappedGenreCount = state.genreTags.length - activeGenreCount;

  const filteredAndSortedGenres = useMemo(() => {
    const normalizedSearch = normalizeGenreName(genreQuery);
    const filtered = genreStatsList.filter(({ tag, entries }) => {
      if (availabilityFilter === 'tagged' && entries.length === 0) return false;
      if (availabilityFilter === 'untapped' && entries.length > 0) return false;
      if (normalizedSearch && !normalizeGenreName(tag.name).includes(normalizedSearch)) {
        return false;
      }
      return true;
    });

    return filtered.sort((a, b) => {
      if (sortMode === 'az') {
        return a.tag.name.localeCompare(b.tag.name);
      }
      if (sortMode === 'rating') {
        const rA = a.avgRating ?? -1;
        const rB = b.avgRating ?? -1;
        if (rB !== rA) return rB - rA;
        if (b.entries.length !== a.entries.length) return b.entries.length - a.entries.length;
        return a.tag.name.localeCompare(b.tag.name);
      }
      // 'popular'
      if (b.entries.length !== a.entries.length) {
        return b.entries.length - a.entries.length;
      }
      return a.tag.name.localeCompare(b.tag.name);
    });
  }, [genreStatsList, availabilityFilter, genreQuery, sortMode]);

  const comboSelectedTags = useMemo(
    () => state.genreTags.filter((tag) => comboGenreIds.includes(tag.id)),
    [state.genreTags, comboGenreIds],
  );

  const comboMatchedEntries = useMemo(() => {
    if (comboGenreIds.length === 0) return [];
    return state.entries
      .filter((entry) => comboGenreIds.every((id) => entry.genres?.includes(id)))
      .sort((a, b) => (ratingByEntryId.get(b.id) ?? 0) - (ratingByEntryId.get(a.id) ?? 0));
  }, [state.entries, comboGenreIds, ratingByEntryId]);

  const selectedGenreStats = useMemo(
    () => genreStatsList.find((item) => item.tag.id === selectedGenreId) ?? null,
    [genreStatsList, selectedGenreId],
  );

  const detailEntries = useMemo(() => {
    if (!selectedGenreStats) return [];
    const query = detailQuery.trim().toLocaleLowerCase();
    const list = selectedGenreStats.entries.filter((entry) => {
      if (detailStatus !== 'ALL' && entry.status !== detailStatus) return false;
      if (query) {
        const hay = `${formatEntryTitle(entry)} ${entry.country} ${entry.year}`.toLocaleLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (detailSort === 'rating') {
        return (ratingByEntryId.get(b.id) ?? 0) - (ratingByEntryId.get(a.id) ?? 0);
      }
      if (detailSort === 'title') {
        return formatEntryTitle(a).localeCompare(formatEntryTitle(b));
      }
      if (detailSort === 'year') {
        return b.year - a.year || formatEntryTitle(a).localeCompare(formatEntryTitle(b));
      }
      return (b.lastUpdatedAt || b.createdAt) - (a.lastUpdatedAt || a.createdAt);
    });
  }, [selectedGenreStats, detailQuery, detailStatus, detailSort, ratingByEntryId]);

  const coOccurringGenres = useMemo(() => {
    if (!selectedGenreStats) return [];
    const counts = new Map<string, number>();
    for (const entry of selectedGenreStats.entries) {
      for (const id of entry.genres ?? []) {
        if (id === selectedGenreStats.tag.id) continue;
        counts.set(id, (counts.get(id) ?? 0) + 1);
      }
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([id, count]) => ({
        tag: state.genreTags.find((t) => t.id === id),
        count,
      }))
      .filter((item): item is { tag: GenreTag; count: number } => Boolean(item.tag));
  }, [selectedGenreStats, state.genreTags]);

  const quickTagCandidates = useMemo(() => {
    if (!selectedGenreStats) return [];
    const q = tagEntriesQuery.trim().toLocaleLowerCase();
    return [...state.entries]
      .filter((entry) => {
        const isTagged = entry.genres?.includes(selectedGenreStats.tag.id) ?? false;
        if (tagEntriesFilter === 'tagged' && !isTagged) return false;
        if (tagEntriesFilter === 'untagged' && isTagged) return false;
        if (!q) return true;
        return `${formatEntryTitle(entry)} ${entry.country} ${entry.year}`
          .toLocaleLowerCase()
          .includes(q);
      })
      .sort((a, b) => {
        const aHas = a.genres?.includes(selectedGenreStats.tag.id) ? 1 : 0;
        const bHas = b.genres?.includes(selectedGenreStats.tag.id) ? 1 : 0;
        if (bHas !== aHas) return bHas - aHas;
        return formatEntryTitle(a).localeCompare(formatEntryTitle(b));
      });
  }, [selectedGenreStats, state.entries, tagEntriesQuery, tagEntriesFilter]);

  const openGenreDetail = (genreId: string) => {
    setSelectedGenreId(genreId);
    setDetailQuery('');
    setDetailStatus('ALL');
    setDetailSort('recent');
  };

  const toggleComboGenre = (genreId: string) => {
    setComboGenreIds((current) =>
      current.includes(genreId)
        ? current.filter((id) => id !== genreId)
        : [...current, genreId],
    );
  };

  const handleToggleEntryInGenre = (entry: Entry, genreId: string) => {
    const existing = entry.genres ?? [];
    const hasGenre = existing.includes(genreId);
    const nextGenres = hasGenre
      ? existing.filter((id) => id !== genreId)
      : [...existing, genreId];
    dispatch({
      type: 'UPDATE_ENTRY',
      payload: {
        ...entry,
        genres: nextGenres,
      },
    });
  };

  const handleAddGenre = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = genreName.trim();
    if (!name) {
      setGenreError('Enter a genre name.');
      return;
    }
    if (state.genreTags.some((tag) => normalizeGenreName(tag.name) === normalizeGenreName(name))) {
      setGenreError('That genre already exists.');
      return;
    }

    const tag = createCustomGenreTag(name, state.genreTags);
    dispatch({ type: 'ADD_GENRE_TAG', payload: tag });
    setGenreName('');
    setGenreError('');
    setAddDialogOpen(false);
  };

  const openAddDialog = () => {
    setGenreError('');
    setAddDialogOpen(true);
  };

  const handleDeleteGenre = () => {
    if (!deleteGenreConfirm) return;
    const deletedId = deleteGenreConfirm.id;
    dispatch({ type: 'DELETE_GENRE_TAG', payload: deletedId });
    setComboGenreIds((prev) => prev.filter((id) => id !== deletedId));
    if (selectedGenreId === deletedId) setSelectedGenreId(null);
    setDeleteGenreConfirm(null);
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 p-4 sm:p-6">
      {/* Top View Mode Switcher */}
      <div className="flex flex-col justify-between gap-4 border-b border-white/[0.08] pb-4 sm:flex-row sm:items-center">
        <div>
          <p className="mb-1 text-xs font-medium text-[#ff6b73]">
            Explore &amp; Discover
          </p>
          <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
            {viewMode === 'genres' ? 'BL Genres & Tropes' : 'Franchise Universes & Timelines'}
          </h1>
        </div>

        <div className="flex items-center gap-1 self-start rounded-xl border border-white/[0.08] bg-[#141414] p-1 sm:self-auto">
          <button
            type="button"
            onClick={() => {
              setViewMode('genres');
              setSelectedGenreId(null);
            }}
            className={`flex min-h-[36px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all tap-active ${
              viewMode === 'genres'
                ? 'bg-[#E50914] text-white shadow-sm'
                : 'text-[#999] hover:bg-white/[0.04] hover:text-white'
            }`}
          >
            <Tags className="h-3.5 w-3.5" />
            <span>Genre Explorer</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('timeline')}
            className={`flex min-h-[36px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all tap-active ${
              viewMode === 'timeline'
                ? 'bg-[#E50914] text-white shadow-sm'
                : 'text-[#999] hover:bg-white/[0.04] hover:text-white'
            }`}
          >
            <GitBranch className="h-3.5 w-3.5" />
            <span>Franchise &amp; Chronology</span>
          </button>
        </div>
      </div>

      {viewMode === 'timeline' ? (
        <FranchiseTimeline onSelectEntry={(entry) => setSelectedEntry(entry)} />
      ) : selectedGenreStats ? (
        <section className="space-y-6">
          <button
            type="button"
            onClick={() => setSelectedGenreId(null)}
            className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap text-sm font-medium text-[#aaa] transition-colors hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            All genres
          </button>

          {/* Genre Detail Hero Header */}
          <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#121212] p-5 sm:p-6">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background: `radial-gradient(circle at top right, color-mix(in srgb, ${selectedGenreStats.tag.color} 20%, transparent), transparent 62%)`,
              }}
            />
            <div className="relative z-10 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
              <div className="space-y-2">
                <div className="flex items-center gap-3">
                  <span
                    className="h-4 w-4 shrink-0 rounded-[4px]"
                    style={{ backgroundColor: selectedGenreStats.tag.color }}
                    aria-hidden="true"
                  />
                  <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                    {selectedGenreStats.tag.name}
                  </h2>
                  {selectedGenreStats.tag.custom && (
                    <span className="text-xs font-medium text-[#888]">Custom</span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-[#aaa] tabular-nums">
                  <span>
                    <strong className="font-semibold text-white">{selectedGenreStats.entries.length}</strong>{' '}
                    {selectedGenreStats.entries.length === 1 ? 'title' : 'titles'}
                  </span>
                  <span aria-hidden="true" className="text-[#555]">·</span>
                  <span>{selectedGenreStats.completedCount} completed</span>
                  {selectedGenreStats.avgRating !== null && (
                    <>
                      <span aria-hidden="true" className="text-[#555]">·</span>
                      <span className="inline-flex items-center gap-1 text-amber-300">
                        <Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                        {formatRating(selectedGenreStats.avgRating)} avg
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  onClick={() => {
                    setTagEntriesQuery('');
                    setTagEntriesFilter('all');
                    setTagEntriesOpen(true);
                  }}
                  className="min-h-[40px] whitespace-nowrap bg-[#E50914] px-4 text-white hover:bg-[#c90811]"
                >
                  <Plus className="h-4 w-4" />
                  Tag titles
                </Button>
              </div>
            </div>

            {coOccurringGenres.length > 0 && (
              <div className="relative z-10 mt-5 border-t border-white/[0.08] pt-4">
                <p className="mb-2.5 text-xs font-medium text-[#888]">
                  Frequently paired with {selectedGenreStats.tag.name}
                </p>
                <div className="flex flex-wrap gap-2">
                  {coOccurringGenres.map(({ tag, count }) => (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() => openGenreDetail(tag.id)}
                      className="inline-flex min-h-[34px] items-center gap-2 whitespace-nowrap rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-white/90 transition-colors hover:border-white/25 hover:bg-white/[0.08] tabular-nums"
                    >
                      <span
                        className="h-2 w-2 shrink-0 rounded-[2px]"
                        style={{ backgroundColor: tag.color }}
                        aria-hidden="true"
                      />
                      <span>{tag.name}</span>
                      <span className="text-[#888]">{count}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Detail Filter & Sort Bar */}
          {selectedGenreStats.entries.length > 0 && (
            <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
              <div className="relative w-full md:max-w-xs">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#666]" />
                <Input
                  value={detailQuery}
                  onChange={(e) => setDetailQuery(e.target.value)}
                  placeholder={`Filter in ${selectedGenreStats.tag.name}...`}
                  className="h-10 border-white/10 bg-[#141414] pl-9 pr-8 text-sm text-white placeholder:text-[#666]"
                />
                {detailQuery && (
                  <button
                    type="button"
                    aria-label="Clear title filter"
                    onClick={() => setDetailQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#777] hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 rounded-xl border border-white/[0.08] bg-[#141414] p-1 overflow-x-auto max-w-full">
                  {(['ALL', 'COMPLETE', 'ONGOING', 'PLANNED', 'DROPPED'] as const).map((statusKey) => (
                    <button
                      key={statusKey}
                      type="button"
                      onClick={() => setDetailStatus(statusKey)}
                      className={`min-h-[32px] shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                        detailStatus === statusKey
                          ? 'bg-white/15 text-white'
                          : 'text-[#888] hover:text-white'
                      }`}
                    >
                      {statusKey === 'ALL' ? 'All' : formatStatusLabel(statusKey)}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1 rounded-xl border border-white/[0.08] bg-[#141414] p-1">
                  {([
                    ['recent', 'Recent'],
                    ['rating', 'Rating'],
                    ['year', 'Year'],
                    ['title', 'A–Z'],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setDetailSort(key)}
                      className={`min-h-[32px] shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                        detailSort === key
                          ? 'bg-[#E50914] text-white'
                          : 'text-[#888] hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {detailEntries.length > 0 ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {detailEntries.map((entry) => {
                const score = ratingByEntryId.get(entry.id);
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => setSelectedEntry(entry)}
                    className="flex min-w-0 items-center gap-3.5 rounded-xl border border-white/[0.07] bg-[#121212] p-3 text-left transition-colors hover:border-white/20 hover:bg-[#171717] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E50914]"
                  >
                    <Poster src={entry.poster} title={formatEntryTitle(entry)} size="md" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-white">
                        {formatEntryTitle(entry)}
                      </span>
                      <span className="mt-1 block text-xs text-[#999] tabular-nums">
                        {entry.type} · {entry.year} · {entry.country}
                      </span>
                      {entry.anthologyName && (
                        <AnthologyBadges entry={entry} className="mt-1" />
                      )}
                      <span className="mt-1.5 flex items-center gap-2 text-xs text-[#888] tabular-nums">
                        <span>{formatStatusLabel(entry.status)}</span>
                        {score != null && score > 0 && (
                          <>
                            <span aria-hidden="true" className="text-[#555]">·</span>
                            <span className="inline-flex items-center gap-1 text-amber-300">
                              <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                              {formatRating(score)}
                            </span>
                          </>
                        )}
                      </span>
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-[#555]" />
                  </button>
                );
              })}
            </div>
          ) : selectedGenreStats.entries.length > 0 ? (
            <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.02] px-5 py-12 text-center">
              <p className="text-sm font-medium text-white">No matching titles for the active filter</p>
              <button
                type="button"
                onClick={() => {
                  setDetailQuery('');
                  setDetailStatus('ALL');
                }}
                className="mt-3 text-xs font-semibold text-[#ff6b73] hover:underline"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.02] px-5 py-14 text-center">
              <Tags className="mx-auto h-7 w-7 text-[#555]" />
              <p className="mt-3 text-sm font-medium text-white">No titles tagged with {selectedGenreStats.tag.name} yet</p>
              <p className="mt-1 text-xs text-[#777]">Tag entries directly here or while adding/editing a series or movie.</p>
              <Button
                type="button"
                onClick={() => {
                  setTagEntriesQuery('');
                  setTagEntriesFilter('all');
                  setTagEntriesOpen(true);
                }}
                className="mt-4 bg-[#E50914] text-white hover:bg-[#c90811]"
              >
                <Plus className="h-4 w-4" />
                Tag titles now
              </Button>
            </div>
          )}
        </section>
      ) : (
        <>
          {/* Editorial Hero Banner */}
          <section className="relative isolate min-h-[210px] overflow-hidden rounded-3xl border border-white/[0.08] bg-[#101010]">
            <img
              src="/bl-history-context.jpg"
              alt=""
              aria-hidden="true"
              className="absolute inset-0 h-full w-full object-cover object-center opacity-35"
            />
            <div className="absolute inset-0 z-0 bg-gradient-to-r from-[#090909] via-[#090909]/85 to-[#090909]/35" />
            <div className="absolute inset-0 z-0 bg-gradient-to-t from-[#090909]/95 via-transparent to-[#090909]/25" />
            <div className="relative z-10 flex min-h-[210px] max-w-4xl flex-col justify-center p-6 sm:p-8">
              <p className="mb-2 text-xs font-semibold text-[#ff8990]">
                BL History &amp; Context
              </p>
              <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                About Boys&apos; Love (BL)
              </h2>
              <p className="mt-2.5 max-w-3xl text-sm leading-6 text-white/80 sm:text-[15px] sm:leading-7">
                {HISTORY_COPY}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-white/65 tabular-nums">
                <span className="whitespace-nowrap">{state.genreTags.length} genres</span>
                <span aria-hidden="true" className="text-white/30">·</span>
                <span className="whitespace-nowrap">{activeGenreCount} active</span>
                <span aria-hidden="true" className="text-white/30">·</span>
                <span className="whitespace-nowrap">{taggedTitlesCount} titles tagged</span>
                {customTags.length > 0 && (
                  <>
                    <span aria-hidden="true" className="text-white/30">·</span>
                    <span className="whitespace-nowrap">{customTags.length} custom</span>
                  </>
                )}
              </div>
            </div>
          </section>

          {/* Uncategorized Interactive Genre Explorer */}
          <section className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-white sm:text-2xl">Explore Genres</h2>
                <p className="mt-1 text-sm text-[#888]">
                  Browse every genre in one unified view, or combine multiple genres to pinpoint matching titles.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setComboMode((prev) => {
                      const next = !prev;
                      if (!next) setComboGenreIds([]);
                      return next;
                    });
                  }}
                  aria-pressed={comboMode}
                  className={`min-h-[40px] whitespace-nowrap px-4 ${
                    comboMode
                      ? 'border-[#E50914] bg-[#E50914]/15 text-white hover:bg-[#E50914]/25 hover:text-white'
                      : 'border-white/10 bg-white/[0.04] text-white hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Layers className="h-4 w-4" />
                  {comboMode
                    ? `Mix & Match${comboGenreIds.length > 0 ? ` (${comboGenreIds.length})` : ''}`
                    : 'Mix & Match'}
                </Button>
                <Button
                  type="button"
                  onClick={openAddDialog}
                  className="min-h-[40px] whitespace-nowrap bg-[#E50914] px-4 text-white hover:bg-[#c90811]"
                >
                  <Plus className="h-4 w-4" />
                  Add genre
                </Button>
                {customTags.length > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setManageDialogOpen(true)}
                    className="min-h-[40px] whitespace-nowrap border-white/10 bg-white/[0.04] px-4 text-white hover:bg-white/10 hover:text-white"
                  >
                    <Settings2 className="h-4 w-4" />
                    Manage custom
                  </Button>
                )}
              </div>
            </div>

            {/* Interactive Search / Filter / Sort Bar */}
            <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
              <div className="relative w-full lg:max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#666]" />
                <Input
                  value={genreQuery}
                  onChange={(e) => setGenreQuery(e.target.value)}
                  placeholder="Search genres..."
                  aria-label="Search genres"
                  className="h-10 border-white/10 bg-[#141414] pl-9 pr-8 text-sm text-white placeholder:text-[#666]"
                />
                {genreQuery && (
                  <button
                    type="button"
                    aria-label="Clear genre search"
                    onClick={() => setGenreQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#777] hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 rounded-xl border border-white/[0.08] bg-[#141414] p-1">
                  <button
                    type="button"
                    onClick={() => setAvailabilityFilter('all')}
                    className={`min-h-[34px] shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors tabular-nums ${
                      availabilityFilter === 'all'
                        ? 'bg-white/15 text-white'
                        : 'text-[#888] hover:text-white'
                    }`}
                  >
                    All ({state.genreTags.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setAvailabilityFilter('tagged')}
                    className={`min-h-[34px] shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors tabular-nums ${
                      availabilityFilter === 'tagged'
                        ? 'bg-white/15 text-white'
                        : 'text-[#888] hover:text-white'
                    }`}
                  >
                    Active ({activeGenreCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setAvailabilityFilter('untapped')}
                    className={`min-h-[34px] shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors tabular-nums ${
                      availabilityFilter === 'untapped'
                        ? 'bg-white/15 text-white'
                        : 'text-[#888] hover:text-white'
                    }`}
                  >
                    Untapped ({untappedGenreCount})
                  </button>
                </div>

                <div className="flex items-center gap-1 rounded-xl border border-white/[0.08] bg-[#141414] p-1">
                  {([
                    ['popular', 'Most Watched'],
                    ['rating', 'Top Rated'],
                    ['az', 'A–Z'],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSortMode(key)}
                      className={`min-h-[34px] shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                        sortMode === key
                          ? 'bg-[#E50914] text-white'
                          : 'text-[#888] hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Mix & Match Multi-Genre Intersection Shelf */}
            {comboMode && (
              <div className="space-y-4 border-y border-white/[0.08] bg-white/[0.02] px-4 py-4 sm:rounded-2xl sm:px-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      {comboSelectedTags.length === 0
                        ? 'Select 1 or more genres below to find matching titles'
                        : `${comboMatchedEntries.length} ${comboMatchedEntries.length === 1 ? 'title matches' : 'titles match'} all selected genres`}
                    </h3>
                    {comboSelectedTags.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {comboSelectedTags.map((tag) => (
                          <GenreChip
                            key={tag.id}
                            tag={tag}
                            onRemove={() => toggleComboGenre(tag.id)}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                  {comboGenreIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setComboGenreIds([])}
                      className="min-h-[36px] shrink-0 whitespace-nowrap rounded-lg border border-white/10 px-3 py-1.5 text-xs font-medium text-[#ccc] hover:bg-white/10 hover:text-white"
                    >
                      Clear mix
                    </button>
                  )}
                </div>

                {comboSelectedTags.length > 0 && (
                  comboMatchedEntries.length > 0 ? (
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                      {comboMatchedEntries.slice(0, 12).map((entry) => {
                        const score = ratingByEntryId.get(entry.id);
                        return (
                          <button
                            key={entry.id}
                            type="button"
                            onClick={() => setSelectedEntry(entry)}
                            className="flex min-w-0 items-center gap-3 rounded-xl border border-white/[0.07] bg-black/40 p-2.5 text-left transition-colors hover:border-white/20 hover:bg-white/[0.05]"
                          >
                            <Poster src={entry.poster} title={formatEntryTitle(entry)} size="sm" />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-semibold text-white">
                                {formatEntryTitle(entry)}
                              </span>
                              <span className="mt-0.5 block text-xs text-[#888] tabular-nums">
                                {entry.type} · {entry.year} · {entry.country}
                                {score != null && score > 0 ? ` · ★ ${formatRating(score)}` : ''}
                              </span>
                            </span>
                            <ArrowRight className="h-4 w-4 shrink-0 text-[#666]" />
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-[#888]">
                      No entries in your watchlist carry all {comboSelectedTags.length} selected genres together yet.
                    </p>
                  )
                )}
              </div>
            )}

            {/* Flat Uncategorized Genre Grid */}
            {filteredAndSortedGenres.length > 0 ? (
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
                {filteredAndSortedGenres.map((stats) => (
                  <GenrePosterCard
                    key={stats.tag.id}
                    stats={stats}
                    maxCount={maxGenreCount}
                    isComboMode={comboMode}
                    isComboSelected={comboGenreIds.includes(stats.tag.id)}
                    onClick={() => {
                      if (comboMode) {
                        toggleComboGenre(stats.tag.id);
                      } else {
                        openGenreDetail(stats.tag.id);
                      }
                    }}
                  />
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.02] px-5 py-12 text-center">
                <Tags className="mx-auto h-7 w-7 text-[#555]" />
                <p className="mt-3 text-sm font-medium text-white">No genres match your current filter</p>
                <p className="mt-1 text-xs text-[#777]">Try clearing your search or switching back to All genres.</p>
                <button
                  type="button"
                  onClick={() => {
                    setGenreQuery('');
                    setAvailabilityFilter('all');
                  }}
                  className="mt-3 text-xs font-semibold text-[#ff6b73] hover:underline"
                >
                  Show all genres
                </button>
              </div>
            )}
          </section>
        </>
      )}

      {/* Quick-Tag Titles Modal inside Selected Genre */}
      <Dialog open={tagEntriesOpen && !!selectedGenreStats} onOpenChange={setTagEntriesOpen}>
        <DialogContent className="flex max-h-[85vh] max-w-xl flex-col border-white/10 bg-[#141414] text-white">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2.5 text-white">
              {selectedGenreStats && (
                <span
                  className="h-3.5 w-3.5 shrink-0 rounded-[4px]"
                  style={{ backgroundColor: selectedGenreStats.tag.color }}
                  aria-hidden="true"
                />
              )}
              <span>Tag titles in {selectedGenreStats?.tag.name}</span>
            </DialogTitle>
          </DialogHeader>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#666]" />
              <Input
                value={tagEntriesQuery}
                onChange={(e) => setTagEntriesQuery(e.target.value)}
                placeholder="Search watchlist titles..."
                className="h-9 border-white/10 bg-white/[0.05] pl-9 text-sm text-white placeholder:text-[#666]"
              />
            </div>
            <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] p-1">
              {(['all', 'tagged', 'untagged'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTagEntriesFilter(key)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors ${
                    tagEntriesFilter === key ? 'bg-[#E50914] text-white' : 'text-[#888] hover:text-white'
                  }`}
                >
                  {key}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 space-y-1.5 overflow-y-auto pr-1">
            {selectedGenreStats && quickTagCandidates.length > 0 ? (
              quickTagCandidates.map((entry) => {
                const isTagged = entry.genres?.includes(selectedGenreStats.tag.id) ?? false;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => handleToggleEntryInGenre(entry, selectedGenreStats.tag.id)}
                    aria-pressed={isTagged}
                    className={`flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition-colors ${
                      isTagged
                        ? 'border-white/25 bg-white/[0.08]'
                        : 'border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.05]'
                    }`}
                  >
                    <Poster src={entry.poster} title={formatEntryTitle(entry)} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-white">
                        {formatEntryTitle(entry)}
                      </span>
                      <span className="block text-xs text-[#888] tabular-nums">
                        {entry.type} · {entry.year} · {entry.country}
                      </span>
                    </span>
                    <span
                      className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg border transition-colors ${
                        isTagged
                          ? 'border-[#E50914] bg-[#E50914] text-white'
                          : 'border-white/15 bg-white/[0.04] text-transparent'
                      }`}
                    >
                      <Check className="h-4 w-4" />
                    </span>
                  </button>
                );
              })
            ) : (
              <p className="py-10 text-center text-sm text-[#777]">No matching entries found.</p>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Add Custom Genre Dialog (Uncategorized) */}
      <Dialog
        open={addDialogOpen}
        onOpenChange={(open) => {
          setAddDialogOpen(open);
          if (!open) setGenreError('');
        }}
      >
        <DialogContent className="max-w-md border-white/10 bg-[#141414] text-white">
          <DialogHeader>
            <DialogTitle className="text-white">Add a genre tag</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAddGenre} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="new-genre-name" className="text-[#bbb]">Genre name</Label>
              <Input
                id="new-genre-name"
                autoFocus
                value={genreName}
                onChange={(event) => {
                  setGenreName(event.target.value);
                  setGenreError('');
                }}
                placeholder="e.g. Road Trip"
                className="border-white/10 bg-white/[0.06] text-white placeholder:text-[#666]"
              />
            </div>

            {genreName.trim() && (
              <div className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2.5">
                <span className="text-xs text-[#999]">Tag preview</span>
                <GenreChip
                  tag={{
                    id: 'preview',
                    name: genreName.trim(),
                    color: previewGenreColor(genreName),
                    custom: true,
                  }}
                  size="regular"
                />
              </div>
            )}

            {genreError && <p role="alert" className="text-xs text-red-400">{genreError}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setAddDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" className="bg-[#E50914] text-white hover:bg-[#c90811]">
                Add genre
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Manage Custom Genre Tags */}
      <Dialog open={manageDialogOpen} onOpenChange={setManageDialogOpen}>
        <DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto border-white/10 bg-[#141414] text-white">
          <DialogHeader>
            <DialogTitle className="text-white">Manage custom genre tags</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            {customTags.length > 0 ? customTags.map((tag) => {
              const assignedCount = (entriesByGenreId.get(tag.id) ?? []).length;
              return (
                <div
                  key={tag.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3"
                >
                  <div className="min-w-0">
                    <GenreChip tag={tag} size="regular" />
                    <p className="mt-2 text-xs text-[#888] tabular-nums">
                      {assignedCount} {assignedCount === 1 ? 'entry' : 'entries'}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Delete ${tag.name}`}
                    onClick={() => setDeleteGenreConfirm(tag)}
                    className="text-[#aaa] hover:bg-red-500/10 hover:text-red-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              );
            }) : (
              <p className="py-6 text-center text-sm text-[#888]">No custom genre tags remain.</p>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={!!deleteGenreConfirm}
        onOpenChange={(open) => {
          if (!open) setDeleteGenreConfirm(null);
        }}
      >
        <AlertDialogContent className="border-white/10 bg-[#141414] text-white">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete custom genre?</AlertDialogTitle>
            <AlertDialogDescription className="text-[#aaa]">
              {deleteGenreConfirm && (
                <>
                  Delete “{deleteGenreConfirm.name}”?
                  {(entriesByGenreId.get(deleteGenreConfirm.id) ?? []).length > 0
                    ? ` It will also be removed from ${(entriesByGenreId.get(deleteGenreConfirm.id) ?? []).length} ${(entriesByGenreId.get(deleteGenreConfirm.id) ?? []).length === 1 ? 'entry' : 'entries'}.`
                    : ' This tag is not assigned to any entries.'}
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel className="border-white/10 bg-white/[0.06] text-white hover:bg-white/10 hover:text-white">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteGenre}
              className="bg-[#E50914] text-white hover:bg-[#E50914]/90"
            >
              Delete tag
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <EntryModal
        isOpen={!!selectedEntry}
        onClose={() => setSelectedEntry(null)}
        entry={selectedEntry}
      />
    </div>
  );
}
