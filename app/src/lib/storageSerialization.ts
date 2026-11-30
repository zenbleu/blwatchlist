import type { AppState } from '@/types';

export const ENTRY_MEDIA_PREFIX = 'entry:';
export const ACTOR_MEDIA_PREFIX = 'actor:';

export interface SplitStorageResult<T extends AppState = AppState> {
  strippedState: T;
  mediaMap: Map<string, string>;
  metadataBytes: number;
  mediaBytes: number;
  totalBytes: number;
}

/**
 * Separates heavy base64/URL poster and actor photo strings out of the core
 * AppState document so the metadata stays compact while each media asset is
 * stored individually in IndexedDB's `mediaBlobs` object store.
 */
export function splitStateForStorage<T extends AppState>(state: T): SplitStorageResult<T> {
  const mediaMap = new Map<string, string>();
  let mediaBytes = 0;

  const strippedEntries = (state.entries ?? []).map((entry) => {
    if (typeof entry.poster === 'string' && entry.poster.length > 0) {
      mediaMap.set(`${ENTRY_MEDIA_PREFIX}${entry.id}`, entry.poster);
      mediaBytes += entry.poster.length;
      return { ...entry, poster: null };
    }
    return entry;
  });

  const strippedActors = (state.actors ?? []).map((actor) => {
    if (typeof actor.photo === 'string' && actor.photo.length > 0) {
      mediaMap.set(`${ACTOR_MEDIA_PREFIX}${actor.id}`, actor.photo);
      mediaBytes += actor.photo.length;
      return { ...actor, photo: null };
    }
    return actor;
  });

  const strippedState = {
    ...state,
    entries: strippedEntries,
    actors: strippedActors,
  } as T;

  const metadataBytes = JSON.stringify({
    version: 2,
    data: strippedState,
  }).length;

  return {
    strippedState,
    mediaMap,
    metadataBytes,
    mediaBytes,
    totalBytes: metadataBytes + mediaBytes,
  };
}

/**
 * Reattaches entry posters and actor photos from the `mediaBlobs` map onto a
 * loaded AppState. Inline v1 posters/photos are preserved if present.
 */
export function rehydrateStateFromMedia<T extends AppState>(
  rawState: T,
  mediaMap: ReadonlyMap<string, string>,
): T {
  const entries = (rawState.entries ?? []).map((entry) => {
    if (typeof entry.poster === 'string' && entry.poster.length > 0) {
      return entry;
    }
    const storedPoster = mediaMap.get(`${ENTRY_MEDIA_PREFIX}${entry.id}`);
    return storedPoster ? { ...entry, poster: storedPoster } : entry;
  });

  const actors = (rawState.actors ?? []).map((actor) => {
    if (typeof actor.photo === 'string' && actor.photo.length > 0) {
      return actor;
    }
    const storedPhoto = mediaMap.get(`${ACTOR_MEDIA_PREFIX}${actor.id}`);
    return storedPhoto ? { ...actor, photo: storedPhoto } : actor;
  });

  return {
    ...rawState,
    entries,
    actors,
  };
}

/**
 * Computes the minimal incremental puts & deletes needed to synchronize
 * `mediaBlobs` with the current state.
 */
export function diffMediaChanges(
  nextMedia: ReadonlyMap<string, string>,
  cachedMedia: ReadonlyMap<string, string>,
  existingKeys: Iterable<string>,
): { toPut: Array<[string, string]>; toDelete: string[] } {
  const toPut: Array<[string, string]> = [];
  for (const [key, value] of nextMedia.entries()) {
    if (cachedMedia.get(key) !== value) {
      toPut.push([key, value]);
    }
  }

  const toDelete: string[] = [];
  for (const key of existingKeys) {
    if (!nextMedia.has(key)) {
      toDelete.push(key);
    }
  }

  return { toPut, toDelete };
}
