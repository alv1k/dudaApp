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
import { voiceService } from '../utils/voiceService';
import { VOICE_RECOGNITION_OPTIONS } from '../utils/voiceConfig';
import { InboxAPI } from '../api/client';
import { AppIcon } from './AppIcon';
import { useTheme } from '../theme/ThemeContext';

interface QuickCaptureModalProps {
  visible: boolean;
  mode: 'voice' | 'text' | null;
  onClose: () => void;
  isFromWidget?: boolean;
  sessionKey?: number;
}

export function QuickCaptureModal({ visible, mode, onClose, isFromWidget = false, sessionKey = 0 }: QuickCaptureModalProps) {
  const { colors } = useTheme();
  const [activeMode, setActiveMode] = useState<'voice' | 'text'>('voice');
  const [text, setText] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [statusMessage, setStatusMessage] = useState('Слушаю вас...');
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);

  const ownerTokenRef = useRef(Symbol('quick-capture-modal'));
  const isSavingRef = useRef(false);
  const isRecordingRef = useRef(false);
  const textRef = useRef('');
  const recognizedBaseTextRef = useRef('');
  const lastPartialTextRef = useRef('');
  const autoSaveTimerRef = useRef<any>(null);
  const countdownIntervalRef = useRef<any>(null);
  const startTimerRef = useRef<any>(null);
  const endFallbackTimerRef = useRef<any>(null);
  const retryTimerRef = useRef<any>(null);
  const closeTimerRef = useRef<any>(null);
  const sessionStartTimeRef = useRef<number>(0);
  const hasReceivedResultsRef = useRef(false);
  const sessionOpenRef = useRef(false);
  const modalGenRef = useRef(0);
  const pendingForegroundStartRef = useRef(false);
  const startVoiceSessionRef = useRef<(retryCount?: number) => void>(() => {});
  const saveNoteRef = useRef<(content: string, source: 'voice' | 'text') => void>(() => {});
  const inputRef = useRef<TextInput>(null);

  const setTextValue = (value: string) => {
    textRef.current = value;
    setText(value);
  };

  const clearTimer = (ref: React.MutableRefObject<any>) => {
    if (ref.current) {
      clearTimeout(ref.current);
      clearInterval(ref.current);
      ref.current = null;
    }
  };

  const cancelAutoSave = () => {
    clearTimer(autoSaveTimerRef);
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
        saveNoteRef.current(trimmed, 'voice');
      }
    }, 1000);
  };

  const cleanupSessionResources = () => {
    sessionOpenRef.current = false;
    modalGenRef.current += 1;
    isRecordingRef.current = false;
    clearTimer(startTimerRef);
    clearTimer(endFallbackTimerRef);
    clearTimer(retryTimerRef);
    clearTimer(closeTimerRef);
    clearTimer(autoSaveTimerRef);
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    voiceService.destroy(ownerTokenRef.current).catch(() => {});
  };

  const resetState = () => {
    isSavingRef.current = false;
    isRecordingRef.current = false;
    setTextValue('');
    recognizedBaseTextRef.current = '';
    lastPartialTextRef.current = '';
    hasReceivedResultsRef.current = false;
    setIsRecording(false);
    setSaving(false);
    setSavedSuccess(false);
    setCountdown(null);
    setStatusMessage('Слушаю вас...');
  };

  const handleClose = () => {
    cancelAutoSave();
    cleanupSessionResources();
    onClose();
  };

  useEffect(() => {
    if (visible && mode) {
      setActiveMode(mode);
    }
  }, [visible, mode, sessionKey]);

  useEffect(() => {
    if (!visible) return;
    const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
      handleClose();
      return true;
    });
    return () => backHandler.remove();
  }, [visible, onClose]);

  useEffect(() => {
    if (!visible || !mode) {
      cleanupSessionResources();
      resetState();
      return;
    }

    const myGen = modalGenRef.current;
    sessionOpenRef.current = true;

    const appStateSub = AppState.addEventListener('change', (st) => {
      if (!sessionOpenRef.current || modalGenRef.current !== myGen) return;
      if (st !== 'active') {
        pendingForegroundStartRef.current = false;
        clearTimer(startTimerRef);
        clearTimer(retryTimerRef);
        cancelAutoSave();
        isRecordingRef.current = false;
        setIsRecording(false);
        voiceService.cancel(ownerTokenRef.current).catch(() => {});
      } else if (activeMode === 'voice' && pendingForegroundStartRef.current) {
        pendingForegroundStartRef.current = false;
        clearTimer(startTimerRef);
        startTimerRef.current = setTimeout(() => {
          if (sessionOpenRef.current && modalGenRef.current === myGen) {
            startVoiceSessionRef.current(0);
          }
        }, 200);
      }
    });

    if (activeMode === 'voice') {
      cancelAutoSave();
      setIsRecording(false);
      setStatusMessage('Запуск микрофона...');
      pendingForegroundStartRef.current = true;

      const interactionTask = InteractionManager.runAfterInteractions(() => {
        startTimerRef.current = setTimeout(() => {
          if (!sessionOpenRef.current || modalGenRef.current !== myGen) return;
          if (AppState.currentState === 'active') {
            pendingForegroundStartRef.current = false;
            startVoiceSessionRef.current(0);
          } else {
            pendingForegroundStartRef.current = true;
            setStatusMessage('Ожидание запуска микрофона...');
          }
        }, 250);
      });

      return () => {
        interactionTask.cancel();
        appStateSub.remove();
        cleanupSessionResources();
      };
    }

    const focusTimer = setTimeout(() => inputRef.current?.focus(), 100);
    return () => {
      clearTimeout(focusTimer);
      appStateSub.remove();
      cleanupSessionResources();
    };
  }, [visible, activeMode, sessionKey]);

  const startVoiceSession = async (retryCount = 0) => {
    if (!sessionOpenRef.current) return;
    const myGen = modalGenRef.current;
    const isAlive = () => sessionOpenRef.current && modalGenRef.current === myGen;

    cancelAutoSave();
    clearTimer(endFallbackTimerRef);
    clearTimer(retryTimerRef);

    if (Platform.OS === 'android') {
      try {
        let granted = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
        if (!granted) {
          const res = await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
            {
              title: 'Доступ к микрофону',
              message: 'Разрешите микрофон для голосового ввода заметок и дел в Duda',
              buttonPositive: 'Разрешить',
              buttonNegative: 'Отмена',
            }
          );
          granted = res === PermissionsAndroid.RESULTS.GRANTED;
        }
        if (!granted) {
          if (isAlive()) {
            isRecordingRef.current = false;
            setIsRecording(false);
            setStatusMessage('Доступ к микрофону отклонен в настройках');
          }
          return;
        }
      } catch (err) {
        if (isAlive()) {
          isRecordingRef.current = false;
          setIsRecording(false);
          setStatusMessage('Не удалось проверить доступ к микрофону');
        }
        return;
      }
    }

    if (!isAlive()) return;

    sessionStartTimeRef.current = Date.now();
    hasReceivedResultsRef.current = false;
    if (textRef.current.trim()) {
      recognizedBaseTextRef.current = textRef.current.trim();
    }
    lastPartialTextRef.current = '';
    isRecordingRef.current = true;
    setIsRecording(true);
    setStatusMessage('Запуск микрофона...');

    try {
      await voiceService.start(ownerTokenRef.current, 'ru-RU', VOICE_RECOGNITION_OPTIONS, {
        onSpeechStart: () => {
          if (!isAlive()) return;
          cancelAutoSave();
          hasReceivedResultsRef.current = false;
          isRecordingRef.current = true;
          setIsRecording(true);
          setStatusMessage('Говорите, слушаю...');
        },
        onSpeechEnd: () => {
          if (!isAlive()) return;
          isRecordingRef.current = false;
          setIsRecording(false);
          clearTimer(endFallbackTimerRef);
          endFallbackTimerRef.current = setTimeout(() => {
            if (!isAlive()) return;
            if (!hasReceivedResultsRef.current && lastPartialTextRef.current.trim()) {
              const fallback = lastPartialTextRef.current.trim();
              const combined = recognizedBaseTextRef.current
                ? `${recognizedBaseTextRef.current} ${fallback}`.trim()
                : fallback;
              setTextValue(combined);
              lastPartialTextRef.current = '';
              if (combined && !isSavingRef.current) {
                startAutoSaveCountdown(combined);
              }
            } else {
              const currentContent = textRef.current.trim() || recognizedBaseTextRef.current.trim();
              if (currentContent && !isSavingRef.current) {
                startAutoSaveCountdown(currentContent);
              } else if (!currentContent) {
                setStatusMessage('Не удалось распознать речь. Нажмите микрофон или напишите текст.');
              }
            }
          }, 400);
        },
        onSpeechPartialResults: (e: any) => {
          if (!isAlive()) return;
          cancelAutoSave();
          const partial = (e?.value?.[0] || '').trim();
          if (partial) {
            lastPartialTextRef.current = partial;
            const combined = recognizedBaseTextRef.current
              ? `${recognizedBaseTextRef.current} ${partial}`
              : partial;
            setTextValue(combined);
            setStatusMessage(`«${combined}»`);
          }
        },
        onSpeechResults: (e: any) => {
          if (!isAlive()) return;
          clearTimer(endFallbackTimerRef);
          cancelAutoSave();
          hasReceivedResultsRef.current = true;
          const candidates = e?.value || [];
          const best = (candidates.find((t: string) => t && t.trim().length > 0) || lastPartialTextRef.current || '').trim();
          isRecordingRef.current = false;
          setIsRecording(false);
          if (best) {
            const combined = recognizedBaseTextRef.current
              ? `${recognizedBaseTextRef.current} ${best}`.trim()
              : best;
            setTextValue(combined);
            lastPartialTextRef.current = '';
            startAutoSaveCountdown(combined);
          } else {
            setStatusMessage('Не удалось распознать речь. Нажмите микрофон для повтора.');
          }
        },
        onSpeechError: (e: any) => {
          if (!isAlive()) return;
          clearTimer(endFallbackTimerRef);
          cancelAutoSave();
          const code = String(e?.error?.code || '');
          console.warn('Voice error in QuickCapture:', e);

          if ((code === '5' || code === '8' || code === '11') && retryCount < 1) {
            setStatusMessage('Перезапуск микрофона...');
            voiceService.cancel(ownerTokenRef.current).catch(() => {});
            retryTimerRef.current = setTimeout(() => {
              if (isAlive()) {
                startVoiceSessionRef.current(retryCount + 1);
              }
            }, 350);
            return;
          }

          isRecordingRef.current = false;
          setIsRecording(false);
          const currentContent = textRef.current.trim() || recognizedBaseTextRef.current;
          if (currentContent) {
            setStatusMessage('Пауза в распознавании. Дополните или сохраните.');
          } else {
            setStatusMessage('Не удалось распознать речь. Нажмите микрофон для повтора.');
          }
        },
      });
    } catch (err) {
      if (!isAlive()) return;
      console.warn('Failed to start voice session, retry:', retryCount, err);
      if (retryCount < 1) {
        voiceService.cancel(ownerTokenRef.current).catch(() => {});
        retryTimerRef.current = setTimeout(() => {
          if (isAlive()) startVoiceSessionRef.current(retryCount + 1);
        }, 350);
      } else {
        isRecordingRef.current = false;
        setIsRecording(false);
        setStatusMessage('Микрофон ожидает. Нажмите кнопку для старта.');
      }
    }
  };
  startVoiceSessionRef.current = startVoiceSession;

  const saveNote = async (content: string, source: 'voice' | 'text') => {
    cancelAutoSave();
    const textToSave = content.trim();
    if (!textToSave || isSavingRef.current) return;
    isSavingRef.current = true;
    isRecordingRef.current = false;
    setIsRecording(false);
    voiceService.destroy(ownerTokenRef.current).catch(() => {});
    try {
      setSaving(true);
      setStatusMessage('Сохраняю в буфер...');
      await InboxAPI.add(textToSave, source);
      setSavedSuccess(true);
      setStatusMessage('✅ Сохранено в буфер!');

      closeTimerRef.current = setTimeout(async () => {
        closeTimerRef.current = null;
        cleanupSessionResources();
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
  saveNoteRef.current = saveNote;

  const handleManualSave = () => {
    cancelAutoSave();
    saveNote(text, activeMode);
  };

  const handleMicPress = () => {
    pendingForegroundStartRef.current = false;
    if (isRecording) {
      isRecordingRef.current = false;
      setIsRecording(false);
      setStatusMessage('Обрабатываю речь...');
      voiceService.stop(ownerTokenRef.current).catch(() => {});
    } else {
      startVoiceSessionRef.current(0);
    }
  };

  const handleReset = () => {
    cleanupSessionResources();
    sessionOpenRef.current = true;
    modalGenRef.current += 1;
    resetState();
    if (activeMode === 'voice') {
      startVoiceSessionRef.current(0);
    }
  };

  const switchToTextMode = () => {
    cancelAutoSave();
    isRecordingRef.current = false;
    setIsRecording(false);
    voiceService.destroy(ownerTokenRef.current).catch(() => {});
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
          onPress={handleClose}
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
            <TouchableOpacity onPress={handleClose} style={[styles.closeBtn, { backgroundColor: colors.inputBg }]}>
              <AppIcon name="cross" size={14} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Режим 1: Голос */}
          {activeMode === 'voice' && (
            <View style={styles.voiceContainer}>
              <TouchableOpacity
                style={[styles.bigMicBtn, { backgroundColor: colors.isDark ? '#1E293B' : '#EFF6FF', borderColor: '#3B82F6' }, isRecording && styles.bigMicActive]}
                onPress={handleMicPress}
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
                      onPress={handleReset}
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
                  setTextValue(val);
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
