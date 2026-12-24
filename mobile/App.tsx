import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  StatusBar,
  Linking,
  Image,
  AppState,
} from 'react-native';
import { InboxScreen } from './src/screens/InboxScreen';
import { TasksScreen } from './src/screens/TasksScreen';
import { HouseholdScreen } from './src/screens/HouseholdScreen';
import { KitchenScreen } from './src/screens/KitchenScreen';
import { ShoppingScreen } from './src/screens/ShoppingScreen';
import { QuickCaptureModal } from './src/components/QuickCaptureModal';
import { AuthModal } from './src/components/AuthModal';
import { AppIcon } from './src/components/AppIcon';
import { IconName } from './src/widgets/widgetIcons';
import { updateAppWidgets } from './src/api/widgetSync';
import { LocalStorage } from './src/api/storage';
import { AuthAPI, TasksAPI, InboxAPI, ShoppingAPI, SettingsAPI, PantryAPI, RecipesAPI } from './src/api/client';
import { subscribeToInboxEvents } from './src/api/inboxSocket';
import { NotificationService } from './src/api/notifications';
import { subscribeSessionExpired } from './src/api/sessionEvents';
import { ThemeProvider, useTheme } from './src/theme/ThemeContext';

type TabKey = 'inbox' | 'tasks' | 'household' | 'kitchen' | 'shopping';

const tabThemes: Record<
  TabKey,
  { label: string; icon: IconName; color: string; bg: string }
> = {
  inbox: { label: 'Буфер', icon: 'inbox', color: '#FBBF24', bg: 'rgba(251, 191, 36, 0.18)' },
  tasks: { label: 'Задачи', icon: 'calendar', color: '#38BDF8', bg: 'rgba(56, 189, 248, 0.18)' },
  household: { label: 'Быт', icon: 'household', color: '#FB923C', bg: 'rgba(251, 146, 60, 0.18)' },
  kitchen: { label: 'Кухня', icon: 'kitchen', color: '#34D399', bg: 'rgba(52, 211, 153, 0.18)' },
  shopping: { label: 'Покупки', icon: 'cart', color: '#10B981', bg: 'rgba(16, 185, 129, 0.18)' },
};

