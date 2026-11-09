import { useState, useEffect } from 'react';

/**
 * Сокращенные названия месяцев в русском языке согласно ГОСТ / типографике
 * Пример: "31 окт. 2026"
 */
const RU_MONTHS_SHORT = [
  'янв.',
  'февр.',
  'мар.',
  'апр.',
  'мая',
  'июн.',
  'июл.',
  'авг.',
  'сент.',
  'окт.',
  'нояб.',
  'дек.',
];

/**
 * Безопасно парсит входящую дату в объект Date
 */
export function parseDate(value: string | number | Date | null | undefined): Date | null {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) {
    return isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === 'number') {
    const d = new Date(value);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof value === 'string') {
    let clean = value.trim();
    // Если передана только дата формата "YYYY-MM-DD", парсим в локальный календарный день
    if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
      const [y, m, d] = clean.split('-').map(Number);
      const localD = new Date(y, m - 1, d);
      return isNaN(localD.getTime()) ? null : localD;
    }
    // Поддержка форматов "YYYY-MM-DD HH:mm:ss" и ISO
    if (clean.includes(' ') && !clean.includes('T')) {
      clean = clean.replace(' ', 'T');
    }
    // Если нет указания таймзоны (Z или +HH:mm), воспринимаем серверное время как UTC
    if (!clean.endsWith('Z') && !/[+-]\d{2}:\d{2}$/.test(clean)) {
      clean += 'Z';
    }
    const d = new Date(clean);
    if (!isNaN(d.getTime())) return d;
    // Fallback: стандартный парсер без Z
    const fallback = new Date(value);
    return isNaN(fallback.getTime()) ? null : fallback;
  }
  return null;
}

/**
 * Форматирует дату в строгий стандартный вид: "31 окт. 2026"
 * Переводит время в локальный часовой пояс пользователя
 */
export function formatDate(value: string | number | Date | null | undefined): string {
  const d = parseDate(value);
  if (!d) return '';
  const day = d.getDate();
  const month = RU_MONTHS_SHORT[d.getMonth()];
  const year = d.getFullYear();
  return `${day} ${month} ${year}`;
}

/**
 * Форматирует дату со временем: "31 окт. 2026, 14:35"
 */
export function formatDateTime(value: string | number | Date | null | undefined): string {
  const d = parseDate(value);
  if (!d) return '';
  const datePart = formatDate(d);
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${datePart}, ${hours}:${minutes}`;
}

/**
 * Форматирует только время в локальном часовом поясе: "14:35"
 */
export function formatTime(value: string | number | Date | null | undefined): string {
  const d = parseDate(value);
  if (!d) return '';
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

/**
 * Умное форматирование даты (Сегодня, Вчера или полная дата):
 * "Сегодня в 14:35" / "Вчера в 09:12" / "31 окт. 2026, 14:35"
 */
export function formatSmartDateTime(value: string | number | Date | null | undefined): string {
  const d = parseDate(value);
  if (!d) return '';

  const now = new Date();
  const isToday =
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear();

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    d.getDate() === yesterday.getDate() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getFullYear() === yesterday.getFullYear();

  const time = formatTime(d);
  if (isToday) {
    return `Сегодня в ${time}`;
  }
  if (isYesterday) {
    return `Вчера в ${time}`;
  }
  return `${formatDate(d)}, ${time}`;
}

/**
 * React Hook для вывода живого локального времени пользователя (обновляется каждую минуту)
 */
export function useLocalClock(updateIntervalMs: number = 10000) {
  const [now, setNow] = useState<Date>(new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, updateIntervalMs);
    return () => clearInterval(timer);
  }, [updateIntervalMs]);

  return {
    date: now,
    dateString: formatDate(now),
    timeString: formatTime(now),
    dateTimeString: formatDateTime(now),
  };
}
