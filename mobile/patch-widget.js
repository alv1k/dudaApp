const fs = require('fs');
const path = require('path');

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

if (fs.existsSync(targetFile)) {
  let content = fs.readFileSync(targetFile, 'utf8');
  content = content.replace(
    /import com\.facebook\.react\.uimanager\.BorderRadiusLocation;/g,
    '// import com.facebook.react.uimanager.BorderRadiusLocation;'
  );
  content = content.replace(/BorderRadiusLocation\.TOP_RIGHT/g, '1');
  content = content.replace(/BorderRadiusLocation\.BOTTOM_RIGHT/g, '2');
  content = content.replace(/BorderRadiusLocation\.BOTTOM_LEFT/g, '3');
  content = content.replace(/BorderRadiusLocation\.TOP_LEFT/g, '0');
  fs.writeFileSync(targetFile, content, 'utf8');
  console.log('Successfully patched react-native-android-widget BaseWidget.java for RN 0.76');
} else {
  console.log('BaseWidget.java not found, skipping patch');
}
