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
  AppState,
} from 'react-native';
import { voiceService } from '../utils/voiceService';
import { VOICE_RECOGNITION_OPTIONS } from '../utils/voiceConfig';
import { InboxAPI, syncOfflineMutations, getServerStatus } from '../api/client';
import { subscribeToInboxEvents } from '../api/inboxSocket';
import { LocalStorage } from '../api/storage';
import { updateAppWidgets } from '../api/widgetSync';
import { AppIcon } from '../components/AppIcon';
import { ScreenHeader } from '../components/ScreenHeader';
import { copyWithToast } from '../utils/clipboard';
import { useTheme } from '../theme/ThemeContext';
import { E2EEService } from '../utils/e2ee';
import { formatDateTime } from '../utils/dateFormat';

export function InboxScreen() {
  const { colors } = useTheme();
  const [items, setItems] = useState<any[]>([]);
  const [inputText, setInputText] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [selectedItem, setSelectedItem] = useState<any | null>(null);
  const [editingItem, setEditingItem] = useState<any | null>(null);
  const [editText, setEditText] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const inputRef = React.useRef<TextInput>(null);
  const isSavingVoiceRef = React.useRef(false);
  const recognizedVoiceTextRef = React.useRef('');
  const isAddingTextRef = React.useRef(false);
  const sessionStartTimeRef = React.useRef(0);
  const voiceOwnerRef = React.useRef(Symbol('inbox-voice'));
  const voiceEndTimerRef = React.useRef<any>(null);

  useEffect(() => {
    loadInbox();

    // Слушатель WebSocket событий буфера (In-Memory Queue)
    const unsubscribeWs = subscribeToInboxEvents(async (event) => {
      if (event.type === 'INBOX_ITEM_CREATED' && event.data) {
        const decryptedRaw = await E2EEService.decrypt(event.data.raw_text);
        const serverItem = { ...event.data, raw_text: decryptedRaw, is_offline: false };
        setItems((prev) => {
          let updated: any[];
          if (prev.some((i) => i.id === serverItem.id || (i.raw_text || '').trim() === (serverItem.raw_text || '').trim())) {
            updated = prev.map((i) => ((i.raw_text || '').trim() === (serverItem.raw_text || '').trim() ? serverItem : i));
          } else {
            updated = [serverItem, ...prev];
          }
          updated.sort((a: any, b: any) => {
            const timeA = a.created_at ? new Date(a.created_at).getTime() : (typeof a.id === 'number' ? a.id : 0);
            const timeB = b.created_at ? new Date(b.created_at).getTime() : (typeof b.id === 'number' ? b.id : 0);
            return timeB - timeA;
          });
          LocalStorage.setInbox(updated);
          updateAppWidgets();
          return updated;
        });
      } else if (event.type === 'INBOX_ITEM_UPDATED' && event.data) {
        const decryptedRaw = await E2EEService.decrypt(event.data.raw_text);
        const serverItem = { ...event.data, raw_text: decryptedRaw, is_offline: false };
        setItems((prev) => {
          const updated = prev.map((i) =>
            i.id === serverItem.id ? { ...i, ...serverItem } : i
          );
          LocalStorage.setInbox(updated);
          updateAppWidgets();
          return updated;
        });
        setSelectedItem((prev: any) =>
          prev?.id === serverItem.id ? { ...prev, ...serverItem } : prev
        );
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

    return () => {
      unsubscribeWs();
      if (voiceEndTimerRef.current) {
        clearTimeout(voiceEndTimerRef.current);
        voiceEndTimerRef.current = null;
      }
      voiceService.destroy(voiceOwnerRef.current).catch(() => {});
    };
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        if (voiceEndTimerRef.current) {
          clearTimeout(voiceEndTimerRef.current);
          voiceEndTimerRef.current = null;
        }
        setIsRecording(false);
        voiceService.cancel(voiceOwnerRef.current).catch(() => {});
      }
    });
    return () => sub.remove();
  }, []);

  const loadInbox = async () => {
    try {
      setLoading(true);
      const data = await InboxAPI.getAll(true);
      const sorted = [...(data || [])].sort((a: any, b: any) => {
        const timeA = a.created_at ? new Date(a.created_at).getTime() : (typeof a.id === 'number' ? a.id : 0);
        const timeB = b.created_at ? new Date(b.created_at).getTime() : (typeof b.id === 'number' ? b.id : 0);
        return timeB - timeA;
      });
      setItems(sorted);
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
        const alreadyGranted = await PermissionsAndroid.check(
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO
        );
        if (alreadyGranted) return true;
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

  const saveVoiceText = async (phrase: string) => {
    const textToSave = phrase.trim();
    if (!textToSave || isSavingVoiceRef.current) return;
    isSavingVoiceRef.current = true;
    setIsRecording(false);
    recognizedVoiceTextRef.current = textToSave;

    // Оптимистичное добавление голосовой заметки (одна галочка - оффлайн)
    const tempItem = {
      id: Date.now(),
      raw_text: textToSave,
      source: 'voice',
      status: 'pending',
      is_processed: false,
      is_offline: true,
      created_at: new Date().toISOString(),
    };
    setItems((prev) => [tempItem, ...prev]);

    try {
      const res = await InboxAPI.add(textToSave, 'voice');
      if (res && res.id) {
        setItems((prev) => prev.map((i) => (i.id === tempItem.id ? { ...res, is_offline: false } : i)));
      }
      await loadInbox();
    } catch (err) {
      console.warn('Error saving voice note:', err);
    } finally {
      setTimeout(() => {
        isSavingVoiceRef.current = false;
      }, 1000);
    }
  };

  const onSpeechResults = async (e: any) => {
    const candidates = e.value || [];
    const phrase = candidates.find((t: string) => t && t.trim().length > 0) || recognizedVoiceTextRef.current;
    if (phrase && !isSavingVoiceRef.current) {
      await saveVoiceText(phrase);
    }
  };

  const toggleRecording = async () => {
    const owner = voiceOwnerRef.current;
    try {
      if (isRecording) {
        if (voiceEndTimerRef.current) {
          clearTimeout(voiceEndTimerRef.current);
          voiceEndTimerRef.current = null;
        }
        await voiceService.stop(owner);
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

        sessionStartTimeRef.current = Date.now();
        recognizedVoiceTextRef.current = '';
        isSavingVoiceRef.current = false;
        setIsRecording(true);
        await voiceService.start(owner, 'ru-RU', VOICE_RECOGNITION_OPTIONS, {
          onSpeechStart: () => {
            setIsRecording(true);
            isSavingVoiceRef.current = false;
          },
          onSpeechEnd: () => {
            setIsRecording(false);
            if (voiceEndTimerRef.current) clearTimeout(voiceEndTimerRef.current);
            voiceEndTimerRef.current = setTimeout(() => {
              voiceEndTimerRef.current = null;
              if (recognizedVoiceTextRef.current && !isSavingVoiceRef.current) {
                saveVoiceText(recognizedVoiceTextRef.current);
              }
            }, 800);
          },
          onSpeechPartialResults: (e: any) => {
            if (e?.value && e.value[0]) {
              const partial = (e.value[0] || '').trim();
              if (partial) {
                recognizedVoiceTextRef.current = partial;
              }
            }
          },
          onSpeechResults: (e: any) => {
            if (voiceEndTimerRef.current) {
              clearTimeout(voiceEndTimerRef.current);
              voiceEndTimerRef.current = null;
            }
            onSpeechResults(e);
          },
          onSpeechError: (e: any) => {
            console.warn('Voice error in InboxScreen:', e);
            if (voiceEndTimerRef.current) {
              clearTimeout(voiceEndTimerRef.current);
              voiceEndTimerRef.current = null;
            }
            setIsRecording(false);
            if (recognizedVoiceTextRef.current && !isSavingVoiceRef.current) {
              saveVoiceText(recognizedVoiceTextRef.current);
            } else if (!isSavingVoiceRef.current) {
              Alert.alert(
                'Голосовой ввод',
                'Не удалось распознать речь. Попробуйте еще раз или используйте текстовый ввод.'
              );
            }
          },
        });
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

    // Оптимистичное добавление (0 мс, одна галочка - оффлайн)
    const tempItem = {
      id: Date.now(),
      raw_text: text,
      source: 'text',
      status: 'pending',
      is_processed: false,
      is_offline: true,
      created_at: new Date().toISOString(),
    };
    setItems((prev) => [tempItem, ...prev]);

    try {
      const res = await InboxAPI.add(text, 'text');
      if (res && res.id) {
        setItems((prev) => prev.map((i) => (i.id === tempItem.id ? { ...res, is_offline: false } : i)));
      }
      await loadInbox();
    } catch (e) {
      console.warn('Add text error:', e);
    } finally {
      isAddingTextRef.current = false;
    }
  };

  const handleStartEdit = (item: any) => {
    setEditingItem(item);
    setEditText(item.raw_text || '');
  };

  const handleSaveEdit = async () => {
    if (!editingItem) return;
    const trimmed = editText.trim();
    if (!trimmed) {
      Alert.alert('Редактирование', 'Текст записи не может быть пустым');
      return;
    }
    setSavingEdit(true);
    const id = editingItem.id;

    // Оптимистичное обновление UI
    setItems((prev) =>
      prev.map((i) => (i.id === id ? { ...i, raw_text: trimmed } : i))
    );
    if (selectedItem?.id === id) {
      setSelectedItem((prev: any) => (prev ? { ...prev, raw_text: trimmed } : null));
    }
    setEditingItem(null);

    try {
      await InboxAPI.update(id, trimmed);
    } catch (e) {
      console.warn('Update inbox item error:', e);
      await loadInbox();
    } finally {
      setSavingEdit(false);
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
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <ScreenHeader
        icon="inbox"
        title="Буфер"
        subtitle="Быстрый сбор мыслей и задач: надиктуйте голосом или напечатайте"
        rightElement={
          <TouchableOpacity
            style={[styles.syncBadge, isOnline ? styles.syncOnline : styles.syncOffline]}
            onPress={handleSync}
            disabled={syncing}
          >
            {syncing ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.syncBadgeText}>
                {isOnline ? '🟢 Онлайн' : '🟡 Оффлайн'}
              </Text>
            )}
          </TouchableOpacity>
        }
      />

      {/* Поле ввода + кнопка микрофона */}
      <View
        style={[
          styles.inputContainer,
          {
            backgroundColor: colors.inputBg,
            borderColor: colors.inputBorder,
          },
        ]}
      >
        <TextInput
          ref={inputRef}
          style={[
            styles.textInput,
            {
              backgroundColor: 'transparent',
              color: colors.textPrimary,
            },
          ]}
          placeholder="Напишите задачу или мысль..."
          placeholderTextColor={colors.textMuted}
          value={inputText}
          onChangeText={setInputText}
          onSubmitEditing={handleManualAdd}
          multiline={false}
          numberOfLines={1}
        />
        <TouchableOpacity
          style={[
            styles.voiceBtn,
            { backgroundColor: colors.isDark ? '#334155' : '#E2E8F0' },
            isRecording && styles.voiceBtnActive,
          ]}
          onPress={toggleRecording}
        >
          <AppIcon
            name="microphone"
            size={18}
            color={isRecording ? '#EF4444' : (colors.isDark ? '#FFFFFF' : '#475569')}
          />
        </TouchableOpacity>
        <TouchableOpacity style={styles.sendBtn} onPress={handleManualAdd}>
          <AppIcon name="send" size={16} color="#FFFFFF" />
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
              <Text style={[styles.emptyText, { color: colors.textMuted }]}>Буфер пуст! Все мысли разобраны</Text>
            </View>
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              style={[
                styles.card,
                { backgroundColor: colors.cardBg, borderColor: colors.cardBorder },
              ]}
              onPress={() => setSelectedItem(item)}
              onLongPress={() => copyWithToast(item.raw_text, 'Буфер')}
              activeOpacity={0.7}
            >
              <View style={styles.cardHeaderRow}>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 2 }}>
                    <AppIcon
                      name={item.source === 'voice' ? 'microphone' : 'pencil'}
                      size={12}
                      color={colors.textMuted}
                      style={{ marginRight: 4 }}
                    />
                    <Text style={[styles.cardSource, { color: colors.textSecondary }]}>
                      {item.source === 'voice' ? 'Голос' : 'Текст'}
                      {item.created_at ? ` • ${formatDateTime(item.created_at)}` : ''}
                    </Text>

                    {/* Статус синхронизации: одна галочка - оффлайн, две - в базе */}
                    {(() => {
                      const isOffline = item.is_offline ?? (typeof item.id === 'number' && item.id > 1000000000000);
                      return (
                        <View style={[styles.syncBadgeContainer, { backgroundColor: colors.isDark ? '#35363a96' : '#E2E8F0' }]}>
                          <AppIcon
                            name={isOffline ? 'checkSingle' : 'checkDouble'}
                            size={11}
                            color={isOffline ? '#94a3b870' : '#65d18970'}
                          />
                        </View>
                      );
                    })()}
                  </View>
                  <Text style={[styles.cardText, { color: colors.textPrimary }]}>{item.raw_text}</Text>
                </View>
                <View style={styles.cardActions}>
                  <TouchableOpacity
                    style={[styles.triageBtn, { backgroundColor: colors.inputBg, borderColor: colors.cardBorder, borderWidth: 1 }]}
                    onPress={() => setSelectedItem(item)}
                  >
                    <Text style={[styles.triageBtnText, { color: colors.isDark ? '#38BDF8' : '#0284C7' }]}>Распределить ➔</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.editCardBtn, { backgroundColor: colors.cardBgSubtle }] }
                    onPress={() => handleStartEdit(item)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <AppIcon name="pencil" size={14} color="#94A3B8" />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.deleteCardBtn}
                    onPress={() => handleDelete(item.id)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <AppIcon name="trash" size={16} />
                  </TouchableOpacity>
                </View>
              </View>
            </TouchableOpacity>
          )}
        />
      )}

      {/* Модалка распределения в 1 тап */}
      <Modal visible={!!selectedItem} transparent animationType="fade" onRequestClose={() => setSelectedItem(null)}>
        <View style={styles.modalOverlay}>
          <TouchableOpacity activeOpacity={1} style={StyleSheet.absoluteFill} onPress={() => setSelectedItem(null)} />
          <View style={[styles.modalContent, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}>
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>Куда отправить запись?</Text>
            <View style={styles.modalTextRow}>
              <Text style={[styles.modalItemText, { color: colors.textSecondary }]} numberOfLines={3}>«{selectedItem?.raw_text}»</Text>
              <TouchableOpacity
                style={[
                  styles.modalEditInlineBtn,
                  !colors.isDark && { backgroundColor: '#E0F2FE' },
                ]}
                onPress={() => {
                  const target = selectedItem;
                  setSelectedItem(null);
                  handleStartEdit(target);
                }}
              >
                <AppIcon name="pencil" size={13} color={colors.isDark ? '#38BDF8' : '#0284C7'} style={{ marginRight: 4 }} />
                <Text style={[styles.modalEditInlineText, !colors.isDark && { color: '#0284C7' }]}>Изменить</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.actionGrid}>
              <TouchableOpacity
                style={[styles.actionBtn, styles.btnToday, !colors.isDark && { backgroundColor: '#E0F2FE', borderColor: '#38BDF8' }]}
                onPress={() => handleConvert('task', 'today')}
              >
                <AppIcon name="calendar" size={20} style={{ marginRight: 10 }} />
                <View style={styles.actionBtnContent}>
                  <Text style={[styles.actionBtnTitle, { color: colors.isDark ? '#38BDF8' : '#0284C7' }]}>Дело на Сегодня</Text>
                  <Text style={[styles.actionBtnSubtitle, { color: colors.textSecondary }]}>Текущие задачи и срочные дела</Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtn, styles.btnSoon, !colors.isDark && { backgroundColor: '#EEF2FF', borderColor: '#818CF8' }]}
                onPress={() => handleConvert('task', 'soon')}
              >
                <AppIcon name="hourglass" size={20} style={{ marginRight: 10 }} />
                <View style={styles.actionBtnContent}>
                  <Text style={[styles.actionBtnTitle, { color: colors.isDark ? '#818CF8' : '#4338CA' }]}>В скором времени</Text>
                  <Text style={[styles.actionBtnSubtitle, { color: colors.textSecondary }]}>Ближайшие дни и недели</Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtn, styles.btnLong, !colors.isDark && { backgroundColor: '#FAF5FF', borderColor: '#C084FC' }]}
                onPress={() => handleConvert('task', '1_6_months')}
              >
                <AppIcon name="telescope" size={20} style={{ marginRight: 10 }} />
                <View style={styles.actionBtnContent}>
                  <Text style={[styles.actionBtnTitle, { color: colors.isDark ? '#C084FC' : '#7E22CE' }]}>Через 1–6 месяцев</Text>
                  <Text style={[styles.actionBtnSubtitle, { color: colors.textSecondary }]}>Долгосрочные цели и планы</Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtn, styles.btnHousehold, !colors.isDark && { backgroundColor: '#FFEDD5', borderColor: '#EA580C' }]}
                onPress={() => handleConvert('task', 'household')}
              >
                <AppIcon name="household" size={20} style={{ marginRight: 10 }} />
                <View style={styles.actionBtnContent}>
                  <Text style={[styles.actionBtnTitle, { color: colors.isDark ? '#FB923C' : '#C2410C' }]}>Бытовое и Заметки</Text>
                  <Text style={[styles.actionBtnSubtitle, { color: colors.textSecondary }]}>Размеры (одеяла, окна), параметры дома</Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtn, styles.btnShopping, !colors.isDark && { backgroundColor: '#D1FAE5', borderColor: '#059669' }]}
                onPress={() => handleConvert('shopping')}
              >
                <AppIcon name="cart" size={20} style={{ marginRight: 10 }} />
                <View style={styles.actionBtnContent}>
                  <Text style={[styles.actionBtnTitle, { color: colors.isDark ? '#34D399' : '#047857' }]}>В список покупок</Text>
                  <Text style={[styles.actionBtnSubtitle, { color: colors.textSecondary }]}>Продукты и товары для дома</Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtn, styles.btnPantry, !colors.isDark && { backgroundColor: '#CCFBF1', borderColor: '#0D9488' }]}
                onPress={() => handleConvert('pantry')}
              >
                <AppIcon name="pantry" size={20} style={{ marginRight: 10 }} />
                <View style={styles.actionBtnContent}>
                  <Text style={[styles.actionBtnTitle, { color: colors.isDark ? '#2DD4BF' : '#0F766E' }]}>В кладовую</Text>
                  <Text style={[styles.actionBtnSubtitle, { color: colors.textSecondary }]}>Учет домашних припасов</Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtn, styles.btnRecipe, !colors.isDark && { backgroundColor: '#FFE4E6', borderColor: '#E11D48' }]}
                onPress={() => handleConvert('recipe')}
              >
                <AppIcon name="kitchen" size={20} style={{ marginRight: 10 }} />
                <View style={styles.actionBtnContent}>
                  <Text style={[styles.actionBtnTitle, { color: colors.isDark ? '#FB7185' : '#BE123C' }]}>Идея рецепта</Text>
                  <Text style={[styles.actionBtnSubtitle, { color: colors.textSecondary }]}>Кулинарные идеи и блюда</Text>
                </View>
              </TouchableOpacity>

              {/* Кнопка удаления прямо из модалки */}
              <TouchableOpacity
                style={[styles.actionBtn, styles.btnDelete, !colors.isDark && { backgroundColor: '#FEE2E2', borderColor: '#DC2626' }]}
                onPress={() => handleDelete(selectedItem.id)}
              >
                <AppIcon name="trash" size={20} style={{ marginRight: 10 }} />
                <View style={styles.actionBtnContent}>
                  <Text style={[styles.actionBtnTitle, { color: '#F87171' }]}>Удалить из буфера</Text>
                </View>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={() => setSelectedItem(null)}
            >
              <Text style={[styles.cancelBtnText, { color: colors.textSecondary }]}>Отмена</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Модальное окно редактирования записи */}
      <Modal visible={!!editingItem} transparent animationType="fade" onRequestClose={() => setEditingItem(null)}>
        <View style={styles.modalOverlay}>
          <TouchableOpacity activeOpacity={1} style={StyleSheet.absoluteFill} onPress={() => setEditingItem(null)} />
          <View style={[styles.modalContent, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}>
            <View style={styles.editModalHeader}>
              <AppIcon name="pencil" size={18} color="#38BDF8" style={{ marginRight: 8 }} />
              <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>Редактирование записи</Text>
            </View>

            <TextInput
              style={[styles.editInput, { backgroundColor: colors.inputBg, borderColor: colors.inputBorder, color: colors.textPrimary }]}
              value={editText}
              onChangeText={setEditText}
              placeholder="Текст записи..."
              placeholderTextColor={colors.textMuted}
              multiline
              autoFocus
              textAlignVertical="top"
            />

            <View style={styles.modalButtonsRow}>
              <TouchableOpacity
                style={[styles.modalActionBtn, styles.cancelModalBtn, { backgroundColor: colors.inputBg, borderColor: colors.cardBorder, borderWidth: 1 }]}
                onPress={() => setEditingItem(null)}
                disabled={savingEdit}
              >
                <Text style={[styles.cancelBtnText, { color: colors.textSecondary }]}>Отмена</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.modalActionBtn, styles.saveModalBtn]}
                onPress={handleSaveEdit}
                disabled={savingEdit}
              >
                {savingEdit ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveBtnText}>Сохранить</Text>
                )}
              </TouchableOpacity>
            </View>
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
    height: 38,
    color: '#FFFFFF',
    fontSize: 13,
    paddingHorizontal: 10,
    paddingVertical: 0,
    includeFontPadding: false,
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
  cardSource: { fontSize: 10, color: '#64748B' },
  syncBadgeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 6,
    backgroundColor: '#35363a96',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  syncStatusText: {
    fontSize: 9,
    fontWeight: '600',
    marginLeft: 3,
  },
  syncStatusOffline: {
    color: '#94A3B8',
  },
  syncStatusOnline: {
    color: '#38BDF8',
  },
  deleteCardBtn: { padding: 4, marginLeft: 6 },
  deleteCardBtnText: { fontSize: 13 },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  editCardBtn: {
    padding: 4,
    marginLeft: 2,
    borderRadius: 6,
    backgroundColor: '#33415530',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardText: { fontSize: 13, color: '#F1F5F9', lineHeight: 17 },
  triageBtn: {
    backgroundColor: '#334155',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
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
  modalItemText: { flex: 1, fontSize: 13, color: '#94A3B8', fontStyle: 'italic' },
  modalTextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
    gap: 8,
  },
  modalEditInlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0C4A6E40',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#0284C7',
  },
  modalEditInlineText: {
    color: '#38BDF8',
    fontSize: 11,
    fontWeight: '600',
  },
  editModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  editInput: {
    backgroundColor: '#0F172A',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#334155',
    color: '#F8FAFC',
    fontSize: 14,
    padding: 12,
    minHeight: 110,
    maxHeight: 220,
    marginBottom: 14,
    textAlignVertical: 'top',
  },
  modalButtonsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  modalActionBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelModalBtn: {
    backgroundColor: '#334155',
  },
  saveModalBtn: {
    backgroundColor: '#3B82F6',
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 13,
  },
  actionGrid: { gap: 6 },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  actionBtnIcon: { fontSize: 18, marginRight: 10 },
  actionBtnContent: { flex: 1 },
  actionBtnTitle: { fontSize: 13, fontWeight: 'bold' },
  actionBtnSubtitle: { fontSize: 10, color: '#94A3B8', marginTop: 1 },
  btnToday: { backgroundColor: '#0C4A6E25', borderColor: '#0284C7' },
  btnSoon: { backgroundColor: '#312E8125', borderColor: '#4F46E5' },
  btnLong: { backgroundColor: '#581C8725', borderColor: '#9333EA' },
  btnHousehold: { backgroundColor: '#7C2D1225', borderColor: '#EA580C' },
  btnShopping: { backgroundColor: '#064E3B25', borderColor: '#059669' },
  btnPantry: { backgroundColor: '#134E4A25', borderColor: '#0D9488' },
  btnRecipe: { backgroundColor: '#88133725', borderColor: '#E11D48' },
  btnDelete: { backgroundColor: '#450A0A25', borderColor: '#DC2626', marginTop: 4 },
  cancelBtn: { marginTop: 10, paddingVertical: 8, alignItems: 'center' },
  cancelBtnText: { color: '#94A3B8', fontSize: 13 },
});
