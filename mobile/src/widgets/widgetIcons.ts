/**
 * Единая библиотека векторных SVG иконок Duda.
 * Используется как виджетами Android (через SvgWidget),
 * так и всем интерфейсом приложения (через AppIcon и SvgXml).
 * Все иконки выполнены в единой цветовой палитре и современном дизайн-коде.
 */

export const WidgetIcons = {
  // Чекбокс задачи (выполненный)
  taskChecked: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
    <rect x="2.5" y="2.5" width="19" height="19" rx="5" fill="#064E3B" stroke="#10B981" stroke-width="2" />
    <path d="M7 12.5L10.5 16L17 8.5" stroke="#34D399" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
  </svg>`,

  // Чекбокс задачи (невыполненный)
  taskUnchecked: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
    <rect x="2.5" y="2.5" width="19" height="19" rx="5" fill="#1E293B" stroke="#475569" stroke-width="2" />
  </svg>`,

  // Календарь (Сегодня / Задачи)
  calendar: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#38BDF8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <rect x="3" y="4" width="18" height="18" rx="4" fill="#0C4A6E" fill-opacity="0.25" stroke="#0284C7" />
    <line x1="16" y1="2" x2="16" y2="6" stroke="#38BDF8" />
    <line x1="8" y1="2" x2="8" y2="6" stroke="#38BDF8" />
    <line x1="3" y1="10" x2="21" y2="10" stroke="#0284C7" />
    <circle cx="8" cy="14" r="1" fill="#38BDF8" />
    <circle cx="12" cy="14" r="1" fill="#38BDF8" />
    <circle cx="16" cy="14" r="1" fill="#38BDF8" />
    <circle cx="8" cy="18" r="1" fill="#38BDF8" />
    <circle cx="12" cy="18" r="1" fill="#38BDF8" />
  </svg>`,

  // Буфер / Входящие (Лоток)
  inbox: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#FBBF24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" fill="#78350F" fill-opacity="0.25" stroke="#D97706" />
    <polyline points="22 13 16 13 14 16 10 16 8 13 2 13" stroke="#FBBF24" />
    <line x1="12" y1="6" x2="12" y2="10" stroke="#FBBF24" />
    <polyline points="9 8 12 11 15 8" stroke="#FBBF24" />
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

  // Кухня / Кастрюля с паром
  kitchen: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#FB7185" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M4.5 10v7.5a3.5 3.5 0 0 0 3.5 3.5h8a3.5 3.5 0 0 0 3.5-3.5V10" fill="#881337" fill-opacity="0.25" stroke="#F43F5E" />
    <line x1="3" y1="10" x2="21" y2="10" stroke="#FB7185" stroke-width="2" />
    <path d="M4.5 12H2.5a1.5 1.5 0 0 0 0 3h2" stroke="#FB7185" stroke-width="1.8" />
    <path d="M19.5 12h2a1.5 1.5 0 0 1 0 3h-2" stroke="#FB7185" stroke-width="1.8" />
    <path d="M8 7c-.8-1.2-.8-2.3 0-3.5" stroke="#FDA4AF" stroke-width="1.8" />
    <path d="M12 7c-.8-1.5-.8-3 0-4.5" stroke="#FDA4AF" stroke-width="1.8" />
    <path d="M16 7c-.8-1.2-.8-2.3 0-3.5" stroke="#FDA4AF" stroke-width="1.8" />
  </svg>`,

  // Кладовая / Банка с припасами
  pantry: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#2DD4BF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <rect x="5" y="6" width="14" height="15" rx="3" fill="#134E4A" fill-opacity="0.25" stroke="#0D9488" />
    <line x1="7" y1="3" x2="17" y2="3" stroke="#2DD4BF" stroke-width="2.5" stroke-linecap="round" />
    <line x1="9" y1="3" x2="9" y2="6" stroke="#0D9488" />
    <line x1="15" y1="3" x2="15" y2="6" stroke="#0D9488" />
    <rect x="7" y="10" width="10" height="5" rx="1" fill="#2DD4BF" fill-opacity="0.2" stroke="#2DD4BF" stroke-dasharray="1 1" />
  </svg>`,

  // Шеф-повар / Колпак шефа
  chef: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#F43F5E" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M6 17h12v3a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-3z" fill="#881337" fill-opacity="0.25" stroke="#E11D48" />
    <path d="M6 17c-2 0-3.5-1.5-3.5-3.5 0-1.8 1.3-3.2 3-3.5.2-2.5 2.3-4.5 4.8-4.5.9 0 1.8.3 2.5.8.7-.5 1.6-.8 2.5-.8 2.5 0 4.6 2 4.8 4.5 1.7.3 3 1.7 3 3.5 0 2-1.5 3.5-3.5 3.5" fill="#881337" fill-opacity="0.15" stroke="#F43F5E" />
  </svg>`,

  // Суп / Горячее первое блюдо
  soup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#F59E0B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M4 11h16c0 5-3.6 9-8 9s-8-4-8-9z" fill="#78350F" fill-opacity="0.25" stroke="#D97706" />
    <path d="M8 7c0-1.5.8-2.5 1.5-2.5S11 5.5 11 7" stroke="#FCD34D" stroke-width="1.5" stroke-linecap="round" />
    <path d="M14 7c0-1.5.8-2.5 1.5-2.5s1.5 1 1.5 2.5" stroke="#FCD34D" stroke-width="1.5" stroke-linecap="round" />
  </svg>`,

  // Второе блюдо / Тарелка
  meal: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#FB923C" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="12" cy="12" r="9" fill="#7C2D12" fill-opacity="0.25" stroke="#EA580C" />
    <circle cx="12" cy="12" r="5" stroke="#FB923C" stroke-dasharray="2 2" />
  </svg>`,

  // Напитки / Кофе
  coffee: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#A78BFA" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M18 8h1a3 3 0 0 1 3 3v0a3 3 0 0 1-3 3h-1" stroke="#A78BFA" />
    <path d="M4 8h14v7a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8z" fill="#4C1D95" fill-opacity="0.25" stroke="#8B5CF6" />
    <line x1="3" y1="21" x2="19" y2="21" stroke="#A78BFA" stroke-linecap="round" />
  </svg>`,

  // Соус / Пиала
  sauce: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#F43F5E" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M4 10h16c-.5 4-3.5 7-8 7s-7.5-3-8-7z" fill="#881337" fill-opacity="0.25" stroke="#E11D48" />
    <line x1="2" y1="19" x2="22" y2="19" stroke="#FB7185" stroke-linecap="round" />
  </svg>`,

  // Десерт / Торт
  dessert: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#EC4899" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3 13h18l-1.5 7a2 2 0 0 1-2 1.7H6.5a2 2 0 0 1-2-1.7L3 13z" fill="#831843" fill-opacity="0.25" stroke="#DB2777" />
    <path d="M4 13c1-2 2-3 3.5-3s2.5 1 4 1 2.5-1 4-1 2.5 1 3.5 3" stroke="#F472B6" />
    <circle cx="12" cy="6" r="2" fill="#F43F5E" stroke="#FB7185" />
  </svg>`,

  // Чекбокс списка покупок (не куплен)
  shoppingUnchecked: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="12" r="9" fill="#1E293B" stroke="#475569" stroke-width="2" />
  </svg>`,

  // Чекбокс списка покупок (куплен)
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
    <path d="M17 22v-4.17a3 3 0 0 0-.88-2.12L12 12l-4.12 3.71A3 3 0 0 0 7 17.83V22" fill="#312E81" fill-opacity="0.3" stroke="#6366F1" />
    <path d="M7 2v4.17a3 3 0 0 0 .88 2.12L12 12l4.12-3.71A3 3 0 0 0 17 6.17V2" fill="#312E81" fill-opacity="0.3" stroke="#6366F1" />
  </svg>`,

  // Телескоп (Через 1-6 месяцев / Долгосрок)
  telescope: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#C084FC" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M19 3l-8 4.5L12 10l8-4.5z" fill="#581C87" fill-opacity="0.25" stroke="#A855F7" />
    <path d="M11 7.5L4 11.5 5 14l7-4" stroke="#C084FC" />
    <line x1="9.5" y1="13" x2="5" y2="21" stroke="#C084FC" />
    <line x1="9.5" y1="13" x2="14" y2="21" stroke="#C084FC" />
  </svg>`,

  // Корзина / Удалить
  trash: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#EF4444" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <polyline points="3 6 5 6 21 6" stroke="#EF4444" />
    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" fill="#7F1D1D" fill-opacity="0.25" stroke="#DC2626" />
    <line x1="10" y1="11" x2="10" y2="17" stroke="#F87171" />
    <line x1="14" y1="11" x2="14" y2="17" stroke="#F87171" />
  </svg>`,

  // Поиск / Лупа
  search: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#94A3B8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="11" cy="11" r="7" stroke="#38BDF8" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" stroke="#38BDF8" stroke-width="2.5" />
  </svg>`,

  // Крестик / Закрыть
  cross: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#94A3B8" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </svg>`,

  // Плюс / Добавить
  plus: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
    <line x1="12" y1="5" x2="12" y2="19" />
    <line x1="5" y1="12" x2="19" y2="12" />
  </svg>`,

  // Кнопка / Пин (Все категории)
  pin: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#60A5FA" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M12 17v5M5 7l4-4h6l4 4-2 6H7L5 7z" fill="#1E3A8A" fill-opacity="0.3" stroke="#3B82F6" />
    <line x1="7" y1="13" x2="17" y2="13" stroke="#60A5FA" />
  </svg>`,

  // Лампочка / Оснащение / Идея
  bulb: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#FBBF24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M9 18h6M10 22h4" stroke="#F59E0B" />
    <path d="M12 2a7 7 0 0 0-7 7c0 2.5 1.5 4.5 3 6h8c1.5-1.5 3-3.5 3-6a7 7 0 0 0-7-7z" fill="#78350F" fill-opacity="0.25" stroke="#FBBF24" />
  </svg>`,

  // Линейка / Размеры
  ruler: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#38BDF8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M21.3 8.7l-6-6a2 2 0 0 0-2.8 0L3 12.2a2 2 0 0 0 0 2.8l6 6a2 2 0 0 0 2.8 0l9.5-9.5a2 2 0 0 0 0-2.8z" fill="#0C4A6E" fill-opacity="0.25" stroke="#0284C7" />
    <line x1="7.5" y1="10.5" x2="9.5" y2="12.5" stroke="#38BDF8" />
    <line x1="10.5" y1="7.5" x2="13.5" y2="10.5" stroke="#38BDF8" />
    <line x1="13.5" y1="4.5" x2="15.5" y2="6.5" stroke="#38BDF8" />
  </svg>`,

  // Синхронизация / Обновить
  refresh: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#60A5FA" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <polyline points="23 4 23 10 17 10" />
    <polyline points="1 20 1 14 7 14" />
    <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" stroke="#38BDF8" />
  </svg>`,

  // Отправить / Стрелка действия
  send: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
    <line x1="5" y1="12" x2="19" y2="12" />
    <polyline points="12 5 19 12 12 19" />
  </svg>`,

  // Профиль пользователя
  user: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#60A5FA" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" stroke="#3B82F6" />
    <circle cx="12" cy="7" r="4" fill="#1E3A8A" fill-opacity="0.3" stroke="#60A5FA" />
  </svg>`,

  // Замок / Вход / Безопасность
  lock: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#FBBF24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <rect x="3" y="11" width="18" height="11" rx="2" fill="#78350F" fill-opacity="0.25" stroke="#D97706" />
    <path d="M7 11V7a5 5 0 0 1 10 0v4" stroke="#FBBF24" />
  </svg>`,

  // Ключ
  key: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#FBBF24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="7.5" cy="15.5" r="4.5" fill="#78350F" fill-opacity="0.25" stroke="#D97706" />
    <path d="M21 2l-9.6 9.6M15.5 7.5L18 10M17 6l3 3" stroke="#FBBF24" />
  </svg>`,

  // Колокольчик / Уведомления
  bell: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#F59E0B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" fill="#78350F" fill-opacity="0.25" stroke="#D97706" />
    <path d="M13.73 21a2 2 0 0 1-3.46 0" stroke="#F59E0B" />
  </svg>`,

  // Сохранить / Дискета
  save: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#34D399" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" fill="#064E3B" fill-opacity="0.25" stroke="#10B981" />
    <polyline points="17 21 17 13 7 13 7 21" stroke="#34D399" />
    <polyline points="7 3 7 8 15 8" stroke="#34D399" />
  </svg>`,

  // Звезда / Избранное
  star: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="#FBBF24" stroke="#F59E0B" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
  </svg>`,

  // Звезда пустая (не в избранном)
  starEmpty: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#64748B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
  </svg>`,

  // Искры / Шеф-повар ИИ
  sparkles: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#F43F5E" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3z" fill="#881337" fill-opacity="0.3" stroke="#FB7185" />
    <path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z" fill="#FB7185" stroke="#FDA4AF" />
  </svg>`,

  // Одна галочка: сохранено оффлайн (в памяти телефона)
  checkSingle: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#94A3B8" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
    <polyline points="20 6 9 17 4 12" />
  </svg>`,

  // Две галочки: сохранено в базу данных на сервере
  checkDouble: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#38BDF8" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M18 6L7 17l-5-5" />
    <path d="M22 10l-7.5 7.5-2-2" />
  </svg>`,

  // Глобус / Веб-версия
  globe: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#38BDF8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="12" cy="12" r="10" fill="#0C4A6E" fill-opacity="0.25" stroke="#0284C7" />
    <line x1="2" y1="12" x2="22" y2="12" stroke="#38BDF8" />
    <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" stroke="#38BDF8" />
  </svg>`,

  // Внешняя ссылка / Открыть
  externalLink: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#38BDF8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    <polyline points="15 3 21 3 21 9" />
    <line x1="10" y1="14" x2="21" y2="3" />
  </svg>`,

  // Скопировать / Буфер обмена
  copy: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#38BDF8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" fill="#0C4A6E" fill-opacity="0.2" stroke="#0284C7" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" stroke="#38BDF8" />
  </svg>`,

};

export type IconName = keyof typeof WidgetIcons;
