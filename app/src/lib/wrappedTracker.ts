// ── Monthly BL Wrapped — Activity Tracker ────────────────────────────────────
// Called from AppContext's dispatchWithTracking to incrementally record
// monthly events. All operations are async fire-and-forget.

import type { AppAction, AppState, Entry } from '@/types';
import {
  loadMonthlyActivity,
  saveMonthlyActivity,
  currentMonthKey,
  loadAnnualActivity,
  saveAnnualActivity,
} from '@/lib/wrappedDB';
import type { MonthlyActivityData, AnnualActivityData, AnnualTrackedEntry, AnnualRankingEntry } from '@/types/wrapped';
import { getWatcherTitle } from '@/lib/wrappedEngine';
import { calculateOverallRating } from '@/lib/rating';

function entryToTracked(e: Entry, rating?: number) {
  return {
    id: e.id,
    title: e.title,
    country: e.country,
    type: e.type,
    ...(rating !== undefined ? { rating } : {}),
  };
}

function resolveGenreNames(e: Entry, state: AppState): string[] {
  if (!e.genres?.length) return [];
  const byId = new Map(state.genreTags.map(tag => [tag.id, tag.name]));
  return e.genres.map(id => byId.get(id) ?? id).filter(Boolean);
}

function entryToAnnualTracked(e: Entry, state: AppState, rating?: number): AnnualTrackedEntry {
  const genres = resolveGenreNames(e, state);
  return {
    ...entryToTracked(e, rating),
    ...(genres.length > 0 ? { genres } : {}),
  };
}

