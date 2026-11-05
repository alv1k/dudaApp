import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Platform,
  PermissionsAndroid,
  BackHandler,
  KeyboardAvoidingView,
  AppState,
  InteractionManager,
} from 'react-native';
import { NotificationService } from '../api/notifications';
import Voice from '@react-native-voice/voice';
import { VOICE_RECOGNITION_OPTIONS } from '../utils/voiceConfig';
import { InboxAPI } from '../api/client';
import { AppIcon } from './AppIcon';
import { useTheme } from '../theme/ThemeContext';

interface QuickCaptureModalProps {
  visible: boolean;
  mode: 'voice' | 'text' | null;
  onClose: () => void;
  isFromWidget?: boolean;
}

export function QuickCaptureModal({ visible, mode, onClose, isFromWidget = false }: QuickCaptureModalProps) {
  const { colors } = useTheme();
  const [activeMode, setActiveMode] = useState<'voice' | 'text'>('voice');
  const [text, setText] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [statusMessage, setStatusMessage] = useState('Слушаю вас...');
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);

  const isSavingRef = useRef(false);
  const recognizedBaseTextRef = useRef('');
  const lastPartialTextRef = useRef('');
  const autoSaveTimerRef = useRef<any>(null);
  const countdownIntervalRef = useRef<any>(null);
  const startTimerRef = useRef<any>(null);
  const sessionStartTimeRef = useRef<number>(0);
  const hasReceivedResultsRef = useRef(false);
  const inputRef = useRef<TextInput>(null);

  // Синхронизация режима при открытии
  useEffect(() => {
    if (visible && mode) {
      setActiveMode(mode);
    }
  }, [visible, mode]);

  useEffect(() => {
    if (!visible) return;
    const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
      cancelAutoSave();
      onClose();
      return true;
    });
    return () => backHandler.remove();
  }, [visible, onClose]);

  const cancelAutoSave = () => {
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    setCountdown(null);
  };

  const startAutoSaveCountdown = (textToSave: string) => {
    cancelAutoSave();
    const trimmed = textToSave.trim();
    if (!trimmed || isSavingRef.current) return;

    let timeLeft = 3;
    setCountdown(timeLeft);
    setStatusMessage(`Сохранится через ${timeLeft} сек...`);

    countdownIntervalRef.current = setInterval(() => {
      timeLeft -= 1;
      if (timeLeft > 0) {
        setCountdown(timeLeft);
        setStatusMessage(`Сохранится через ${timeLeft} сек...`);
      } else {
        cancelAutoSave();
        saveNote(trimmed, 'voice');
      }
    }, 1000);
  };

  const resetState = () => {
    cancelAutoSave();
    setText('');
    recognizedBaseTextRef.current = '';
    lastPartialTextRef.current = '';
    hasReceivedResultsRef.current = false;
    setIsRecording(false);
    setSaving(false);
    setSavedSuccess(false);
    isSavingRef.current = false;
    setStatusMessage('Слушаю вас...');
    if (startTimerRef.current) clearTimeout(startTimerRef.current);
    try {
      Voice.stop();
    } catch {}
  };

  useEffect(() => {
    if (!visible) {
      resetState();
      return;
    }

    Voice.onSpeechStart = () => {
      cancelAutoSave();
      hasReceivedResultsRef.current = false;
      setIsRecording(true);
      setStatusMessage('Говорите, слушаю...');
    };

    Voice.onSpeechEnd = () => {
      setIsRecording(false);
      // Важно: Android SpeechRecognizer вызывает onSpeechResults сразу после onSpeechEnd.
      // Не склеиваем здесь текст с базой, чтобы фраза не задваивалась!
      // Запускаем отложенную проверку: если onSpeechResults не пришел, используем резерв.
      setTimeout(() => {
        if (!hasReceivedResultsRef.current && lastPartialTextRef.current) {
          const fallback = lastPartialTextRef.current.trim();
          const combined = recognizedBaseTextRef.current
            ? `${recognizedBaseTextRef.current} ${fallback}`.trim()
            : fallback;
          setText(combined);
          lastPartialTextRef.current = '';
          if (combined && !isSavingRef.current) {
            startAutoSaveCountdown(combined);
          }
        } else {
          const currentContent = text.trim() || recognizedBaseTextRef.current;
          if (currentContent && !isSavingRef.current) {
            startAutoSaveCountdown(currentContent);
          } else if (!currentContent) {
            setStatusMessage('Не удалось распознать речь. Нажмите микрофон или напишите текст.');
          }
        }
      }, 400);
    };

    Voice.onSpeechPartialResults = (e: any) => {
      cancelAutoSave();
      const partial = (e.value?.[0] || '').trim();
      if (partial) {
        lastPartialTextRef.current = partial;
        const combined = recognizedBaseTextRef.current
          ? `${recognizedBaseTextRef.current} ${partial}`
          : partial;
        setText(combined);
        setStatusMessage(`«${combined}»`);
      }
    };

    Voice.onSpeechResults = (e: any) => {
      cancelAutoSave();
      hasReceivedResultsRef.current = true;
      const candidates = e.value || [];
      const best = (candidates.find((t: string) => t && t.trim().length > 0) || lastPartialTextRef.current || '').trim();
      if (best) {
        const combined = recognizedBaseTextRef.current
          ? `${recognizedBaseTextRef.current} ${best}`.trim()
          : best;
        setText(combined);
        lastPartialTextRef.current = '';
        setIsRecording(false);
        startAutoSaveCountdown(combined);
      }
    };

    Voice.onSpeechError = (e: any) => {
      const code = String(e?.error?.code || '');
      console.warn('Voice error in QuickCapture:', e);

      // Если системная ошибка отмены/клиента пришла в первые 450мс после старта
      if (Date.now() - sessionStartTimeRef.current < 650 && (code === '5' || code === '8' || code === '11')) {
        console.log('Stale cancel/client error ignored, retrying start...');
        setTimeout(() => startVoiceSession(), 150);
        return;
      }

      setIsRecording(false);
      // Если часть фразы уже есть, не сбрасываем ее
      const currentContent = recognizedBaseTextRef.current || text.trim();
      if (currentContent) {
        setStatusMessage('Пауза в распознавании. Дополните или сохраните.');
      } else {
        setStatusMessage('Не удалось распознать речь. Нажмите микрофон для повтора.');
      }
    };

    if (activeMode === 'voice') {
      const interactionTask = InteractionManager.runAfterInteractions(() => {
        startTimerRef.current = setTimeout(() => {
          if (AppState.currentState === 'active') {
            startVoiceSession();
          } else {
            const appSub = AppState.addEventListener('change', (st) => {
              if (st === 'active') {
                appSub.remove();
                startVoiceSession();
              }
            });
          }
        }, 300);
      });
      return () => {
        interactionTask.cancel();
        if (startTimerRef.current) clearTimeout(startTimerRef.current);
      };
    } else if (activeMode === 'text') {
      const interactionTask = InteractionManager.runAfterInteractions(() => {
        const timer = setTimeout(() => {
          inputRef.current?.focus();
        }, 100);
        return () => clearTimeout(timer);
      });
      return () => interactionTask.cancel();
    }

    return () => {
      cancelAutoSave();
      if (startTimerRef.current) clearTimeout(startTimerRef.current);
      try {
        Voice.stop();
        Voice.destroy().then(Voice.removeAllListeners);
      } catch {}
    };
  }, [visible, activeMode]);

  const startVoiceSession = async (retryCount = 0) => {
    cancelAutoSave();
    try {
      if (Platform.OS === 'android') {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
          {
            title: 'Доступ к микрофону',
            message: 'Разрешите микрофон для голосового ввода заметок и дел в Duda',
            buttonPositive: 'Разрешить',
            buttonNegative: 'Отмена',
          }
        );
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
          setStatusMessage('Доступ к микрофону отклонен в настройках');
          return;
        }
      }

      try {
        await Voice.stop();
      } catch {}

      sessionStartTimeRef.current = Date.now();
      hasReceivedResultsRef.current = false;
      // При повторном запуске сохраняем уже набранный текст в базу
      if (text.trim()) {
        recognizedBaseTextRef.current = text.trim();
      }
      lastPartialTextRef.current = '';
      setIsRecording(true);
      setStatusMessage('Говорите, слушаю...');
      await Voice.start('ru-RU', VOICE_RECOGNITION_OPTIONS);
    } catch (err) {
      console.warn('Failed to start voice session, retry:', retryCount, err);
      if (retryCount < 2) {
        setTimeout(() => startVoiceSession(retryCount + 1), 350);
      } else {
        setIsRecording(false);
        setStatusMessage('Микрофон ожидает. Нажмите кнопку для старта.');
      }
    }
  };

  const saveNote = async (content: string, source: 'voice' | 'text') => {
    cancelAutoSave();
    const textToSave = content.trim();
    if (!textToSave || isSavingRef.current) return;
    isSavingRef.current = true;
    try {
      setSaving(true);
      setStatusMessage('Сохраняю в буфер...');
      await InboxAPI.add(textToSave, source);
      setSavedSuccess(true);
      setStatusMessage('✅ Сохранено в буфер!');

      setTimeout(async () => {
        onClose();
        if (isFromWidget) {
          const moved = await NotificationService.moveTaskToBack();
          if (!moved) {
            BackHandler.exitApp();
          }
        }
      }, 600);
    } catch (e) {
      console.warn('Error saving quick note:', e);
      setStatusMessage('Ошибка сохранения');
      setSaving(false);
      isSavingRef.current = false;
    }
  };

  const handleManualSave = () => {
    cancelAutoSave();
    saveNote(text, activeMode);
  };

  const switchToTextMode = () => {
    cancelAutoSave();
    try {
      Voice.stop();
    } catch {}
    setIsRecording(false);
    setActiveMode('text');
  };

  const switchToVoiceMode = () => {
    cancelAutoSave();
    setActiveMode('voice');
  };

  if (!visible || !mode) return null;

  return (
    <View style={styles.absoluteContainer}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <TouchableOpacity
          activeOpacity={1}
          style={StyleSheet.absoluteFill}
          onPress={() => {
            cancelAutoSave();
            onClose();
          }}
        />
        <View style={[styles.card, { backgroundColor: colors.headerBg, borderColor: colors.cardBorder }]}>
          {/* Заголовок */}
          <View style={styles.header}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <AppIcon
                name={activeMode === 'voice' ? 'microphone' : 'pencil'}
                size={18}
                style={{ marginRight: 8 }}
              />
              <Text style={[styles.title, { color: colors.textPrimary }]}>
                {activeMode === 'voice' ? 'Голосовой ввод' : 'Быстрая запись'}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={[styles.closeBtn, { backgroundColor: colors.inputBg }]}>
              <AppIcon name="cross" size={14} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Режим 1: Голос */}
          {activeMode === 'voice' && (
            <View style={styles.voiceContainer}>
              <TouchableOpacity
                style={[styles.bigMicBtn, { backgroundColor: colors.isDark ? '#1E293B' : '#EFF6FF', borderColor: '#3B82F6' }, isRecording && styles.bigMicActive]}
                onPress={isRecording ? () => Voice.stop() : () => startVoiceSession()}
              >
                <AppIcon
                  name="microphone"
                  size={36}
                  color={isRecording ? '#EF4444' : (colors.isDark ? '#FFFFFF' : '#2563EB')}
                />
              </TouchableOpacity>

              {/* Статус или распознанный текст */}
              <Text style={[styles.statusText, savedSuccess && styles.statusSuccess]}>
                {statusMessage}
              </Text>

              {/* Превью текста, если уже есть распознанные слова */}
              {text.trim().length > 0 && (
                <View style={[styles.recognizedCard, { backgroundColor: colors.cardBgSubtle, borderColor: colors.cardBorder }]}>
                  <Text style={[styles.recognizedText, { color: colors.textPrimary }]} numberOfLines={4}>
                    {text}
                  </Text>
                </View>
              )}

              {saving && <ActivityIndicator color="#3B82F6" style={{ marginTop: 10 }} />}

              {/* Панель действий с кнопками сохранения и редактирования */}
              {text.trim().length > 0 && !savedSuccess && !saving && (
                <View style={styles.actionsContainer}>
                  <TouchableOpacity
                    style={styles.saveActionBtn}
                    onPress={handleManualSave}
                  >
                    <Text style={styles.saveActionText}>
                      {countdown !== null ? `Сохранить (${countdown}с) ➔` : 'Сохранить сейчас ➔'}
                    </Text>
                  </TouchableOpacity>

                  <View style={styles.secondaryActions}>
                    <TouchableOpacity
                      style={[styles.editBtn, { backgroundColor: colors.inputBg, borderColor: colors.cardBorder }]}
                      onPress={switchToTextMode}
                    >
                      <AppIcon name="pencil" size={14} style={{ marginRight: 6 }} color={colors.textSecondary} />
                      <Text style={[styles.editBtnText, { color: colors.textSecondary }]}>Редактировать текстом</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.resetBtn, { backgroundColor: colors.inputBg, borderColor: colors.cardBorder, borderWidth: 1 }]}
                      onPress={resetState}
                    >
                      <Text style={[styles.resetBtnText, { color: colors.textSecondary }]}>Сброс</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              {/* Переключатель в текстовый режим, если микрофон пустой */}
              {text.trim().length === 0 && !savedSuccess && (
                <TouchableOpacity
                  style={styles.switchTextLink}
                  onPress={switchToTextMode}
                >
                  <AppIcon name="pencil" size={14} style={{ marginRight: 6 }} />
                  <Text style={styles.switchTextLinkText}>Переключить на ввод текстом</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* Режим 2: Текст */}
          {activeMode === 'text' && (
            <View style={styles.textContainer}>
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
                placeholder="Напишите задачу, мысль или покупку..."
                placeholderTextColor={colors.textMuted}
                value={text}
                onChangeText={(val) => {
                  setText(val);
                  recognizedBaseTextRef.current = val;
                }}
                autoFocus={true}
                showSoftInputOnFocus={true}
                multiline={true}
                onSubmitEditing={handleManualSave}
              />

              <View style={styles.actionRow}>
                <TouchableOpacity
                  style={[styles.switchModeBtn, { backgroundColor: colors.inputBg, borderColor: colors.cardBorder }]}
                  onPress={switchToVoiceMode}
                >
                  <AppIcon name="microphone" size={18} color={colors.textSecondary} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.sendBtn, (!text.trim() || saving) && styles.sendBtnDisabled]}
                  onPress={handleManualSave}
                  disabled={!text.trim() || saving}
                >
                  {saving ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <Text style={[styles.sendBtnText, { marginRight: 6 }]}>Отправить</Text>
                      <AppIcon name="send" size={14} />
                    </View>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  absoluteContainer: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 9999,
    elevation: 9999,
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: '#0F172A',
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: '#334155',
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
  title: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#F8FAFC',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceContainer: {
    alignItems: 'center',
    paddingVertical: 14,
  },
  bigMicBtn: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#3B82F6',
    marginBottom: 14,
  },
  bigMicActive: {
    backgroundColor: '#EF4444',
    borderColor: '#F87171',
    transform: [{ scale: 1.05 }],
  },
  statusText: {
    fontSize: 14,
    color: '#94A3B8',
    textAlign: 'center',
    paddingHorizontal: 10,
    minHeight: 28,
  },
  statusSuccess: {
    color: '#10B981',
    fontWeight: 'bold',
    fontSize: 16,
  },
  recognizedCard: {
    width: '100%',
    backgroundColor: '#1E293B',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#3B82F6',
    marginTop: 8,
    marginBottom: 10,
  },
  recognizedText: {
    color: '#F8FAFC',
    fontSize: 15,
    lineHeight: 22,
  },
  actionsContainer: {
    width: '100%',
    alignItems: 'center',
    marginTop: 4,
  },
  saveActionBtn: {
    width: '100%',
    backgroundColor: '#3B82F6',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 8,
  },
  saveActionText: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 15,
  },
  secondaryActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: '#1E293B',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#475569',
  },
  editBtnText: {
    color: '#CBD5E1',
    fontSize: 13,
  },
  resetBtn: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    backgroundColor: '#334155',
    borderRadius: 10,
  },
  resetBtnText: {
    color: '#94A3B8',
    fontSize: 13,
  },
  switchTextLink: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    paddingVertical: 8,
  },
  switchTextLinkText: {
    color: '#60A5FA',
    fontSize: 13,
  },
  textContainer: {
    paddingVertical: 6,
  },
  input: {
    backgroundColor: '#1E293B',
    color: '#F8FAFC',
    borderRadius: 16,
    padding: 14,
    fontSize: 15,
    minHeight: 100,
    textAlignVertical: 'top',
    borderWidth: 1,
    borderColor: '#334155',
    marginBottom: 14,
  },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  switchModeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#334155',
  },
  sendBtn: {
    flex: 1,
    marginLeft: 10,
    backgroundColor: '#3B82F6',
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    backgroundColor: '#334155',
  },
  sendBtnText: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 15,
  },
});
