import { NativeModules, Platform, PermissionsAndroid } from 'react-native';
import { NotificationSettings } from './storage';

const { LocalNotificationModule } = NativeModules;

export interface SystemTimeZoneInfo {
  id: string;
  name: string;
  offset: string;
  fullDisplay: string;
}

export const NotificationService = {
  /**
   * Запрос разрешения на показ уведомлений (Android 13+)
   */
  async requestPermission(): Promise<boolean> {
    if (Platform.OS === 'android' && Platform.Version >= 33) {
      try {
        const granted = await PermissionsAndroid.request(
          'android.permission.POST_NOTIFICATIONS' as any,
          {
            title: 'Уведомления Duda',
            message: 'Разрешите приложению отправлять напоминания о задачах и сроках продуктов',
            buttonPositive: 'Разрешить',
            buttonNegative: 'Отмена',
          }
        );
        return granted === PermissionsAndroid.RESULTS.GRANTED;
      } catch (e) {
        console.warn('Failed to request POST_NOTIFICATIONS permission:', e);
        return false;
      }
    }
    return true;
  },

  /**
   * Получить системный часовой пояс устройства
   */
  async getSystemTimeZone(): Promise<SystemTimeZoneInfo> {
    if (Platform.OS === 'android' && LocalNotificationModule?.getSystemTimeZone) {
      try {
        const res = await LocalNotificationModule.getSystemTimeZone();
        if (res && res.id) return res;
      } catch (e) {
        console.warn('Failed to get system timezone from native module:', e);
      }
    }
    // Fallback через Intl / JS Date
    try {
      const timeZoneId = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      const offsetMinutes = -new Date().getTimezoneOffset();
      const offsetHours = Math.floor(Math.abs(offsetMinutes) / 60);
      const sign = offsetMinutes >= 0 ? '+' : '-';
      const offsetStr = `${sign}${offsetHours}`;
      return {
        id: timeZoneId,
        name: timeZoneId,
        offset: offsetStr,
        fullDisplay: `${timeZoneId} (UTC${offsetStr})`,
      };
    } catch {
      return {
        id: 'Local',
        name: 'Local',
        offset: '+0',
        fullDisplay: 'Системное время устройства',
      };
    }
  },

  /**
   * Безопасное сворачивание приложения в фон (для закрытия из виджетов без краша)
   */
  async moveTaskToBack(): Promise<boolean> {
    if (Platform.OS === 'android' && LocalNotificationModule?.moveTaskToBack) {
      try {
        return await LocalNotificationModule.moveTaskToBack();
      } catch (e) {
        console.warn('Failed to move task to back:', e);
      }
    }
    return false;
  },

  /**
   * Настройка и планирование ежедневных/еженедельных будильников уведомлений
   */
  async syncNotificationAlarms(settings: NotificationSettings): Promise<void> {
    if (Platform.OS !== 'android' || !LocalNotificationModule) return;
    try {
      await LocalNotificationModule.setupNotifications({
        tasksEnabled: !!settings.tasksEnabled,
        tasksTime: settings.tasksTime || '09:00',
        pantryEnabled: !!settings.pantryEnabled,
        pantryFrequency: settings.pantryFrequency || 'weekly',
      });
    } catch (e) {
      console.warn('Failed to setup native notification alarms:', e);
    }
  },

  /**
   * Отправка мгновенного тестового уведомления
   */
  async sendTestNotification(title?: string, message?: string): Promise<boolean> {
    if (Platform.OS !== 'android' || !LocalNotificationModule) return false;
    try {
      const hasPermission = await this.requestPermission();
      if (!hasPermission) return false;
      await LocalNotificationModule.testNotification(
        title || 'Тест уведомлений Duda 🔔',
        message || 'Локальные напоминания работают стабильно!'
      );
      return true;
    } catch (e) {
      console.warn('Failed to send test notification:', e);
      return false;
    }
  },
};
