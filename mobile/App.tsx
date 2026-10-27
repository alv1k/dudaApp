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
import { updateAppWidgets } from './src/api/widgetSync';
import { LocalStorage } from './src/api/storage';
import { AuthAPI, TasksAPI, InboxAPI, ShoppingAPI } from './src/api/client';

export default function App() {
  const [currentTab, setCurrentTab] = useState<'inbox' | 'tasks' | 'household' | 'kitchen' | 'shopping'>('inbox');
  const [quickModalMode, setQuickModalMode] = useState<'voice' | 'text' | null>(null);
  const [isFromWidget, setIsFromWidget] = useState(false);
  const [authModalVisible, setAuthModalVisible] = useState(false);
  const [user, setUser] = useState<any | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    // Загружаем текущего пользователя
    loadCurrentUser();

    // Обновляем виджеты при старте из локального кэша
    updateAppWidgets();

    // Фоновая синхронизация свежих данных с сервера при запуске
    syncInitialData();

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

  const syncInitialData = async () => {
    try {
      await Promise.allSettled([
        TasksAPI.getAll('today'),
        TasksAPI.getAll('soon'),
        InboxAPI.getAll(true),
        ShoppingAPI.getAll(false),
      ]);
      updateAppWidgets();
    } catch { }
  };

  const loadCurrentUser = async () => {
    const localUser = await LocalStorage.getUser();
    setUser(localUser);
    try {
      const serverUser = await AuthAPI.getMe();
      if (serverUser) setUser(serverUser);
    } catch { }
  };

  const handleAuthChange = async () => {
    await loadCurrentUser();
    setRefreshKey((k) => k + 1);
    updateAppWidgets();
  };

  const handleDeepLink = (url: string) => {
    if (url.includes('quick-voice')) {
      setIsFromWidget(true);
      setQuickModalMode('voice');
    } else if (url.includes('quick-text')) {
      setIsFromWidget(true);
      setQuickModalMode('text');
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
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#0B0F19" />
      <View style={styles.container}>
        {/* Верхняя панель (Header Bar) с названием и профилем */}
        <View style={styles.topHeader}>
          <View style={styles.brandRow}>
            <Image source={require('./assets/duda-icon.png')} style={styles.brandIcon} />
            <Text style={styles.brandTitle}>Duda</Text>
            <View style={styles.onlineBadge}>
              <View style={[styles.statusDot, user ? styles.dotUser : styles.dotGuest]} />
              <Text style={styles.statusText}>{user ? 'В сети' : 'Гость'}</Text>
            </View>
          </View>

          <TouchableOpacity
            style={styles.profileBtn}
            onPress={() => setAuthModalVisible(true)}
            activeOpacity={0.7}
          >
            <AppIcon name={user ? 'user' : 'key'} size={15} style={{ marginRight: 6 }} />
            <Text style={styles.profileUsername} numberOfLines={1}>
              {user ? user.username : 'Войти'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Текущий активный экран */}
        <View style={styles.content} key={refreshKey}>
          {currentTab === 'inbox' && <InboxScreen />}
          {currentTab === 'tasks' && <TasksScreen />}
          {currentTab === 'household' && <HouseholdScreen />}
          {currentTab === 'kitchen' && <KitchenScreen />}
          {currentTab === 'shopping' && <ShoppingScreen />}
        </View>

        {/* Нижняя навигация (Bottom Bar) */}
        <View style={styles.bottomBar}>
          <TouchableOpacity
            style={styles.navItem}
            onPress={() => setCurrentTab('inbox')}
          >
            <AppIcon name="inbox" size={22} style={{ marginBottom: 3 }} />
            <Text style={[styles.navLabel, currentTab === 'inbox' && styles.navLabelActive]}>
              Буфер
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.navItem}
            onPress={() => setCurrentTab('tasks')}
          >
            <AppIcon name="calendar" size={22} style={{ marginBottom: 3 }} />
            <Text style={[styles.navLabel, currentTab === 'tasks' && styles.navLabelActive]}>
              Задачи
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.navItem}
            onPress={() => setCurrentTab('household')}
          >
            <AppIcon name="household" size={22} style={{ marginBottom: 3 }} />
            <Text style={[styles.navLabel, currentTab === 'household' && styles.navLabelActive]}>
              Быт
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.navItem}
            onPress={() => setCurrentTab('kitchen')}
          >
            <AppIcon name="kitchen" size={22} style={{ marginBottom: 3 }} />
            <Text style={[styles.navLabel, currentTab === 'kitchen' && styles.navLabelActive]}>
              Кухня
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.navItem}
            onPress={() => setCurrentTab('shopping')}
          >
            <AppIcon name="cart" size={22} style={{ marginBottom: 3 }} />
            <Text style={[styles.navLabel, currentTab === 'shopping' && styles.navLabelActive]}>
              Покупки
            </Text>
          </TouchableOpacity>
        </View>

        {/* Мгновенный всплывающий диалог быстрого ввода (поверх экрана) */}
        <QuickCaptureModal
          visible={!!quickModalMode}
          mode={quickModalMode}
          isFromWidget={isFromWidget}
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
        />
      </View>
    </SafeAreaView>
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
  content: { flex: 1 },
  bottomBar: {
    flexDirection: 'row',
    backgroundColor: '#1E293B',
    borderTopWidth: 1,
    borderTopColor: '#334155',
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  navItem: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  navIcon: { fontSize: 20, marginBottom: 2 },
  navLabel: { fontSize: 11, color: '#94A3B8', fontWeight: '500' },
  navLabelActive: { color: '#38BDF8', fontWeight: 'bold' },
});

