import AsyncStorage from '@react-native-async-storage/async-storage';
import { open, type DB } from '@op-engineering/op-sqlite';

const DB_NAME = 'duda.db';
const MIGRATION_FLAG = '@duda:sqlite_migration_v1';
const MIGRATE_PREFIXES = ['@duda:', '@lifepantry:'];

let db: DB | null = null;
let migrationDone = false;
let initPromise: Promise<void> | null = null;

function getDb(): DB {
  if (!db) {
    db = open({ name: DB_NAME });
    db.executeSync('PRAGMA journal_mode=WAL;');
    db.executeSync('PRAGMA busy_timeout=5000;');
    db.executeSync(
      'CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);',
    );
  }
  return db;
}

async function readValue(instance: DB, key: string): Promise<string | null> {
  const result = await instance.execute('SELECT value FROM kv WHERE key = ?', [key]);
  const value = result.rows?.[0]?.value;
  return typeof value === 'string' ? value : null;
}

async function writeValue(instance: DB, key: string, value: string): Promise<void> {
  await instance.execute('INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)', [key, String(value)]);
}

async function migrateFromAsyncStorage(instance: DB): Promise<void> {
  if ((await readValue(instance, MIGRATION_FLAG)) !== null) {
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
      const existing = await readValue(instance, key);
      if (existing === null) {
        await writeValue(instance, key, value);
      }
    }
  }

  await writeValue(instance, MIGRATION_FLAG, String(Date.now()));

  // После успешного переноса чистим старые ключи, чтобы не хранить данные дважды
  if (keys.length > 0) {
    try {
      await AsyncStorage.multiRemove(keys);
    } catch (cleanupError) {
      console.warn('kvStore: AsyncStorage cleanup error:', cleanupError);
    }
  }
}

async function ensureReady(): Promise<DB> {
  const instance = getDb();
  if (!migrationDone) {
    if (!initPromise) {
      initPromise = migrateFromAsyncStorage(instance)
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
  return instance;
}

export const kvStorage = {
  async getItem(key: string): Promise<string | null> {
    return readValue(await ensureReady(), key);
  },

  async setItem(key: string, value: string): Promise<void> {
    await writeValue(await ensureReady(), key, value);
  },

  async removeItem(key: string): Promise<void> {
    const instance = await ensureReady();
    await instance.execute('DELETE FROM kv WHERE key = ?', [key]);
  },

  async multiGet(keys: string[]): Promise<[string, string | null][]> {
    const instance = await ensureReady();
    const result: [string, string | null][] = [];
    for (const key of keys) {
      result.push([key, await readValue(instance, key)]);
    }
    return result;
  },

  async multiSet(pairs: [string, string][]): Promise<void> {
    const instance = await ensureReady();
    for (const [key, value] of pairs) {
      await writeValue(instance, key, value);
    }
  },

  async multiRemove(keys: string[]): Promise<void> {
    const instance = await ensureReady();
    for (const key of keys) {
      await instance.execute('DELETE FROM kv WHERE key = ?', [key]);
    }
  },

  async clear(): Promise<void> {
    const instance = await ensureReady();
    await instance.execute('DELETE FROM kv');
  },

  async getAllKeys(): Promise<string[]> {
    const instance = await ensureReady();
    const result = await instance.execute('SELECT key FROM kv');
    return (result.rows || [])
      .map(row => row.key)
      .filter((key): key is string => typeof key === 'string');
  },
};

export function __resetKvStoreForTests(): void {
  db = null;
  migrationDone = false;
  initPromise = null;
}
