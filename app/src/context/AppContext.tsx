import React, { createContext, useContext, useReducer, useCallback, useEffect, useRef, useState } from 'react';
import type {
  AppState,
  AppAction,
  Entry,
  Actor,
  ActorCredit,
  ActorRole,
  OngoingEntry,
  FavoriteEntry,
  Top10Drawer,
  AirDay,
  OngoingTrackingMode,
  LinkedReleaseMode,
  EntryRelationshipType,
  GenreTag,
  SpecialEpisode,
  EpisodeRating,
} from '@/types';
import { DEFAULT_GENRE_TAGS, MERGED_GENRE_ID_MAP, migrateEntryGenreIds, normalizeGenreName } from '@/lib/genres';
import { saveToIndexedDB, loadFromIndexedDB } from '@/hooks/useIndexedDB';
import type { Milestone, MilestoneType } from '@/components/MilestoneModal';
import { trackWrappedEvent } from '@/lib/wrappedTracker';
import {
  calculateEvaluationDeduction,
  calculateOverallRating,
  getEffectiveStorylineRating,
  getEpisodeProgress,
} from '@/lib/rating';
import { isEligibleForFavoriteOrTop10, isSameEntryIdentity } from '@/lib/entry';
import { isDateOnlyOnOrBefore } from '@/lib/episodeSchedule';
import { computeProfileProgress, WATCHER_TITLES } from '@/lib/profileProgress';

const AIR_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

function getCurrentDay(): string {
  const day = new Date().toLocaleDateString('en-US', { weekday: 'long' });
  return AIR_DAYS.includes(day as typeof AIR_DAYS[number]) ? day : 'Monday';
}

function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/* ============================================================
   Milestone Definitions
   ============================================================ */

const MILESTONE_THRESHOLDS: Record<string, number[]> = {
  COLLECTION_SIZE: [50, 100, 150, 200, 250, 300, 500],
  FAVORITES_MILESTONE: [10, 25, 50, 75, 100],
};

function getMilestoneTitle(type: MilestoneType, value: number): string {
  switch (type) {
    case 'COLLECTION_SIZE': return `${value} Titles Collected!`;
    case 'FAVORITES_MILESTONE': return `${value} Favorites!`;
    case 'PERFECT_RATING': return 'First Perfect 10.0!';
    case 'TOP10_COMPLETE': return 'Top 10 Complete!';
    case 'ANNIVERSARY': return `${value}-Year Anniversary!`;
    default: return 'Milestone Reached!';
  }
}

function getMilestoneMessage(type: MilestoneType, value: number): string {
  switch (type) {
    case 'COLLECTION_SIZE': return `Your collection has grown to ${value} titles. Incredible dedication!`;
    case 'FAVORITES_MILESTONE': return `You've curated ${value} favorites. Your taste is impeccable!`;
    case 'PERFECT_RATING': return 'You gave your first perfect 10.0 rating. A true masterpiece!';
    case 'TOP10_COMPLETE': return 'You filled a Top 10 drawer for the first time. What a year!';
    case 'ANNIVERSARY': return `You've been watching BL for ${value} years. Here's to many more!`;
    default: return 'Keep up the amazing work!';
  }
}

function collectSatisfiedProfileCelebrations(state: AppState): Array<{ id: string; milestone: Milestone }> {
  const results: Array<{ id: string; milestone: Milestone }> = [];
  const progress = computeProfileProgress(state);

  // 1. Watcher Title Upgrades (Casual Viewer and above)
  for (const title of WATCHER_TITLES.slice(1)) {
    if (progress.total >= title.min) {
      const id = `WATCHER_TITLE-${title.name}`;
      results.push({
        id,
        milestone: {
          type: 'WATCHER_TITLE',
          title: title.name,
          message: title.description,
          value: title.min,
          milestoneId: id,
          badge: `${title.min}+ Titles`,
          emoji: title.emoji,
          profileSection: 'title',
        },
      });
    }
  }

  // 2. Core Milestones
  for (const threshold of MILESTONE_THRESHOLDS.COLLECTION_SIZE) {
    if (progress.total >= threshold) {
      const id = `COLLECTION_SIZE-${threshold}`;
      results.push({
        id,
        milestone: {
          type: 'COLLECTION_SIZE',
          title: getMilestoneTitle('COLLECTION_SIZE', threshold),
          message: getMilestoneMessage('COLLECTION_SIZE', threshold),
          value: threshold,
          milestoneId: id,
          badge: `${threshold} Titles`,
          profileSection: 'achievements',
        },
      });
    }
  }

  for (const threshold of MILESTONE_THRESHOLDS.FAVORITES_MILESTONE) {
    if (progress.favorites >= threshold) {
      const id = `FAVORITES_MILESTONE-${threshold}`;
      results.push({
        id,
        milestone: {
          type: 'FAVORITES_MILESTONE',
          title: getMilestoneTitle('FAVORITES_MILESTONE', threshold),
          message: getMilestoneMessage('FAVORITES_MILESTONE', threshold),
          value: threshold,
          milestoneId: id,
          badge: `${threshold} Favorites`,
          profileSection: 'achievements',
        },
      });
    }
  }

  if (progress.perfectRatings >= 1) {
    const id = 'PERFECT_RATING-10';
    results.push({
      id,
      milestone: {
        type: 'PERFECT_RATING',
        title: getMilestoneTitle('PERFECT_RATING', 10),
        message: getMilestoneMessage('PERFECT_RATING', 10),
        value: 10,
        milestoneId: id,
        badge: '10.00 / 10',
        profileSection: 'achievements',
      },
    });
  }

  for (const drawer of state.top10Drawers) {
    if (drawer.entries.length >= 10) {
      const id = `TOP10_COMPLETE-${drawer.year}`;
      results.push({
        id,
        milestone: {
          type: 'TOP10_COMPLETE',
          title: getMilestoneTitle('TOP10_COMPLETE', drawer.year),
          message: getMilestoneMessage('TOP10_COMPLETE', drawer.year),
          value: drawer.year,
          milestoneId: id,
          badge: `${drawer.year} Top 10`,
          profileSection: 'achievements',
        },
      });
    }
  }

  if (state.watchingSince && progress.experience > 0) {
    const id = `ANNIVERSARY-${progress.experience}`;
    results.push({
      id,
      milestone: {
        type: 'ANNIVERSARY',
        title: getMilestoneTitle('ANNIVERSARY', progress.experience),
        message: getMilestoneMessage('ANNIVERSARY', progress.experience),
        value: progress.experience,
        milestoneId: id,
        badge: `${progress.experience} Years`,
        profileSection: 'title',
      },
    });
  }

  // 3. Achievement Showcase unlocks
  const unlockedCount = progress.achievements.filter((a) => a.unlocked).length;
  for (const ach of progress.achievements) {
    if (ach.unlocked) {
      const id = `ACHIEVEMENT-${ach.id}`;
      results.push({
        id,
        milestone: {
          type: 'ACHIEVEMENT',
          title: ach.name,
          message: ach.description,
          value: unlockedCount,
          milestoneId: id,
          badge: `${unlockedCount} / ${progress.achievements.length} Unlocked`,
          emoji: ach.emoji,
          category: ach.hidden ? 'Hidden' : ach.category,
          profileSection: 'achievements',
        },
      });
    }
  }

  // 4. Collection Personality unlocks
  for (const trait of progress.personalityTraits) {
    const id = `PERSONALITY-${trait.celebrationKey}`;
    results.push({
      id,
      milestone: {
        type: 'PERSONALITY',
        title: trait.name,
        message: trait.description,
        value: progress.personalityTraits.length,
        milestoneId: id,
        badge: trait.shortDesc,
        emoji: trait.emoji,
        profileSection: 'personality',
      },
    });
  }

  return results;
}

function baselineCelebratedState(state: AppState): AppState {
  const satisfiedIds = collectSatisfiedProfileCelebrations(state).map((item) => item.id);
  const merged = Array.from(new Set([...(state.celebratedMilestones || []), ...satisfiedIds]));
  return {
    ...state,
    celebratedMilestones: merged,
    milestoneQueue: [],
  };
}

export const initialState: AppState = {
  entries: [],
  genreTags: [...DEFAULT_GENRE_TAGS],
  actors: [],
  ongoing: [],
  favorites: [],
  ratings: [],
  top10Drawers: [],
  ongoingYear: new Date().getFullYear(),
  watchingSince: null,
  importMode: false,
  milestoneQueue: [],
  celebratedMilestones: [],
  droppedEntryIds: [],
  activeDays: [],
};

