import AsyncStorage from '@react-native-async-storage/async-storage';
import { Storage } from '@op-engineering/op-sqlite';

const DB_NAME = 'duda.db';
const MIGRATION_FLAG = '@duda:sqlite_migration_v1';
const MIGRATE_PREFIXES = ['@duda:', '@lifepantry:'];

let storage: Storage | null = null;
let migrationDone = false;
let initPromise: Promise<void> | null = null;

function getStorage(): Storage {
  if (!storage) {
    storage = new Storage({ name: DB_NAME });
  }
  return storage;
}

async function migrateFromAsyncStorage(db: Storage): Promise<void> {
  if (await db.getItem(MIGRATION_FLAG)) {
    return;
  }

  const allKeys = await AsyncStorage.getAllKeys();
  const keys = (allKeys || []).filter(
    key => MIGRATE_PREFIXES.some(prefix => key.startsWith(prefix)) && key !== MIGRATION_FLAG,
  );

  if (keys.length > 0) {
    const pairs = await AsyncStorage.multiGet(keys);
    for (const [key, value] of pairs) {
      if (value === null || value === undefined) {
        continue;
      }
      const existing = await db.getItem(key);
      if (existing === undefined || existing === null) {
        await db.setItem(key, value);
      }
    }
  }

  await db.setItem(MIGRATION_FLAG, String(Date.now()));

  // После успешного переноса чистим старые ключи, чтобы не хранить данные дважды
  if (keys.length > 0) {
    try {
      await AsyncStorage.multiRemove(keys);
    } catch (cleanupError) {
      console.warn('kvStore: AsyncStorage cleanup error:', cleanupError);
    }
  }
}

async function ensureReady(): Promise<Storage> {
  const db = getStorage();
  if (!migrationDone) {
    if (!initPromise) {
      initPromise = migrateFromAsyncStorage(db)
        .then(() => {
          migrationDone = true;
        })
        .catch(e => {
          console.warn('kvStore: migration from AsyncStorage failed, will retry:', e);
        })
        .finally(() => {
          initPromise = null;
        });
    }
    await initPromise;
  }
  return db;
}

export const kvStorage = {
  async getItem(key: string): Promise<string | null> {
    const db = await ensureReady();
    const value = await db.getItem(key);
    return value ?? null;
  },

  async setItem(key: string, value: string): Promise<void> {
    const db = await ensureReady();
    await db.setItem(key, String(value));
  },

  async removeItem(key: string): Promise<void> {
    const db = await ensureReady();
    await db.removeItem(key);
  },

  async multiGet(keys: string[]): Promise<[string, string | null][]> {
    const db = await ensureReady();
    const result: [string, string | null][] = [];
    for (const key of keys) {
      const value = await db.getItem(key);
      result.push([key, value ?? null]);
    }
    return result;
  },

  async multiSet(pairs: [string, string][]): Promise<void> {
    const db = await ensureReady();
    for (const [key, value] of pairs) {
      await db.setItem(key, String(value));
    }
  },

  async multiRemove(keys: string[]): Promise<void> {
    const db = await ensureReady();
    for (const key of keys) {
      await db.removeItem(key);
    }
  },

  async clear(): Promise<void> {
    const db = await ensureReady();
    await db.clear();
  },

  async getAllKeys(): Promise<string[]> {
    const db = await ensureReady();
    return db.getAllKeys();
  },
};

export function __resetKvStoreForTests(): void {
  storage = null;
  migrationDone = false;
  initPromise = null;
}