function MainApp() {
  const { colors, resolvedTheme } = useTheme();
  const [currentTab, setCurrentTab] = useState<TabKey>('inbox');
  const [quickModalMode, setQuickModalMode] = useState<'voice' | 'text' | null>(null);
  const [quickModalSessionKey, setQuickModalSessionKey] = useState(0);
  const [isFromWidget, setIsFromWidget] = useState(false);
  const [authModalVisible, setAuthModalVisible] = useState(false);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [user, setUser] = useState<any | null>(null);
  const [candidateCount, setCandidateCount] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    // Подписка на события претендентов на завершение задач из веб-версии
    const unsub = subscribeToInboxEvents(async (event) => {
      if (event?.type === 'TASK_COMPLETION_CANDIDATES') {
        const count = Array.isArray(event.data?.task_ids) ? event.data.task_ids.length : 1;
        setCandidateCount(count);
        try {
          await NotificationService.sendTestNotification(
            'Duda Задачи',
            `Получено ${count} претендентов на завершение из веб-версии`
          );
        } catch {}
      } else if (event?.type === 'TASK_COMPLETION_CONFIRMED') {
        setCandidateCount(0);
      }
    });

    return () => {
      unsub();
    };
  }, []);

  useEffect(() => {
    return subscribeSessionExpired(() => {
      setUser(null);
      setSessionNotice('Сессия завершена. Войдите в аккаунт заново — локальные данные и очередь синхронизации сохранены.');
      setAuthModalVisible(true);
    });
  }, []);

  useEffect(() => {
    // Загружаем текущего пользователя
    loadCurrentUser();

    // Обновляем виджеты при старте из локального кэша
    updateAppWidgets();

    // Фоновая синхронизация свежих данных с сервера при запуске (только для авторизованных)
    LocalStorage.getToken().then((token) => {
      if (token) {
        syncInitialData();
      }
    });

    // Синхронизация расписания локальных уведомлений на Android
    syncNotificationSchedule();

    // Слушатель состояния приложения: обновление виджетов при сворачивании и выходе на рабочий стол
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background' || nextState === 'active') {
        updateAppWidgets();
      }
    });

    // 1. Обработка открытия из закрытого состояния
    Linking.getInitialURL().then((url) => {
      if (url) handleDeepLink(url);
    });

    // 2. Обработка вызова из виджета, когда приложение свернуто в фоне
    const sub = Linking.addEventListener('url', ({ url }) => {
      handleDeepLink(url);
    });

    return () => {
      sub.remove();
      appStateSub.remove();
    };
  }, []);

  const syncNotificationSchedule = async () => {
    try {
      const notifSettings = await SettingsAPI.get();
      await NotificationService.syncNotificationAlarms(notifSettings);
    } catch (e) {
      console.warn('Failed to sync notification schedule on launch:', e);
    }
  };

  const syncInitialData = async () => {
    try {
      await Promise.allSettled([
        TasksAPI.getAll('today'),
        TasksAPI.getAll('soon'),
        TasksAPI.getAll('1_6_months'),
        TasksAPI.getAll('household'),
        InboxAPI.getAll(false),
        ShoppingAPI.getAll(),
        PantryAPI.getAll(),
        RecipesAPI.getAll(),
      ]);
      updateAppWidgets();
    } catch { }
  };

  const loadCurrentUser = async () => {
    const token = await LocalStorage.getToken();
    if (!token) {
      setUser(null);
      return;
    }
    const localUser = await LocalStorage.getUser();
    setUser(localUser);
    try {
      const serverUser = await AuthAPI.getMe();
      if (serverUser) setUser(serverUser);
      else setUser(null);
    } catch { }
  };

  const handleAuthChange = async () => {
    setSessionNotice(null);
    const token = await LocalStorage.getToken();
    if (token) {
      await loadCurrentUser();
      await syncInitialData();
    } else {
      setUser(null);
    }
    setRefreshKey((k) => k + 1);
    updateAppWidgets();
  };

  const handleDeepLink = (url: string) => {
    if (url.includes('quick-voice')) {
      setIsFromWidget(true);
      setQuickModalMode('voice');
      setQuickModalSessionKey((k) => k + 1);
    } else if (url.includes('quick-text')) {
      setIsFromWidget(true);
      setQuickModalMode('text');
      setQuickModalSessionKey((k) => k + 1);
    } else if (url.includes('tasks')) {
      setCurrentTab('tasks');
    } else if (url.includes('household')) {
      setCurrentTab('household');
    } else if (url.includes('shopping')) {
      setCurrentTab('shopping');
    } else if (url.includes('inbox')) {
      setCurrentTab('inbox');
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]}>
      <StatusBar barStyle={colors.statusBarStyle} backgroundColor={colors.headerBg} />
      <View style={[styles.container, { backgroundColor: colors.bg }]}>
        {/* Верхняя панель (Header Bar) с названием и профилем */}
        <View
          style={[
            styles.topHeader,
            { backgroundColor: colors.headerBg, borderBottomColor: colors.borderDivider },
          ]}
        >
          <View style={styles.brandRow}>
            <Image source={require('./assets/duda-icon.png')} style={styles.brandIcon} />
            <Text style={[styles.brandTitle, { color: resolvedTheme === 'light' ? '#0284C7' : '#64cdfae8' }]}>
              Duda
            </Text>
            <View
              style={[
                styles.onlineBadge,
                { backgroundColor: colors.cardBg, borderColor: colors.cardBorder, borderWidth: 1 },
              ]}
            >
              <View style={[styles.statusDot, user ? styles.dotUser : styles.dotGuest]} />
              <Text style={[styles.statusText, { color: colors.textSecondary }]}>{user ? 'В сети' : 'Гость'}</Text>
            </View>
          </View>

          <TouchableOpacity
            style={[
              styles.profileBtn,
              { backgroundColor: colors.cardBg, borderColor: colors.cardBorder },
            ]}
            onPress={() => setAuthModalVisible(true)}
            activeOpacity={0.7}
          >
            <AppIcon name={user ? 'user' : 'key'} size={15} style={{ marginRight: 6 }} color={colors.textSecondary} />
            <Text style={[styles.profileUsername, { color: colors.textPrimary }]} numberOfLines={1}>
              {user ? user.username : 'Войти'}
            </Text>
          </TouchableOpacity>
        </View>

        {!!sessionNotice && !user && !authModalVisible && (
          <TouchableOpacity
            style={styles.sessionBanner}
            onPress={() => setAuthModalVisible(true)}
            activeOpacity={0.85}
          >
            <AppIcon name="lock" size={14} color="#B45309" style={{ marginRight: 8 }} />
            <Text style={styles.sessionBannerText}>Сессия завершена</Text>
            <Text style={styles.sessionBannerAction}>Войти</Text>
          </TouchableOpacity>
        )}

        {/* Текущий активный экран */}
        <View style={styles.content} key={refreshKey}>
          {currentTab === 'inbox' && <InboxScreen />}
          {currentTab === 'tasks' && <TasksScreen />}
          {currentTab === 'household' && <HouseholdScreen />}
          {currentTab === 'kitchen' && <KitchenScreen />}
          {currentTab === 'shopping' && <ShoppingScreen />}
        </View>

        {/* Нижняя навигация (Bottom Bar) с акцентными цветными тенями */}
        <View
          style={[
            styles.bottomBar,
            { backgroundColor: colors.headerBg, borderTopColor: colors.borderDivider },
          ]}
        >
          {(['inbox', 'tasks', 'household', 'kitchen', 'shopping'] as TabKey[]).map((tab) => {
            const isActive = currentTab === tab;
            const theme = tabThemes[tab];
            return (
              <TouchableOpacity
                key={tab}
                style={styles.navItem}
                onPress={() => setCurrentTab(tab)}
                activeOpacity={0.7}
              >
                <View
                  style={[
                    styles.navIconWrapper,
                    isActive && {
                      backgroundColor: theme.bg,
                      shadowColor: theme.color,
                      borderColor: theme.color + '60',
                    },
                  ]}
                >
                  <AppIcon
                    name={theme.icon}
                    size={22}
                    color={isActive ? theme.color : colors.textSecondary}
                  />
                  {tab === 'tasks' && candidateCount > 0 && (
                    <View style={styles.navBadge}>
                      <Text style={styles.navBadgeText}>{candidateCount}</Text>
                    </View>
                  )}
                </View>
                <Text
                  style={[
                    styles.navLabel,
                    isActive
                      ? { color: theme.color, fontWeight: 'bold' }
                      : { color: colors.textSecondary },
                  ]}
                >
                  {theme.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Мгновенный всплывающий диалог быстрого ввода (поверх экрана) */}
        <QuickCaptureModal
          visible={!!quickModalMode}
          mode={quickModalMode}
          isFromWidget={isFromWidget}
          sessionKey={quickModalSessionKey}
          onClose={() => {
            setQuickModalMode(null);
            setRefreshKey((k) => k + 1);
          }}
        />

        {/* Диалог авторизации / регистрации / профиля */}
        <AuthModal
          visible={authModalVisible}
          onClose={() => setAuthModalVisible(false)}
          onAuthChange={handleAuthChange}
          sessionNotice={sessionNotice}
        />
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <MainApp />
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#0B0F19' },
  container: { flex: 1, backgroundColor: '#0B0F19' },
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#0F172A',
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  brandIcon: {
    width: 24,
    height: 24,
    marginRight: 5,
    borderRadius: 6,
  },
  brandTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: '#64cdfae8',
    letterSpacing: 0.1,
  },
  onlineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
    marginLeft: 8,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 5,
  },
  dotUser: {
    backgroundColor: '#22C55E',
  },
  dotGuest: {
    backgroundColor: '#94A3B8',
  },
  statusText: {
    fontSize: 10,
    color: '#94A3B8',
    fontWeight: '600',
  },
  profileBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
    maxWidth: 160,
  },
  profileIcon: {
    fontSize: 14,
    marginRight: 6,
  },
  profileUsername: {
    fontSize: 12,
    fontWeight: '600',
    color: '#F8FAFC',
  },
  sessionBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    borderBottomWidth: 1,
    borderBottomColor: '#F59E0B',
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  sessionBannerText: {
    flex: 1,
    color: '#92400E',
    fontSize: 13,
    fontWeight: '600',
  },
  sessionBannerAction: {
    color: '#B45309',
    fontSize: 13,
    fontWeight: '800',
    textDecorationLine: 'underline',
  },
  content: { flex: 1 },
  bottomBar: {
    flexDirection: 'row',
    backgroundColor: '#0F172A',
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  navItem: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  navIconWrapper: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
    borderWidth: 1,
    borderColor: 'transparent',
    position: 'relative',
  },
  navBadge: {
    position: 'absolute',
    top: -2,
    right: 2,
    backgroundColor: '#10B981',
    borderRadius: 8,
    minWidth: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  navBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: 'bold',
  },
  navLabel: { fontSize: 11, color: '#94A3B8', fontWeight: '500' },
});

