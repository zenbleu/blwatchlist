import test from 'node:test';
import assert from 'node:assert/strict';
import type { AppState, Entry, Actor } from '../types';
import {
  splitStateForStorage,
  rehydrateStateFromMedia,
  diffMediaChanges,
} from './storageSerialization';
import { fitDimensions } from './imageUtils';

function makeEntry(id: string, poster: string | null): Entry {
  return {
    id,
    title: `Series ${id}`,
    country: 'Thailand',
    type: 'Series',
    status: 'COMPLETE',
    year: 2024,
    poster,
    createdAt: 1000,
    lastUpdatedAt: 1000,
  };
}

function makeActor(id: string, photo: string | null): Actor {
  return {
    id,
    name: `Actor ${id}`,
    nationality: 'Thai',
    birthDate: '2000-01-01',
    photo,
    filmography: [],
  };
}

function makeBaseState(entries: Entry[], actors: Actor[] = []): AppState {
  return {
    entries,
    genreTags: [],
    actors,
    ongoing: [],
    favorites: [],
    ratings: [],
    top10Drawers: [],
    ongoingYear: 2026,
    watchingSince: 2023,
    importMode: false,
    milestoneQueue: [],
    celebratedMilestones: [],
  };
}

test('splitStateForStorage & rehydrateStateFromMedia support >50MB collections without artificial limits or mutation', () => {
  // 250 entries each with a ~240 KB synthetic poster (~60 MB total)
  const samplePoster = 'data:image/webp;base64,' + 'A'.repeat(240_000);
  const entries = Array.from({ length: 250 }, (_, i) => makeEntry(`e-${i}`, `${samplePoster.slice(0, -4)}${String(i).padStart(4, '0')}`));
  const actors = [makeActor('a-1', 'data:image/webp;base64,' + 'B'.repeat(50_000))];
  const state = makeBaseState(entries, actors);

  const split = splitStateForStorage(state);

  // Original state remains untouched
  assert.ok(state.entries[0].poster && state.entries[0].poster.length > 200_000);
  assert.ok(state.actors[0].photo && state.actors[0].photo.length > 40_000);

  // Stripped state is tiny (< 100 KB), while totalBytes exceeds 55 MB
  assert.ok(split.metadataBytes < 100_000);
  assert.ok(split.totalBytes > 55 * 1024 * 1024);
  assert.equal(split.mediaMap.size, 251);
  assert.equal(split.strippedState.entries[0].poster, null);
  assert.equal(split.strippedState.actors[0].photo, null);

  // Rehydration restores every poster and actor photo losslessly
  const rehydrated = rehydrateStateFromMedia(split.strippedState, split.mediaMap);
  assert.equal(rehydrated.entries.length, 250);
  assert.equal(rehydrated.entries[0].poster, state.entries[0].poster);
  assert.equal(rehydrated.entries[249].poster, state.entries[249].poster);
  assert.equal(rehydrated.actors[0].photo, state.actors[0].photo);
});

test('rehydrateStateFromMedia preserves inline v1 posters when mediaMap is empty', () => {
  const v1State = makeBaseState([makeEntry('legacy-1', 'data:image/png;base64,LEGACY')], []);
  const rehydrated = rehydrateStateFromMedia(v1State, new Map());
  assert.equal(rehydrated.entries[0].poster, 'data:image/png;base64,LEGACY');
});

test('diffMediaChanges computes minimal incremental puts and stale deletions', () => {
  const cached = new Map<string, string>([
    ['entry:1', 'poster-1'],
    ['entry:2', 'poster-2'],
    ['actor:1', 'photo-1'],
  ]);
  const next = new Map<string, string>([
    ['entry:1', 'poster-1'],       // unchanged -> skip
    ['entry:2', 'poster-2-new'],   // modified  -> put
    ['entry:3', 'poster-3'],       // added     -> put
  ]);
  const existingKeys = ['entry:1', 'entry:2', 'actor:1', 'entry:orphan'];

  const diff = diffMediaChanges(next, cached, existingKeys);
  assert.deepEqual(diff.toPut, [
    ['entry:2', 'poster-2-new'],
    ['entry:3', 'poster-3'],
  ]);
  assert.deepEqual(diff.toDelete.sort(), ['actor:1', 'entry:orphan'].sort());
});

test('fitDimensions preserves aspect ratio and never upscales smaller images', () => {
  assert.deepEqual(fitDimensions(400, 600, 600, 900), { width: 400, height: 600 });
  assert.deepEqual(fitDimensions(1200, 1800, 600, 900), { width: 600, height: 900 });
  assert.deepEqual(fitDimensions(2000, 1000, 600, 900), { width: 600, height: 300 });
});
