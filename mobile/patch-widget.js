const fs = require('fs');
const path = require('path');

// 1. Patch react-native-android-widget BaseWidget.java
const baseWidgetSource = path.join(__dirname, 'patches', 'BaseWidget.java');
const baseWidgetTarget = path.join(
  __dirname,
  'node_modules',
  'react-native-android-widget',
  'android',
  'src',
  'main',
  'java',
  'com',
  'reactnativeandroidwidget',
  'builder',
  'widget',
  'BaseWidget.java'
);

if (fs.existsSync(baseWidgetSource) && fs.existsSync(baseWidgetTarget)) {
  fs.copyFileSync(baseWidgetSource, baseWidgetTarget);
  console.log('Successfully copied working BaseWidget.java patch for React Native 0.76');
} else {
  console.log('BaseWidget patch skipped: source or target not found');
}

// 2. Patch @react-native-voice/voice VoiceModule.java (prevent NullPointerException on null results)
const voiceSource = path.join(__dirname, 'patches', 'VoiceModule.java');
const voiceTarget = path.join(
  __dirname,
  'node_modules',
  '@react-native-voice',
  'voice',
  'android',
  'src',
  'main',
  'java',
  'com',
  'wenkesj',
  'voice',
  'VoiceModule.java'
);

if (fs.existsSync(voiceSource) && fs.existsSync(voiceTarget)) {
  fs.copyFileSync(voiceSource, voiceTarget);
  console.log('Successfully copied patched VoiceModule.java (NPE fix for onResults/onPartialResults)');
} else {
  console.log('VoiceModule patch skipped: source or target not found');
}

