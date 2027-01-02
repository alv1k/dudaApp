jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

import AsyncStorage from '@react-native-async-storage/async-storage';
import { LocalStorage } from '../storage';
import { kvStorage } from '../kvStore';

const { __resetAllForTests } = jest.requireMock('@op-engineering/op-sqlite') as {
  __resetAllForTests: () => void;
};

describe('LocalStorage sync queue', () => {
  beforeEach(async () => {
    await kvStorage.clear();
    await AsyncStorage.clear();
  });

  test('enqueueAction appends actions with generated id and timestamp', async () => {
    const first = await LocalStorage.enqueueAction({
      type: 'create_task',
      endpoint: '/tasks',
      method: 'POST',
      body: { title: 'A' },
    });
    const second = await LocalStorage.enqueueAction({
      type: 'delete_task',
      endpoint: '/tasks/1',
      method: 'DELETE',
    });

    expect(first?.id).toBeTruthy();
    expect(first?.createdAt).toBeGreaterThan(0);
    expect(second?.id).not.toBe(first?.id);

    const queue = await LocalStorage.getQueue();
    expect(queue).toHaveLength(2);
    expect(queue.map(a => a.type)).toEqual(['create_task', 'delete_task']);
  });

  test('setQueue and clearQueue manage the queue', async () => {
    await LocalStorage.setQueue([
      { id: '1', type: 't', endpoint: '/x', method: 'GET', createdAt: 123 },
    ]);
    expect(await LocalStorage.getQueue()).toHaveLength(1);

    await LocalStorage.clearQueue();
    expect(await LocalStorage.getQueue()).toEqual([]);
  });

  test('getQueue returns empty array for corrupted storage', async () => {
    await kvStorage.setItem('@duda:sync_queue', '{not-json');
    await expect(LocalStorage.getQueue()).resolves.toEqual([]);
  });
});

// Гарантируем отсутствие утечки состояния мока между файлами
afterAll(() => {
  __resetAllForTests();
});
