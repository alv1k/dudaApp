/**
 * Конфигурация для Android SpeechRecognizer:
 * - EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: продлевает ожидание паузы после окончания речи до 3500мс
 * - EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: продлевает ожидание возможного продолжения речи до 4000мс
 * - EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS: минимальная длительность записи речи (3000мс)
 * - EXTRA_LANGUAGE_MODEL: точная модель распознавания свободной речи
 * - EXTRA_PARTIAL_RESULTS: частичные промежуточные результаты для мгновенного отображения
 * - EXTRA_MAX_RESULTS: количество вариантов
 * - EXTRA_PREFER_OFFLINE: false — сервис сам выбирает офлайн- или сетевое распознавание (иначе без скачанной офлайн-модели старт падает)
 */
export const VOICE_RECOGNITION_OPTIONS = {
  EXTRA_LANGUAGE_MODEL: 'LANGUAGE_MODEL_FREE_FORM',
  EXTRA_MAX_RESULTS: 5,
  EXTRA_PARTIAL_RESULTS: true,
  EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS: 3000,
  EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: 3500,
  EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: 4000,
  EXTRA_PREFER_OFFLINE: false,
};
