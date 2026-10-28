import { Clipboard, ToastAndroid, Platform, Vibration } from 'react-native';

/**
 * Универсальная утилита для быстрого копирования текста в буфер обмена по долгому нажатию (onLongPress).
 * - Сохраняет текст в системный буфер обмена (Clipboard)
 * - Дает легкий тактильный виброотклик
 * - Выводит всплывающий тоаст об успешном копировании с превью содержимого
 */
export function copyWithToast(text: string | null | undefined, label: string = 'Текст'): void {
  if (!text || typeof text !== 'string') return;
  const clean = text.trim();
  if (!clean) return;

  try {
    Clipboard.setString(clean);
  } catch (err) {
    console.warn('Clipboard error:', err);
  }

  try {
    Vibration.vibrate(40);
  } catch {
    // Игнорируем отсутствие вибромотора
  }

  const preview = clean.length > 35 ? clean.slice(0, 32) + '...' : clean;
  const message = `Скопировано: "${preview}"`;

  if (Platform.OS === 'android') {
    ToastAndroid.showWithGravityAndOffset(
      message,
      ToastAndroid.SHORT,
      ToastAndroid.BOTTOM,
      0,
      120
    );
  }
}