function unique<T extends { id: string }>(arr: T[]): T[] {
  const seen = new Set<string>();
  return arr.filter(item => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

function withoutId<T extends { id: string }>(arr: T[], id: string): T[] {
  return arr.filter(item => item.id !== id);
}

function addUnique(values: string[], value: string): string[] {
  return values.includes(value) ? values : [...values, value];
}

function addAllUnique(values: string[], incoming: string[]): string[] {
  let next = values;
  for (const item of incoming) {
    if (item && !next.includes(item)) {
      next = next === values ? [...values, item] : [...next, item];
    }
  }
  return next;
}

function localTodayDateKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Capture rank from current completed count */
function captureRank(state: AppState): { name: string | null; emoji: string | null } {
  const completedCount = state.entries.filter(e => e.status === 'COMPLETE').length;
  const watcher = getWatcherTitle(completedCount);
  return { name: watcher?.name ?? null, emoji: watcher?.emoji ?? null };
}

export async function trackWrappedEvent(action: AppAction, state: AppState): Promise<void> {
  try {
    // Only track actions that represent meaningful user activity
    const relevantTypes = [
      'ADD_ENTRY', 'UPDATE_ENTRY', 'DELETE_ENTRY', 'PROMOTE_PLANNED_ENTRIES',
      'TOGGLE_FAVORITE', 'UPDATE_FAVORITE', 'UPDATE_RATING', 'REMOVE_RATING',
      'UPDATE_STORYLINE_RATING', 'UPDATE_EPISODE_RATING',
      'ADD_TO_TOP10', 'REMOVE_FROM_TOP10', 'REORDER_TOP10', 'ADD_DRAWER',
      'PUSH_MILESTONE', 'UPDATE_ONGOING',
    ];
    if (!relevantTypes.includes(action.type)) return;

    const month = currentMonthKey();
    const year = Number(month.slice(0, 4));
    const [activity, annualActivity] = await Promise.all([
      loadMonthlyActivity(month),
      loadAnnualActivity(year),
    ]);
    const updated = processAction(action, state, activity);
    const updatedAnnual = processAnnualAction(action, state, annualActivity);
    await Promise.all([
      updated !== activity ? saveMonthlyActivity(updated) : Promise.resolve(),
      updatedAnnual !== annualActivity ? saveAnnualActivity(updatedAnnual) : Promise.resolve(),
    ]);
  } catch {
    // Never interrupt the main app
  }
}

function processAnnualAction(
  action: AppAction,
  state: AppState,
  activity: AnnualActivityData,
): AnnualActivityData {
  const rank = captureRank(state);
  const base: Partial<AnnualActivityData> = {
    rankAtLastUpdate: rank.name,
    rankEmojiAtLastUpdate: rank.emoji,
    collectionSizeAtLastUpdate: state.entries.length,
  };

  switch (action.type) {
    case 'ADD_ENTRY': {
      const entry = action.payload;
      const tracked = entryToAnnualTracked(entry, state);
      const genres = resolveGenreNames(entry, state);
      const patch: Partial<AnnualActivityData> = {
        totalEntriesAdded: activity.totalEntriesAdded + 1,
        netCollectionGrowth: activity.netCollectionGrowth + 1,
        moviesWatched: activity.moviesWatched + (entry.type === 'Movie' ? 1 : 0),
        seriesWatched: activity.seriesWatched + (entry.type === 'Series' ? 1 : 0),
      };
      if (entry.status === 'COMPLETE') {
        patch.completedTitles = unique([...activity.completedTitles, tracked]);
        patch.countriesWatched = addUnique(activity.countriesWatched, entry.country);
        patch.genresWatched = addAllUnique(activity.genresWatched, genres);
      }
      if (entry.status === 'ONGOING') patch.ongoingStarted = unique([...activity.ongoingStarted, tracked]);
      if (entry.status === 'PLANNED') patch.plannedTitles = unique([...activity.plannedTitles, tracked]);
      if (entry.status === 'DROPPED') patch.droppedTitles = unique([...activity.droppedTitles, tracked]);
      return { ...activity, ...base, ...patch };
    }

    case 'UPDATE_ENTRY': {
      const entry = action.payload;
      const oldEntry = state.entries.find(e => e.id === entry.id);
      if (!oldEntry || oldEntry.status === entry.status) return { ...activity, ...base };
      const tracked = entryToAnnualTracked(entry, state);
      const genres = resolveGenreNames(entry, state);

      // Clear prior status buckets that should only hold currently-active status
      const nextPlanned = entry.status === 'PLANNED'
        ? unique([...activity.plannedTitles, tracked])
        : withoutId(activity.plannedTitles, entry.id);
      const nextOngoingStarted = entry.status === 'ONGOING'
        ? unique([...activity.ongoingStarted, tracked])
        : withoutId(activity.ongoingStarted, entry.id);
      const nextOngoingContinued = entry.status === 'ONGOING'
        ? activity.ongoingContinued
        : withoutId(activity.ongoingContinued, entry.id);

      if (entry.status === 'COMPLETE') {
        return {
          ...activity,
          ...base,
          plannedTitles: nextPlanned,
          ongoingStarted: nextOngoingStarted,
          ongoingContinued: nextOngoingContinued,
          droppedTitles: withoutId(activity.droppedTitles, entry.id),
          statusCompletions: unique([...activity.statusCompletions, tracked]),
          countriesWatched: addUnique(activity.countriesWatched, entry.country),
          genresWatched: addAllUnique(activity.genresWatched, genres),
        };
      }
      if (entry.status === 'DROPPED') {
        const nextRatingByEntry = { ...activity.ratingByEntry };
        delete nextRatingByEntry[entry.id];
        return {
          ...activity,
          ...base,
          plannedTitles: nextPlanned,
          ongoingStarted: nextOngoingStarted,
          ongoingContinued: nextOngoingContinued,
          completedTitles: withoutId(activity.completedTitles, entry.id),
          statusCompletions: withoutId(activity.statusCompletions, entry.id),
          droppedTitles: unique([...activity.droppedTitles, tracked]),
          ratingByEntry: nextRatingByEntry,
        };
      }
      if (entry.status === 'ONGOING') {
        return {
          ...activity,
          ...base,
          plannedTitles: nextPlanned,
          ongoingStarted: nextOngoingStarted,
          ongoingContinued: nextOngoingContinued,
          droppedTitles: withoutId(activity.droppedTitles, entry.id),
        };
      }
      if (entry.status === 'PLANNED') {
        return {
          ...activity,
          ...base,
          plannedTitles: nextPlanned,
          ongoingStarted: nextOngoingStarted,
          ongoingContinued: nextOngoingContinued,
          droppedTitles: withoutId(activity.droppedTitles, entry.id),
        };
      }
      return { ...activity, ...base };
    }

    case 'PROMOTE_PLANNED_ENTRIES': {
      const today = localTodayDateKey();
      const promoted = state.entries.filter(
        (entry) => entry.status === 'PLANNED' && entry.plannedDate && entry.plannedDate <= today,
      );
      if (promoted.length === 0) return activity;
      const promotedIds = new Set(promoted.map(entry => entry.id));
      const promotedTracked = promoted.map(entry => entryToAnnualTracked(entry, state));
      return {
        ...activity,
        ...base,
        plannedTitles: activity.plannedTitles.filter(item => !promotedIds.has(item.id)),
        ongoingStarted: unique([...activity.ongoingStarted, ...promotedTracked]),
      };
    }

    case 'DELETE_ENTRY': {
      const id = action.payload;
      const nextRatingByEntry = { ...activity.ratingByEntry };
      delete nextRatingByEntry[id];
      return {
        ...activity,
        ...base,
        netCollectionGrowth: activity.netCollectionGrowth - 1,
        plannedTitles: withoutId(activity.plannedTitles, id),
        ongoingStarted: withoutId(activity.ongoingStarted, id),
        ongoingContinued: withoutId(activity.ongoingContinued, id),
        completedTitles: withoutId(activity.completedTitles, id),
        statusCompletions: withoutId(activity.statusCompletions, id),
        droppedTitles: withoutId(activity.droppedTitles, id),
        favoritesAdded: withoutId(activity.favoritesAdded, id),
        ratingByEntry: nextRatingByEntry,
      };
    }

    case 'TOGGLE_FAVORITE': {
      const entryId = action.payload;
      const entry = state.entries.find(e => e.id === entryId);
      if (!entry) return { ...activity, ...base };
      const alreadyFavorited = state.favorites.some(f => f.entryId === entryId);
      return alreadyFavorited
        ? { ...activity, ...base, favoritesRemoved: activity.favoritesRemoved + 1 }
        : { ...activity, ...base, favoritesAdded: unique([...activity.favoritesAdded, entryToAnnualTracked(entry, state)]) };
    }

    case 'UPDATE_FAVORITE':
    case 'UPDATE_RATING': {
      const fav = action.payload;
      const entry = state.entries.find(e => e.id === fav.entryId);
      if (!entry) return { ...activity, ...base };
      const rating = fav.overallRating > 0 ? fav.overallRating : calculateOverallRating(fav);
      const ratedAt = fav.ratedAt ?? Date.now();
      const existing = activity.ratingByEntry[fav.entryId];
      return {
        ...activity,
        ...base,
        ratingsGiven: existing ? activity.ratingsGiven : activity.ratingsGiven + 1,
        ratingsEdited: existing ? activity.ratingsEdited + 1 : activity.ratingsEdited,
        ratingValues: existing ? activity.ratingValues : [...activity.ratingValues, rating],
        ratingByEntry: {
          ...activity.ratingByEntry,
          [fav.entryId]: { ...entryToAnnualTracked(entry, state), rating, ratedAt },
        },
      };
    }

    case 'REMOVE_RATING': {
      const entryId = action.payload;
      const hasFav = state.favorites.some(f => f.entryId === entryId);
      if (hasFav) return { ...activity, ...base };
      const nextRatingByEntry = { ...activity.ratingByEntry };
      delete nextRatingByEntry[entryId];
      return { ...activity, ...base, ratingByEntry: nextRatingByEntry };
    }

    case 'UPDATE_STORYLINE_RATING':
    case 'UPDATE_EPISODE_RATING': {
      const entryId = action.payload.entryId;
      const entry = state.entries.find(e => e.id === entryId);
      const existingEval = state.ratings.find(r => r.entryId === entryId)
        ?? state.favorites.find(f => f.entryId === entryId);
      if (!entry || !existingEval) return { ...activity, ...base };
      const existing = activity.ratingByEntry[entryId];
      const nextStoryline = action.type === 'UPDATE_STORYLINE_RATING'
        ? (action.payload.rating ?? existingEval.storyline)
        : existingEval.storyline;
      const rating = calculateOverallRating({ ...existingEval, storyline: nextStoryline });
      const ratedAt = Date.now();
      return {
        ...activity,
        ...base,
        ratingsGiven: existing ? activity.ratingsGiven : activity.ratingsGiven + 1,
        ratingsEdited: existing ? activity.ratingsEdited + 1 : activity.ratingsEdited,
        ratingValues: existing ? activity.ratingValues : [...activity.ratingValues, rating],
        ratingByEntry: {
          ...activity.ratingByEntry,
          [entryId]: { ...entryToAnnualTracked(entry, state), rating, ratedAt },
        },
      };
    }

    case 'UPDATE_ONGOING': {
      const entry = state.entries.find(e => e.id === action.payload.entryId);
      return entry && entry.status === 'ONGOING'
        ? { ...activity, ...base, ongoingContinued: unique([...activity.ongoingContinued, entryToAnnualTracked(entry, state)]) }
        : { ...activity, ...base };
    }

    case 'ADD_TO_TOP10':
    case 'REMOVE_FROM_TOP10':
    case 'REORDER_TOP10': {
      const year = action.type === 'REORDER_TOP10' ? action.payload.year : action.payload.year;
      const drawer = state.top10Drawers.find(d => d.year === year);
      let entries = action.type === 'REORDER_TOP10'
        ? action.payload.entries
        : drawer?.entries ?? [];
      if (action.type === 'ADD_TO_TOP10' && !entries.some(entry => entry.entryId === action.payload.entryId)) {
        entries = [...entries, { entryId: action.payload.entryId, rank: entries.length + 1 }];
      }
      if (action.type === 'REMOVE_FROM_TOP10') {
        entries = entries
          .filter(entry => entry.entryId !== action.payload.entryId)
          .map((entry, index) => ({ ...entry, rank: index + 1 }));
      }
      const rankings: AnnualRankingEntry[] = entries.map(e => {
        const entry = state.entries.find(item => item.id === e.entryId);
        return entry
          ? { ...entryToAnnualTracked(entry, state), rank: e.rank, drawerYear: year }
          : null;
      }).filter(Boolean) as AnnualRankingEntry[];
      return {
        ...activity,
        ...base,
        top10Updates: activity.top10Updates + 1,
        top10Rankings: { ...activity.top10Rankings, [String(year)]: rankings },
      };
    }

    case 'ADD_DRAWER':
      return { ...activity, ...base, top10DrawersCreated: activity.top10DrawersCreated + 1 };

    case 'PUSH_MILESTONE': {
      const milestone = action.payload;
      const id = milestone.milestoneId ?? `${milestone.type}-${milestone.value}`;
      if (activity.milestonesUnlocked.some(m => m.id === id)) return { ...activity, ...base };
      return {
        ...activity,
        ...base,
        milestonesUnlocked: [
          ...activity.milestonesUnlocked,
          { id, title: milestone.title, type: milestone.type, value: milestone.value },
        ],
      };
    }

    default:
      return { ...activity, ...base };
  }
}

export function processAction(
  action: AppAction,
  state: AppState,
  activity: MonthlyActivityData,
): MonthlyActivityData {
  const rank = captureRank(state);
  const base: Partial<MonthlyActivityData> = {
    rankAtLastUpdate: rank.name,
    rankEmojiAtLastUpdate: rank.emoji,
  };

  switch (action.type) {
    case 'ADD_ENTRY': {
      const entry = action.payload;
      const tracked = entryToTracked(entry);
      let patch: Partial<MonthlyActivityData> = {
        totalEntriesAdded: activity.totalEntriesAdded + 1,
        netCollectionGrowth: activity.netCollectionGrowth + 1,
      };
      if (entry.status === 'COMPLETE') {
        patch = { ...patch, completedTitles: unique([...activity.completedTitles, tracked]) };
        if (!activity.countriesWatched.includes(entry.country)) {
          patch = { ...patch, countriesWatched: [...activity.countriesWatched, entry.country] };
        }
      } else if (entry.status === 'ONGOING') {
        patch = { ...patch, ongoingStarted: unique([...activity.ongoingStarted, tracked]) };
      } else if (entry.status === 'PLANNED') {
        patch = { ...patch, plannedTitles: unique([...activity.plannedTitles, tracked]) };
      } else if (entry.status === 'DROPPED') {
        patch = { ...patch, droppedTitles: unique([...activity.droppedTitles, tracked]) };
      }
      return { ...activity, ...base, ...patch };
    }

    case 'UPDATE_ENTRY': {
      const entry = action.payload;
      const oldEntry = state.entries.find(e => e.id === entry.id);
      if (!oldEntry || oldEntry.status === entry.status) return { ...activity, ...base };

      const tracked = entryToTracked(entry);
      const nextPlanned = entry.status === 'PLANNED'
        ? unique([...activity.plannedTitles, tracked])
        : withoutId(activity.plannedTitles, entry.id);
      const nextOngoing = entry.status === 'ONGOING'
        ? unique([...activity.ongoingStarted, tracked])
        : withoutId(activity.ongoingStarted, entry.id);

      if (entry.status === 'COMPLETE') {
        return {
          ...activity,
          ...base,
          plannedTitles: nextPlanned,
          ongoingStarted: nextOngoing,
          droppedTitles: withoutId(activity.droppedTitles, entry.id),
          statusCompletions: unique([...activity.statusCompletions, tracked]),
          countriesWatched: addUnique(activity.countriesWatched, entry.country),
        };
      }
      if (entry.status === 'DROPPED') {
        const nextRatingByEntry = { ...activity.ratingByEntry };
        delete nextRatingByEntry[entry.id];
        return {
          ...activity,
          ...base,
          plannedTitles: nextPlanned,
          ongoingStarted: nextOngoing,
          completedTitles: withoutId(activity.completedTitles, entry.id),
          statusCompletions: withoutId(activity.statusCompletions, entry.id),
          droppedTitles: unique([...activity.droppedTitles, tracked]),
          ratingByEntry: nextRatingByEntry,
        };
      }
      return {
        ...activity,
        ...base,
        plannedTitles: nextPlanned,
        ongoingStarted: nextOngoing,
        droppedTitles: withoutId(activity.droppedTitles, entry.id),
      };
    }

    case 'PROMOTE_PLANNED_ENTRIES': {
      const today = localTodayDateKey();
      const promoted = state.entries.filter(
        (entry) => entry.status === 'PLANNED' && entry.plannedDate && entry.plannedDate <= today,
      );
      if (promoted.length === 0) return activity;
      const promotedIds = new Set(promoted.map(entry => entry.id));
      const promotedTracked = promoted.map(entry => entryToTracked(entry));
      return {
        ...activity,
        ...base,
        plannedTitles: activity.plannedTitles.filter(item => !promotedIds.has(item.id)),
        ongoingStarted: unique([...activity.ongoingStarted, ...promotedTracked]),
      };
    }

    case 'DELETE_ENTRY': {
      const id = action.payload;
      const nextRatingByEntry = { ...activity.ratingByEntry };
      delete nextRatingByEntry[id];
      return {
        ...activity,
        ...base,
        netCollectionGrowth: activity.netCollectionGrowth - 1,
        completedTitles: withoutId(activity.completedTitles, id),
        statusCompletions: withoutId(activity.statusCompletions, id),
        ongoingStarted: withoutId(activity.ongoingStarted, id),
        plannedTitles: withoutId(activity.plannedTitles, id),
        droppedTitles: withoutId(activity.droppedTitles, id),
        favoritesAdded: withoutId(activity.favoritesAdded, id),
        ratingByEntry: nextRatingByEntry,
      };
    }

    case 'TOGGLE_FAVORITE': {
      const entryId = action.payload;
      const alreadyFavorited = state.favorites.some(f => f.entryId === entryId);
      const entry = state.entries.find(e => e.id === entryId);
      if (!entry) return { ...activity, ...base };

      if (alreadyFavorited) {
        return {
          ...activity,
          ...base,
          favoritesAdded: withoutId(activity.favoritesAdded, entryId),
          favoritesRemoved: activity.favoritesRemoved + 1,
        };
      }
      const tracked = entryToTracked(entry);
      return {
        ...activity,
        ...base,
        favoritesAdded: unique([...activity.favoritesAdded, tracked]),
      };
    }

    case 'UPDATE_FAVORITE':
    case 'UPDATE_RATING': {
      const fav = action.payload;
      const entry = state.entries.find(e => e.id === fav.entryId);
      if (!entry) return { ...activity, ...base };

      const existingRating = activity.ratingByEntry[fav.entryId];
      const isEdit = !!existingRating;
      const newRating = fav.overallRating > 0 ? fav.overallRating : calculateOverallRating(fav);

      const newRatingByEntry = {
        ...activity.ratingByEntry,
        [fav.entryId]: { ...entryToTracked(entry), rating: newRating },
      };

      return {
        ...activity,
        ...base,
        ratingsGiven: isEdit ? activity.ratingsGiven : activity.ratingsGiven + 1,
        ratingsEdited: isEdit ? activity.ratingsEdited + 1 : activity.ratingsEdited,
        ratingValues: isEdit
          ? Object.values(newRatingByEntry).map(item => item.rating)
          : [...activity.ratingValues, newRating],
        ratingByEntry: newRatingByEntry,
      };
    }

    case 'REMOVE_RATING': {
      const entryId = action.payload;
      const hasFav = state.favorites.some(f => f.entryId === entryId);
      if (hasFav) return { ...activity, ...base };
      const nextRatingByEntry = { ...activity.ratingByEntry };
      delete nextRatingByEntry[entryId];
      return {
        ...activity,
        ...base,
        ratingByEntry: nextRatingByEntry,
      };
    }

    case 'UPDATE_STORYLINE_RATING':
    case 'UPDATE_EPISODE_RATING': {
      const entryId = action.payload.entryId;
      const entry = state.entries.find(e => e.id === entryId);
      const existingEval = state.ratings.find(r => r.entryId === entryId)
        ?? state.favorites.find(f => f.entryId === entryId);
      if (!entry || !existingEval) return { ...activity, ...base };

      const existingRating = activity.ratingByEntry[entryId];
      const isEdit = !!existingRating;
      const nextStoryline = action.type === 'UPDATE_STORYLINE_RATING'
        ? (action.payload.rating ?? existingEval.storyline)
        : existingEval.storyline;
      const newRating = calculateOverallRating({ ...existingEval, storyline: nextStoryline });

      const newRatingByEntry = {
        ...activity.ratingByEntry,
        [entryId]: { ...entryToTracked(entry), rating: newRating },
      };

      return {
        ...activity,
        ...base,
        ratingsGiven: isEdit ? activity.ratingsGiven : activity.ratingsGiven + 1,
        ratingsEdited: isEdit ? activity.ratingsEdited + 1 : activity.ratingsEdited,
        ratingValues: isEdit
          ? Object.values(newRatingByEntry).map(item => item.rating)
          : [...activity.ratingValues, newRating],
        ratingByEntry: newRatingByEntry,
      };
    }

    case 'ADD_TO_TOP10':
    case 'REMOVE_FROM_TOP10':
    case 'REORDER_TOP10':
      return { ...activity, ...base, top10Updates: activity.top10Updates + 1 };

    case 'ADD_DRAWER':
      return { ...activity, ...base, top10DrawersCreated: activity.top10DrawersCreated + 1 };

    case 'PUSH_MILESTONE': {
      const milestone = action.payload;
      const id = milestone.milestoneId ?? `${milestone.type}-${milestone.value}`;
      const alreadyTracked = activity.milestonesUnlocked.some(m => m.id === id);
      if (alreadyTracked) return { ...activity, ...base };
      return {
        ...activity,
        ...base,
        milestonesUnlocked: [
          ...activity.milestonesUnlocked,
          { id, title: milestone.title, type: milestone.type, value: milestone.value },
        ],
      };
    }

    default:
      return activity;
  }
}
