import { NativeModules } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const { CustomCryptoModule } = NativeModules;

const E2EE_STORAGE_KEY = '@duda:e2ee_key';
const ENVELOPE_PREFIX = 'ENC:v1:';

let inMemoryKey: string | null = null;

export const E2EEService = {
  /**
   * Получает текущий ключ шифрования (из RAM или AsyncStorage)
   */
  getKey: async (): Promise<string | null> => {
    if (inMemoryKey) return inMemoryKey;
    try {
      const stored = await AsyncStorage.getItem(E2EE_STORAGE_KEY);
      if (stored) {
        inMemoryKey = stored;
      }
      return inMemoryKey;
    } catch {
      return null;
    }
  },

  /**
   * Сохраняет активный ключ шифрования
   */
  setKey: async (key: string | null): Promise<void> => {
    inMemoryKey = key;
    try {
      if (key) {
        await AsyncStorage.setItem(E2EE_STORAGE_KEY, key);
      } else {
        await AsyncStorage.removeItem(E2EE_STORAGE_KEY);
      }
    } catch (e) {
      console.warn('E2EEService.setKey error:', e);
    }
  },

  /**
   * Сбрасывает ключ при выходе из аккаунта
   */
  clearKey: async (): Promise<void> => {
    inMemoryKey = null;
    try {
      await AsyncStorage.removeItem(E2EE_STORAGE_KEY);
    } catch (e) {
      console.warn('E2EEService.clearKey error:', e);
    }
  },

  /**
   * Деривация ключей из логина и пароля через нативный модуль:
   * - dataKey: AES-256 ключ шифрования заметок (остается строго на телефоне)
   * - authKey: хэш для безопасной авторизации на сервере
   */
  deriveAccountKeys: async (
    username: string,
    password: string
  ): Promise<{ dataKey: string; authKey: string }> => {
    if (!CustomCryptoModule?.deriveAccountKeys) {
      throw new Error('Нативный криптомодуль CustomCryptoModule недоступен');
    }
    return await CustomCryptoModule.deriveAccountKeys(username, password);
  },

  /**
   * Проверяет, зашифрована ли строка в формате E2EE
   */
  isEncrypted: (text: string | null | undefined): boolean => {
    if (!text || typeof text !== 'string') return false;
    return text.startsWith(ENVELOPE_PREFIX);
  },

  /**
   * Зашифровывает строку перед отправкой на сервер.
   * Если ключа нет (например, оффлайн гость), возвращает текст без изменений.
   */
  encrypt: async (plaintext: string | null | undefined): Promise<string> => {
    if (plaintext === null || plaintext === undefined) return '';
    if (typeof plaintext !== 'string' || !plaintext) return plaintext;
    if (plaintext.startsWith(ENVELOPE_PREFIX)) return plaintext;

    const key = await E2EEService.getKey();
    if (!key || !CustomCryptoModule?.encryptAesGcm) {
      return plaintext;
    }

    try {
      const encrypted = await CustomCryptoModule.encryptAesGcm(plaintext, key);
      return encrypted || plaintext;
    } catch (e) {
      console.warn('E2EEService.encrypt error:', e);
      return plaintext;
    }
  },

  /**
   * Расшифровывает строку при получении с сервера.
   * Если строка в открытом виде (legacy), возвращает её как есть.
   */
  decrypt: async (envelopeOrPlain: string | null | undefined): Promise<string> => {
    if (envelopeOrPlain === null || envelopeOrPlain === undefined) return '';
    if (typeof envelopeOrPlain !== 'string' || !envelopeOrPlain) return envelopeOrPlain;
    if (!envelopeOrPlain.startsWith(ENVELOPE_PREFIX)) {
      return envelopeOrPlain;
    }

    const key = await E2EEService.getKey();
    if (!key || !CustomCryptoModule?.decryptAesGcm) {
      return envelopeOrPlain;
    }

    try {
      const decrypted = await CustomCryptoModule.decryptAesGcm(envelopeOrPlain, key);
      return decrypted || envelopeOrPlain;
    } catch (e) {
      console.warn('E2EEService.decrypt error:', e);
      return envelopeOrPlain;
    }
  },
};

