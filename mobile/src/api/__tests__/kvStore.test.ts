jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

import AsyncStorage from '@react-native-async-storage/async-storage';
import { open } from '@op-engineering/op-sqlite';
import { kvStorage, __resetKvStoreForTests } from '../kvStore';

const { __resetAllForTests } = jest.requireMock('@op-engineering/op-sqlite') as {
  __resetAllForTests: () => void;
};

describe('kvStore (SQLite)', () => {
  beforeEach(async () => {
    await kvStorage.clear();
    await AsyncStorage.clear();
  });

  test('get/set/remove work through SQLite storage', async () => {
    await expect(kvStorage.getItem('@duda:missing')).resolves.toBeNull();
    await kvStorage.setItem('@duda:tasks', '[1,2,3]');
    await expect(kvStorage.getItem('@duda:tasks')).resolves.toBe('[1,2,3]');

    await kvStorage.removeItem('@duda:tasks');
    await expect(kvStorage.getItem('@duda:tasks')).resolves.toBeNull();
  });

  test('multiSet/multiGet/multiRemove/getAllKeys delegate to SQLite', async () => {
    await kvStorage.multiSet([
      ['@duda:a', '1'],
      ['@duda:b', '2'],
    ]);
    await expect(kvStorage.multiGet(['@duda:a', '@duda:missing'])).resolves.toEqual([
      ['@duda:a', '1'],
      ['@duda:missing', null],
    ]);
    const keys = await kvStorage.getAllKeys();
    expect(keys).toEqual(expect.arrayContaining(['@duda:a', '@duda:b']));

    await kvStorage.multiRemove(['@duda:a', '@duda:b']);
    await expect(kvStorage.getItem('@duda:a')).resolves.toBeNull();
  });

  test('migrates @duda and @lifepantry keys from AsyncStorage once', async () => {
    __resetAllForTests();
    __resetKvStoreForTests();
    await AsyncStorage.clear();
    await AsyncStorage.setItem('@duda:tasks', '[{"id":1}]');
    await AsyncStorage.setItem('@lifepantry:token', 'legacy-token');
    await AsyncStorage.setItem('@duda:e2ee_key', 'secret-key');
    await AsyncStorage.setItem('unrelated_key', 'keep-me');

    await expect(kvStorage.getItem('@duda:tasks')).resolves.toBe('[{"id":1}]');
    await expect(kvStorage.getItem('@lifepantry:token')).resolves.toBe('legacy-token');
    await expect(kvStorage.getItem('@duda:e2ee_key')).resolves.toBe('secret-key');

    // Перенесённые ключи удалены из AsyncStorage, посторонние не тронуты
    await expect(AsyncStorage.getItem('@duda:tasks')).resolves.toBeNull();
    await expect(AsyncStorage.getItem('unrelated_key')).resolves.toBe('keep-me');
    await expect(AsyncStorage.getItem('unrelated_key')).resolves.toBe('keep-me');

    // Повторный запуск не перезаписывает более новые данные из SQLite
    __resetKvStoreForTests();
    await AsyncStorage.setItem('@duda:tasks', 'stale-from-async-storage');
    await expect(kvStorage.getItem('@duda:tasks')).resolves.toBe('[{"id":1}]');
  });

  test('does not overwrite existing SQLite values during migration', async () => {
    __resetAllForTests();
    __resetKvStoreForTests();
    await AsyncStorage.clear();

    // Значение уже есть в SQLite (например, миграция прервалась после копирования)
    const db = open({ name: 'duda.db' });
    await db.execute('INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)', [
      '@duda:tasks',
      'fresh-sqlite-value',
    ]);
    await AsyncStorage.setItem('@duda:tasks', 'old-async-value');

    await expect(kvStorage.getItem('@duda:tasks')).resolves.toBe('fresh-sqlite-value');
  });
});
