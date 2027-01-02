jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

jest.mock('react-native', () => ({
  NativeModules: {
    CustomCryptoModule: {
      deriveAccountKeys: jest.fn(async (username: string, password: string) => ({
        dataKey: `data-${username}`,
        authKey: `auth-${password}`,
      })),
      encryptAesGcm: jest.fn(
        async (text: string) => `ENC:v1:iv:${Buffer.from(text, 'utf8').toString('base64')}`,
      ),
      decryptAesGcm: jest.fn(async (envelope: string) =>
        Buffer.from(envelope.split(':')[3], 'base64').toString('utf8'),
      ),
    },
  },
}));

import { NativeModules } from 'react-native';
import { E2EEService } from '../e2ee';

const cryptoModule = NativeModules.CustomCryptoModule as {
  deriveAccountKeys: jest.Mock;
  encryptAesGcm: jest.Mock;
  decryptAesGcm: jest.Mock;
};

describe('E2EEService', () => {
  beforeEach(async () => {
    await E2EEService.clearKey();
  });

  test('isEncrypted detects only ENC:v1 envelopes', () => {
    expect(E2EEService.isEncrypted('ENC:v1:iv:abc')).toBe(true);
    expect(E2EEService.isEncrypted('plain text')).toBe(false);
    expect(E2EEService.isEncrypted(null)).toBe(false);
  });

  test('encrypt returns plaintext when no key is set', async () => {
    await expect(E2EEService.encrypt('secret')).resolves.toBe('secret');
    expect(cryptoModule.encryptAesGcm).not.toHaveBeenCalled();
  });

  test('encrypt wraps plaintext when key is set and does not double-encrypt', async () => {
    await E2EEService.setKey('test-key');
    const envelope = await E2EEService.encrypt('секрет');
    expect(envelope.startsWith('ENC:v1:')).toBe(true);
    expect(cryptoModule.encryptAesGcm).toHaveBeenCalledTimes(1);

    await expect(E2EEService.encrypt(envelope)).resolves.toBe(envelope);
    expect(cryptoModule.encryptAesGcm).toHaveBeenCalledTimes(1);
  });

  test('decrypt unwraps envelope only with key', async () => {
    const envelope = 'ENC:v1:iv:' + Buffer.from('привет', 'utf8').toString('base64');
    await expect(E2EEService.decrypt(envelope)).resolves.toBe(envelope);
    await E2EEService.setKey('test-key');
    await expect(E2EEService.decrypt(envelope)).resolves.toBe('привет');
    await expect(E2EEService.decrypt('plain')).resolves.toBe('plain');
  });

  test('deriveAccountKeys delegates to native module', async () => {
    await expect(E2EEService.deriveAccountKeys('user', 'password')).resolves.toEqual({
      dataKey: 'data-user',
      authKey: 'auth-password',
    });
  });
});
