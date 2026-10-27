import React, { useState, useEffect } from 'react';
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
} from 'react-native';
import Voice from '@react-native-voice/voice';
import { InboxAPI } from '../api/client';
import { AppIcon } from './AppIcon';

interface QuickCaptureModalProps {
  visible: boolean;
  mode: 'voice' | 'text' | null;
  onClose: () => void;
  isFromWidget?: boolean;
}

export function QuickCaptureModal({ visible, mode, onClose, isFromWidget = false }: QuickCaptureModalProps) {
  const [text, setText] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [statusMessage, setStatusMessage] = useState('Слушаю вас...');
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const isSavingRef = React.useRef(false);
  const inputRef = React.useRef<TextInput>(null);

  useEffect(() => {
    if (!visible) return;
    const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => backHandler.remove();
  }, [visible, onClose]);

  useEffect(() => {
    if (!visible) {
      resetState();
      return;
    }

    if (mode === 'voice') {
      startVoiceSession();
    } else if (mode === 'text') {
      // Надежное открытие клавиатуры на Android при показе модального окна
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 80);
      return () => clearTimeout(timer);
    }

    Voice.onSpeechStart = () => {
      setIsRecording(true);
      setStatusMessage('Говорите, слушаю...');
    };

    Voice.onSpeechEnd = () => {
      setIsRecording(false);
      setStatusMessage('Обрабатываю...');
    };

    Voice.onSpeechResults = handleVoiceResults;

    Voice.onSpeechError = (e) => {
      console.warn('Voice error in QuickCapture:', e);
      setIsRecording(false);
      setStatusMessage('Не удалось распознать речь. Нажмите микрофон или введите текст.');
    };

    return () => {
      Voice.destroy().then(Voice.removeAllListeners);
    };
  }, [visible, mode]);

  const resetState = () => {
    setText('');
    setIsRecording(false);
    setSaving(false);
    setSavedSuccess(false);
    isSavingRef.current = false;
    setStatusMessage('Слушаю вас...');
    try {
      Voice.stop();
    } catch {}
  };

  const startVoiceSession = async () => {
    try {
      if (Platform.OS === 'android') {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO
        );
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
          setStatusMessage('Доступ к микрофону отклонен');
          return;
        }
      }
      setIsRecording(true);
      setStatusMessage('Говорите...');
      await Voice.start('ru-RU');
    } catch (err) {
      console.warn('Failed to start voice:', err);
      setIsRecording(false);
      setStatusMessage('Ошибка запуска микрофона');
    }
  };

  const handleVoiceResults = async (e: any) => {
    if (e.value && e.value[0] && !isSavingRef.current) {
      const phrase = e.value[0];
      setText(phrase);
      setStatusMessage(`«${phrase}»`);
      await saveNote(phrase, 'voice');
    }
  };

  const saveNote = async (content: string, source: 'voice' | 'text') => {
    const textToSave = content.trim();
    if (!textToSave || isSavingRef.current) return;
    isSavingRef.current = true;
    try {
      setSaving(true);
      setStatusMessage('Сохраняю в буфер...');
      await InboxAPI.add(textToSave, source);
      setSavedSuccess(true);
      setStatusMessage('✅ Сохранено в буфер!');

      // Задержка 700мс для визуального подтверждения
      setTimeout(() => {
        onClose();
        if (isFromWidget) {
          // Если открывали из виджета — возвращаем пользователя сразу на рабочий стол
          BackHandler.exitApp();
        }
      }, 700);
    } catch (e) {
      console.warn('Error saving quick note:', e);
      setStatusMessage('Ошибка сохранения');
      setSaving(false);
      isSavingRef.current = false;
    }
  };

  if (!visible || !mode) return null;

  return (
    <View style={styles.absoluteContainer}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <View style={styles.card}>
          {/* Заголовок */}
          <View style={styles.header}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <AppIcon
                name={mode === 'voice' ? 'microphone' : 'pencil'}
                size={18}
                style={{ marginRight: 8 }}
              />
              <Text style={styles.title}>
                {mode === 'voice' ? 'Голосовой ввод' : 'Быстрая запись'}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <AppIcon name="cross" size={14} />
            </TouchableOpacity>
          </View>

          {/* Режим 1: Голос */}
          {mode === 'voice' && (
            <View style={styles.voiceContainer}>
              <TouchableOpacity
                style={[styles.bigMicBtn, isRecording && styles.bigMicActive]}
                onPress={isRecording ? () => Voice.stop() : startVoiceSession}
              >
                <AppIcon
                  name="microphone"
                  size={36}
                  color={isRecording ? '#EF4444' : '#FFFFFF'}
                />
              </TouchableOpacity>

              <Text style={[styles.statusText, savedSuccess && styles.statusSuccess]}>
                {statusMessage}
              </Text>

              {saving && <ActivityIndicator color="#3B82F6" style={{ marginTop: 10 }} />}

              {text.length > 0 && !savedSuccess && (
                <TouchableOpacity
                  style={styles.saveActionBtn}
                  onPress={() => saveNote(text, 'voice')}
                >
                  <Text style={styles.saveActionText}>Сохранить сейчас ➔</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* Режим 2: Текст */}
          {mode === 'text' && (
            <View style={styles.textContainer}>
              <TextInput
                ref={inputRef}
                style={styles.input}
                placeholder="Напишите задачу, мысль или покупку..."
                placeholderTextColor="#94A3B8"
                value={text}
                onChangeText={setText}
                autoFocus={true}
                showSoftInputOnFocus={true}
                multiline={true}
                onSubmitEditing={() => saveNote(text, 'text')}
              />

              <View style={styles.actionRow}>
                <TouchableOpacity
                  style={styles.switchModeBtn}
                  onPress={() => startVoiceSession()}
                >
                  <AppIcon name="microphone" size={18} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.sendBtn, (!text.trim() || saving) && styles.sendBtnDisabled]}
                  onPress={() => saveNote(text, 'text')}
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
  closeText: {
    color: '#94A3B8',
    fontSize: 16,
    fontWeight: 'bold',
  },
  voiceContainer: {
    alignItems: 'center',
    paddingVertical: 20,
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
    marginBottom: 16,
  },
  bigMicActive: {
    backgroundColor: '#EF4444',
    borderColor: '#F87171',
    transform: [{ scale: 1.05 }],
  },
  bigMicText: {
    fontSize: 36,
  },
  statusText: {
    fontSize: 15,
    color: '#E2E8F0',
    textAlign: 'center',
    paddingHorizontal: 10,
    minHeight: 40,
  },
  statusSuccess: {
    color: '#10B981',
    fontWeight: 'bold',
    fontSize: 16,
  },
  saveActionBtn: {
    backgroundColor: '#3B82F6',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 12,
    marginTop: 14,
  },
  saveActionText: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 14,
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
