import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Modal,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Linking,
} from 'react-native';
import { AuthAPI, SettingsAPI } from '../api/client';
import { NotificationService } from '../api/notifications';
import { LocalStorage } from '../api/storage';
import { updateAppWidgets } from '../api/widgetSync';
import { AppIcon } from './AppIcon';
import { copyWithToast } from '../utils/clipboard';
import { useTheme, ThemePreference } from '../theme/ThemeContext';

interface AuthModalProps {
  visible: boolean;
  onClose: () => void;
  onAuthChange?: () => void;
  sessionNotice?: string | null;
}

export function AuthModal({ visible, onClose, onAuthChange, sessionNotice }: AuthModalProps) {
  const { themePreference, systemScheme, colors, setThemePreference } = useTheme();
  const [themeMsg, setThemeMsg] = useState('');

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [currentUser, setCurrentUser] = useState<any | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [syncLocalData, setSyncLocalData] = useState(false);
  const passwordRef = React.useRef<TextInput>(null);
  const confirmPasswordRef = React.useRef<TextInput>(null);

  // Настройки уведомлений
  const [pantryNotifEnabled, setPantryNotifEnabled] = useState(true);
  const [pantryNotifFreq, setPantryNotifFreq] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [tasksNotifEnabled, setTasksNotifEnabled] = useState(true);
  const [tasksNotifTime, setTasksNotifTime] = useState('09:00');
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState('');
  const [systemTimeZone, setSystemTimeZone] = useState('Системное время');
  const [customTimeInput, setCustomTimeInput] = useState('09:00');


  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (visible) {
      loadUserStatus();
      setMode('login');
      setErrorMsg('');
      setSuccessMsg('');
      setSettingsSavedMsg('');
    }
  }, [visible]);

  const loadUserStatus = async () => {
    const user = await LocalStorage.getUser();
    const token = await LocalStorage.getToken();
    setCurrentUser(user);
    setAuthToken(token);
    try {
      const settings = await SettingsAPI.get();
      setPantryNotifEnabled(settings.pantryEnabled);
      setPantryNotifFreq(settings.pantryFrequency);
      setTasksNotifEnabled(settings.tasksEnabled);
      const timeVal = settings.tasksTime || '09:00';
      setTasksNotifTime(timeVal);
      setCustomTimeInput(timeVal);

      // Получаем системный часовой пояс устройства
      const tzInfo = await NotificationService.getSystemTimeZone();
      if (tzInfo && tzInfo.fullDisplay) {
        setSystemTimeZone(tzInfo.fullDisplay);
      }

    } catch (e) {
      console.warn('Error loading notification settings:', e);
    }
  };

  const handleSelectTheme = async (theme: ThemePreference) => {
    try {
      await setThemePreference(theme);
      setThemeMsg('✓ Тема оформления обновлена!');
      setTimeout(() => setThemeMsg(''), 2500);
    } catch (e) {
      console.warn('Error saving theme:', e);
    }
  };

  const getWebTasksUrl = () => {
    const baseUrl = 'https://duda-tasks.tiinservice.online/';
    if (!authToken) return baseUrl;
    return `${baseUrl}?token=${encodeURIComponent(authToken)}`;
  };

  const handleOpenWebTasks = async () => {
    const url = getWebTasksUrl();
    try {
      await Linking.openURL(url);
    } catch (err) {
      console.warn('Cannot open web URL:', err);
      copyWithToast(url, 'Ссылка на веб-версию');
    }
  };

  const handleCopyWebLink = () => {
    const url = getWebTasksUrl();
    copyWithToast(url, 'Ссылка на веб-версию');
  };

  const handleSaveNotificationSettings = async () => {
    try {
      setSettingsSaving(true);
      const updatedSettings = {
        pantryEnabled: pantryNotifEnabled,
        pantryFrequency: pantryNotifFreq,
        tasksEnabled: tasksNotifEnabled,
        tasksTime: tasksNotifTime,
      };
      await SettingsAPI.update(updatedSettings);

      // Синхронизируем нативные напоминания на устройстве
      await NotificationService.syncNotificationAlarms(updatedSettings);
      setSettingsSavedMsg('✓ Настройки уведомлений сохранены!');
      setTimeout(() => setSettingsSavedMsg(''), 3000);
    } catch (e) {
      console.warn('Error saving notification settings:', e);
    } finally {
      setSettingsSaving(false);
    }
  };

  const handleLogin = async () => {
    const cleanUser = username.trim();
    if (!cleanUser) {
      setErrorMsg('Введите имя пользователя');
      return;
    }
    if (!password) {
      setErrorMsg('Введите пароль');
      return;
    }

    try {
      setLoading(true);
      setErrorMsg('');
      const res = await AuthAPI.login(cleanUser, password);
      let syncInfo = '';
      if (syncLocalData) {
        const syncRes = await AuthAPI.syncGuestData();
        if (syncRes) {
          const total = (syncRes.synced_tasks_count || 0) +
            (syncRes.synced_pantry_count || 0) +
            (syncRes.synced_shopping_count || 0) +
            (syncRes.synced_inbox_count || 0);
          if (total > 0) {
            syncInfo = ` (синхронизировано ${total} записей)`;
          }
        }
      }
      setSuccessMsg(`Добро пожаловать, ${res.user.username}!${syncInfo}`);
      setCurrentUser(res.user);
      setAuthToken(res.access_token);
      onAuthChange?.();
      setTimeout(() => {
        onClose();
      }, 1200);
    } catch (e: any) {
      const raw = e?.message || '';
      let msg = raw;
      if (raw.toLowerCase().includes('abort') || raw.includes('Превышено время')) {
        msg = 'Сервер не ответил вовремя. Проверьте интернет-соединение.';
      } else if (raw.includes('Not Found') || raw.includes('404')) {
        msg = 'Сервер обновляется: эндпоинт авторизации временно недоступен.';
      } else if (raw.includes('unreachable') || raw.includes('Network') || raw.includes('Failed')) {
        msg = 'Нет связи с сервером. Проверьте подключение к интернету.';
      }
      setErrorMsg(msg || 'Ошибка входа. Проверьте данные и подключение');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async () => {
    const cleanUser = username.trim();
    if (cleanUser.length < 3) {
      setErrorMsg('Логин должен содержать не менее 3 символов');
      return;
    }
    if (password.length < 4) {
      setErrorMsg('Пароль должен содержать не менее 4 символов');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Пароли не совпадают');
      return;
    }

    try {
      setLoading(true);
      setErrorMsg('');
      const res = await AuthAPI.register(cleanUser, password);
      let syncInfo = '';
      if (syncLocalData) {
        const syncRes = await AuthAPI.syncGuestData();
        if (syncRes) {
          const total = (syncRes.synced_tasks_count || 0) +
            (syncRes.synced_pantry_count || 0) +
            (syncRes.synced_shopping_count || 0) +
            (syncRes.synced_inbox_count || 0);
          if (total > 0) {
            syncInfo = ` (перенесено ${total} локальных записей)`;
          }
        }
      }
      setSuccessMsg(`Аккаунт создан!${syncInfo}`);
      setCurrentUser(res.user);
      setAuthToken(res.access_token);
      onAuthChange?.();
      setTimeout(() => {
        onClose();
      }, 1200);
    } catch (e: any) {
      const raw = e?.message || '';
      let msg = raw;
      if (raw.toLowerCase().includes('abort') || raw.includes('Превышено время')) {
        msg = 'Сервер не ответил вовремя. Проверьте интернет-соединение.';
      } else if (raw.includes('Not Found') || raw.includes('404')) {
        msg = 'Сервер обновляется: эндпоинт авторизации временно недоступен.';
      } else if (raw.includes('unreachable') || raw.includes('Network') || raw.includes('Failed')) {
        msg = 'Нет связи с сервером. Проверьте подключение к интернету.';
      }
      setErrorMsg(msg || 'Ошибка регистрации');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      setLoading(true);
      await AuthAPI.logout();
      setCurrentUser(null);
      setAuthToken(null);
      setUsername('');
      setPassword('');
      setConfirmPassword('');
      setSuccessMsg('Вы вышли из системы');
      onAuthChange?.();
      setTimeout(() => {
        setSuccessMsg('');
        onClose();
      }, 1200);
    } catch (e: any) {
      setErrorMsg('Не удалось выйти');
    } finally {
      setLoading(false);
    }
  };

  const handleManualSync = async () => {
    try {
      setLoading(true);
      setErrorMsg('');
      const syncRes = await AuthAPI.syncGuestData();
      if (syncRes) {
        setSuccessMsg(
          `Синхронизировано: дел: ${syncRes.synced_tasks_count}, продуктов: ${syncRes.synced_pantry_count}, покупок: ${syncRes.synced_shopping_count}`
        );
        onAuthChange?.();
      } else {
        setErrorMsg('Не удалось синхронизировать данные');
      }
    } catch (e: any) {
      setErrorMsg(e.message || 'Ошибка синхронизации');
    } finally {
      setLoading(false);
    }
  };

  const renderNotificationSettings = () => (
    <View style={[styles.notifCard, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}>
      <View style={[styles.notifCardHeader, { borderBottomColor: colors.borderDivider }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <AppIcon name="bell" size={18} style={{ marginRight: 8 }} color={colors.isDark ? '#F8FAFC' : '#0F172A'} />
          <Text style={[styles.notifCardTitle, { color: colors.textPrimary }]}>Настройки уведомлений Duda</Text>
        </View>
      </View>

      {/* Блок Кладовой */}
      <View style={styles.notifSection}>
        <View style={styles.notifRow}>
          <View style={{ flex: 1, marginRight: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 2 }}>
              <AppIcon name="pantry" size={15} style={{ marginRight: 6 }} />
              <Text style={[styles.notifSectionTitle, { color: colors.textPrimary }]}>Кладовая</Text>
            </View>
            <Text style={[styles.notifSectionDesc, { color: colors.textSecondary }]}>
              Напоминания о запасах, остатках и ревизии продуктов
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.toggleBtn, pantryNotifEnabled ? styles.toggleOn : [styles.toggleOff, { backgroundColor: colors.inputBg, borderColor: colors.cardBorder }]]}
            onPress={() => setPantryNotifEnabled(!pantryNotifEnabled)}
          >
            <Text style={styles.toggleBtnText}>{pantryNotifEnabled ? 'ВКЛ' : 'ВЫКЛ'}</Text>
          </TouchableOpacity>
        </View>

        {pantryNotifEnabled && (
          <View style={styles.pillsRow}>
            {[
              { id: 'daily', label: 'Раз в день' },
              { id: 'weekly', label: 'Раз в неделю' },
              { id: 'monthly', label: 'Раз в месяц' },
            ].map((item) => (
              <TouchableOpacity
                key={item.id}
                style={[styles.pill, { backgroundColor: colors.inputBg, borderColor: colors.cardBorder }, pantryNotifFreq === item.id && styles.pillActive]}
                onPress={() => setPantryNotifFreq(item.id as any)}
              >
                <Text style={[styles.pillText, { color: colors.textSecondary }, pantryNotifFreq === item.id && styles.pillTextActive]}>
                  {item.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>

      <View style={[styles.notifDivider, { backgroundColor: colors.borderDivider }]} />

      {/* Блок Задач */}
      <View style={styles.notifSection}>
        <View style={styles.notifRow}>
          <View style={{ flex: 1, marginRight: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 2 }}>
              <AppIcon name="calendar" size={15} style={{ marginRight: 6 }} />
              <Text style={[styles.notifSectionTitle, { color: colors.textPrimary }]}>Задачи</Text>
            </View>
            <Text style={[styles.notifSectionDesc, { color: colors.textSecondary }]}>
              Напоминания о планах на день и дедлайнах
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.toggleBtn, tasksNotifEnabled ? styles.toggleOn : [styles.toggleOff, { backgroundColor: colors.inputBg, borderColor: colors.cardBorder }]]}
            onPress={() => setTasksNotifEnabled(!tasksNotifEnabled)}
          >
            <Text style={styles.toggleBtnText}>{tasksNotifEnabled ? 'ВКЛ' : 'ВЫКЛ'}</Text>
          </TouchableOpacity>
        </View>

        {tasksNotifEnabled && (
          <View style={{ marginTop: 6 }}>
            {/* Системный часовой пояс */}
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
              <AppIcon name="globe" size={13} style={{ marginRight: 5 }} />
              <Text style={{ fontSize: 12, color: colors.textSecondary }}>
                Часовой пояс устройства: <Text style={{ color: colors.isDark ? '#38BDF8' : '#0284C7', fontWeight: 'bold' }}>{systemTimeZone}</Text>
              </Text>
            </View>

            {/* Быстрые пресеты времени */}
            <View style={styles.pillsRow}>
              {[
                { id: '08:00', label: '08:00' },
                { id: '09:00', label: '09:00' },
                { id: '13:00', label: '13:00' },
                { id: '18:00', label: '18:00' },
                { id: '21:00', label: '21:00' },
              ].map((item) => (
                <TouchableOpacity
                  key={item.id}
                  style={[styles.pill, { backgroundColor: colors.inputBg, borderColor: colors.cardBorder }, tasksNotifTime === item.id && styles.pillActive]}
                  onPress={() => {
                    setTasksNotifTime(item.id);
                    setCustomTimeInput(item.id);
                  }}
                >
                  <Text style={[styles.pillText, { color: colors.textSecondary }, tasksNotifTime === item.id && styles.pillTextActive]}>
                    {item.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Поле точного ввода времени (ЧЧ:ММ) */}
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
              <Text style={{ fontSize: 12, color: colors.textSecondary, marginRight: 8 }}>Точное время (ЧЧ:ММ):</Text>
              <TextInput
                style={{
                  backgroundColor: colors.inputBg,
                  color: colors.textPrimary,
                  borderRadius: 8,
                  paddingHorizontal: 10,
                  paddingVertical: 4,
                  fontSize: 13,
                  borderWidth: 1,
                  borderColor: colors.inputBorder,
                  width: 70,
                  textAlign: 'center',
                }}
                value={customTimeInput}
                onChangeText={(val) => {
                  setCustomTimeInput(val);
                  if (/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/.test(val.trim())) {
                    setTasksNotifTime(val.trim());
                  }
                }}
                maxLength={5}
                keyboardType="numbers-and-punctuation"
                placeholder="09:00"
                placeholderTextColor={colors.textMuted}
              />
            </View>
          </View>
        )}
      </View>

      {!!settingsSavedMsg && (
        <Text style={styles.notifSavedSuccess}>{settingsSavedMsg}</Text>
      )}

      <TouchableOpacity
        style={[styles.saveSettingsBtn, { backgroundColor: colors.inputBg, borderColor: colors.cardBorder, borderWidth: 1, marginBottom: 8 }]}
        onPress={() => NotificationService.sendTestNotification('Duda 🔔', 'Локальные уведомления настроены и работают!')}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <AppIcon name="bell" size={15} style={{ marginRight: 6 }} color={colors.isDark ? '#38BDF8' : '#0284C7'} />
          <Text style={[styles.saveSettingsBtnText, { color: colors.isDark ? '#F8FAFC' : '#0F172A' }]}>Отправить тестовое уведомление</Text>
        </View>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.saveSettingsBtn}
        onPress={handleSaveNotificationSettings}
        disabled={settingsSaving}
      >
        {settingsSaving ? (
          <ActivityIndicator size="small" color="#FFFFFF" />
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <AppIcon name="save" size={16} style={{ marginRight: 6 }} />
            <Text style={styles.saveSettingsBtnText}>Сохранить настройки уведомлений</Text>
          </View>
        )}
      </TouchableOpacity>
    </View>
  );

  const renderThemeSettings = () => (
    <View style={[styles.notifCard, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}>
      <View style={[styles.notifCardHeader, { borderBottomColor: colors.borderDivider }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <AppIcon name="sparkles" size={18} style={{ marginRight: 8 }} />
          <Text style={[styles.notifCardTitle, { color: colors.textPrimary }]}>Тема оформления</Text>
        </View>
      </View>

      <View style={styles.notifSection}>
        <Text style={[styles.notifSectionTitle, { color: colors.textPrimary }]}>
          Приложение и виджеты
        </Text>
        <Text style={[styles.notifSectionDesc, { color: colors.textSecondary }]}>
          {themePreference === 'system'
            ? `Синхронизируется с темой Android (сейчас: ${systemScheme === 'light' ? '☀️ светлая' : '🌙 тёмная'})`
            : 'Единая выбранная тема для всего интерфейса и виджетов'}
        </Text>

        <View style={[styles.pillsRow, { marginTop: 10 }]}>
          <TouchableOpacity
            style={[
              styles.pill,
              { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 10, paddingHorizontal: 4, backgroundColor: colors.inputBg, borderColor: colors.cardBorder },
              themePreference === 'system' && styles.pillActive,
            ]}
            onPress={() => handleSelectTheme('system')}
          >
            <Text
              style={[
                styles.pillText,
                { color: colors.textSecondary },
                themePreference === 'system' && styles.pillTextActive,
                { fontSize: 12, fontWeight: 'bold' },
              ]}
              numberOfLines={1}
            >
              ⚙️ Системная
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.pill,
              { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 10, paddingHorizontal: 4, backgroundColor: colors.inputBg, borderColor: colors.cardBorder },
              themePreference === 'dark' && styles.pillActive,
            ]}
            onPress={() => handleSelectTheme('dark')}
          >
            <Text
              style={[
                styles.pillText,
                { color: colors.textSecondary },
                themePreference === 'dark' && styles.pillTextActive,
                { fontSize: 12, fontWeight: 'bold' },
              ]}
              numberOfLines={1}
            >
              🌙 Тёмная
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.pill,
              { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 10, paddingHorizontal: 4, backgroundColor: colors.inputBg, borderColor: colors.cardBorder },
              themePreference === 'light' && styles.pillActive,
            ]}
            onPress={() => handleSelectTheme('light')}
          >
            <Text
              style={[
                styles.pillText,
                { color: colors.textSecondary },
                themePreference === 'light' && styles.pillTextActive,
                { fontSize: 12, fontWeight: 'bold' },
              ]}
              numberOfLines={1}
            >
              ☀️ Светлая
            </Text>
          </TouchableOpacity>
        </View>

        {!!themeMsg && (
          <Text style={[styles.notifSavedSuccess, { marginTop: 10 }]}>{themeMsg}</Text>
        )}
      </View>
    </View>
  );

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <TouchableOpacity activeOpacity={1} style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.dialogCard, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}>
          {/* Заголовок */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <AppIcon name={currentUser ? 'user' : 'lock'} size={20} style={{ marginRight: 8 }} />
              <Text style={[styles.title, { color: colors.textPrimary }]}>
                {currentUser ? 'Личный профиль' : 'Вход в Duda'}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={[styles.closeBtn, { backgroundColor: colors.inputBg }]} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <AppIcon name="cross" size={14} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.scrollView}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={true}
            keyboardShouldPersistTaps="handled"
            nestedScrollEnabled={true}
          >
            {/* Оповещения об успехе или ошибке */}
            {!!sessionNotice && !currentUser && (
              <View style={styles.sessionNoticeBox}>
                <AppIcon name="lock" size={16} color="#F59E0B" style={{ marginRight: 8 }} />
                <Text style={[styles.sessionNoticeText, { color: colors.isDark ? '#FDE68A' : '#92400E' }]}>
                  {sessionNotice}
                </Text>
              </View>
            )}
            {!!errorMsg && (
              <View style={styles.errorBox}>
                <Text style={[styles.errorText, !colors.isDark && { color: '#B91C1C' }]}>⚠️ {errorMsg}</Text>
              </View>
            )}
            {!!successMsg && (
              <View style={styles.successBox}>
                <Text style={[styles.successText, !colors.isDark && { color: '#15803D' }]}>✓ {successMsg}</Text>
              </View>
            )}

            {currentUser ? (
              /* Состояние авторизованного пользователя */
              <View style={styles.profileSection}>
                <View style={styles.avatarCircle}>
                  <Text style={styles.avatarLetter}>
                    {currentUser.username ? currentUser.username.charAt(0).toUpperCase() : 'U'}
                  </Text>
                </View>

                <Text style={[styles.userNameText, { color: colors.textPrimary }]}>{currentUser.username}</Text>
                <Text style={styles.userStatusBadge}>● Онлайн аккаунт</Text>

                {/* Карточка веб-версии задач со встроенным токеном */}
                <View style={[styles.webLinkCard, { backgroundColor: colors.cardBgSubtle, borderColor: colors.cardBorder }]}>
                  <View style={styles.webLinkHeaderRow}>
                    <AppIcon name="globe" size={18} color="#38BDF8" style={{ marginRight: 8 }} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.webLinkTitle, { color: colors.textPrimary }]}>Веб-версия задач</Text>
                      <Text style={styles.webLinkSubtitle}>duda-tasks.tiinservice.online</Text>
                    </View>
                  </View>

                  <Text style={[styles.webLinkDesc, { color: colors.textSecondary }]}>
                    Вход без пароля: ссылка содержит ваш персональный токен доступа
                  </Text>

                  <View style={styles.webLinkButtonsRow}>
                    <TouchableOpacity
                      style={styles.webLinkOpenBtn}
                      onPress={handleOpenWebTasks}
                      activeOpacity={0.7}
                    >
                      <AppIcon name="externalLink" size={14} color="#FFFFFF" style={{ marginRight: 6 }} />
                      <Text style={styles.webLinkOpenText}>Открыть в браузере</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.webLinkCopyBtn, !colors.isDark && { backgroundColor: '#E0F2FE' }] }
                      onPress={handleCopyWebLink}
                      activeOpacity={0.7}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    >
                      <AppIcon name="copy" size={14} color="#38BDF8" style={{ marginRight: 6 }} />
                      <Text style={styles.webLinkCopyText}>Копировать</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={[styles.infoCard, { backgroundColor: colors.cardBgSubtle, borderColor: colors.cardBorder }]}>
                  <Text style={[styles.infoLabel, { color: colors.textSecondary }]}>Ваши данные синхронизируются с сервером и защищены вашим паролем.</Text>
                </View>

                {/* Настройки уведомлений */}
                {renderNotificationSettings()}

                {/* Настройки темы оформления */}
                {renderThemeSettings()}

                <TouchableOpacity
                  style={[styles.btn, styles.syncBtn, { backgroundColor: colors.inputBg, borderColor: colors.cardBorder, borderWidth: 1 }]}
                  onPress={handleManualSync}
                  disabled={loading}
                >
                  {loading ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <AppIcon name="refresh" size={16} style={{ marginRight: 6 }} />
                      <Text style={[styles.syncBtnText, { color: colors.isDark ? '#38BDF8' : '#0284C7' }]}>Синхронизировать сейчас</Text>
                    </View>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.btn, styles.logoutBtn]}
                  onPress={handleLogout}
                  disabled={loading}
                >
                  <Text style={styles.logoutBtnText}>Выйти из аккаунта</Text>
                </TouchableOpacity>
              </View>
            ) : (
              /* Состояние для гостя: вкладки Вход / Регистрация */
              <View>
                <View style={[styles.tabContainer, { backgroundColor: colors.inputBg, borderColor: colors.cardBorder, borderWidth: 1 }]}>
                  <TouchableOpacity
                    style={[styles.tab, mode === 'login' && styles.tabActive]}
                    onPress={() => {
                      setMode('login');
                      setErrorMsg('');
                      setSyncLocalData(false);
                    }}
                  >
                    <Text style={[styles.tabText, { color: colors.textSecondary }, mode === 'login' && styles.tabTextActive]}>
                      Вход
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.tab, mode === 'register' && styles.tabActive]}
                    onPress={() => {
                      setMode('register');
                      setErrorMsg('');
                      setSyncLocalData(true);
                    }}
                  >
                    <Text style={[styles.tabText, { color: colors.textSecondary }, mode === 'register' && styles.tabTextActive]}>
                      Регистрация
                    </Text>
                  </TouchableOpacity>
                </View>
                <View style={styles.inputGroup}>
                  <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Имя пользователя (Логин)</Text>
                  <TextInput
                    style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.inputBorder, color: colors.textPrimary }]}
                    placeholder={mode === 'login' ? "Введите ваш логин" : "Придумайте логин"}
                    placeholderTextColor={colors.textMuted}
                    value={username}
                    onChangeText={setUsername}
                    autoCapitalize="none"
                    autoCorrect={false}
                    returnKeyType="next"
                    onSubmitEditing={() => passwordRef.current?.focus()}
                    multiline={false}
                    numberOfLines={1}
                  />
                </View>

                <View style={styles.inputGroup}>
                  <View style={styles.labelRow}>
                    <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Пароль</Text>
                    <TouchableOpacity onPress={() => setShowPassword(!showPassword)}>
                      <Text style={styles.togglePasswordText}>
                        {showPassword ? 'Скрыть' : 'Показать'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                  <TextInput
                    ref={passwordRef}
                    style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.inputBorder, color: colors.textPrimary }]}
                    placeholder="Введите пароль"
                    placeholderTextColor={colors.textMuted}
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    returnKeyType={mode === 'register' ? 'next' : 'done'}
                    onSubmitEditing={() => {
                      if (mode === 'register') {
                        confirmPasswordRef.current?.focus();
                      } else {
                        handleLogin();
                      }
                    }}
                    multiline={false}
                    numberOfLines={1}
                  />
                </View>

                {mode === 'register' && (
                  <View style={styles.inputGroup}>
                    <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Повторите пароль</Text>
                    <TextInput
                      ref={confirmPasswordRef}
                      style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.inputBorder, color: colors.textPrimary }]}
                      placeholder="Подтверждение пароля"
                      placeholderTextColor={colors.textMuted}
                      value={confirmPassword}
                      onChangeText={setConfirmPassword}
                      secureTextEntry={!showPassword}
                      autoCapitalize="none"
                      returnKeyType="done"
                      onSubmitEditing={handleRegister}
                      multiline={false}
                      numberOfLines={1}
                    />
                  </View>
                )}

                {/* Чекбокс переноса локальных данных */}
                <TouchableOpacity
                  style={styles.checkboxRow}
                  onPress={() => setSyncLocalData(!syncLocalData)}
                  activeOpacity={0.8}
                >
                  <View style={[styles.checkbox, { backgroundColor: colors.inputBg, borderColor: colors.cardBorder }, syncLocalData && styles.checkboxActive]}>
                    {syncLocalData && <Text style={styles.checkmark}>✓</Text>}
                  </View>
                  <Text style={[styles.checkboxLabel, { color: colors.textSecondary }]}>
                    {mode === 'register'
                      ? 'Перенести текущие локальные данные в новый аккаунт'
                      : 'Объединить локальные данные с облаком'}
                  </Text>
                </TouchableOpacity>

                {/* Основная кнопка действия */}
                <TouchableOpacity
                  style={[styles.btn, styles.primaryBtn]}
                  onPress={mode === 'login' ? handleLogin : handleRegister}
                  disabled={loading}
                >
                  {loading ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.primaryBtnText}>
                      {mode === 'login' ? 'Войти в аккаунт' : 'Зарегистрироваться'}
                    </Text>
                  )}
                </TouchableOpacity>

                {/* Кнопка продолжения как гость */}
                <TouchableOpacity
                  style={styles.guestBtn}
                  onPress={onClose}
                  disabled={loading}
                >
                  <Text style={[styles.guestBtnText, { color: colors.textSecondary }]}>
                    Продолжить как гость (оффлайн режим)
                  </Text>
                </TouchableOpacity>

                {/* Настройки темы оформления для гостя */}
                <View style={{ marginTop: 12 }}>
                  {renderThemeSettings()}
                </View>

                {/* Ссылка на веб-версию для гостя */}
                <TouchableOpacity
                  style={styles.guestWebLinkBtn}
                  onPress={() => Linking.openURL('https://duda-tasks.tiinservice.online/')}
                  activeOpacity={0.7}
                >
                  <AppIcon name="globe" size={13} color={colors.textSecondary} style={{ marginRight: 6 }} />
                  <Text style={[styles.guestWebLinkText, { color: colors.textSecondary }]}>
                    Веб-версия задач: duda-tasks.tiinservice.online
                  </Text>
                  <AppIcon name="externalLink" size={11} color={colors.textSecondary} style={{ marginLeft: 4 }} />
                </TouchableOpacity>
              </View>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  dialogCard: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '88%',
    backgroundColor: '#0F172A',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#334155',
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 10,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerIcon: {
    fontSize: 22,
    marginRight: 8,
  },
  title: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#F8FAFC',
  },
  closeBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: '#1E293B',
  },
  closeText: {
    color: '#94A3B8',
    fontSize: 16,
    fontWeight: 'bold',
    lineHeight: 16,
  },
  scrollView: {
    flexShrink: 1,
    width: '100%',
  },
  scrollContent: {
    paddingBottom: 24,
  },
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: '#1E293B',
    borderRadius: 10,
    padding: 3,
    marginBottom: 18,
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 8,
  },
  tabActive: {
    backgroundColor: '#38BDF8',
  },
  tabText: {
    fontSize: 14,
    color: '#94A3B8',
    fontWeight: '600',
  },
  tabTextActive: {
    color: '#0F172A',
    fontWeight: 'bold',
  },
  inputGroup: {
    marginBottom: 14,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  inputLabel: {
    fontSize: 13,
    color: '#CBD5E1',
    marginBottom: 6,
    fontWeight: '500',
  },
  togglePasswordText: {
    fontSize: 12,
    color: '#38BDF8',
    marginBottom: 6,
  },
  input: {
    height: 46,
    backgroundColor: '#1E293B',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#334155',
    color: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 0,
    fontSize: 15,
    includeFontPadding: false,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 12,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#64748B',
    marginRight: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1E293B',
  },
  checkboxActive: {
    backgroundColor: '#38BDF8',
    borderColor: '#38BDF8',
  },
  checkmark: {
    color: '#0F172A',
    fontSize: 12,
    fontWeight: 'bold',
  },
  checkboxLabel: {
    flex: 1,
    color: '#94A3B8',
    fontSize: 12,
    lineHeight: 16,
  },
  btn: {
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  primaryBtn: {
    backgroundColor: '#2563EB',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: 'bold',
  },
  guestBtn: {
    marginTop: 14,
    paddingVertical: 8,
    alignItems: 'center',
  },
  guestBtnText: {
    color: '#64748B',
    fontSize: 13,
    textDecorationLine: 'underline',
  },
  sessionNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.45)',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  sessionNoticeText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  errorBox: {
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderWidth: 1,
    borderColor: '#EF4444',
    borderRadius: 8,
    padding: 10,
    marginBottom: 12,
  },
  errorText: {
    color: '#FCA5A5',
    fontSize: 13,
  },
  successBox: {
    backgroundColor: 'rgba(34, 197, 94, 0.15)',
    borderWidth: 1,
    borderColor: '#22C55E',
    borderRadius: 8,
    padding: 10,
    marginBottom: 12,
  },
  successText: {
    color: '#86EFAC',
    fontSize: 13,
  },
  profileSection: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  avatarCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#38BDF8',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  avatarLetter: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#0F172A',
  },
  userNameText: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#FFFFFF',
    marginBottom: 4,
  },
  userStatusBadge: {
    fontSize: 12,
    color: '#22C55E',
    fontWeight: '600',
    marginBottom: 16,
  },
  webLinkCard: {
    width: '100%',
    backgroundColor: '#1E293B',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#334155',
  },
  webLinkHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  webLinkTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  webLinkSubtitle: {
    fontSize: 11,
    color: '#38BDF8',
    marginTop: 1,
  },
  webLinkDesc: {
    fontSize: 11,
    color: '#94A3B8',
    marginBottom: 10,
    lineHeight: 15,
  },
  webLinkButtonsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  webLinkOpenBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0284C7',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  webLinkOpenText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  webLinkCopyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0C4A6E40',
    borderWidth: 1,
    borderColor: '#0284C7',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  webLinkCopyText: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '600',
  },
  guestWebLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
    paddingVertical: 8,
  },
  guestWebLinkText: {
    fontSize: 11,
    color: '#64748B',
    textDecorationLine: 'underline',
  },
  infoCard: {
    backgroundColor: '#1E293B',
    borderRadius: 10,
    padding: 12,
    width: '100%',
    marginBottom: 16,
  },
  infoLabel: {
    color: '#94A3B8',
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
  syncBtn: {
    backgroundColor: '#0284C7',
    width: '100%',
    marginBottom: 8,
  },
  syncBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: 'bold',
  },
  logoutBtn: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: '#EF4444',
    width: '100%',
  },
  logoutBtnText: {
    color: '#EF4444',
    fontSize: 14,
    fontWeight: '600',
  },

  // Настройки уведомлений (Duda Alerts)
  notifCard: {
    backgroundColor: '#0F172A',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#334155',
    width: '100%',
    marginBottom: 16,
  },
  notifCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
    paddingBottom: 8,
  },
  notifCardTitle: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#F8FAFC',
  },
  notifSection: {
    marginVertical: 4,
  },
  notifRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  notifSectionTitle: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#E2E8F0',
  },
  notifSectionDesc: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 2,
    lineHeight: 15,
  },
  toggleBtn: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
    minWidth: 54,
    alignItems: 'center',
  },
  toggleOn: {
    backgroundColor: '#065F46',
    borderColor: '#10B981',
  },
  toggleOff: {
    backgroundColor: '#1E293B',
    borderColor: '#475569',
  },
  toggleBtnText: {
    fontSize: 11,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },
  pillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
    marginBottom: 4,
  },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
  },
  pillActive: {
    backgroundColor: '#2563EB',
    borderColor: '#60A5FA',
  },
  pillText: {
    fontSize: 11,
    color: '#94A3B8',
    fontWeight: '600',
  },
  pillTextActive: {
    color: '#FFFFFF',
    fontWeight: 'bold',
  },
  notifDivider: {
    height: 1,
    backgroundColor: '#1E293B',
    marginVertical: 10,
  },
  notifSavedSuccess: {
    color: '#34D399',
    fontSize: 12,
    fontWeight: 'bold',
    textAlign: 'center',
    marginVertical: 8,
  },
  saveSettingsBtn: {
    backgroundColor: '#4F46E5',
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 10,
  },
  saveSettingsBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: 'bold',
  },
});
