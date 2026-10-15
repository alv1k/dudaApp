import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, SafeAreaView, StatusBar } from 'react-native';
import { InboxScreen } from './src/screens/InboxScreen';
import { TasksScreen } from './src/screens/TasksScreen';
import { KitchenScreen } from './src/screens/KitchenScreen';
import { ShoppingScreen } from './src/screens/ShoppingScreen';

export default function App() {
  const [currentTab, setCurrentTab] = useState<'inbox' | 'tasks' | 'kitchen' | 'shopping'>('inbox');

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#0B0F19" />
      <View style={styles.container}>
        {/* Текущий активный экран */}
        <View style={styles.content}>
          {currentTab === 'inbox' && <InboxScreen />}
          {currentTab === 'tasks' && <TasksScreen />}
          {currentTab === 'kitchen' && <KitchenScreen />}
          {currentTab === 'shopping' && <ShoppingScreen />}
        </View>

        {/* Нижняя навигация (Bottom Bar) */}
        <View style={styles.bottomBar}>
          <TouchableOpacity
            style={styles.navItem}
            onPress={() => setCurrentTab('inbox')}
          >
            <Text style={styles.navIcon}>📥</Text>
            <Text style={[styles.navLabel, currentTab === 'inbox' && styles.navLabelActive]}>
              Буфер
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.navItem}
            onPress={() => setCurrentTab('tasks')}
          >
            <Text style={styles.navIcon}>📅</Text>
            <Text style={[styles.navLabel, currentTab === 'tasks' && styles.navLabelActive]}>
              Задачи
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.navItem}
            onPress={() => setCurrentTab('kitchen')}
          >
            <Text style={styles.navIcon}>🍳</Text>
            <Text style={[styles.navLabel, currentTab === 'kitchen' && styles.navLabelActive]}>
              Кухня
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.navItem}
            onPress={() => setCurrentTab('shopping')}
          >
            <Text style={styles.navIcon}>🛒</Text>
            <Text style={[styles.navLabel, currentTab === 'shopping' && styles.navLabelActive]}>
              Покупки
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#0B0F19' },
  container: { flex: 1, backgroundColor: '#0B0F19' },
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
