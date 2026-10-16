import React, { useState, useEffect } from 'react';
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

export function TasksScreen() {
  const [activeTab, setActiveTab] = useState<'today' | 'soon' | '1_6_months'>('today');
  const [tasks, setTasks] = useState<any[]>([]);
  const [newTitle, setNewTitle] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    loadTasks();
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
    if (!title || submitting) return;
    setSubmitting(true);
    setNewTitle('');
    try {
      await TasksAPI.create(title, activeTab);
      await loadTasks();
    } catch (e) {
      console.warn('Error creating task:', e);
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggle = async (id: number) => {
    try {
      await TasksAPI.toggle(id);
      await loadTasks();
    } catch (e) {
      console.warn('Error toggling task:', e);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await TasksAPI.delete(id);
      await loadTasks();
    } catch (e) {
      console.warn('Error deleting task:', e);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.headerTitle}>📅 Задачи и Планирование</Text>

      {/* Вкладки: Сегодня / Скоро / 1-6 месяцев */}
      <View style={styles.tabs}>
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
            Скоро (1–2 нед)
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, activeTab === '1_6_months' && styles.tabActive]}
          onPress={() => setActiveTab('1_6_months')}
        >
          <Text style={[styles.tabText, activeTab === '1_6_months' && styles.tabTextActive]}>
            1–6 месяцев
          </Text>
        </TouchableOpacity>
      </View>

      {/* Быстрое добавление дела */}
      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          placeholder={
            activeTab === 'today'
              ? 'Новое дело на сегодня...'
              : activeTab === 'soon'
              ? 'Дело на ближайшие дни...'
              : 'Долгосрочная цель (ТО, врач, страховка)...'
          }
          placeholderTextColor="#94A3B8"
          value={newTitle}
          onChangeText={setNewTitle}
          onSubmitEditing={handleAddTask}
          editable={!submitting}
        />
        <TouchableOpacity
          style={[styles.addBtn, (submitting || !newTitle.trim()) && { opacity: 0.5 }]}
          onPress={handleAddTask}
          disabled={submitting || !newTitle.trim()}
        >
          <Text style={styles.addBtnText}>+ Добавить</Text>
        </TouchableOpacity>
      </View>

      {/* Список задач */}
      {loading ? (
        <ActivityIndicator size="large" color="#3B82F6" style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={tasks}
          keyExtractor={(item) => item.id.toString()}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>Нет задач в этой категории</Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.taskCard}>
              <TouchableOpacity
                style={styles.checkbox}
                onPress={() => handleToggle(item.id)}
              >
                <Text style={{ fontSize: 18 }}>{item.is_completed ? '✅' : '⬜'}</Text>
              </TouchableOpacity>
              <Text
                style={[
                  styles.taskTitle,
                  item.is_completed && styles.taskTitleCompleted,
                ]}
              >
                {item.title}
              </Text>
              <TouchableOpacity onPress={() => handleDelete(item.id)}>
                <Text style={styles.deleteIcon}>✕</Text>
              </TouchableOpacity>
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0B0F19', padding: 16 },
  headerTitle: { fontSize: 24, fontWeight: 'bold', color: '#F8FAFC', marginBottom: 16 },
  tabs: { flexDirection: 'row', backgroundColor: '#1E293B', borderRadius: 12, padding: 4, marginBottom: 16 },
  tab: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 8 },
  tabActive: { backgroundColor: '#3B82F6' },
  tabText: { color: '#94A3B8', fontSize: 13, fontWeight: '600' },
  tabTextActive: { color: '#FFFFFF', fontWeight: 'bold' },
  inputRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  input: {
    flex: 1,
    backgroundColor: '#1E293B',
    borderRadius: 12,
    paddingHorizontal: 14,
    color: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#334155',
  },
  addBtn: {
    backgroundColor: '#3B82F6',
    borderRadius: 12,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  addBtnText: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 14 },
  taskCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#334155',
  },
  checkbox: { marginRight: 10 },
  taskTitle: { flex: 1, color: '#F1F5F9', fontSize: 14 },
  taskTitleCompleted: { textDecorationLine: 'line-through', color: '#64748B' },
  deleteIcon: { color: '#EF4444', fontSize: 16, paddingHorizontal: 8 },
  emptyBox: { alignItems: 'center', marginTop: 40 },
  emptyText: { color: '#64748B', fontSize: 14 },
});
