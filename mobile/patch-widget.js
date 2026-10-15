const fs = require('fs');
const path = require('path');

const sourceFile = path.join(__dirname, 'patches', 'BaseWidget.java');
const targetFile = path.join(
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

if (fs.existsSync(sourceFile) && fs.existsSync(targetFile)) {
  fs.copyFileSync(sourceFile, targetFile);
  console.log('Successfully copied working BaseWidget.java patch for React Native 0.76');
} else {
  console.log('Patch skipped: source or target not found');
}
