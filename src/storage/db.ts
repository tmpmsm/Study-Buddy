// IndexedDB schema. Everything the app keeps lives here, on the device.

import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { NightStats, Progress, Story } from '../domain/types';

interface StudyBuddySchema extends DBSchema {
  stories: { key: string; value: Story }; // AI stories only; the library is bundled
  progress: { key: string; value: Progress };
  nights: { key: string; value: NightStats };
  meta: { key: string; value: unknown };
}

export type SBDB = IDBPDatabase<StudyBuddySchema>;

export function openDb(name = 'study-buddy'): Promise<SBDB> {
  return openDB<StudyBuddySchema>(name, 1, {
    upgrade(db) {
      db.createObjectStore('stories', { keyPath: 'id' });
      db.createObjectStore('progress', { keyPath: 'storyId' });
      db.createObjectStore('nights', { keyPath: 'night' });
      db.createObjectStore('meta');
    },
  });
}
