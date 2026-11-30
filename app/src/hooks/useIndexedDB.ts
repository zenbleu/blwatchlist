import { useState, useCallback } from 'react';
import type { AppState, StorageResult } from '@/types';
import {
  splitStateForStorage,
  rehydrateStateFromMedia,
  diffMediaChanges,
} from '@/lib/storageSerialization';

const DB_NAME = 'BLWatchlistDB';
const DB_VERSION = 2;
const STORE_NAME = 'appState';
const MEDIA_STORE_NAME = 'mediaBlobs';
const KEY_NAME = 'bl-watchlist-data';
const DATA_VERSION = 2;

const lastSavedMediaCache = new Map<string, string>();
let persistenceRequested = false;
let writeQueue: Promise<unknown> = Promise.resolve();

function enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
  const next = writeQueue.then(task, task);
  writeQueue = next.catch(() => {});
  return next;
}

function requestPersistentStorageOnce(): void {
  if (persistenceRequested) return;
  persistenceRequested = true;
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      navigator.storage.persist().catch(() => {});
    }
  } catch {
    // Ignore unsupported environments
  }
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onerror = () =>
      reject(new Error(`Failed to open IndexedDB: ${request.error?.message || 'Unknown error'}`));
    request.onsuccess = () => resolve(request.result);
    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
      if (!db.objectStoreNames.contains(MEDIA_STORE_NAME)) {
        db.createObjectStore(MEDIA_STORE_NAME);
      }
    };
  });
}

