import { NativeEventEmitter, NativeModules } from 'react-native';

export interface VoiceEventHandlers {
  onSpeechStart?: () => void;
  onSpeechEnd?: () => void;
  onSpeechPartialResults?: (event: any) => void;
  onSpeechResults?: (event: any) => void;
  onSpeechError?: (event: any) => void;
}

const VoiceNative = NativeModules.RCTVoice;
const emitter = VoiceNative ? new NativeEventEmitter(VoiceNative) : null;

let activeOwner: symbol | null = null;
let activeHandlers: VoiceEventHandlers | null = null;

if (emitter) {
  emitter.addListener('onSpeechStart', () => activeHandlers?.onSpeechStart?.());
  emitter.addListener('onSpeechEnd', () => activeHandlers?.onSpeechEnd?.());
  emitter.addListener('onSpeechPartialResults', (e) => activeHandlers?.onSpeechPartialResults?.(e));
  emitter.addListener('onSpeechResults', (e) => {
    const handlers = activeHandlers;
    activeHandlers = null;
    handlers?.onSpeechResults?.(e);
  });
  emitter.addListener('onSpeechError', (e) => {
    const handlers = activeHandlers;
    activeHandlers = null;
    handlers?.onSpeechError?.(e);
  });
}

const DEFAULT_OPTIONS = {
  EXTRA_LANGUAGE_MODEL: 'LANGUAGE_MODEL_FREE_FORM',
  EXTRA_MAX_RESULTS: 5,
  EXTRA_PARTIAL_RESULTS: true,
  REQUEST_PERMISSIONS_AUTO: true,
};

const invokeNative = (method: 'stopSpeech' | 'cancelSpeech' | 'destroySpeech'): Promise<void> =>
  new Promise((resolve, reject) => {
    if (!VoiceNative || typeof VoiceNative[method] !== 'function') {
      resolve();
      return;
    }
    VoiceNative[method]((error?: string | boolean | null) => {
      if (typeof error === 'string' && error.length > 0) {
        reject(new Error(error));
      } else {
        resolve();
      }
    });
  });

export const voiceService = {
  async start(
    owner: symbol,
    locale: string,
    options: Record<string, any>,
    handlers: VoiceEventHandlers
  ): Promise<void> {
    if (!VoiceNative) {
      throw new Error('Speech recognizer native module is unavailable');
    }
    activeOwner = owner;
    activeHandlers = handlers;
    try {
      await new Promise<void>((resolve, reject) => {
        VoiceNative.startSpeech(
          locale,
          { ...DEFAULT_OPTIONS, ...options },
          (error?: string | boolean | null) => {
            if (typeof error === 'string' && error.length > 0) {
              reject(new Error(error));
            } else {
              resolve();
            }
          }
        );
      });
    } catch (err) {
      if (activeOwner === owner) {
        activeOwner = null;
        activeHandlers = null;
      }
      throw err;
    }
  },

  stop(owner?: symbol): Promise<void> {
    if (owner && activeOwner !== owner) return Promise.resolve();
    return invokeNative('stopSpeech');
  },

  cancel(owner?: symbol): Promise<void> {
    if (owner && activeOwner !== owner) return Promise.resolve();
    activeOwner = null;
    activeHandlers = null;
    return invokeNative('cancelSpeech');
  },

  destroy(owner?: symbol): Promise<void> {
    if (owner && activeOwner !== owner) return Promise.resolve();
    activeOwner = null;
    activeHandlers = null;
    return invokeNative('destroySpeech');
  },
};
