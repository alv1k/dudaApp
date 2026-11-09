import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  FlatList,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { TasksAPI } from '../api/client';
import { updateAppWidgets } from '../api/widgetSync';
import { subscribeToInboxEvents } from '../api/inboxSocket';
import { AppIcon } from '../components/AppIcon';
import { ScreenHeader } from '../components/ScreenHeader';
import { copyWithToast } from '../utils/clipboard';
import { useTheme } from '../theme/ThemeContext';
import { formatDate } from '../utils/dateFormat';

type TabType = 'all' | 'today' | 'soon' | '1_6_months';

export function TasksScreen() {
  const { colors } = useTheme();
  const [activeTab, setActiveTab] = useState<TabType>('all');
  const [tasks, setTasks] = useState<any[]>([]);
  const [candidateTasks, setCandidateTasks] = useState<any[]>([]);
  const [newTitle, setNewTitle] = useState('');
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<TextInput>(null);

  useEffect(() => {
    loadTasks();
  }, [activeTab]);

  useEffect(() => {
    const unsub = subscribeToInboxEvents((event) => {
      if (
        event?.type === 'TASK_COMPLETION_CANDIDATES' ||
        event?.type === 'TASK_COMPLETION_CONFIRMED'
      ) {
        loadTasks();
      }
    });
    return () => {
      unsub();
    };
  }, []);

  const handleConfirmCandidates = async (action: 'complete' | 'dismiss') => {
    const ids = candidateTasks.map((t: any) => t.id);
    if (ids.length === 0) return;

    setCandidateTasks([]);
    setTasks((prev) =>
      prev.map((t) => {
        if (ids.includes(t.id)) {
          return {
            ...t,
            completion_candidate: false,
            is_completed: action === 'complete' ? true : t.is_completed,
            done: action === 'complete' ? true : t.done,
          };
        }
        return t;
      })
    );

    try {
      await TasksAPI.confirmCompletion(ids, action);
      await loadTasks();
    } catch (e) {
      console.warn('Error confirming candidate tasks:', e);
    }
  };

  const loadTasks = async () => {
    try {
      setLoading(true);
      const [rawData, allData] = await Promise.all([
        TasksAPI.getAll(activeTab),
        TasksAPI.getAll('all'),
      ]);
      const data = activeTab === 'all'
        ? (rawData || []).filter((t: any) => t.timeframe !== 'household')
        : (rawData || []);

      const candidates = (allData || []).filter(
        (t: any) => t.completion_candidate && !t.is_completed && t.timeframe !== 'household'
      );
      setCandidateTasks(candidates);
      // Сортировка: сначала активные (Сегодня -> Скоро -> В долгую), затем завершенные
      const timeframeOrder: Record<string, number> = {
        today: 1,
        soon: 2,
        '1_6_months': 3,
      };

      const sorted = [...(data || [])].sort((a: any, b: any) => {
        const aComp = a.is_completed ? 1 : 0;
        const bComp = b.is_completed ? 1 : 0;
        if (aComp !== bComp) return aComp - bComp;

        // Приоритет: сначала Сегодня, затем Скоро, затем В долгую
        const aTime = timeframeOrder[a.timeframe] || 99;
        const bTime = timeframeOrder[b.timeframe] || 99;
        if (aTime !== bTime) return aTime - bTime;

        return (b.id || 0) - (a.id || 0);
      });

      // Исключение дубликатов по ID и по нормализованному названию
      const seenIds = new Set<any>();
      const seenTitles = new Set<string>();

      const unique = sorted.filter((item: any) => {
        if (!item) return false;

        if (item.id !== undefined && item.id !== null) {
          if (seenIds.has(item.id)) return false;
          seenIds.add(item.id);
        }

        const cleanTitle = (item.title || '').trim().toLowerCase();
        if (cleanTitle) {
          if (seenTitles.has(cleanTitle)) return false;
          seenTitles.add(cleanTitle);
        }

        return true;
      });

      setTasks(unique);
      updateAppWidgets();
    } catch (e) {
      console.warn('Error loading tasks:', e);
    } finally {
      setLoading(false);
    }
  };

  const getTargetTimeframe = (): 'today' | 'soon' | '1_6_months' => {
    if (activeTab === 'soon') return 'soon';
    if (activeTab === '1_6_months') return '1_6_months';
    return 'today';
  };

  const handleAddTask = async () => {
    const title = newTitle.trim();
    if (!title) {
      inputRef.current?.focus();
      return;
    }

    const timeframe = getTargetTimeframe();
    setNewTitle('');

    try {
      await TasksAPI.create(title, timeframe);
      await loadTasks();
    } catch (e) {
      console.warn('Error creating task:', e);
    }
  };

  const handleToggle = async (id: number) => {
    // Оптимистичное переключение
    setTasks((prev) =>
      prev.map((t) => (t.id === id ? { ...t, is_completed: !t.is_completed } : t))
    );
    try {
      await TasksAPI.toggle(id);
      await loadTasks();
    } catch (e) {
      console.warn('Error toggling task:', e);
    }
  };

  const handleDelete = async (id: number) => {
    // Оптимистичное удаление
    setTasks((prev) => prev.filter((t) => t.id !== id));
    try {
      await TasksAPI.delete(id);
      await loadTasks();
    } catch (e) {
      console.warn('Error deleting task:', e);
    }
  };

  const getTimeframeBadge = (timeframe: string) => {
    switch (timeframe) {
      case 'today':
        return { label: 'Сегодня', style: [styles.badgeToday, !colors.isDark && { backgroundColor: '#E0F2FE', borderColor: '#38BDF8' }], textStyle: styles.badgeTextToday };
      case 'soon':
        return { label: 'Скоро', style: [styles.badgeSoon, !colors.isDark && { backgroundColor: '#EEF2FF', borderColor: '#818CF8' }], textStyle: styles.badgeTextSoon };
      case '1_6_months':
        return { label: 'В долгую', style: [styles.badgeLong, !colors.isDark && { backgroundColor: '#FAF5FF', borderColor: '#C084FC' }], textStyle: styles.badgeTextLong };
      default:
        return { label: 'Сегодня', style: [styles.badgeToday, !colors.isDark && { backgroundColor: '#E0F2FE', borderColor: '#38BDF8' }], textStyle: styles.badgeTextToday };
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <ScreenHeader
        icon="calendar"
        title="Задачи и Планирование"
        subtitle="Текущие дела, ближайшие планы и задачи на будущее"
      />

      {/* Баннер претендентов на завершение из веб-версии Duda */}
      {candidateTasks.length > 0 && (
        <View
          style={[
            styles.candidateBanner,
            {
              backgroundColor: colors.isDark ? '#064E3B40' : '#ECFDF5',
              borderColor: colors.isDark ? '#059669' : '#10B981',
            },
          ]}
        >
          <View style={styles.candidateHeaderRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
              <AppIcon name="calendar" size={15} color={colors.isDark ? '#34D399' : '#059669'} />
              <Text
                style={[
                  styles.candidateBannerTitle,
                  { color: colors.isDark ? '#A7F3D0' : '#065F46' },
                ]}
              >
                Претенденты на завершение ({candidateTasks.length})
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => handleConfirmCandidates('dismiss')}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={[styles.candidateDismissLink, { color: colors.textMuted }]}>Скрыть</Text>
            </TouchableOpacity>
          </View>

          <Text style={[styles.candidateBannerSubtitle, { color: colors.textSecondary }]}>
            Отправлено из веб-версии Duda. Подтвердите выполнение:
          </Text>

          <View style={styles.candidateList}>
            {candidateTasks.map((t: any) => (
              <View key={t.id} style={styles.candidateItemRow}>
                <View style={styles.candidateDot} />
                <Text
                  style={[styles.candidateItemText, { color: colors.textPrimary }]}
                  numberOfLines={1}
                >
                  {t.title}
                </Text>
              </View>
            ))}
          </View>

          <View style={styles.candidateActionsRow}>
            <TouchableOpacity
              style={[styles.candidateConfirmBtn, { backgroundColor: '#10B981' }]}
              onPress={() => handleConfirmCandidates('complete')}
            >
              <Text style={styles.candidateConfirmBtnText}>
                Утвердить выполнение ({candidateTasks.length})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.candidateRejectBtn,
                { backgroundColor: colors.isDark ? '#1E293B' : '#E2E8F0', borderColor: colors.cardBorder },
              ]}
              onPress={() => handleConfirmCandidates('dismiss')}
            >
              <Text style={[styles.candidateRejectBtnText, { color: colors.textSecondary }]}>
                Отклонить
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Вкладки: Все / Скоро / В долгую / Сегодня */}
      <View style={[styles.tabs, { backgroundColor: colors.inputBg, borderColor: colors.cardBorder, borderWidth: 1 }]}>
        <TouchableOpacity
          style={[
            styles.tab,
            { backgroundColor: colors.cardBg, borderColor: colors.cardBorder },
            activeTab === 'all' && [styles.tabActiveAll, !colors.isDark && { backgroundColor: '#E2E8F0', borderColor: '#94A3B8' }],
          ]}
          onPress={() => setActiveTab('all')}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <AppIcon name="pin" size={12} style={{ marginRight: 4 }} color={activeTab === 'all' ? '#38BDF8' : colors.textSecondary} />
            <Text style={[styles.tabText, { color: colors.textSecondary }, activeTab === 'all' && [styles.tabTextActiveAll, !colors.isDark && { color: '#0F172A' }]]}>
              Все
            </Text>
          </View>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.tab,
            { backgroundColor: colors.cardBg, borderColor: colors.cardBorder },
            activeTab === 'today' && styles.tabActiveToday,
          ]}
          onPress={() => setActiveTab('today')}
        >
          <Text style={[styles.tabText, { color: colors.textSecondary }, activeTab === 'today' && styles.tabTextActiveToday]}>
            Сегодня
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.tab,
            { backgroundColor: colors.cardBg, borderColor: colors.cardBorder },
            activeTab === 'soon' && styles.tabActiveSoon,
          ]}
          onPress={() => setActiveTab('soon')}
        >
          <Text style={[styles.tabText, { color: colors.textSecondary }, activeTab === 'soon' && styles.tabTextActiveSoon]}>
            Скоро
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.tab,
            { backgroundColor: colors.cardBg, borderColor: colors.cardBorder },
            activeTab === '1_6_months' && styles.tabActiveLong,
          ]}
          onPress={() => setActiveTab('1_6_months')}
        >
          <Text style={[styles.tabText, { color: colors.textSecondary }, activeTab === '1_6_months' && styles.tabTextActiveLong]}>
            В долгую
          </Text>
        </TouchableOpacity>
      </View>

      {/* Строка быстрого ввода */}
      <View style={styles.inputRow}>
        <TextInput
          ref={inputRef}
          style={[
            styles.input,
            {
              backgroundColor: colors.inputBg,
              borderColor: colors.inputBorder,
              color: colors.textPrimary,
            },
          ]}
          placeholder={
            activeTab === 'soon'
              ? 'Дело на ближайшие дни...'
              : activeTab === '1_6_months'
                ? 'Долгосрочная цель...'
                : 'Новое дело на сегодня...'
          }
          placeholderTextColor={colors.textMuted}
          value={newTitle}
          onChangeText={setNewTitle}
          onSubmitEditing={handleAddTask}
          multiline={false}
          numberOfLines={1}
        />
        <TouchableOpacity style={styles.addBtn} onPress={handleAddTask}>
          <AppIcon name="plus" size={13} style={{ marginRight: 4 }} />
          <Text style={styles.addBtnText}>Добавить</Text>
        </TouchableOpacity>
      </View>

      {/* Список задач */}
      {
        loading && tasks.length === 0 ? (
          <ActivityIndicator size="large" color="#3B82F6" style={{ marginTop: 40 }} />
        ) : (
          <FlatList
            data={tasks}
            keyExtractor={(item) => item.id.toString()}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: 30 }}
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Text style={[styles.emptyText, { color: colors.textMuted }]}>Нет записей в этой категории</Text>
              </View>
            }
            renderItem={({ item }) => {
              const badge = getTimeframeBadge(item.timeframe);
              return (
                <View
                  style={[
                    styles.taskCard,
                    { backgroundColor: colors.cardBg, borderColor: colors.cardBorder },
                  ]}
                >
                  <TouchableOpacity
                    style={styles.checkbox}
                    onPress={() => handleToggle(item.id)}
                  >
                    <AppIcon
                      name={item.is_completed ? 'taskChecked' : 'taskUnchecked'}
                      size={20}
                    />
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.taskContent}
                    activeOpacity={0.7}
                    onLongPress={() => copyWithToast(item.title, 'Задача')}
                  >
                    <Text
                      style={[
                        styles.taskTitle,
                        { color: colors.textPrimary },
                        item.is_completed && styles.taskTitleCompleted,
                      ]}
                    >
                      {item.title}
                    </Text>
                    <View style={styles.taskMetaRow}>
                      {item.created_at ? (
                        <Text style={[styles.taskDateText, { color: colors.textMuted }]}>
                          {formatDate(item.created_at)}
                        </Text>
                      ) : null}
                      <View style={[styles.badge, badge.style]}>
                        <Text style={[styles.badgeText, badge.textStyle]}>{badge.label}</Text>
                      </View>
                    </View>
                  </TouchableOpacity>

                  <TouchableOpacity onPress={() => handleDelete(item.id)}>
                    <AppIcon name="cross" size={16} />
                  </TouchableOpacity>
                </View>
              );
            }}
          />
        )
      }
    </View >
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0B0F19', padding: 14 },
  tabs: {
    flexDirection: 'row',
    borderRadius: 10,
    padding: 3,
    marginBottom: 10,
    gap: 4,
  },
  tab: { flex: 1, paddingVertical: 6, alignItems: 'center', borderRadius: 7 },
  tabText: { color: '#94A3B8', fontSize: 11, fontWeight: '600' },
  tabActiveAll: {
    backgroundColor: '#334155',
    borderWidth: 1,
    borderColor: '#94A3B8',
  },
  tabTextActiveAll: { color: '#F8FAFC', fontWeight: 'bold' },
  tabActiveToday: {
    backgroundColor: '#0284C725',
    borderWidth: 1,
    borderColor: '#38BDF8',
  },
  tabTextActiveToday: { color: '#38BDF8', fontWeight: 'bold' },
  tabActiveSoon: {
    backgroundColor: '#4F46E525',
    borderWidth: 1,
    borderColor: '#818CF8',
  },
  tabTextActiveSoon: { color: '#818CF8', fontWeight: 'bold' },
  tabActiveLong: {
    backgroundColor: '#9333EA25',
    borderWidth: 1,
    borderColor: '#C084FC',
  },
  tabTextActiveLong: { color: '#C084FC', fontWeight: 'bold' },
  inputRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  input: {
    flex: 1,
    height: 40,
    backgroundColor: '#1E293B',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 0,
    color: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#334155',
    fontSize: 13,
    includeFontPadding: false,
  },
  addBtn: {
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#3B82F6',
    borderRadius: 10,
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  addBtnText: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 13 },
  taskCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    borderRadius: 10,
    paddingVertical: 5,
    paddingHorizontal: 10,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: '#334155',
  },
  checkbox: { marginRight: 8 },
  taskContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: 6,
  },
  taskTitle: {
    flex: 1,
    color: '#F1F5F9',
    fontSize: 13,
    marginRight: 6,
  },
  taskTitleCompleted: {
    textDecorationLine: 'line-through',
    color: '#64748B',
  },
  taskMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  taskDateText: {
    fontSize: 10,
    marginRight: 6,
    fontWeight: '500',
  },
  badge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  badgeToday: { backgroundColor: '#0C4A6E25', borderColor: '#0284C7' },
  badgeTextToday: { color: '#38BDF8', fontSize: 10, fontWeight: '700' },
  badgeSoon: { backgroundColor: '#312E8125', borderColor: '#4F46E5' },
  badgeTextSoon: { color: '#818CF8', fontSize: 10, fontWeight: '700' },
  badgeLong: { backgroundColor: '#581C8725', borderColor: '#9333EA' },
  badgeTextLong: { color: '#C084FC', fontSize: 10, fontWeight: '700' },
  badgeText: { fontSize: 10, fontWeight: '600' },
  deleteIcon: { color: '#EF4444', fontSize: 15, paddingHorizontal: 6 },
  emptyBox: { alignItems: 'center', marginTop: 40 },
  emptyText: { color: '#64748B', fontSize: 13 },
  candidateBanner: {
    borderRadius: 14,
    borderWidth: 1.5,
    padding: 12,
    marginBottom: 12,
  },
  candidateHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  candidateBannerTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  candidateDismissLink: {
    fontSize: 11,
    fontWeight: '500',
  },
  candidateBannerSubtitle: {
    fontSize: 11,
    marginBottom: 8,
  },
  candidateList: {
    marginBottom: 10,
    gap: 4,
  },
  candidateItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 2,
  },
  candidateDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#10B981',
    marginRight: 6,
  },
  candidateItemText: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  candidateActionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  candidateConfirmBtn: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  candidateConfirmBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 12,
  },
  candidateRejectBtn: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  candidateRejectBtnText: {
    fontWeight: '600',
    fontSize: 12,
  },
});