function formatSize(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(2)} GB`;
  }
  return `${mb.toFixed(1)} MB`;
}

async function performSave(state: AppState): Promise<StorageResult> {
  requestPersistentStorageOnce();

  let db: IDBDatabase | null = null;
  try {
    const { strippedState, mediaMap, totalBytes } = splitStateForStorage(state);
    db = await openDB();
    const database = db;

    return await new Promise<StorageResult>((resolve) => {
      const transaction = database.transaction([STORE_NAME, MEDIA_STORE_NAME], 'readwrite');
      const stateStore = transaction.objectStore(STORE_NAME);
      const mediaStore = transaction.objectStore(MEDIA_STORE_NAME);

      let settled = false;
      const finish = (result: StorageResult) => {
        if (settled) return;
        settled = true;
        try { database.close(); } catch { /* ignore */ }
        resolve(result);
      };

      const keysReq = mediaStore.getAllKeys();
      keysReq.onsuccess = () => {
        const existingKeys = (keysReq.result || []).map((k) => String(k));
        const { toPut, toDelete } = diffMediaChanges(mediaMap, lastSavedMediaCache, existingKeys);

        for (const [key, value] of toPut) {
          mediaStore.put(value, key);
        }
        for (const key of toDelete) {
          mediaStore.delete(key);
        }

        stateStore.put(
          { version: DATA_VERSION, data: strippedState, savedAt: Date.now() },
          KEY_NAME,
        );
      };

      transaction.oncomplete = () => {
        lastSavedMediaCache.clear();
        for (const [key, value] of mediaMap.entries()) {
          lastSavedMediaCache.set(key, value);
        }
        finish({
          success: true,
          message: 'All data saved successfully.',
          details: `Saved ${state.entries.length} entries, ${state.favorites.length} favorites, and ${state.top10Drawers.length} top-10 drawers (${formatSize(totalBytes)} across split IndexedDB storage).`,
        });
      };

      const handleFailure = async (rawError: DOMException | null | undefined, contextLabel: string) => {
        const errorMsg = rawError?.message || 'Unknown error';
        const isQuota =
          rawError?.name === 'QuotaExceededError' ||
          errorMsg.toLowerCase().includes('quota');

        let details = `${contextLabel}: ${errorMsg}`;
        if (isQuota) {
          const info = await getStorageInfo();
          if (info && info.quota > 0) {
            details = `Available device storage quota reached (${formatSize(info.usage)} used of ${formatSize(info.quota)}). Free up disk space or export a backup to trim older media.`;
          } else {
            details = 'Available browser storage quota reached. Try freeing up disk space or removing unused poster images.';
          }
        }

        finish({
          success: false,
          message: isQuota ? 'Save failed - Storage quota full' : `Save failed - ${contextLabel}`,
          details,
          error: isQuota ? 'QUOTA_EXCEEDED' : errorMsg,
        });
      };

      transaction.onerror = () => {
        void handleFailure(transaction.error, 'IndexedDB transaction error');
      };
      transaction.onabort = () => {
        void handleFailure(transaction.error, 'IndexedDB transaction aborted');
      };
    });
  } catch (err) {
    if (db) {
      try { db.close(); } catch { /* ignore */ }
    }
    const errorMsg = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      message: 'Save failed - Could not open IndexedDB',
      details: `Failed to open IndexedDB: ${errorMsg}. This may happen in private browsing mode or if storage access is disabled.`,
      error: errorMsg,
    };
  }
}

export function saveToIndexedDB(state: AppState): Promise<StorageResult> {
  return enqueueWrite(() => performSave(state));
}

export async function loadFromIndexedDB(): Promise<AppState | null> {
  try {
    const db = await openDB();
    return await new Promise<AppState | null>((resolve) => {
      const storeNames = db.objectStoreNames.contains(MEDIA_STORE_NAME)
        ? [STORE_NAME, MEDIA_STORE_NAME]
        : [STORE_NAME];
      const transaction = db.transaction(storeNames, 'readonly');
      const stateStore = transaction.objectStore(STORE_NAME);
      const stateReq = stateStore.get(KEY_NAME);

      let loadedStateRecord: { version?: number; data?: AppState } | undefined;
      let mediaKeys: string[] = [];
      let mediaValues: unknown[] = [];

      stateReq.onsuccess = () => {
        loadedStateRecord = stateReq.result as { version?: number; data?: AppState } | undefined;
      };

      if (db.objectStoreNames.contains(MEDIA_STORE_NAME)) {
        const mediaStore = transaction.objectStore(MEDIA_STORE_NAME);
        const keysReq = mediaStore.getAllKeys();
        const valsReq = mediaStore.getAll();
        keysReq.onsuccess = () => {
          mediaKeys = (keysReq.result || []).map((k) => String(k));
        };
        valsReq.onsuccess = () => {
          mediaValues = valsReq.result || [];
        };
      }

      transaction.oncomplete = () => {
        try { db.close(); } catch { /* ignore */ }
        if (
          loadedStateRecord &&
          (loadedStateRecord.version === 1 || loadedStateRecord.version === DATA_VERSION) &&
          loadedStateRecord.data
        ) {
          const mediaMap = new Map<string, string>();
          lastSavedMediaCache.clear();
          for (let i = 0; i < mediaKeys.length; i++) {
            const val = mediaValues[i];
            if (typeof val === 'string' && val.length > 0) {
              mediaMap.set(mediaKeys[i], val);
              lastSavedMediaCache.set(mediaKeys[i], val);
            }
          }
          resolve(rehydrateStateFromMedia(loadedStateRecord.data, mediaMap));
        } else {
          resolve(null);
        }
      };

      transaction.onerror = () => {
        try { db.close(); } catch { /* ignore */ }
        console.warn('Failed to read from IndexedDB:', transaction.error);
        resolve(null);
      };
    });
  } catch (err) {
    console.warn('Failed to open IndexedDB for reading:', err);
    return null;
  }
}

export function clearIndexedDB(): Promise<void> {
  return enqueueWrite(async () => {
    try {
      const db = await openDB();
      await new Promise<void>((resolve) => {
        const storeNames = db.objectStoreNames.contains(MEDIA_STORE_NAME)
          ? [STORE_NAME, MEDIA_STORE_NAME]
          : [STORE_NAME];
        const transaction = db.transaction(storeNames, 'readwrite');
        transaction.objectStore(STORE_NAME).delete(KEY_NAME);
        if (db.objectStoreNames.contains(MEDIA_STORE_NAME)) {
          transaction.objectStore(MEDIA_STORE_NAME).clear();
        }
        transaction.oncomplete = () => {
          lastSavedMediaCache.clear();
          try { db.close(); } catch { /* ignore */ }
          resolve();
        };
        transaction.onerror = () => {
          try { db.close(); } catch { /* ignore */ }
          resolve();
        };
      });
    } catch {
      // Silently fail
    }
  });
}

// Check storage usage
export async function getStorageInfo(): Promise<{ usage: number; quota: number } | null> {
  try {
    if ('storage' in navigator && 'estimate' in navigator.storage) {
      const estimate = await navigator.storage.estimate();
      return {
        usage: estimate.usage || 0,
        quota: estimate.quota || 0,
      };
    }
  } catch {
    // Not supported
  }
  return null;
}

export function useStorage() {
  const [lastResult, setLastResult] = useState<StorageResult | null>(null);

  const save = useCallback(async (state: AppState): Promise<StorageResult> => {
    const result = await saveToIndexedDB(state);
    setLastResult(result);
    return result;
  }, []);

  const load = useCallback(async (): Promise<AppState | null> => {
    return loadFromIndexedDB();
  }, []);

  return { save, load, lastResult, clear: clearIndexedDB };
}