/** Migrate legacy status values and ensure entry timestamps exist */
function migrateEntry(e: Record<string, unknown>): Entry {
  let status = (e.status as string) || 'COMPLETE';
  // Legacy: INCOMPLETE -> COMPLETE
  if (status === 'INCOMPLETE') {
    status = 'COMPLETE';
  }
  // Ensure valid status
  if (!['COMPLETE', 'ONGOING', 'DROPPED', 'PLANNED'].includes(status)) {
    status = 'COMPLETE';
  }

  const season = typeof e.season === 'number' && Number.isInteger(e.season) && e.season >= 1
    ? e.season
    : undefined;
  const anthologyName = typeof e.anthologyName === 'string' && e.anthologyName.trim()
    ? e.anthologyName.trim()
    : undefined;
  const anthologySeason = typeof e.anthologySeason === 'number'
    && Number.isInteger(e.anthologySeason)
    && e.anthologySeason >= 0
    ? e.anthologySeason
    : undefined;
  const parentEntryId = typeof e.parentEntryId === 'string' && e.parentEntryId
    ? e.parentEntryId
    : undefined;
  const linkedReleaseMode = parentEntryId
    && (e.linkedReleaseMode === 'independent' || e.linkedReleaseMode === 'included')
    ? e.linkedReleaseMode as LinkedReleaseMode
    : undefined;
  const isAnthology = !parentEntryId && !!anthologyName && anthologySeason != null;
  const relationshipTypeValues: EntryRelationshipType[] = [
    'original',
    'continuation',
    'specialEpisode',
    'season',
    'spinOff',
    'adaptation',
    'sideStory',
  ];
  const relationshipType = parentEntryId
    ? relationshipTypeValues.includes(e.relationshipType as EntryRelationshipType)
      && e.relationshipType !== 'original'
      ? e.relationshipType as EntryRelationshipType
      : season == null ? 'continuation' : 'season'
    : !isAnthology && season != null ? 'season' : 'original';

  const episodeRatings = e.episodeRatings && typeof e.episodeRatings === 'object'
    ? Object.entries(e.episodeRatings as Record<string, unknown>).reduce<Record<string, EpisodeRating>>((result, [episode, raw]) => {
      if (!/^\d+$/.test(episode) || !raw || typeof raw !== 'object') return result;
      const data = raw as Record<string, unknown>;
      const legacyRating = typeof data.rating === 'number'
        ? Math.min(10, Math.max(1, data.rating))
        : null;
      const legacyCategoryValues = [
        'pacingFlow',
        'contentScript',
        'performanceChemistry',
        'plausibilityLogic',
      ]
        .map((field) => data[field])
        .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
      const legacyOverall = legacyRating ?? (
        legacyCategoryValues.length > 0
          ? legacyCategoryValues.reduce((sum, value) => sum + value, 0) / legacyCategoryValues.length
          : null
      );
      const yourRating = typeof data.yourRating === 'number'
        ? Math.min(10, Math.max(1, data.yourRating))
        : legacyOverall === null ? null : Math.min(10, Math.max(1, legacyOverall));
      if (yourRating === null) return result;
      result[episode] = {
        yourRating,
        ...(typeof data.commentary === 'string' && data.commentary.trim()
          ? { commentary: data.commentary.trim() }
          : {}),
      };
      return result;
    }, {})
    : undefined;

  return {
    ...(e as unknown as Entry),
    status: status as Entry['status'],
    poster: (e.poster as string) ?? null,
    type: isAnthology ? 'Series' : (e.type as 'Movie' | 'Series') || 'Series',
    season: isAnthology ? undefined : season,
    anthologyName: isAnthology ? anthologyName : undefined,
    anthologySeason: isAnthology ? anthologySeason : undefined,
    relationshipType,
    spinOffDirection: e.spinOffDirection === 'sequel' || e.spinOffDirection === 'prequel'
      ? e.spinOffDirection
      : undefined,
    specialNumber: typeof e.specialNumber === 'number' && Number.isInteger(e.specialNumber) && e.specialNumber > 0
      ? e.specialNumber
      : undefined,
    year: typeof e.year === 'number' ? e.year : new Date().getFullYear(),
    country: (e.country as string) || 'Unknown',
    title: (e.title as string) || 'Untitled',
    id: (e.id as string) || `bl_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    createdAt: typeof e.createdAt === 'number' ? e.createdAt : Date.now(),
    lastUpdatedAt: typeof e.lastUpdatedAt === 'number'
      ? e.lastUpdatedAt
      : (typeof e.createdAt === 'number' ? e.createdAt : Date.now()),
    parentEntryId,
    linkedReleaseMode,
    genres: migrateEntryGenreIds(e.genres as readonly string[] | undefined),
    ...(episodeRatings && Object.keys(episodeRatings).length > 0 ? { episodeRatings } : {}),
    ...(typeof e.totalEpisodes === 'number' && Number.isInteger(e.totalEpisodes) && e.totalEpisodes > 0
      ? { totalEpisodes: e.totalEpisodes }
      : {}),
    ...(typeof e.storylineRating === 'number' && Number.isFinite(e.storylineRating)
      ? { storylineRating: Math.min(10, Math.max(1, e.storylineRating)) }
      : {}),
    ...(typeof e.plannedTime === 'string' && /^\d{2}:\d{2}$/.test(e.plannedTime)
      ? { plannedTime: e.plannedTime }
      : {}),
  };
}

export function migrateGenreTags(raw: unknown): GenreTag[] {
  const defaultIds = new Set(DEFAULT_GENRE_TAGS.map((tag) => tag.id));
  const defaultNames = new Set(DEFAULT_GENRE_TAGS.map((tag) => normalizeGenreName(tag.name)));
  const absorbedNames = new Set([
    'coming-of-age',
    'university',
    'academic',
    'youth',
    'martial arts',
    'detective',
    'legal',
    'suspense',
    'survival',
    'magic',
    'paranormal',
    'science fiction',
    'post-apocalyptic',
  ]);
  const customTags: GenreTag[] = [];
  const seenNames = new Set([...defaultNames, ...absorbedNames]);
  const seenIds = new Set([...defaultIds, ...Object.keys(MERGED_GENRE_ID_MAP)]);

  if (Array.isArray(raw)) {
    raw.forEach((value) => {
      if (!value || typeof value !== 'object') return;
      const tag = value as Record<string, unknown>;
      const id = typeof tag.id === 'string' ? tag.id.trim() : '';
      const name = typeof tag.name === 'string' ? tag.name.trim() : '';
      const color = typeof tag.color === 'string'
        && (/^#[0-9a-f]{6}$/i.test(tag.color) || /^hsl\(\d{1,3}\s+\d{1,3}%\s+\d{1,3}%\)$/i.test(tag.color))
        ? tag.color
        : '';
      if (!id || !name || !color || defaultIds.has(id)) return;
      const normalizedName = normalizeGenreName(name);
      if (seenIds.has(id) || seenNames.has(normalizedName)) return;
      seenIds.add(id);
      seenNames.add(normalizedName);
      customTags.push({ id, name, color, custom: true });
    });
  }

  return [...DEFAULT_GENRE_TAGS, ...customTags];
}

function migrateSpecialEpisode(raw: unknown, index: number): SpecialEpisode | null {
  if (!raw || typeof raw !== 'object') return null;
  const special = raw as Record<string, unknown>;
  const releaseDate = typeof special.releaseDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(special.releaseDate)
    ? special.releaseDate
    : '';
  const specialNumber = typeof special.specialNumber === 'number'
    ? Math.max(1, Math.floor(special.specialNumber))
    : 0;
  const title = typeof special.title === 'string' ? special.title.trim() : '';
  if (!releaseDate || !specialNumber || !title) return null;

  return {
    id: typeof special.id === 'string' && special.id
      ? special.id
      : `special_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 7)}`,
    specialNumber,
    title,
    releaseDate,
    ...(typeof special.releaseTime === 'string' && /^\d{2}:\d{2}$/.test(special.releaseTime)
      ? { releaseTime: special.releaseTime }
      : {}),
    watched: Boolean(special.watched),
  };
}

function migrateActor(raw: unknown, index: number): Actor | null {
  if (!raw || typeof raw !== 'object') return null;
  const actor = raw as Record<string, unknown>;
  const name = typeof actor.name === 'string' ? actor.name.trim() : '';
  if (!name) return null;

  const filmography = Array.isArray(actor.filmography)
    ? actor.filmography
      .filter((credit): credit is Record<string, unknown> => Boolean(credit) && typeof credit === 'object')
      .map((credit) => {
        const entryId = typeof credit.entryId === 'string' ? credit.entryId : '';
        if (!entryId) return null;
        const role = credit.role === 'SUPPORTING' ? 'SUPPORTING' : 'MAIN';
        return {
          entryId,
          character: typeof credit.character === 'string' ? credit.character.trim() : '',
          role,
        } satisfies ActorCredit;
      })
      .filter((credit): credit is ActorCredit => credit !== null)
    : [];

  return {
    id: typeof actor.id === 'string' && actor.id
      ? actor.id
      : `actor_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 8)}`,
    photo: typeof actor.photo === 'string' ? actor.photo : null,
    name,
    nationality: typeof actor.nationality === 'string' && actor.nationality.trim()
      ? actor.nationality.trim()
      : 'Other',
    birthDate: typeof actor.birthDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(actor.birthDate)
      ? actor.birthDate
      : '',
    filmography,
  };
}

export function migrateOngoing(o: Record<string, unknown>): OngoingEntry | null {
  if (typeof o.entryId !== 'string' || !o.entryId) return null;

  const airDays = Array.isArray(o.airDays)
    ? o.airDays.filter((day): day is AirDay => AIR_DAYS.includes(day as AirDay))
    : [];

  return {
    entryId: o.entryId,
    currentEpisode: typeof o.currentEpisode === 'number' ? Math.max(0, o.currentEpisode) : 0,
    totalEpisodes: typeof o.totalEpisodes === 'number' ? Math.max(1, o.totalEpisodes) : 1,
    airDays: airDays.length > 0 ? airDays : ['Monday'],
    ...(typeof o.firstAirDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.firstAirDate)
      ? { firstAirDate: o.firstAirDate }
      : {}),
    ...(typeof o.airTime === 'string' && /^\d{2}:\d{2}$/.test(o.airTime)
      ? { airTime: o.airTime }
      : {}),
    premiereEpisodeCount: typeof o.premiereEpisodeCount === 'number'
      ? Math.max(1, Math.floor(o.premiereEpisodeCount))
      : 1,
    trackingMode: o.trackingMode === 'calendar' ? 'calendar' as OngoingTrackingMode : 'recurring',
    releaseDates: Array.isArray(o.releaseDates)
      ? o.releaseDates.filter(
          (date): date is string =>
            typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date),
        ).sort()
      : [],
    specialEpisodes: Array.isArray(o.specialEpisodes)
      ? o.specialEpisodes
        .map((special, index) => migrateSpecialEpisode(special, index))
        .filter((special): special is SpecialEpisode => special !== null)
      : [],
  };
}

function validateData(data: unknown): AppState {
  if (!data || typeof data !== 'object') return { ...initialState };
  const d = data as Record<string, unknown>;
  const entries = Array.isArray(d.entries) ? d.entries : [];
  const genreTags = migrateGenreTags(d.genreTags);
  const genreIds = new Set(genreTags.map((tag) => tag.id));
  const actors = Array.isArray(d.actors)
    ? d.actors
      .map((actor, index) => migrateActor(actor, index))
      .filter((actor): actor is Actor => actor !== null)
    : [];
  const ongoing = Array.isArray(d.ongoing) ? d.ongoing : [];
  const favorites = Array.isArray(d.favorites) ? d.favorites : [];
  // Older backups kept evaluation data inside favorites. Preserve it as the
  // initial rating set when the new independent ratings collection is absent.
  const ratings = Array.isArray(d.ratings) ? d.ratings : favorites;
  const top10Drawers = Array.isArray(d.top10Drawers) ? d.top10Drawers : [];
  const ongoingYear = typeof d.ongoingYear === 'number' ? d.ongoingYear : new Date().getFullYear();
  const watchingSince = typeof d.watchingSince === 'number' ? d.watchingSince : null;

  // Migrate milestone-related fields
  const celebratedMilestones = Array.isArray(d.celebratedMilestones) ? d.celebratedMilestones as string[] : [];
  const savedDroppedIds = Array.isArray(d.droppedEntryIds) ? d.droppedEntryIds as string[] : [];
  const activeDays = Array.isArray(d.activeDays) ? d.activeDays as string[] : [];

  const migratedEntriesRaw = entries.map((e: Record<string, unknown>) => {
    const entry = migrateEntry(e);
    const migratedGenres = migrateEntryGenreIds(entry.genres);
    return {
      ...entry,
      ...(migratedGenres ? { genres: migratedGenres.filter((genreId) => genreIds.has(genreId)) } : {}),
    };
  });
  const entriesById = new Map<string, Entry>(
    migratedEntriesRaw.map((entry) => [entry.id, entry] as const),
  );
  const migratedEntries: Entry[] = migratedEntriesRaw.map((entry): Entry =>
    entry.parentEntryId
      && entriesById.has(entry.parentEntryId)
      && canLinkToParent(migratedEntriesRaw, entry.id, entry.parentEntryId)
      ? entry
      : {
          ...entry,
          parentEntryId: undefined,
          linkedReleaseMode: undefined,
          relationshipType: entry.season == null ? 'original' : 'season',
          spinOffDirection: undefined,
        },
  );

  const migratedOngoing = ongoing
    .map((o) => migrateOngoing(o as Record<string, unknown>))
    .filter((o): o is OngoingEntry => o !== null);
  const migratedSpecialEntries: Entry[] = [];
  const convertedSpecialParentIds = new Set<string>();
  const legacySpecialSchedules: OngoingEntry[] = [];
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  for (const ongoingEntry of migratedOngoing) {
    if (ongoingEntry.specialEpisodes?.length) {
      const parent = migratedEntries.find((entry) => entry.id === ongoingEntry.entryId);
      if (parent) {
        convertedSpecialParentIds.add(parent.id);
        for (const special of ongoingEntry.specialEpisodes) {
          const specialYear = Number(special.releaseDate.slice(0, 4));
          if (migratedEntries.some((entry) => isSameEntryIdentity(entry, {
            title: special.title,
            type: parent.type,
            year: specialYear,
            country: parent.country,
            season: undefined,
            specialNumber: special.specialNumber,
            parentEntryId: parent.id,
            relationshipType: 'specialEpisode',
          }))) continue;
          let id = `linked_special_${parent.id}_${special.id}`;
          let suffix = 1;
          while (migratedEntries.some((entry) => entry.id === id)
            || migratedSpecialEntries.some((entry) => entry.id === id)) {
            id = `linked_special_${parent.id}_${special.id}_${suffix++}`;
          }
          const status: Entry['status'] = special.watched
            ? 'COMPLETE'
            : special.releaseDate > today ? 'PLANNED' : 'ONGOING';
          const timestamp = Math.max(Date.now(), parent.createdAt || 0);
          migratedSpecialEntries.push({
            id,
            title: special.title,
            type: parent.type,
            relationshipType: 'specialEpisode',
            specialNumber: special.specialNumber,
            parentEntryId: parent.id,
            linkedReleaseMode: 'included',
            poster: parent.poster,
            year: specialYear,
            country: parent.country,
            status,
            createdAt: timestamp,
            lastUpdatedAt: timestamp,
            plannedDate: special.releaseDate,
            ...(special.releaseTime ? { plannedTime: special.releaseTime } : {}),
          });
          if (!special.watched) {
            legacySpecialSchedules.push({
              entryId: id,
              currentEpisode: 0,
              totalEpisodes: 1,
              airDays: ['Monday'],
              firstAirDate: special.releaseDate,
              ...(special.releaseTime ? { airTime: special.releaseTime } : {}),
              premiereEpisodeCount: 1,
              trackingMode: 'calendar',
              releaseDates: [special.releaseDate],
              specialEpisodes: [],
            });
          }
        }
      }
    }
  }
  const allMigratedEntries = [...migratedEntries, ...migratedSpecialEntries];
  const normalizedOngoing = migratedOngoing.map((item) =>
    convertedSpecialParentIds.has(item.entryId)
      ? { ...item, specialEpisodes: [] }
      : item,
  );

  // Clean up: remove favorites for dropped entries
  const favoritesRaw = favorites as unknown as Record<string, unknown>[];

  const validFavorites = favoritesRaw
    .filter((f) => {
      const entry = allMigratedEntries.find((e: Entry) => e.id === f.entryId);
      return entry && entry.status !== 'DROPPED';
    })
    .map((f) => ({
      entryId: (f.entryId as string) || '',
      storyline: typeof f.storyline === 'number' ? f.storyline : 5,
      acting: typeof f.acting === 'number' ? f.acting : 5,
      music: typeof f.music === 'number' ? f.music : 5,
      chemistry: typeof f.chemistry === 'number' ? f.chemistry : 5,
      production: typeof f.production === 'number'
        ? f.production
        : (typeof f.cinematography === 'number' ? f.cinematography : 5),
      cinematography: typeof f.cinematography === 'number' ? f.cinematography : 5,
      originality: Boolean(f.originality),
      characterDepth: Boolean(f.characterDepth),
      relationshipDynamics: Boolean(f.relationshipDynamics),
      outstandingChemistry: Boolean(f.outstandingChemistry),
      naturalSkinship: Boolean(f.naturalSkinship),
      secondaryCouple: Boolean(f.secondaryCouple),
      soundtrack: Boolean(f.soundtrack),
      cinematographyBonus: Boolean(f.cinematographyBonus),
      emotionalImpact: Boolean(f.emotionalImpact),
      ending: Boolean(f.ending),
      comfortAura: Boolean(f.comfortAura),
      rewatchValue: Boolean(f.rewatchValue),
      flowAndPacing: Boolean(f.flowAndPacing),
      gapPenalty: typeof f.gapPenalty === 'number' ? f.gapPenalty : 0,
      overallRating: typeof f.overallRating === 'number' ? f.overallRating : 5.0,
      ...(typeof f.ratedAt === 'number' && Number.isFinite(f.ratedAt) ? { ratedAt: f.ratedAt } : {}),
    })) as unknown as FavoriteEntry[];
  const recalculatedFavorites = validFavorites.map((favorite) => {
    const entry = allMigratedEntries.find((candidate) => candidate.id === favorite.entryId);
    const next = {
      ...favorite,
      storyline: getEffectiveStorylineRating(entry) ?? favorite.storyline,
      gapPenalty: 0,
      overallRating: 0,
    };
    next.gapPenalty = calculateEvaluationDeduction(next);
    next.overallRating = calculateOverallRating(next);
    return next;
  });

  const validRatings = (ratings as unknown as Record<string, unknown>[])
    .filter((r) => allMigratedEntries.some((e: Entry) => e.id === r.entryId))
    .map((r) => ({
      entryId: (r.entryId as string) || '',
      storyline: typeof r.storyline === 'number' ? r.storyline : 5,
      acting: typeof r.acting === 'number' ? r.acting : 5,
      music: typeof r.music === 'number' ? r.music : 5,
      chemistry: typeof r.chemistry === 'number' ? r.chemistry : 5,
      production: typeof r.production === 'number'
        ? r.production
        : (typeof r.cinematography === 'number' ? r.cinematography : 5),
      cinematography: typeof r.cinematography === 'number' ? r.cinematography : 5,
      originality: Boolean(r.originality),
      characterDepth: Boolean(r.characterDepth),
      relationshipDynamics: Boolean(r.relationshipDynamics),
      outstandingChemistry: Boolean(r.outstandingChemistry),
      naturalSkinship: Boolean(r.naturalSkinship),
      secondaryCouple: Boolean(r.secondaryCouple),
      soundtrack: Boolean(r.soundtrack),
      cinematographyBonus: Boolean(r.cinematographyBonus),
      emotionalImpact: Boolean(r.emotionalImpact),
      ending: Boolean(r.ending),
      comfortAura: Boolean(r.comfortAura),
      rewatchValue: Boolean(r.rewatchValue),
      flowAndPacing: Boolean(r.flowAndPacing),
      gapPenalty: typeof r.gapPenalty === 'number' ? r.gapPenalty : 0,
      overallRating: typeof r.overallRating === 'number' ? r.overallRating : 5.0,
      ...(typeof r.ratedAt === 'number' && Number.isFinite(r.ratedAt) ? { ratedAt: r.ratedAt } : {}),
    })) as unknown as FavoriteEntry[];
  const recalculatedRatings = validRatings.map((rating) => {
    const entry = allMigratedEntries.find((candidate) => candidate.id === rating.entryId);
    const next = {
      ...rating,
      storyline: getEffectiveStorylineRating(entry) ?? rating.storyline,
      gapPenalty: 0,
      overallRating: 0,
    };
    next.gapPenalty = calculateEvaluationDeduction(next);
    next.overallRating = calculateOverallRating(next);
    return next;
  });

  // Clean up: remove top10 entries for dropped entries
  const validTop10Drawers = (top10Drawers as unknown as Record<string, unknown>[]).map((td) => ({
    year: typeof td.year === 'number' ? td.year : new Date().getFullYear(),
    entries: (Array.isArray(td.entries) ? (td.entries as unknown as Record<string, unknown>[]) : [])
      .filter((e) => {
        const entry = allMigratedEntries.find((en: Entry) => en.id === e.entryId);
        return entry && entry.status !== 'DROPPED';
      })
      .map((e) => ({
        entryId: (e.entryId as string) || '',
        rank: typeof e.rank === 'number' ? e.rank : 1
      }))
  })) as unknown as Top10Drawer[];

  const currentDroppedIds = allMigratedEntries
    .filter((entry) => entry.status === 'DROPPED')
    .map((entry) => entry.id);
  const droppedEntryIds = Array.from(new Set([...savedDroppedIds, ...currentDroppedIds]));

  return {
    entries: allMigratedEntries as unknown as Entry[],
    genreTags,
    actors,
    ongoing: [...normalizedOngoing, ...legacySpecialSchedules],
    favorites: recalculatedFavorites,
    ratings: recalculatedRatings,
    top10Drawers: validTop10Drawers,
    ongoingYear,
    watchingSince,
    importMode: false,
    milestoneQueue: [],
    celebratedMilestones,
    droppedEntryIds,
    activeDays,
  };
}

/* ============================================================
   Milestone Checking Logic
   ============================================================ */

function checkMilestoneThreshold(
  type: MilestoneType,
  value: number,
  celebrated: string[],
): Milestone | null {
  const thresholds = MILESTONE_THRESHOLDS[type];
  if (!thresholds) return null;

  for (const threshold of thresholds) {
    if (value >= threshold) {
      const milestoneId = `${type}-${threshold}`;
      if (!celebrated.includes(milestoneId)) {
        return {
          type,
          title: getMilestoneTitle(type, threshold),
          message: getMilestoneMessage(type, threshold),
          value: threshold,
        };
      }
    }
  }
  return null;
}

function nextEntryTimestamp(entries: Entry[]): number {
  const latestTimestamp = entries.reduce(
    (latest, entry) => Math.max(latest, entry.lastUpdatedAt || entry.createdAt || 0),
    0,
  );
  return Math.max(Date.now(), latestTimestamp + 1);
}

function createOngoingFromPlanned(entry: Entry): OngoingEntry {
  return {
    entryId: entry.id,
    currentEpisode: 0,
    totalEpisodes: 1,
    airDays: [getCurrentDay() as AirDay],
    firstAirDate: entry.plannedDate,
    airTime: entry.plannedTime || '00:00',
    trackingMode: 'calendar',
    releaseDates: [entry.plannedDate as string],
    premiereEpisodeCount: 1,
  };
}

function touchEntry(entries: Entry[], entryId: string): Entry[] {
  const timestamp = nextEntryTimestamp(entries);
  return entries.map((entry) =>
    entry.id === entryId ? { ...entry, lastUpdatedAt: timestamp } : entry,
  );
}

function entryContentChanged(previous: Entry, next: Entry): boolean {
  return previous.title !== next.title
    || previous.type !== next.type
    || previous.year !== next.year
    || previous.country !== next.country
    || previous.status !== next.status
    || previous.poster !== next.poster
    || previous.season !== next.season
    || previous.anthologyName !== next.anthologyName
    || previous.anthologySeason !== next.anthologySeason
    || previous.relationshipType !== next.relationshipType
    || previous.spinOffDirection !== next.spinOffDirection
    || previous.specialNumber !== next.specialNumber
    || previous.parentEntryId !== next.parentEntryId
    || previous.linkedReleaseMode !== next.linkedReleaseMode
    || previous.plannedDate !== next.plannedDate
    || previous.plannedTime !== next.plannedTime
    || previous.totalEpisodes !== next.totalEpisodes
    || previous.storylineRating !== next.storylineRating
    || JSON.stringify(previous.genres || []) !== JSON.stringify(next.genres || []);
}

function recalculateEvaluationWithStoryline(evaluation: FavoriteEntry, storyline: number): FavoriteEntry {
  const updated: FavoriteEntry = {
    ...evaluation,
    storyline,
    gapPenalty: calculateEvaluationDeduction(evaluation),
    overallRating: 0,
    ratedAt: Date.now(),
  };
  updated.overallRating = calculateOverallRating(updated);
  return updated;
}

function evaluationChanged(previous: FavoriteEntry | undefined, next: FavoriteEntry): boolean {
  if (!previous) return true;
  return previous.storyline !== next.storyline
    || previous.acting !== next.acting
    || previous.music !== next.music
    || previous.chemistry !== next.chemistry
    || previous.production !== next.production
    || previous.cinematography !== next.cinematography
    || previous.originality !== next.originality
    || previous.characterDepth !== next.characterDepth
    || previous.relationshipDynamics !== next.relationshipDynamics
    || previous.outstandingChemistry !== next.outstandingChemistry
    || previous.naturalSkinship !== next.naturalSkinship
    || previous.secondaryCouple !== next.secondaryCouple
    || previous.soundtrack !== next.soundtrack
    || previous.cinematographyBonus !== next.cinematographyBonus
    || previous.emotionalImpact !== next.emotionalImpact
    || previous.ending !== next.ending
    || previous.comfortAura !== next.comfortAura
    || previous.rewatchValue !== next.rewatchValue
    || previous.gapPenalty !== next.gapPenalty
    || previous.overallRating !== next.overallRating;
}

function ongoingChanged(previous: OngoingEntry | undefined, next: OngoingEntry): boolean {
  if (!previous) return true;
  return previous.currentEpisode !== next.currentEpisode
    || previous.totalEpisodes !== next.totalEpisodes
    || previous.trackingMode !== next.trackingMode
    || previous.firstAirDate !== next.firstAirDate
    || previous.airTime !== next.airTime
    || previous.premiereEpisodeCount !== next.premiereEpisodeCount
    || previous.airDays.join('|') !== next.airDays.join('|')
    || (previous.releaseDates || []).join('|') !== (next.releaseDates || []).join('|')
    || JSON.stringify(previous.specialEpisodes || []) !== JSON.stringify(next.specialEpisodes || []);
}

function hasDuplicateEntry(entries: Entry[], candidate: Entry, excludeId?: string): boolean {
  return entries.some((entry) =>
    entry.id !== (excludeId || candidate.id) &&
    isSameEntryIdentity(entry, candidate),
  );
}

function canLinkToParent(entries: Entry[], childId: string, parentId: string): boolean {
  if (childId === parentId) return false;
  const entriesById = new Map(entries.map((entry) => [entry.id, entry]));
  let ancestor: Entry | undefined = entriesById.get(parentId);
  const visited = new Set<string>();
  while (ancestor) {
    if (ancestor.id === childId || visited.has(ancestor.id)) return false;
    visited.add(ancestor.id);
    ancestor = ancestor.parentEntryId ? entriesById.get(ancestor.parentEntryId) : undefined;
  }
  return entriesById.has(parentId);
}

function getEffectiveSeasonNumber(entry: Entry): number | undefined {
  if (entry.relationshipType === 'season' || entry.season != null) return entry.season ?? 1;
  if (
    entry.type === 'Series'
    && !entry.parentEntryId
    && (entry.relationshipType == null || entry.relationshipType === 'original')
  ) return 1;
  return undefined;
}

function hasValidSeasonParent(entries: Entry[], candidate: Entry): boolean {
  if (candidate.relationshipType !== 'season' || (candidate.season ?? 1) <= 1 || !candidate.parentEntryId) {
    return true;
  }
  const season = candidate.season ?? 1;
  const parent = entries.find((entry) => entry.id === candidate.parentEntryId);
  const parentSeason = parent ? getEffectiveSeasonNumber(parent) : undefined;
  return parentSeason != null && parentSeason < season;
}

function hasValidAnthologyMetadata(candidate: Entry): boolean {
  const hasAnthologyName = !!candidate.anthologyName?.trim();
  const hasAnthologySeason = candidate.anthologySeason != null;
  if (!hasAnthologyName && !hasAnthologySeason) return true;
  return !candidate.parentEntryId
    && candidate.type === 'Series'
    && candidate.season == null
    && hasAnthologyName
    && Number.isInteger(candidate.anthologySeason)
    && (candidate.anthologySeason ?? -1) >= 0;
}

export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'SET_STATE':
      return baselineCelebratedState({
        ...action.payload,
        droppedEntryIds: Array.from(new Set([
          ...(action.payload.droppedEntryIds ?? []),
          ...action.payload.entries.filter((e) => e.status === 'DROPPED').map((e) => e.id),
        ])),
        activeDays: action.payload.activeDays ?? state.activeDays ?? [],
      });

    case 'PROMOTE_PLANNED_ENTRIES': {
      const plannedEntries = state.entries.filter(
        (entry) => entry.status === 'PLANNED'
          && entry.plannedDate
          && isDateOnlyOnOrBefore(entry.plannedDate),
      );
      if (plannedEntries.length === 0) return state;

      const timestamp = nextEntryTimestamp(state.entries);
      const promotedIds = new Set(plannedEntries.map((entry) => entry.id));
      const entries = state.entries.map((entry) => {
        if (!promotedIds.has(entry.id)) return entry;
        return {
          ...entry,
          status: 'ONGOING' as const,
          lastUpdatedAt: timestamp,
        };
      });
      let ongoing = [...state.ongoing];

      plannedEntries.forEach((entry) => {
        const existing = ongoing.find((item) => item.entryId === entry.id);
        if (!existing) {
          ongoing.push(createOngoingFromPlanned(entry));
        }
      });

      return { ...state, entries, ongoing };
    }

    case 'ADD_ENTRY': {
      if (!hasValidAnthologyMetadata(action.payload)) return state;
      if (hasDuplicateEntry(state.entries, action.payload)) return state;
      if (!hasValidSeasonParent(state.entries, action.payload)) return state;
      if (action.payload.parentEntryId
        && !canLinkToParent(state.entries, action.payload.id, action.payload.parentEntryId)) return state;
      const entry = {
        ...action.payload,
        lastUpdatedAt: nextEntryTimestamp(state.entries),
      };
      let ongoing = state.ongoing;
      if (entry.status === 'ONGOING') {
        const o: OngoingEntry = {
          entryId: entry.id,
          currentEpisode: 0,
          totalEpisodes: 1,
          airDays: [getCurrentDay() as AirDay]
        };
        ongoing = [...state.ongoing, o];
      }
      const droppedEntryIds = entry.status === 'DROPPED'
        ? Array.from(new Set([...(state.droppedEntryIds ?? []), entry.id]))
        : state.droppedEntryIds ?? [];
      return { ...state, entries: [...state.entries, entry], ongoing, droppedEntryIds };
    }

    case 'ADD_GENRE_TAG': {
      const name = action.payload.name.trim();
      if (!name
        || state.genreTags.some((tag) =>
          tag.id === action.payload.id
          || normalizeGenreName(tag.name) === normalizeGenreName(name),
        )) return state;
      return {
        ...state,
        genreTags: [...state.genreTags, { ...action.payload, name }],
      };
    }

    case 'DELETE_GENRE_TAG': {
      const tag = state.genreTags.find((item) => item.id === action.payload);
      if (!tag?.custom) return state;
      const timestamp = nextEntryTimestamp(state.entries);
      return {
        ...state,
        genreTags: state.genreTags.filter((item) => item.id !== action.payload),
        entries: state.entries.map((entry) => {
          if (!entry.genres?.includes(action.payload)) return entry;
          return {
            ...entry,
            genres: (entry.genres ?? []).filter((genreId) => genreId !== action.payload),
            lastUpdatedAt: timestamp,
          };
        }),
      };
    }

    case 'ADD_ACTOR':
      if (state.actors.some((actor) => actor.name.trim().toLocaleLowerCase() === action.payload.name.trim().toLocaleLowerCase())) {
        return state;
      }
      return { ...state, actors: [...state.actors, action.payload] };

    case 'UPDATE_ACTOR':
      return {
        ...state,
        actors: state.actors.map((actor) => actor.id === action.payload.id ? action.payload : actor),
      };

    case 'DELETE_ACTOR':
      return { ...state, actors: state.actors.filter((actor) => actor.id !== action.payload) };

    case 'UPDATE_ACTOR_CREDIT': {
      const { actorId, entryId, character, role } = action.payload;
      return {
        ...state,
        actors: state.actors.map((actor) => {
          if (actor.id !== actorId) return actor;
          const existingCredit = actor.filmography.find((credit) => credit.entryId === entryId);
          const nextCredit: ActorCredit = { entryId, character: character.trim(), role: role as ActorRole };
          return {
            ...actor,
            filmography: existingCredit
              ? actor.filmography.map((credit) => credit.entryId === entryId ? nextCredit : credit)
              : [...actor.filmography, nextCredit],
          };
        }),
      };
    }

    case 'REMOVE_ACTOR_CREDIT': {
      const { actorId, entryId } = action.payload;
      return {
        ...state,
        actors: state.actors.map((actor) => actor.id === actorId
          ? { ...actor, filmography: actor.filmography.filter((credit) => credit.entryId !== entryId) }
          : actor),
      };
    }

    case 'BULK_ADD_ACTOR_CREDITS': {
      const actorIds = new Set(action.payload.actorIds);
      const entryIds = [...new Set(action.payload.entryIds)];
      return {
        ...state,
        actors: state.actors.map((actor) => {
          if (!actorIds.has(actor.id)) return actor;
          const existingEntryIds = new Set(actor.filmography.map((credit) => credit.entryId));
          const newCredits: ActorCredit[] = entryIds
            .filter((entryId) => !existingEntryIds.has(entryId))
            .map((entryId) => ({ entryId, character: '', role: action.payload.role }));
          return newCredits.length > 0
            ? { ...actor, filmography: [...actor.filmography, ...newCredits] }
            : actor;
        }),
      };
    }

    case 'UPDATE_ENTRY': {
      const oldEntry = state.entries.find(e => e.id === action.payload.id);
      if (!oldEntry) return state;
      if (!hasValidAnthologyMetadata(action.payload)) return state;
      if (hasDuplicateEntry(state.entries, action.payload, action.payload.id)) return state;
      if (!hasValidSeasonParent(state.entries, action.payload)) return state;
      const parentEntryId = action.payload.parentEntryId;
      if (parentEntryId
        && !canLinkToParent(state.entries, action.payload.id, parentEntryId)) return state;
      const previousOngoing = state.ongoing.find((ongoing) => ongoing.entryId === oldEntry.id);
      // Episode ratings have their own UPDATE_EPISODE_RATING action. Generic
      // entry edits must not overwrite them with stale or incomplete form data.
      const nextPayload: Entry = {
        ...action.payload,
        ...(action.payload.totalEpisodes == null
          ? oldEntry.totalEpisodes != null
            ? { totalEpisodes: oldEntry.totalEpisodes }
            : oldEntry.status === 'ONGOING'
              && action.payload.status === 'COMPLETE'
              && previousOngoing
              ? { totalEpisodes: previousOngoing.totalEpisodes }
              : {}
          : {}),
        ...(action.payload.storylineRating == null && oldEntry.storylineRating != null
          ? { storylineRating: oldEntry.storylineRating }
          : {}),
        episodeRatings: oldEntry.episodeRatings,
      };
      const changed = entryContentChanged(oldEntry, nextPayload);
      const entry = changed
        ? { ...nextPayload, lastUpdatedAt: nextEntryTimestamp(state.entries) }
        : { ...nextPayload, lastUpdatedAt: oldEntry.lastUpdatedAt };
      const entries = state.entries.map(e => e.id === entry.id ? entry : e);
      let ongoing = state.ongoing;

      // Handle status change effects
      const hadOngoing = oldEntry?.status === 'ONGOING';
      const nowOngoing = entry.status === 'ONGOING';

      if (nowOngoing) {
        if (!state.ongoing.find(o => o.entryId === entry.id)) {
          const o: OngoingEntry = {
            entryId: entry.id,
            currentEpisode: 0,
            totalEpisodes: entry.totalEpisodes ?? 1,
            airDays: [getCurrentDay() as AirDay],
            firstAirDate: entry.plannedDate,
            airTime: entry.plannedTime || '00:00',
            trackingMode: entry.plannedDate ? 'calendar' : 'recurring',
            releaseDates: entry.plannedDate ? [entry.plannedDate] : [],
          };
          ongoing = [...state.ongoing, o];
        }
      } else if (hadOngoing && entry.status !== 'PLANNED') {
        ongoing = state.ongoing.filter(o => o.entryId !== entry.id);
      }

      // If status changed to DROPPED, remove from favorites and top10
      let favorites = state.favorites;
      let ratings = state.ratings;
      let top10Drawers = state.top10Drawers;
      if (entry.status === 'DROPPED' && oldEntry?.status !== 'DROPPED') {
        favorites = state.favorites.filter(f => f.entryId !== entry.id);
        ratings = state.ratings.filter(r => r.entryId !== entry.id);
        top10Drawers = state.top10Drawers.map(d => ({
          ...d,
          entries: d.entries.filter(e => e.entryId !== entry.id).map((e, i) => ({ ...e, rank: i + 1 }))
        }));
      }

      const droppedEntryIds = entry.status === 'DROPPED'
        ? Array.from(new Set([...(state.droppedEntryIds ?? []), entry.id]))
        : state.droppedEntryIds ?? [];

      return { ...state, entries, ongoing, favorites, ratings, top10Drawers, droppedEntryIds };
    }

    case 'DELETE_ENTRY': {
      const id = action.payload;
      return {
        ...state,
        // Keep linked releases when their parent is removed, but detach them
        // rather than leaving a broken parent reference.
        entries: state.entries
          .filter(e => e.id !== id)
          .map(e => e.parentEntryId === id
            ? {
                ...e,
                parentEntryId: undefined,
                linkedReleaseMode: undefined,
                relationshipType: e.season == null ? 'original' : 'season',
                specialNumber: undefined,
              }
            : e),
        ongoing: state.ongoing.filter(o => o.entryId !== id),
        favorites: state.favorites.filter(f => f.entryId !== id),
        ratings: state.ratings.filter(r => r.entryId !== id),
        top10Drawers: state.top10Drawers.map(d => ({
          ...d,
          entries: d.entries.filter(e => e.entryId !== id).map((e, i) => ({ ...e, rank: i + 1 }))
        }))
      };
    }

    case 'TOGGLE_FAVORITE': {
      const entryId = action.payload;
      const entry = state.entries.find(e => e.id === entryId);

      if (state.favorites.find(f => f.entryId === entryId)) {
        return {
          ...state,
          entries: touchEntry(state.entries, entryId),
          favorites: state.favorites.filter(f => f.entryId !== entryId),
        };
      }
      if (!entry || !isEligibleForFavoriteOrTop10(entry)) return state;
      const storyline = getEffectiveStorylineRating(entry) ?? 5;
      const newFav: FavoriteEntry = {
        entryId,
        storyline,
        acting: 5,
        music: 5,
        chemistry: 5,
        production: 5,
        cinematography: 5,
        originality: false,
        characterDepth: false,
        relationshipDynamics: false,
        outstandingChemistry: false,
        naturalSkinship: false,
        secondaryCouple: false,
        soundtrack: false,
        cinematographyBonus: false,
        emotionalImpact: false,
        ending: false,
        comfortAura: false,
        rewatchValue: false,
        flowAndPacing: false,
        gapPenalty: 0.7,
        overallRating: calculateOverallRating({
          storyline,
          acting: 5,
          music: 5,
          chemistry: 5,
          production: 5,
          cinematography: 5,
          originality: false,
          characterDepth: false,
          relationshipDynamics: false,
          outstandingChemistry: false,
          naturalSkinship: false,
          secondaryCouple: false,
          soundtrack: false,
          cinematographyBonus: false,
          emotionalImpact: false,
          ending: false,
          comfortAura: false,
          rewatchValue: false,
        })
      };
      return {
        ...state,
        entries: touchEntry(state.entries, entryId),
        favorites: [...state.favorites, newFav],
      };
    }

    case 'UPDATE_FAVORITE': {
      const favoriteEntry = state.entries.find((entry) => entry.id === action.payload.entryId);
      if (!favoriteEntry || !isEligibleForFavoriteOrTop10(favoriteEntry)) return state;
      const storyline = getEffectiveStorylineRating(favoriteEntry)
        ?? action.payload.storyline;
      const updated = {
        ...action.payload,
        storyline,
        gapPenalty: calculateEvaluationDeduction(action.payload),
        overallRating: 0,
        ratedAt: action.payload.ratedAt ?? Date.now(),
      };
      updated.overallRating = calculateOverallRating(updated);
      const existing = state.favorites.find(f => f.entryId === updated.entryId);
      return {
        ...state,
        entries: evaluationChanged(existing, updated)
          ? touchEntry(state.entries, updated.entryId)
          : state.entries,
        favorites: state.favorites.map(f => f.entryId === updated.entryId ? updated : f)
      };
    }

    case 'REMOVE_FAVORITE':
      return { ...state, favorites: state.favorites.filter(f => f.entryId !== action.payload) };

    case 'UPDATE_RATING': {
      const ratedEntry = state.entries.find((entry) => entry.id === action.payload.entryId);
      if (!ratedEntry || !isEligibleForFavoriteOrTop10(ratedEntry)) return state;
      const storyline = getEffectiveStorylineRating(ratedEntry)
        ?? action.payload.storyline;
      const updated = {
        ...action.payload,
        storyline,
        gapPenalty: calculateEvaluationDeduction(action.payload),
        overallRating: 0,
        ratedAt: action.payload.ratedAt ?? Date.now(),
      };
      updated.overallRating = calculateOverallRating(updated);
      const existing = state.ratings.find(r => r.entryId === updated.entryId);
      return {
        ...state,
        entries: evaluationChanged(existing, updated)
          ? touchEntry(state.entries, updated.entryId)
          : state.entries,
        ratings: existing
          ? state.ratings.map(r => r.entryId === updated.entryId ? updated : r)
          : [...state.ratings, updated],
      };
    }

    case 'REMOVE_RATING':
      return { ...state, ratings: state.ratings.filter(r => r.entryId !== action.payload) };

    case 'UPDATE_STORYLINE_RATING': {
      const { entryId, rating } = action.payload;
      if (rating !== undefined && (!Number.isFinite(rating) || rating < 1 || rating > 10)) return state;
      const existingEntry = state.entries.find((entry) => entry.id === entryId);
      if (!existingEntry) return state;

      const nextEntry = {
        ...existingEntry,
        ...(rating === undefined ? { storylineRating: undefined } : { storylineRating: rating }),
        lastUpdatedAt: nextEntryTimestamp(state.entries),
      };
      const effectiveStoryline = getEffectiveStorylineRating(nextEntry) ?? 5;
      return {
        ...state,
        entries: state.entries.map((entry) => entry.id === entryId ? nextEntry : entry),
        favorites: state.favorites.map((favorite) =>
          favorite.entryId === entryId
            ? recalculateEvaluationWithStoryline(favorite, effectiveStoryline)
            : favorite,
        ),
        ratings: state.ratings.map((entryRating) =>
          entryRating.entryId === entryId
            ? recalculateEvaluationWithStoryline(entryRating, effectiveStoryline)
            : entryRating,
        ),
      };
    }

    case 'UPDATE_EPISODE_RATING': {
      const { entryId, episodeNumber, rating } = action.payload;
      if (!Number.isInteger(episodeNumber) || episodeNumber < 1) return state;
      const existingEntry = state.entries.find((entry) => entry.id === entryId);
      if (!existingEntry) return state;

      const hadEpisodeRatings = Object.keys(existingEntry.episodeRatings || {}).length > 0;
      const episodeRatings = { ...(existingEntry.episodeRatings || {}) };
      if (rating === undefined) {
        delete episodeRatings[String(episodeNumber)];
      } else {
        episodeRatings[String(episodeNumber)] = {
          yourRating: Math.min(10, Math.max(1, rating.yourRating)),
          ...(rating.commentary?.trim() ? { commentary: rating.commentary.trim() } : {}),
        };
      }

      const nextEntry = {
        ...existingEntry,
        ...(Object.keys(episodeRatings).length > 0 ? { episodeRatings } : { episodeRatings: undefined }),
        lastUpdatedAt: nextEntryTimestamp(state.entries),
      };
      const nextProgress = getEpisodeProgress(episodeRatings);
      const effectiveStoryline = getEffectiveStorylineRating(nextEntry);
      return {
        ...state,
        entries: state.entries.map((entry) => entry.id === entryId ? nextEntry : entry),
        ...(effectiveStoryline !== null
          ? {
              favorites: state.favorites.map((favorite) =>
                favorite.entryId === entryId
                  ? recalculateEvaluationWithStoryline(favorite, effectiveStoryline)
                  : favorite,
              ),
              ratings: state.ratings.map((entryRating) =>
                entryRating.entryId === entryId
                  ? recalculateEvaluationWithStoryline(entryRating, effectiveStoryline)
                  : entryRating,
              ),
            }
          : {}),
        ongoing: state.ongoing.map((ongoing) =>
          ongoing.entryId === entryId
            ? { ...ongoing, currentEpisode: hadEpisodeRatings || nextProgress > 0 ? nextProgress : ongoing.currentEpisode }
            : ongoing,
        ),
      };
    }

    case 'UPDATE_ONGOING': {
      const existing = state.ongoing.find(o => o.entryId === action.payload.entryId);
      const entries = ongoingChanged(existing, action.payload)
        ? touchEntry(state.entries, action.payload.entryId)
        : state.entries;
      return existing
        ? {
            ...state,
            entries,
            ongoing: state.ongoing.map(o => o.entryId === action.payload.entryId ? action.payload : o),
          }
        : {
            ...state,
            entries,
            ongoing: [...state.ongoing, action.payload],
          };
    }

    case 'ADD_TO_TOP10': {
      const { year, entryId } = action.payload;
      const entry = state.entries.find(e => e.id === entryId);
      if (!entry || !isEligibleForFavoriteOrTop10(entry)) return state;

      let added = false;
      const top10Drawers = state.top10Drawers.map(d => {
          if (d.year === year && d.entries.length < 10 && !d.entries.find(e => e.entryId === entryId)) {
            const rank = d.entries.length + 1;
            added = true;
            return { ...d, entries: [...d.entries, { entryId, rank }] };
          }
          return d;
        });
      return added
        ? { ...state, entries: touchEntry(state.entries, entryId), top10Drawers }
        : state;
    }

    case 'REMOVE_FROM_TOP10': {
      const { year, entryId } = action.payload;
      return {
        ...state,
        top10Drawers: state.top10Drawers.map(d => {
          if (d.year === year) {
            const entries = d.entries.filter(e => e.entryId !== entryId).map((e, i) => ({ ...e, rank: i + 1 }));
            return { ...d, entries };
          }
          return d;
        })
      };
    }

    case 'REORDER_TOP10': {
      const { year, entries, updatedEntryId } = action.payload;
      const drawer = state.top10Drawers.find(d => d.year === year);
      if (!drawer) return state;
      const hasChanged = drawer.entries.some((entry, index) =>
        entry.entryId !== entries[index]?.entryId || entry.rank !== entries[index]?.rank,
      ) || drawer.entries.length !== entries.length;
      if (!hasChanged) return state;
      const idsToTouch = updatedEntryId
        ? [updatedEntryId]
        : entries
          .filter((entry, index) => entry.entryId !== drawer.entries[index]?.entryId)
          .map(entry => entry.entryId);
      const updatedEntries = idsToTouch.reduce(
        (currentEntries, entryId) => touchEntry(currentEntries, entryId),
        state.entries,
      );
      return {
        ...state,
        entries: updatedEntries,
        top10Drawers: state.top10Drawers.map(d =>
          d.year === year ? { ...d, entries: entries.map((e, i) => ({ ...e, rank: i + 1 })) } : d
        )
      };
    }

    case 'ADD_DRAWER': {
      const year = action.payload;
      return state.top10Drawers.find(d => d.year === year)
        ? state
        : { ...state, top10Drawers: [...state.top10Drawers, { year, entries: [] }].sort((a, b) => b.year - a.year) };
    }

    case 'DELETE_DRAWER':
      return { ...state, top10Drawers: state.top10Drawers.filter(d => d.year !== action.payload) };

    case 'IMPORT_DATA': {
      const validated = validateData(action.payload);
      return baselineCelebratedState(validated);
    }

    case 'SET_ONGOING_YEAR':
      return { ...state, ongoingYear: action.payload };

    case 'SET_WATCHING_SINCE':
      return { ...state, watchingSince: action.payload };

    case 'SET_IMPORT_MODE':
      return { ...state, importMode: action.payload };

    case 'PUSH_MILESTONE':
      return { ...state, milestoneQueue: [...state.milestoneQueue, action.payload] };

    case 'POP_MILESTONE':
      return { ...state, milestoneQueue: state.milestoneQueue.slice(1) };

    case 'CLEAR_MILESTONE_QUEUE':
      return { ...state, milestoneQueue: [] };

    case 'CELEBRATE_MILESTONE': {
      const milestoneId = action.payload;
      if (state.celebratedMilestones.includes(milestoneId)) return state;
      return {
        ...state,
        celebratedMilestones: [...state.celebratedMilestones, milestoneId],
      };
    }

    case 'CELEBRATE_MILESTONES_BATCH': {
      const incoming = action.payload.filter((id) => !state.celebratedMilestones.includes(id));
      if (incoming.length === 0) return state;
      return {
        ...state,
        celebratedMilestones: [...state.celebratedMilestones, ...incoming],
      };
    }

    case 'RECORD_ACTIVE_DAY': {
      const day = action.payload;
      const existing = state.activeDays ?? [];
      if (existing.includes(day)) return state;
      return {
        ...state,
        activeDays: [...existing, day],
      };
    }


    default:
      return state;
  }
}

// Legacy localStorage keys (for migration)
const LEGACY_STORAGE_KEY = 'bl-watchlist-data';
const LEGACY_VERSION = 1;

// Migrate data from localStorage to IndexedDB
async function migrateFromLocalStorage(): Promise<AppState | null> {
  try {
    const raw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed.version === LEGACY_VERSION && parsed.data) {
      const migrated = validateData(parsed.data);
      await saveToIndexedDB(migrated);
      try { localStorage.removeItem(LEGACY_STORAGE_KEY); } catch { /* ignore */ }
      console.log('[Migration] Successfully migrated data from localStorage to IndexedDB');
      return migrated;
    }
  } catch (err) {
    console.warn('[Migration] Failed to migrate from localStorage:', err);
  }
  return null;
}

// Load from IndexedDB (with localStorage migration fallback)
async function loadInitialState(): Promise<AppState> {
  const indexedDBData = await loadFromIndexedDB();
  const savedGenreTags = indexedDBData?.genreTags;
  const hasCustomGenres = Array.isArray(savedGenreTags) && savedGenreTags.some((tag) => tag?.custom);
  if (indexedDBData && (
    indexedDBData.entries.length > 0
    || indexedDBData.favorites.length > 0
    || indexedDBData.ratings.length > 0
    || hasCustomGenres
  )) {
    return validateData(indexedDBData);
  }
  const migrated = await migrateFromLocalStorage();
  if (migrated) return migrated;
  return { ...initialState };
}

/* ============================================================
   Extended App Context with Milestones
   ============================================================ */

interface AppContextValue {
  state: AppState;
  dispatch: React.Dispatch<AppAction>;
  isLoaded: boolean;
  getEntryById: (id: string) => Entry | undefined;
  getOngoingByEntryId: (id: string) => OngoingEntry | undefined;
  getFavoriteByEntryId: (id: string) => FavoriteEntry | undefined;
  getRatingByEntryId: (id: string) => FavoriteEntry | undefined;
  isFavorited: (id: string) => boolean;
  isInTop10: (id: string) => { year: number; rank: number } | null;
  checkMilestones: (type: MilestoneType, value: number) => void;
  celebrateMilestone: (milestone: Milestone) => void;
  dismissMilestone: () => void;
  dismissAllMilestones: () => void;
  currentMilestone: Milestone | null;
  milestoneQueueCount: number;
  currentCompletion: Entry | null;
  dismissCompletion: () => void;
  openCompletion: (entry: Entry) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [isLoaded, setIsLoaded] = React.useState(false);
  const [state, dispatch] = useReducer(appReducer, initialState);
  const [currentMilestone, setCurrentMilestone] = useState<Milestone | null>(null);
  const [currentCompletion, setCurrentCompletion] = useState<Entry | null>(null);
  const initialized = useRef(false);
  const previousEntries = useRef<Entry[] | null>(null);
  const celebratedSetRef = useRef<Set<string>>(new Set(state.celebratedMilestones));
  const lastStateCelebratedRef = useRef(state.celebratedMilestones);
  const recordedDayRef = useRef<string | null>(null);
  const prevImportModeRef = useRef(state.importMode);

  // Wrap dispatch to track wrapped activity as a fire-and-forget side effect
  const dispatchWithTracking = useCallback((action: AppAction) => {
    trackWrappedEvent(action, state as AppState).catch(() => {});
    dispatch(action);
  }, [state]);

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    loadInitialState().then(loaded => {
      if (loaded.entries.length > 0 || loaded.actors.length > 0 || loaded.favorites.length > 0 || loaded.ratings.length > 0) {
        dispatch({ type: 'SET_STATE', payload: loaded });
      }
      setIsLoaded(true);
    });
  }, []);

  useEffect(() => {
    if (!isLoaded) return;
    const timer = setTimeout(() => {
      saveToIndexedDB(state).catch(err => {
        console.warn('Auto-save failed:', err);
      });
    }, 500);
    return () => clearTimeout(timer);
  }, [state, isLoaded]);

  // Record today's calendar date once loaded (powers Daily Explorer achievement)
  useEffect(() => {
    if (!isLoaded || state.importMode) return;
    const today = getLocalDateKey();
    if (recordedDayRef.current === today) return;
    recordedDayRef.current = today;
    if (!(state.activeDays ?? []).includes(today)) {
      dispatch({ type: 'RECORD_ACTIVE_DAY', payload: today });
    }
  }, [isLoaded, state.importMode, state.activeDays]);

  // Planned entries with a release date become ongoing on the first render
  // after that local calendar date arrives. The interval also handles an app
  // that remains open across midnight.
  useEffect(() => {
    if (!isLoaded) return;
    const promotePlannedEntries = () => {
      const hasDuePlanned = state.entries.some(
        (entry) => entry.status === 'PLANNED' && entry.plannedDate && isDateOnlyOnOrBefore(entry.plannedDate),
      );
      if (hasDuePlanned) {
        dispatchWithTracking({ type: 'PROMOTE_PLANNED_ENTRIES' });
      }
    };

    promotePlannedEntries();
    const timer = window.setInterval(promotePlannedEntries, 60_000);
    return () => window.clearInterval(timer);
  }, [isLoaded, state.entries, dispatchWithTracking]);

  // Centralized Achievement Showcase, Collection Personality, Watcher Title, and Milestone observer
  useEffect(() => {
    if (!isLoaded) return;

    if (state.celebratedMilestones !== lastStateCelebratedRef.current) {
      lastStateCelebratedRef.current = state.celebratedMilestones;
      celebratedSetRef.current = new Set(state.celebratedMilestones);
    }

    // If importMode just ended or is active, baseline silently without firing popups
    if (state.importMode || prevImportModeRef.current) {
      prevImportModeRef.current = state.importMode;
      const satisfied = collectSatisfiedProfileCelebrations(state);
      const missingIds = satisfied
        .map((item) => item.id)
        .filter((id) => !celebratedSetRef.current.has(id));
      if (missingIds.length > 0) {
        missingIds.forEach((id) => celebratedSetRef.current.add(id));
        dispatch({ type: 'CELEBRATE_MILESTONES_BATCH', payload: missingIds });
      }
      return;
    }

    const satisfied = collectSatisfiedProfileCelebrations(state);
    const newlyUnlocked = satisfied.filter((item) => !celebratedSetRef.current.has(item.id));
    if (newlyUnlocked.length === 0) return;

    const newIds = newlyUnlocked.map((item) => item.id);
    newIds.forEach((id) => celebratedSetRef.current.add(id));
    dispatch({ type: 'CELEBRATE_MILESTONES_BATCH', payload: newIds });
    for (const item of newlyUnlocked) {
      dispatch({ type: 'PUSH_MILESTONE', payload: item.milestone });
    }
  }, [isLoaded, state]);

  // Observe completion celebrations first and defer milestone queue popping while
  // CompletionCelebrationModal is open or just triggered.
  useEffect(() => {
    if (!isLoaded) return;

    let justCompleted = false;
    if (!previousEntries.current) {
      previousEntries.current = state.entries;
    } else {
      const newlyCompleted = state.entries.find((entry) => {
        if (entry.status !== 'COMPLETE') return false;
        const previous = previousEntries.current?.find((item) => item.id === entry.id);
        return !previous || previous.status !== 'COMPLETE';
      });
      previousEntries.current = state.entries;

      if (newlyCompleted && !state.importMode) {
        justCompleted = true;
        setCurrentCompletion(newlyCompleted);
      }
    }

    if (!justCompleted && state.milestoneQueue.length > 0 && !currentMilestone && !currentCompletion) {
      const next = state.milestoneQueue[0];
      setCurrentMilestone(next);
      dispatch({ type: 'POP_MILESTONE' });
    }
  }, [isLoaded, state.entries, state.importMode, state.milestoneQueue, currentMilestone, currentCompletion]);

  const getEntryById = useCallback((id: string) => state.entries.find(e => e.id === id), [state.entries]);
  const getOngoingByEntryId = useCallback((id: string) => state.ongoing.find(o => o.entryId === id), [state.ongoing]);
  const getFavoriteByEntryId = useCallback((id: string) => state.favorites.find(f => f.entryId === id), [state.favorites]);
  const getRatingByEntryId = useCallback((id: string) => state.ratings.find(r => r.entryId === id), [state.ratings]);
  const isFavorited = useCallback((id: string) => state.favorites.some(f => f.entryId === id), [state.favorites]);
  const isInTop10 = useCallback((id: string) => {
    for (const drawer of state.top10Drawers) {
      const entry = drawer.entries.find(e => e.entryId === id);
      if (entry) return { year: drawer.year, rank: entry.rank };
    }
    return null;
  }, [state.top10Drawers]);

  // Check if a milestone threshold was crossed
  const checkMilestones = useCallback((type: MilestoneType, value: number) => {
    const celebrated = Array.from(celebratedSetRef.current);
    let milestone: Milestone | null = null;

    if (type === 'PERFECT_RATING' && value >= 10.0) {
      const id = 'PERFECT_RATING-10';
      if (!celebratedSetRef.current.has(id)) {
        milestone = {
          type: 'PERFECT_RATING',
          title: getMilestoneTitle('PERFECT_RATING', 10),
          message: getMilestoneMessage('PERFECT_RATING', 10),
          value: 10,
          milestoneId: id,
          badge: '10.00 / 10',
          profileSection: 'achievements',
        };
      }
    } else if (type === 'TOP10_COMPLETE') {
      const id = `TOP10_COMPLETE-${value}`;
      if (!celebratedSetRef.current.has(id)) {
        milestone = {
          type: 'TOP10_COMPLETE',
          title: getMilestoneTitle('TOP10_COMPLETE', value),
          message: getMilestoneMessage('TOP10_COMPLETE', value),
          value,
          milestoneId: id,
          badge: `${value} Top 10`,
          profileSection: 'achievements',
        };
      }
    } else if (type === 'ANNIVERSARY') {
      if (state.watchingSince) {
        const currentYear = new Date().getFullYear();
        const years = currentYear - state.watchingSince;
        if (years > 0) {
          const id = `ANNIVERSARY-${years}`;
          if (!celebratedSetRef.current.has(id)) {
            milestone = {
              type: 'ANNIVERSARY',
              title: getMilestoneTitle('ANNIVERSARY', years),
              message: getMilestoneMessage('ANNIVERSARY', years),
              value: years,
              milestoneId: id,
              badge: `${years} Years`,
              profileSection: 'title',
            };
          }
        }
      }
    } else {
      milestone = checkMilestoneThreshold(type, value, celebrated);
    }

    if (milestone) {
      const id = milestone.milestoneId ?? `${milestone.type}-${milestone.value}`;
      if (celebratedSetRef.current.has(id)) return;
      celebratedSetRef.current.add(id);
      dispatch({ type: 'CELEBRATE_MILESTONE', payload: id });
      // Only queue for display if not in import mode
      if (!state.importMode) {
        dispatch({ type: 'PUSH_MILESTONE', payload: milestone });
      }
    }
  }, [state.importMode, state.watchingSince]);

  const celebrateMilestone = useCallback((milestone: Milestone) => {
    const id = milestone.milestoneId ?? `${milestone.type}-${milestone.value}`;
    if (celebratedSetRef.current.has(id)) return;
    celebratedSetRef.current.add(id);
    dispatch({ type: 'CELEBRATE_MILESTONE', payload: id });
    if (!state.importMode) {
      dispatch({ type: 'PUSH_MILESTONE', payload: milestone });
    }
  }, [state.importMode]);

  const dismissMilestone = useCallback(() => {
    setCurrentMilestone(null);
  }, []);

  const dismissAllMilestones = useCallback(() => {
    setCurrentMilestone(null);
    dispatch({ type: 'CLEAR_MILESTONE_QUEUE' });
  }, []);

  const dismissCompletion = useCallback(() => {
    setCurrentCompletion(null);
  }, []);

  const openCompletion = useCallback((entry: Entry) => {
    setCurrentCompletion(entry);
  }, []);

  return (
    <AppContext.Provider value={{
      state, dispatch: dispatchWithTracking, isLoaded,
      getEntryById, getOngoingByEntryId, getFavoriteByEntryId, getRatingByEntryId,
      isFavorited, isInTop10,
      checkMilestones,
      celebrateMilestone,
      dismissMilestone,
      dismissAllMilestones,
      currentMilestone,
      milestoneQueueCount: state.milestoneQueue.length,
      currentCompletion,
      dismissCompletion,
      openCompletion,
    }}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
