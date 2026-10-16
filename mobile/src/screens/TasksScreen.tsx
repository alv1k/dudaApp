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

type TabType = 'all' | 'today' | 'soon' | '1_6_months';

export function TasksScreen() {
  const [activeTab, setActiveTab] = useState<TabType>('all');
  const [targetTimeframe, setTargetTimeframe] = useState<'today' | 'soon' | '1_6_months'>('today');
  const [tasks, setTasks] = useState<any[]>([]);
  const [newTitle, setNewTitle] = useState('');
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<TextInput>(null);

  useEffect(() => {
    loadTasks();
    if (activeTab !== 'all') {
      setTargetTimeframe(activeTab);
    }
  }, [activeTab]);

  const loadTasks = async () => {
    try {
      setLoading(true);
      const data = await TasksAPI.getAll(activeTab);
      setTasks(data);
    } catch (e) {
      console.warn('Error loading tasks:', e);
    } finally {
      setLoading(false);
    }
  };

  const handleAddTask = async () => {
    const title = newTitle.trim();
    if (!title) {
      inputRef.current?.focus();
      return;
    }

    // Мгновенное оптимистичное добавление в UI (0 мс)
    const tempTask = {
      id: Date.now(),
      title,
      timeframe: targetTimeframe,
      is_completed: false,
    };
    setNewTitle('');
    setTasks((prev) => [tempTask, ...prev]);

    try {
      await TasksAPI.create(title, targetTimeframe);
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
        return { label: 'Сегодня', style: styles.badgeToday };
      case 'soon':
        return { label: 'Скоро', style: styles.badgeSoon };
      case '1_6_months':
        return { label: 'В долгую', style: styles.badgeLong };
      default:
        return { label: 'Сегодня', style: styles.badgeToday };
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.headerTitle}>📅 Задачи и Планирование</Text>

      {/* Вкладки: Все / Сегодня / Скоро / В долгую */}
      <View style={styles.tabs}>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'all' && styles.tabActive]}
          onPress={() => setActiveTab('all')}
        >
          <Text style={[styles.tabText, activeTab === 'all' && styles.tabTextActive]}>
            📌 Все
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'today' && styles.tabActive]}
          onPress={() => setActiveTab('today')}
        >
          <Text style={[styles.tabText, activeTab === 'today' && styles.tabTextActive]}>
            Сегодня
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'soon' && styles.tabActive]}
          onPress={() => setActiveTab('soon')}
        >
          <Text style={[styles.tabText, activeTab === 'soon' && styles.tabTextActive]}>
            Скоро
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, activeTab === '1_6_months' && styles.tabActive]}
          onPress={() => setActiveTab('1_6_months')}
        >
          <Text style={[styles.tabText, activeTab === '1_6_months' && styles.tabTextActive]}>
            В долгую
          </Text>
        </TouchableOpacity>
      </View>

      {/* Выбор горизонта планирования для нового дела */}
      <View style={styles.timeframeSelector}>
        <Text style={styles.selectorLabel}>Срок:</Text>
        <TouchableOpacity
          style={[styles.chip, targetTimeframe === 'today' && styles.chipToday]}
          onPress={() => setTargetTimeframe('today')}
        >
          <Text style={[styles.chipText, targetTimeframe === 'today' && styles.chipTextActive]}>
            Сегодня
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.chip, targetTimeframe === 'soon' && styles.chipSoon]}
          onPress={() => setTargetTimeframe('soon')}
        >
          <Text style={[styles.chipText, targetTimeframe === 'soon' && styles.chipTextActive]}>
            Скоро
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.chip, targetTimeframe === '1_6_months' && styles.chipLong]}
          onPress={() => setTargetTimeframe('1_6_months')}
        >
          <Text style={[styles.chipText, targetTimeframe === '1_6_months' && styles.chipTextActive]}>
            В долгую
          </Text>
        </TouchableOpacity>
      </View>

      {/* Строка быстрого ввода */}
      <View style={styles.inputRow}>
        <TextInput
          ref={inputRef}
          style={styles.input}
          placeholder={
            targetTimeframe === 'today'
              ? 'Новое дело на сегодня...'
              : targetTimeframe === 'soon'
              ? 'Дело на ближайшие дни (скоро)...'
              : 'Долгосрочная цель (в долгую)...'
          }
          placeholderTextColor="#94A3B8"
          value={newTitle}
          onChangeText={setNewTitle}
          onSubmitEditing={handleAddTask}
        />
        <TouchableOpacity style={styles.addBtn} onPress={handleAddTask}>
          <Text style={styles.addBtnText}>+ Добавить</Text>
        </TouchableOpacity>
      </View>

      {/* Список задач */}
      {loading && tasks.length === 0 ? (
        <ActivityIndicator size="large" color="#3B82F6" style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={tasks}
          keyExtractor={(item) => item.id.toString()}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 30 }}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>Нет задач в этой категории</Text>
            </View>
          }
          renderItem={({ item }) => {
            const badge = getTimeframeBadge(item.timeframe);
            return (
              <View style={styles.taskCard}>
                <TouchableOpacity
                  style={styles.checkbox}
                  onPress={() => handleToggle(item.id)}
                >
                  <Text style={{ fontSize: 16 }}>{item.is_completed ? '✅' : '⬜'}</Text>
                </TouchableOpacity>

                <View style={styles.taskContent}>
                  <Text
                    style={[
                      styles.taskTitle,
                      item.is_completed && styles.taskTitleCompleted,
                    ]}
                  >
                    {item.title}
                  </Text>
                  <View style={[styles.badge, badge.style]}>
                    <Text style={styles.badgeText}>{badge.label}</Text>
                  </View>
                </View>

                <TouchableOpacity onPress={() => handleDelete(item.id)}>
                  <Text style={styles.deleteIcon}>✕</Text>
                </TouchableOpacity>
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0B0F19', padding: 14 },
  headerTitle: { fontSize: 22, fontWeight: 'bold', color: '#F8FAFC', marginBottom: 12 },
  tabs: {
    flexDirection: 'row',
    backgroundColor: '#1E293B',
    borderRadius: 10,
    padding: 3,
    marginBottom: 10,
  },
  tab: { flex: 1, paddingVertical: 7, alignItems: 'center', borderRadius: 8 },
  tabActive: { backgroundColor: '#3B82F6' },
  tabText: { color: '#94A3B8', fontSize: 12, fontWeight: '600' },
  tabTextActive: { color: '#FFFFFF', fontWeight: 'bold' },
  timeframeSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    gap: 6,
  },
  selectorLabel: { color: '#64748B', fontSize: 12, marginRight: 2 },
  chip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
  },
  chipToday: { backgroundColor: '#1E3A8A', borderColor: '#3B82F6' },
  chipSoon: { backgroundColor: '#78350F', borderColor: '#F59E0B' },
  chipLong: { backgroundColor: '#581C87', borderColor: '#A855F7' },
  chipText: { color: '#94A3B8', fontSize: 11, fontWeight: '500' },
  chipTextActive: { color: '#FFFFFF', fontWeight: 'bold' },
  inputRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  input: {
    flex: 1,
    backgroundColor: '#1E293B',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    color: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#334155',
    fontSize: 13,
  },
  addBtn: {
    backgroundColor: '#3B82F6',
    borderRadius: 10,
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  addBtnText: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 13 },
  taskCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    borderRadius: 10,
    paddingVertical: 5, // Маленький вертикальный паддинг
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
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  badgeToday: { backgroundColor: '#1E3A8A' },
  badgeSoon: { backgroundColor: '#78350F' },
  badgeLong: { backgroundColor: '#581C87' },
  badgeText: { color: '#E2E8F0', fontSize: 10, fontWeight: '600' },
  deleteIcon: { color: '#EF4444', fontSize: 15, paddingHorizontal: 6 },
  emptyBox: { alignItems: 'center', marginTop: 40 },
  emptyText: { color: '#64748B', fontSize: 13 },
});
