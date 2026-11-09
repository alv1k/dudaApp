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
import { AppIcon } from '../components/AppIcon';
import { ScreenHeader } from '../components/ScreenHeader';
import { IconName } from '../widgets/widgetIcons';
import { copyWithToast } from '../utils/clipboard';
import { useTheme } from '../theme/ThemeContext';
import { formatDate } from '../utils/dateFormat';

type HouseholdFilter = 'all' | 'sizes' | 'hardware' | 'info';

export function HouseholdScreen() {
  const { colors } = useTheme();
  const [items, setItems] = useState<any[]>([]);
  const [newTitle, setNewTitle] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<HouseholdFilter>('all');
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<TextInput>(null);

  useEffect(() => {
    loadHousehold();
  }, []);

  const loadHousehold = async () => {
    try {
      setLoading(true);
      const data = await TasksAPI.getAll('household');

      // Сортировка: новые сверху
      const sorted = [...(data || [])].sort((a: any, b: any) => (b.id || 0) - (a.id || 0));

      // Дедупликация по ID и названию
      const seenIds = new Set<any>();
      const seenTitles = new Set<string>();
      const unique = sorted.filter((item: any) => {
        if (!item || !item.title) return false;
        if (item.id !== undefined && item.id !== null) {
          if (seenIds.has(item.id)) return false;
          seenIds.add(item.id);
        }
        const clean = (item.title || '').trim().toLowerCase();
        if (seenTitles.has(clean)) return false;
        seenTitles.add(clean);
        return true;
      });

      setItems(unique);
      updateAppWidgets();
    } catch (e) {
      console.warn('Error loading household items:', e);
    } finally {
      setLoading(false);
    }
  };

  const handleAdd = async () => {
    const title = newTitle.trim();
    if (!title) {
      inputRef.current?.focus();
      return;
    }

    setNewTitle('');

    // Оптимистичное добавление
    const tempItem = {
      id: Date.now(),
      title,
      timeframe: 'household',
      is_completed: false,
      created_at: new Date().toISOString(),
    };
    setItems((prev) => [tempItem, ...prev]);

    try {
      await TasksAPI.create(title, 'household');
      await loadHousehold();
    } catch (e) {
      console.warn('Error creating household item:', e);
    }
  };

  const handleDelete = async (id: number) => {
    setItems((prev) => prev.filter((i) => i.id !== id));
    try {
      await TasksAPI.delete(id);
      await loadHousehold();
    } catch (e) {
      console.warn('Error deleting household item:', e);
    }
  };

  // Определение категории по ключевым словам для умной сортировки/фильтрации
  const getItemTag = (title: string): { label: string; iconName: IconName } => {
    const t = (title || '').toLowerCase();
    if (t.includes('размер') || t.includes('х') || t.includes('x') || t.includes('см') || t.includes('мм') || t.includes('одеял') || t.includes('подушк') || t.includes('матрас') || t.includes('простын') || t.includes('штор') || t.includes('стол') || t.includes('двер')) {
      return { label: 'Размер', iconName: 'ruler' };
    }
    if (t.includes('фильтр') || t.includes('ламп') || t.includes('цокол') || t.includes('батарейк') || t.includes('пылесос') || t.includes('мешок') || t.includes('шланг') || t.includes('кран') || t.includes('прокладк')) {
      return { label: 'Оснащение', iconName: 'bulb' };
    }
    return { label: 'Инфо', iconName: 'household' };
  };

  // Фильтрация списка по поиску и тегам
  const filteredItems = items.filter((item) => {
    const title = (item.title || '').toLowerCase();
    if (searchQuery.trim() && !title.includes(searchQuery.trim().toLowerCase())) {
      return false;
    }
    if (activeFilter === 'all') return true;
    const tag = getItemTag(item.title);
    if (activeFilter === 'sizes') return tag.label === 'Размер';
    if (activeFilter === 'hardware') return tag.label === 'Оснащение';
    if (activeFilter === 'info') return tag.label === 'Инфо';
    return true;
  });

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <ScreenHeader
        icon="household"
        title="Быт и заметки"
        subtitle="Размеры вещей, параметры дома, фильтры, лампы и памятки"
      />

      {/* Быстрый поиск (если записей больше 2) */}
      {items.length > 2 && (
        <View
          style={[
            styles.searchRow,
            { backgroundColor: colors.cardBg, borderColor: colors.cardBorder },
          ]}
        >
          <AppIcon name="search" size={16} style={{ marginRight: 8 }} color={colors.textSecondary} />
          <TextInput
            style={[styles.searchInput, { color: colors.textPrimary }]}
            placeholder="Найти размер или вещь..."
            placeholderTextColor={colors.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
            multiline={false}
            numberOfLines={1}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <AppIcon name="cross" size={14} color={colors.textSecondary} />
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Фильтр-теги: Все / Размеры / Оснащение / Инфо */}
      <View style={styles.filterRow}>
        <TouchableOpacity
          style={[
            styles.filterChip,
            { backgroundColor: colors.cardBg, borderColor: colors.cardBorder },
            activeFilter === 'all' && [styles.filterChipActive, !colors.isDark && { backgroundColor: '#FFEDD5', borderColor: '#EA580C' }],
          ]}
          onPress={() => setActiveFilter('all')}
        >
          <Text
            style={[
              styles.filterChipText,
              { color: colors.textSecondary },
              activeFilter === 'all' && [styles.filterChipTextActive, !colors.isDark && { color: '#C2410C' }],
            ]}
          >
            Все ({items.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.filterChip,
            { backgroundColor: colors.cardBg, borderColor: colors.cardBorder },
            activeFilter === 'sizes' && [styles.filterChipActive, !colors.isDark && { backgroundColor: '#FFEDD5', borderColor: '#EA580C' }],
          ]}
          onPress={() => setActiveFilter('sizes')}
        >
          <AppIcon name="ruler" size={13} style={{ marginRight: 4 }} color={activeFilter === 'sizes' ? '#FB923C' : colors.textSecondary} />
          <Text
            style={[
              styles.filterChipText,
              { color: colors.textSecondary },
              activeFilter === 'sizes' && [styles.filterChipTextActive, !colors.isDark && { color: '#C2410C' }],
            ]}
          >
            Размеры
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.filterChip,
            { backgroundColor: colors.cardBg, borderColor: colors.cardBorder },
            activeFilter === 'hardware' && [styles.filterChipActive, !colors.isDark && { backgroundColor: '#FFEDD5', borderColor: '#EA580C' }],
          ]}
          onPress={() => setActiveFilter('hardware')}
        >
          <AppIcon name="bulb" size={13} style={{ marginRight: 4 }} color={activeFilter === 'hardware' ? '#FB923C' : colors.textSecondary} />
          <Text
            style={[
              styles.filterChipText,
              { color: colors.textSecondary },
              activeFilter === 'hardware' && [styles.filterChipTextActive, !colors.isDark && { color: '#C2410C' }],
            ]}
          >
            Оснащение
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.filterChip,
            { backgroundColor: colors.cardBg, borderColor: colors.cardBorder },
            activeFilter === 'info' && [styles.filterChipActive, !colors.isDark && { backgroundColor: '#FFEDD5', borderColor: '#EA580C' }],
          ]}
          onPress={() => setActiveFilter('info')}
        >
          <AppIcon name="household" size={13} style={{ marginRight: 4 }} color={activeFilter === 'info' ? '#FB923C' : colors.textSecondary} />
          <Text
            style={[
              styles.filterChipText,
              { color: colors.textSecondary },
              activeFilter === 'info' && [styles.filterChipTextActive, !colors.isDark && { color: '#C2410C' }],
            ]}
          >
            Инфо
          </Text>
        </TouchableOpacity>
      </View>

      {/* Строка быстрого добавления бытовой заметки */}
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
          placeholder="Например: одеяло 136х200..."
          placeholderTextColor={colors.textMuted}
          value={newTitle}
          onChangeText={setNewTitle}
          onSubmitEditing={handleAdd}
          multiline={false}
          numberOfLines={1}
        />
        <TouchableOpacity style={styles.addBtn} onPress={handleAdd}>
          <AppIcon name="plus" size={13} style={{ marginRight: 4 }} />
          <Text style={styles.addBtnText}>Сохранить</Text>
        </TouchableOpacity>
      </View>

      {/* Список бытовых записей */}
      {loading && items.length === 0 ? (
        <ActivityIndicator size="large" color="#FB923C" style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={filteredItems}
          keyExtractor={(item) => item.id.toString()}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 30 }}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                {searchQuery ? 'Ничего не найдено' : 'Пока нет бытовых заметок. Добавьте первую запись!'}
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const tag = getItemTag(item.title);
            return (
              <TouchableOpacity
                style={[
                  styles.card,
                  { backgroundColor: colors.cardBg, borderColor: colors.cardBorder },
                ]}
                activeOpacity={0.7}
                onLongPress={() => copyWithToast(item.title, 'Заметка')}
              >
                <View style={[styles.tagBadge, !colors.isDark && { backgroundColor: '#FFEDD5', borderColor: '#FB923C' }]}>
                  <AppIcon name={tag.iconName} size={12} style={{ marginRight: 4 }} />
                  <Text style={[styles.tagText, !colors.isDark && { color: '#C2410C' }]}>{tag.label}</Text>
                </View>

                <View style={styles.contentCol}>
                  <Text style={[styles.titleText, { color: colors.textPrimary }]}>{item.title}</Text>
                  {item.created_at ? (
                    <Text style={[styles.dateText, { color: colors.textMuted }]}>
                      {formatDate(item.created_at)}
                    </Text>
                  ) : null}
                </View>

                <TouchableOpacity
                  style={styles.deleteBtn}
                  onPress={() => handleDelete(item.id)}
                >
                  <AppIcon name="cross" size={15} />
                </TouchableOpacity>
              </TouchableOpacity>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0B0F19', padding: 14 },
  searchRow: {
    height: 38,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    borderRadius: 10,
    paddingHorizontal: 10,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#334155',
  },
  searchIcon: { fontSize: 13, marginRight: 6 },
  searchInput: { flex: 1, height: 38, color: '#FFFFFF', fontSize: 13, paddingVertical: 0, includeFontPadding: false },
  clearSearch: { color: '#94A3B8', fontSize: 14, paddingHorizontal: 4 },
  filterRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 10,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 7,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
  },
  filterChipActive: {
    backgroundColor: '#7C2D1230',
    borderColor: '#EA580C',
  },
  filterChipText: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '600',
  },
  filterChipTextActive: {
    color: '#FB923C',
    fontWeight: 'bold',
  },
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
    backgroundColor: '#EA580C',
    borderRadius: 10,
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  addBtnText: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 13 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: '#7C2D1240',
  },
  tagBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#7C2D1230',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#EA580C80',
    marginRight: 8,
  },
  tagText: {
    color: '#FB923C',
    fontSize: 10,
    fontWeight: '700',
  },
  contentCol: { flex: 1 },
  dateText: { fontSize: 10, marginTop: 2, fontWeight: '500' },
  titleText: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 18,
  },
  deleteBtn: { padding: 4, marginLeft: 6 },
  deleteIcon: { color: '#EF4444', fontSize: 14 },
  emptyBox: { alignItems: 'center', marginTop: 40 },
  emptyText: { color: '#64748B', fontSize: 13 },
});
