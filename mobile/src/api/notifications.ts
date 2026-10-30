import { NativeModules, Platform, PermissionsAndroid } from 'react-native';
import { NotificationSettings } from './storage';

const { LocalNotificationModule } = NativeModules;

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

