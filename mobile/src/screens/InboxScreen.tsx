import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  FlatList,
  StyleSheet,
  ActivityIndicator,
  Modal,
  Platform,
  PermissionsAndroid,
  Alert,
} from 'react-native';
import Voice from '@react-native-voice/voice';
import { InboxAPI, syncOfflineMutations, getServerStatus } from '../api/client';
import { subscribeToInboxEvents } from '../api/inboxSocket';
import { LocalStorage } from '../api/storage';
import { updateAppWidgets } from '../api/widgetSync';

export function InboxScreen() {
  const [items, setItems] = useState<any[]>([]);
  const [inputText, setInputText] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [selectedItem, setSelectedItem] = useState<any | null>(null);
  const inputRef = React.useRef<TextInput>(null);
  const isSavingVoiceRef = React.useRef(false);
  const isAddingTextRef = React.useRef(false);

  useEffect(() => {
    loadInbox();

    // Слушатель WebSocket событий буфера (In-Memory Queue)
    const unsubscribeWs = subscribeToInboxEvents((event) => {
      if (event.type === 'INBOX_ITEM_CREATED' && event.data) {
        setItems((prev) => {
          let updated: any[];
          if (prev.some((i) => i.id === event.data.id || (i.raw_text || '').trim() === (event.data.raw_text || '').trim())) {
            updated = prev.map((i) => ((i.raw_text || '').trim() === (event.data.raw_text || '').trim() ? event.data : i));
          } else {
            updated = [event.data, ...prev];
          }
          LocalStorage.setInbox(updated);
          updateAppWidgets();
          return updated;
        });
      } else if (event.type === 'INBOX_ITEM_DELETED' && event.data) {
        setItems((prev) => {
          const updated = prev.filter((i) => i.id !== event.data.id);
          LocalStorage.setInbox(updated);
          updateAppWidgets();
          return updated;
        });
      } else if (event.type === 'INBOX_ITEM_CONVERTED' && event.data) {
        setItems((prev) => {
          const updated = prev.filter((i) => i.id !== event.data.id);
          LocalStorage.setInbox(updated);
          updateAppWidgets();
          return updated;
        });
      }
    });

    Voice.onSpeechStart = () => {
      setIsRecording(true);
      isSavingVoiceRef.current = false;
    };

    Voice.onSpeechEnd = () => {
      setIsRecording(false);
    };

    Voice.onSpeechResults = onSpeechResults;

    Voice.onSpeechError = (e) => {
      console.warn('Voice error:', e);
      setIsRecording(false);
      Alert.alert(
        'Голосовой ввод',
        'Не удалось распознать речь или отсутствует служба распознавания Google. Пожалуйста, проверьте настройки микрофона или введите текст вручную.'
      );
    };

    return () => {
      unsubscribeWs();
      Voice.destroy().then(Voice.removeAllListeners);
    };
  }, []);

  const loadInbox = async () => {
    try {
      setLoading(true);
      const data = await InboxAPI.getAll(true);
      setItems(data);
      console.log(data, 'data here')
    } catch (e) {
      console.warn('Error loading inbox:', e);
    } finally {
      setLoading(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      await syncOfflineMutations();
      await loadInbox();
    } catch (e) {
      console.warn('Sync error:', e);
    } finally {
      setSyncing(false);
    }
  };

  const requestAudioPermission = async () => {
    if (Platform.OS === 'android') {
      try {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
          {
            title: 'Доступ к микрофону',
            message: 'Приложению нужен доступ к микрофону для голосового ввода мыслей и задач',
            buttonPositive: 'Разрешить',
            buttonNegative: 'Отмена',
          }
        );
        return granted === PermissionsAndroid.RESULTS.GRANTED;
      } catch (err) {
        console.warn('Audio permission request failed:', err);
        return false;
      }
    }
    return true;
  };

  const onSpeechResults = async (e: any) => {
    if (e.value && e.value[0] && !isSavingVoiceRef.current) {
      isSavingVoiceRef.current = true;
      const phrase = (e.value[0] || '').trim();
      setIsRecording(false);
      if (!phrase) {
        isSavingVoiceRef.current = false;
        return;
      }
      // Оптимистичное добавление голосовой заметки
      const tempItem = {
        id: Date.now(),
        raw_text: phrase,
        source: 'voice',
        status: 'pending',
        is_processed: false,
        created_at: new Date().toISOString(),
      };
      setItems((prev) => [tempItem, ...prev]);

      try {
        await InboxAPI.add(phrase, 'voice');
        await loadInbox();
      } catch (err) {
        console.warn('Error saving voice note:', err);
      } finally {
        setTimeout(() => {
          isSavingVoiceRef.current = false;
        }, 1000);
      }
    }
  };

  const toggleRecording = async () => {
    try {
      if (isRecording) {
        await Voice.stop();
        setIsRecording(false);
      } else {
        const hasPermission = await requestAudioPermission();
        if (!hasPermission) {
          Alert.alert(
            'Требуется разрешение',
            'Пожалуйста, предоставьте доступ к микрофону в настройках устройства для голосового ввода.'
          );
          return;
        }
        setIsRecording(true);
        await Voice.start('ru-RU');
      }
    } catch (e) {
      console.warn('Voice start/stop error:', e);
      setIsRecording(false);
      Alert.alert(
        'Голосовой ввод',
        'Не удалось запустить микрофон. Проверьте разрешения приложения на устройстве.'
      );
    }
  };

  const handleManualAdd = async () => {
    const text = inputText.trim();
    if (!text) {
      inputRef.current?.focus();
      return;
    }
    if (isAddingTextRef.current) return;
    isAddingTextRef.current = true;
    setInputText('');

    // Оптимистичное добавление (0 мс)
    const tempItem = {
      id: Date.now(),
      raw_text: text,
      source: 'text',
      status: 'pending',
      is_processed: false,
      created_at: new Date().toISOString(),
    };
    setItems((prev) => [tempItem, ...prev]);

    try {
      await InboxAPI.add(text, 'text');
      await loadInbox();
    } catch (e) {
      console.warn('Add text error:', e);
    } finally {
      isAddingTextRef.current = false;
    }
  };

  const handleDelete = async (id: number) => {
    setItems((prev) => prev.filter((i) => i.id !== id));
    if (selectedItem?.id === id) {
      setSelectedItem(null);
    }
    try {
      await InboxAPI.delete(id);
    } catch (e) {
      console.warn('Delete inbox item error:', e);
      await loadInbox();
    }
  };

  const handleConvert = async (targetType: string, timeframe?: string) => {
    if (!selectedItem) return;
    try {
      await InboxAPI.convert(selectedItem.id, {
        target_type: targetType,
        timeframe: timeframe || 'today',
      });
      setSelectedItem(null);
      await loadInbox();
    } catch (e) {
      console.warn('Convert error:', e);
    }
  };

  const isOnline = getServerStatus();

  return (
    <View style={styles.container}>
      {/* Шапка быстрого ввода */}
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <Text style={styles.headerTitle}>📥 Буфер / Входящие</Text>
          <TouchableOpacity
            style={[styles.syncBadge, isOnline ? styles.syncOnline : styles.syncOffline]}
            onPress={handleSync}
            disabled={syncing}
          >
            {syncing ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.syncBadgeText}>
                {isOnline ? '🟢 Онлайн' : '🟡 Оффлайн-кэш (Синхр)'}
              </Text>
            )}
          </TouchableOpacity>
        </View>
        <Text style={styles.headerSubtitle}>
          Быстрый сбор мыслей и задач: надиктуйте голосом или напечатайте
        </Text>
      </View>

      {/* Поле ввода + кнопка микрофона */}
      <View style={styles.inputContainer}>
        <TextInput
          ref={inputRef}
          style={styles.textInput}
          placeholder="Напишите задачу, продукт или мысль..."
          placeholderTextColor="#94A3B8"
          value={inputText}
          onChangeText={setInputText}
          onSubmitEditing={handleManualAdd}
        />
        <TouchableOpacity
          style={[styles.voiceBtn, isRecording && styles.voiceBtnActive]}
          onPress={toggleRecording}
        >
          <Text style={styles.voiceBtnText}>{isRecording ? '🔴' : '🎙️'}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.sendBtn} onPress={handleManualAdd}>
          <Text style={styles.sendBtnText}>➔</Text>
        </TouchableOpacity>
      </View>

      {/* Список неразобранного */}
      {loading && items.length === 0 ? (
        <ActivityIndicator size="large" color="#3B82F6" style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id.toString()}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 30 }}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>Буфер пуст! Все мысли разобраны 🚀</Text>
            </View>
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.card}
              onPress={() => setSelectedItem(item)}
            >
              <View style={styles.cardHeaderRow}>
                <View style={{ gap: 5, width: '60%' }}>
                  <Text style={styles.cardSource}>
                    {item.source === 'voice' ? '🎙️ Голос' : '✏️ Текст'} •{' '}
                    {(() => {
                      const d = item.created_at ? new Date(item.created_at.replace(' ', 'T')) : new Date();
                      return !isNaN(d.getTime())
                        ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                        : '';
                    })()}
                  </Text>
                  <Text style={styles.cardText}>{item.raw_text}</Text>
                </View>
                <TouchableOpacity
                  style={styles.cardMiddleRow}
                  onPress={() => setSelectedItem(item)}
                >
                  <Text style={styles.triageBtnText}>Распределить ➔</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.deleteCardBtn}
                  onPress={() => handleDelete(item.id)}
                >
                  <Text style={styles.deleteCardBtnText}>🗑️</Text>
                </TouchableOpacity>
              </View>
            </TouchableOpacity>
          )}
        />
      )}

      {/* Модалка распределения в 1 тап */}
      <Modal visible={!!selectedItem} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Куда отправить запись?</Text>
            <Text style={styles.modalItemText}>«{selectedItem?.raw_text}»</Text>

            <View style={styles.actionGrid}>
              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: '#3B82F6' }]}
                onPress={() => handleConvert('task', 'today')}
              >
                <Text style={styles.actionBtnText}>📅 Дело на Сегодня</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: '#6366F1' }]}
                onPress={() => handleConvert('task', 'soon')}
              >
                <Text style={styles.actionBtnText}>⏳ В скором времени</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: '#8B5CF6' }]}
                onPress={() => handleConvert('task', '1_6_months')}
              >
                <Text style={styles.actionBtnText}>🔭 Через 1–6 месяцев</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: '#10B981' }]}
                onPress={() => handleConvert('shopping')}
              >
                <Text style={styles.actionBtnText}>🛒 В список покупок</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: '#F59E0B' }]}
                onPress={() => handleConvert('pantry')}
              >
                <Text style={styles.actionBtnText}>🥫 В кладовую (запас)</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: '#EC4899' }]}
                onPress={() => handleConvert('recipe')}
              >
                <Text style={styles.actionBtnText}>🍳 Идея рецепта</Text>
              </TouchableOpacity>

              {/* Кнопка удаления прямо из модалки */}
              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: '#EF4444', marginTop: 4 }]}
                onPress={() => handleDelete(selectedItem.id)}
              >
                <Text style={styles.actionBtnText}>🗑️ Удалить из буфера</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={() => setSelectedItem(null)}
            >
              <Text style={styles.cancelBtnText}>Отмена</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0B0F19', padding: 14 },
  header: { marginBottom: 12 },
  headerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  headerTitle: { fontSize: 22, fontWeight: 'bold', color: '#F8FAFC' },
  headerSubtitle: { fontSize: 12, color: '#94A3B8', marginTop: 3 },
  syncBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  syncOnline: { backgroundColor: '#064E3B' },
  syncOffline: { backgroundColor: '#78350F' },
  syncBadgeText: { fontSize: 11, color: '#F8FAFC', fontWeight: '600' },
  inputContainer: {
    flexDirection: 'row',
    backgroundColor: '#1E293B',
    borderRadius: 12,
    padding: 4,
    alignItems: 'center',
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#334155',
  },
  textInput: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 13,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  voiceBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#334155',
    justifyContent: 'center',
    alignItems: 'center',
  },
  voiceBtnActive: { backgroundColor: '#EF4444' },
  voiceBtnText: { fontSize: 16 },
  sendBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#3B82F6',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 4,
  },
  sendBtnText: { color: '#FFFFFF', fontSize: 16, fontWeight: 'bold' },
  card: {
    backgroundColor: '#1E293B',
    borderRadius: 10,
    paddingVertical: 5, // Маленький вертикальный паддинг
    paddingHorizontal: 10,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: '#334155',
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardSource: { fontSize: 10, color: '#64748B', marginBottom: 5 },
  deleteCardBtn: { padding: 2 },
  deleteCardBtnText: { fontSize: 13 },
  cardText: { fontSize: 13, color: '#F1F5F9', lineHeight: 17, marginBottom: 5 },
  cardMiddleRow: {
    flexDirection: 'row',
    height: '100%',
    alignItems: 'center',
  },
  triageBtn: {
    backgroundColor: '#334155',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  triageBtnText: { color: '#38BDF8', fontSize: 11, fontWeight: '600' },
  emptyBox: { alignItems: 'center', marginTop: 40 },
  emptyText: { color: '#64748B', fontSize: 13 },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: '#1E293B',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#334155',
  },
  modalTitle: { fontSize: 16, fontWeight: 'bold', color: '#FFFFFF', marginBottom: 4 },
  modalItemText: { fontSize: 13, color: '#94A3B8', marginBottom: 14, fontStyle: 'italic' },
  actionGrid: { gap: 6 },
  actionBtn: { paddingVertical: 9, borderRadius: 8, alignItems: 'center' },
  actionBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: 'bold' },
  cancelBtn: { marginTop: 10, paddingVertical: 8, alignItems: 'center' },
  cancelBtnText: { color: '#94A3B8', fontSize: 13 },
});
