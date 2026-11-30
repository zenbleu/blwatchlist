import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSlides,
  generateSnapshot,
  reconcileMonthlyActivityWithEntries,
  type MonthlyReconcilableEntry,
} from './wrappedEngine';
import { processAction } from './wrappedTracker';
import { emptyActivityData, type TrackedEntry } from '../types/wrapped';
import type { AppState, Entry, FavoriteEntry } from '../types';

function makeTracked(
  id: string,
  title: string,
  country = 'Thailand',
  type: 'Movie' | 'Series' = 'Series',
): TrackedEntry {
  return { id, title, country, type };
}

function makeAppState(entries: Entry[], favorites: FavoriteEntry[] = []): AppState {
  return {
    entries,
    genreTags: [],
    actors: [],
    ongoing: [],
    favorites,
    ratings: [],
    top10Drawers: [],
    ongoingYear: 2026,
    watchingSince: 2024,
    importMode: false,
    milestoneQueue: [],
    celebratedMilestones: [],
    droppedEntryIds: [],
    activeDays: [],
  };
}

describe('reconcileMonthlyActivityWithEntries & buildSlides', () => {
  it('moves transitioned planned/ongoing entries to completed/dropped and strips deleted entries', () => {
    const activity = emptyActivityData('2026-10');
    activity.plannedTitles = [
      makeTracked('p-stay', 'Still Planned'),
      makeTracked('p-done', 'Planned Then Completed', 'Japan'),
      makeTracked('p-deleted', 'Deleted Title'),
    ];
    activity.ongoingStarted = [
      makeTracked('o-stay', 'Ongoing Still'),
      makeTracked('o-drop', 'Ongoing Dropped'),
    ];
    activity.ratingByEntry = {
      'p-done': { title: 'Planned Then Completed', country: 'Japan', type: 'Series', rating: 9.4 },
      'o-drop': { title: 'Ongoing Dropped', country: 'Thailand', type: 'Series', rating: 6.0 },
    };

    const current: MonthlyReconcilableEntry[] = [
      { id: 'p-stay', title: 'Still Planned', country: 'Thailand', type: 'Series', status: 'PLANNED' },
      { id: 'p-done', title: 'Planned Then Completed', country: 'Japan', type: 'Series', status: 'COMPLETE' },
      { id: 'o-stay', title: 'Ongoing Still', country: 'Thailand', type: 'Series', status: 'ONGOING' },
      { id: 'o-drop', title: 'Ongoing Dropped', country: 'Thailand', type: 'Series', status: 'DROPPED' },
    ];

    const reconciled = reconcileMonthlyActivityWithEntries(activity, current);
    assert.deepEqual(reconciled.plannedTitles.map(e => e.id), ['p-stay']);
    assert.deepEqual(reconciled.ongoingStarted.map(e => e.id), ['o-stay']);
    assert.deepEqual(reconciled.statusCompletions.map(e => e.id), ['p-done']);
    assert.deepEqual(reconciled.droppedTitles.map(e => e.id), ['o-drop']);
    assert.equal(Boolean(reconciled.ratingByEntry['o-drop']), false);
    assert.equal(reconciled.ratingByEntry['p-done']?.rating, 9.4);
  });

  it('deduplicates completed titles and computes accurate country counts instead of flat 1s', () => {
    const activity = emptyActivityData('2026-10');
    activity.completedTitles = [
      makeTracked('c1', 'Thai Show 1', 'Thailand'),
      makeTracked('c2', 'Thai Show 2', 'Thailand'),
      makeTracked('c3', 'Japan Show 1', 'Japan'),
    ];
    activity.statusCompletions = [
      makeTracked('c2', 'Thai Show 2', 'Thailand'), // duplicate should be deduplicated
      makeTracked('c4', 'Thai Show 3', 'Thailand'),
    ];
    activity.countriesWatched = ['Thailand', 'Japan']; // previously flat unique list!
    activity.netCollectionGrowth = 4;

    const slides = buildSlides(generateSnapshot(activity, 10, 4));
    const completedSlide = slides.find(s => s.type === 'completed');
    const countrySlide = slides.find(s => s.type === 'country');
    const growthSlide = slides.find(s => s.type === 'growth');

    assert.equal((completedSlide?.payload as { count: number }).count, 4);
    assert.equal((countrySlide?.payload as { country: string; count: number }).country, 'Thailand');
    assert.equal((countrySlide?.payload as { country: string; count: number }).count, 3);
    assert.ok((growthSlide?.payload as { entries?: TrackedEntry[] }).entries?.length);
  });
});

describe('processAction (monthly tracker consistency)', () => {
  it('tracks UPDATE_RATING, deletes removed entries cleanly, and avoids milestone id collisions', () => {
    const entry1: Entry = {
      id: 'e1',
      title: 'KinnPorsche',
      country: 'Thailand',
      type: 'Series',
      status: 'COMPLETE',
      poster: null,
      year: 2022,
      relationshipType: 'original',
      createdAt: 1,
      lastUpdatedAt: 1,
    };
    const state = makeAppState([entry1]);
    let activity = emptyActivityData('2026-11');

    activity = processAction(
      {
        type: 'UPDATE_RATING',
        payload: {
          entryId: 'e1',
          storyline: 9.2,
          acting: 9.5,
          music: 9,
          chemistry: 9.8,
          production: 9.4,
          cinematography: 9.4,
          originality: true,
          characterDepth: true,
          relationshipDynamics: true,
          outstandingChemistry: true,
          naturalSkinship: false,
          secondaryCouple: false,
          soundtrack: false,
          cinematographyBonus: false,
          emotionalImpact: false,
          ending: false,
          comfortAura: false,
          rewatchValue: false,
          gapPenalty: 0,
          overallRating: 9.5,
        },
      },
      state,
      activity,
    );

    assert.equal(activity.ratingsGiven, 1);
    assert.equal(activity.ratingByEntry['e1']?.rating, 9.5);

    activity = processAction(
      {
        type: 'PUSH_MILESTONE',
        payload: {
          type: 'ACHIEVEMENT',
          milestoneId: 'ach-first-rating',
          title: 'First Rating',
          message: 'msg',
          value: 1,
        },
      },
      state,
      activity,
    );
    activity = processAction(
      {
        type: 'PUSH_MILESTONE',
        payload: {
          type: 'ACHIEVEMENT',
          milestoneId: 'ach-country-explorer',
          title: 'Country Explorer',
          message: 'msg',
          value: 1,
        },
      },
      state,
      activity,
    );

    assert.equal(activity.milestonesUnlocked.length, 2);

    activity = processAction({ type: 'DELETE_ENTRY', payload: 'e1' }, state, activity);
    assert.equal(activity.ratingByEntry['e1'], undefined);
  });
});
