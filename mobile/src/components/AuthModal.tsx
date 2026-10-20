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
} from 'react-native';
import { AuthAPI } from '../api/client';
import { LocalStorage } from '../api/storage';

interface AuthModalProps {
  visible: boolean;
  onClose: () => void;
  onAuthChange?: () => void;
}

export function AuthModal({ visible, onClose, onAuthChange }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [currentUser, setCurrentUser] = useState<any | null>(null);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [syncLocalData, setSyncLocalData] = useState(true);
  const passwordRef = React.useRef<TextInput>(null);
  const confirmPasswordRef = React.useRef<TextInput>(null);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (visible) {
      loadUserStatus();
      setErrorMsg('');
      setSuccessMsg('');
    }
  }, [visible]);

  const loadUserStatus = async () => {
    const user = await LocalStorage.getUser();
    setCurrentUser(user);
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
      setUsername('');
      setPassword('');
      setConfirmPassword('');
      setSuccessMsg('Вы вышли из системы');
      onAuthChange?.();
      setTimeout(() => {
        setSuccessMsg('');
      }, 1500);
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

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <View style={styles.dialogCard}>
          {/* Заголовок */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Text style={styles.headerIcon}>🔐</Text>
              <Text style={styles.title}>
                {currentUser ? 'Личный профиль' : 'Вход в Duda'}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Text style={styles.closeText}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
            {/* Оповещения об успехе или ошибке */}
            {!!errorMsg && (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>⚠️ {errorMsg}</Text>
              </View>
            )}
            {!!successMsg && (
              <View style={styles.successBox}>
                <Text style={styles.successText}>✓ {successMsg}</Text>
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

                <Text style={styles.userNameText}>{currentUser.username}</Text>
                <Text style={styles.userStatusBadge}>● Онлайн аккаунт</Text>

                <View style={styles.infoCard}>
                  <Text style={styles.infoLabel}>Ваши данные синхронизируются с сервером и защищены вашим паролем.</Text>
                </View>

                <TouchableOpacity
                  style={[styles.btn, styles.syncBtn]}
                  onPress={handleManualSync}
                  disabled={loading}
                >
                  {loading ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.syncBtnText}>🔄 Синхронизировать сейчас</Text>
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
                <View style={styles.tabContainer}>
                  <TouchableOpacity
                    style={[styles.tab, mode === 'login' && styles.tabActive]}
                    onPress={() => {
                      setMode('login');
                      setErrorMsg('');
                    }}
                  >
                    <Text style={[styles.tabText, mode === 'login' && styles.tabTextActive]}>
                      Вход
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.tab, mode === 'register' && styles.tabActive]}
                    onPress={() => {
                      setMode('register');
                      setErrorMsg('');
                    }}
                  >
                    <Text style={[styles.tabText, mode === 'register' && styles.tabTextActive]}>
                      Регистрация
                    </Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Имя пользователя (Логин)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Придумайте логин"
                    placeholderTextColor="#64748B"
                    value={username}
                    onChangeText={setUsername}
                    autoCapitalize="none"
                    autoCorrect={false}
                    returnKeyType="next"
                    onSubmitEditing={() => passwordRef.current?.focus()}
                  />
                </View>

                <View style={styles.inputGroup}>
                  <View style={styles.labelRow}>
                    <Text style={styles.inputLabel}>Пароль</Text>
                    <TouchableOpacity onPress={() => setShowPassword(!showPassword)}>
                      <Text style={styles.togglePasswordText}>
                        {showPassword ? 'Скрыть' : 'Показать'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                  <TextInput
                    ref={passwordRef}
                    style={styles.input}
                    placeholder="Введите пароль"
                    placeholderTextColor="#64748B"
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
                  />
                </View>

                {mode === 'register' && (
                  <View style={styles.inputGroup}>
                    <Text style={styles.inputLabel}>Повторите пароль</Text>
                    <TextInput
                      ref={confirmPasswordRef}
                      style={styles.input}
                      placeholder="Подтверждение пароля"
                      placeholderTextColor="#64748B"
                      value={confirmPassword}
                      onChangeText={setConfirmPassword}
                      secureTextEntry={!showPassword}
                      autoCapitalize="none"
                      returnKeyType="done"
                      onSubmitEditing={handleRegister}
                    />
                  </View>
                )}

                {/* Чекбокс переноса локальных данных */}
                <TouchableOpacity
                  style={styles.checkboxRow}
                  onPress={() => setSyncLocalData(!syncLocalData)}
                  activeOpacity={0.8}
                >
                  <View style={[styles.checkbox, syncLocalData && styles.checkboxActive]}>
                    {syncLocalData && <Text style={styles.checkmark}>✓</Text>}
                  </View>
                  <Text style={styles.checkboxLabel}>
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
                  <Text style={styles.guestBtnText}>
                    Продолжить как гость (оффлайн режим)
                  </Text>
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
  scrollContent: {
    paddingBottom: 4,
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
    backgroundColor: '#1E293B',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#334155',
    color: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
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
});
