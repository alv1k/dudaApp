/**
 * Конфигурация для Android SpeechRecognizer:
 * - EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: продлевает ожидание паузы после окончания речи (+500мс -> 2000мс)
 * - EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: продлевает ожидание возможного продолжения речи (+500мс -> 2500мс)
 * - EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS: минимальная длительность записи речи (2000мс)
 * - EXTRA_LANGUAGE_MODEL: точная модель распознавания свободной речи
 * - EXTRA_PARTIAL_RESULTS: частичные промежуточные результаты для надёжного перехвата
 * - EXTRA_MAX_RESULTS: количество альтернативных вариантов для отсечения ошибок
 */
export const VOICE_RECOGNITION_OPTIONS = {
  EXTRA_LANGUAGE_MODEL: 'LANGUAGE_MODEL_FREE_FORM',
  EXTRA_MAX_RESULTS: 5,
  EXTRA_PARTIAL_RESULTS: true,
  EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS: 2000,
  EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: 2000, // +500мс от базовых 1500мс
  EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: 2500, // +500мс от базовых 2000мс
};

