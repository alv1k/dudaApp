/**
 * Векторные SVG иконки для виджетов домашнего экрана Android.
 * Отрисовываются через SvgWidget (AndroidSVG / PictureDrawable).
 * Обеспечивают чёткое отображение на любых плотностях пикселей (xxxhdpi).
 */

export const WidgetIcons = {
  // Чекбокс задачи (выполненный: изумрудная рамка и галочка)
  taskChecked: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
    <rect x="2.5" y="2.5" width="19" height="19" rx="5" fill="#064E3B" stroke="#10B981" stroke-width="2" />
    <path d="M7 12.5L10.5 16L17 8.5" stroke="#34D399" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
  </svg>`,

  // Чекбокс задачи (активный / невыполненный: темно-серый аккуратный контур)
  taskUnchecked: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
    <rect x="2.5" y="2.5" width="19" height="19" rx="5" fill="#1E293B" stroke="#475569" stroke-width="2" />
  </svg>`,

  // Календарь (Сегодня / Дела)
  calendar: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#38BDF8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <rect x="3" y="4" width="18" height="18" rx="4" fill="#0C4A6E" fill-opacity="0.25" stroke="#0284C7" />
    <line x1="16" y1="2" x2="16" y2="6" stroke="#38BDF8" />
    <line x1="8" y1="2" x2="8" y2="6" stroke="#38BDF8" />
    <line x1="3" y1="10" x2="21" y2="10" stroke="#0284C7" />
  </svg>`,

  // Буфер / Входящие (Лоток)
  inbox: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#FBBF24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" fill="#78350F" fill-opacity="0.25" stroke="#D97706" />
    <polyline points="22 13 16 13 14 16 10 16 8 13 2 13" stroke="#FBBF24" />
  </svg>`,

  // Тележка / Покупки
  cart: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#34D399" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="9" cy="20" r="1.5" fill="#34D399" />
    <circle cx="19" cy="20" r="1.5" fill="#34D399" />
    <path d="M1 1h4l2.6 12.3a2 2 0 0 0 2 1.7h9.8a2 2 0 0 0 2-1.6L23 5H6" stroke="#34D399" />
  </svg>`,

  // Дом / Быт
  household: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#FB923C" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3 9.5L12 3l9 6.5V20a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9.5z" fill="#7C2D12" fill-opacity="0.25" stroke="#EA580C" />
    <polyline points="9 22 9 12 15 12 15 22" stroke="#FB923C" />
  </svg>`,

  // Товар в списке покупок (круглый чекбокс некупленный)
  shoppingUnchecked: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="12" r="9" fill="#1E293B" stroke="#475569" stroke-width="2" />
  </svg>`,

  // Товар в списке покупок (купленный)
  shoppingChecked: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="12" r="9" fill="#064E3B" stroke="#10B981" stroke-width="2" />
    <path d="M8 12.5L10.5 15L16 9" stroke="#34D399" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
  </svg>`,

  // Карандаш для быстрого ввода
  pencil: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#E2E8F0" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M17 3a2.83 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z" />
  </svg>`,

  // Микрофон для быстрого ввода голосом
  microphone: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" fill="#FFFFFF" fill-opacity="0.3" />
    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
    <line x1="12" y1="19" x2="12" y2="23" />
    <line x1="8" y1="23" x2="16" y2="23" />
  </svg>`,

  // Стрелка назад
  backArrow: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
    <line x1="19" y1="12" x2="5" y2="12" />
    <polyline points="12 19 5 12 12 5" />
  </svg>`,

  // Песочные часы (В скором времени)
  hourglass: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#818CF8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M5 22h14" />
    <path d="M5 2h14" />
    <path d="M17 22v-4.17a3 3 0 0 0-.88-2.12L12 12l-4.12 3.71A3 3 0 0 0 7 17.83V22" fill="#312E81" fill-opacity="0.3" />
    <path d="M7 2v4.17a3 3 0 0 0 .88 2.12L12 12l4.12-3.71A3 3 0 0 0 17 6.17V2" fill="#312E81" fill-opacity="0.3" />
  </svg>`,
};
