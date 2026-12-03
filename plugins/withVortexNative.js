const { withAndroidManifest, withAppBuildGradle, withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const PACKAGE_DIR = path.join('android', 'app', 'src', 'main', 'java', 'com', 'vortex', 'app');

const withVortexNative = (config) => {
  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      const root = cfg.modRequest.projectRoot;
      const srcDir = path.join(root, 'android-native');
      const destDir = path.join(root, PACKAGE_DIR);
      fs.mkdirSync(destDir, { recursive: true });
      if (fs.existsSync(srcDir)) {
        for (const file of fs.readdirSync(srcDir)) {
          if (file.endsWith('.kt')) {
            fs.copyFileSync(path.join(srcDir, file), path.join(destDir, file));
          }
        }
      }
      const xmlDir = path.join(root, 'android', 'app', 'src', 'main', 'res', 'xml');
      fs.mkdirSync(xmlDir, { recursive: true });
      fs.writeFileSync(
        path.join(xmlDir, 'vortex_accessibility_config.xml'),
        `<?xml version="1.0" encoding="utf-8"?>
<accessibility-service xmlns:android="http://schemas.android.com/apk/res/android"
    android:accessibilityEventTypes="typeAllMask"
    android:accessibilityFeedbackType="feedbackGeneric"
    android:accessibilityFlags="flagDefault|flagRetrieveInteractiveWindows|flagReportViewIds|flagRequestTouchExplorationMode"
    android:canPerformGestures="true"
    android:canRetrieveWindowContent="true"
    android:notificationTimeout="50" />`
      );
      const mainApp = path.join(destDir, "MainApplication.kt");
      if (fs.existsSync(mainApp)) {
        let kt = fs.readFileSync(mainApp, "utf8");
        if (!kt.includes("VortexBridgePackage")) {
          kt = kt.replace(/PackageList\(this\)\.packages\.apply\s*\{/, "PackageList(this).packages.apply {\n              add(VortexBridgePackage())");
          fs.writeFileSync(mainApp, kt);
        }
      }
      return cfg;
    },
  ]);

  config = withAppBuildGradle(config, (cfg) => {
    let contents = cfg.modResults.contents;
    const deps = [
      'implementation("androidx.work:work-runtime-ktx:2.9.1")',
      'implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")',
    ];
    for (const dep of deps) {
      if (!contents.includes(dep)) {
        contents = contents.replace(/dependencies\s*\{/, `dependencies {\n    ${dep}`);
      }
    }
    cfg.modResults.contents = contents;
    return cfg;
  });

  config = withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    const app = manifest.application[0];
    const perms = [
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.RECORD_AUDIO',
      'android.permission.FOREGROUND_SERVICE',
      'android.permission.FOREGROUND_SERVICE_MICROPHONE',
      'android.permission.FOREGROUND_SERVICE_SPECIAL_USE',
      'android.permission.WAKE_LOCK',
      'android.permission.SCHEDULE_EXACT_ALARM',
      'android.permission.USE_EXACT_ALARM',
      'android.permission.RECEIVE_BOOT_COMPLETED',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.MANAGE_EXTERNAL_STORAGE',
      'android.permission.CAMERA',
      'android.permission.FLASHLIGHT',
      'android.permission.KILL_BACKGROUND_PROCESSES',
    ];
    manifest['uses-permission'] = manifest['uses-permission'] || [];
    for (const p of perms) {
      if (!manifest['uses-permission'].some((item) => item.$['android:name'] === p)) {
        manifest['uses-permission'].push({ $: { 'android:name': p } });
      }
    }
    app.service = app.service || [];
    if (!app.service.some((s) => s.$['android:name'] === '.VortexAccessibilityService')) {
      app.service.push({
        $: {
          'android:name': '.VortexAccessibilityService',
          'android:permission': 'android.permission.BIND_ACCESSIBILITY_SERVICE',
          'android:exported': 'true',
        },
        'intent-filter': [{ action: [{ $: { 'android:name': 'android.accessibilityservice.AccessibilityService' } }] }],
        'meta-data': [{ $: { 'android:name': 'android.accessibilityservice', 'android:resource': '@xml/vortex_accessibility_config' } }],
      });
    }
    if (!app.service.some((s) => s.$['android:name'] === '.VortexFloatingService')) {
      app.service.push({
        $: {
          'android:name': '.VortexFloatingService',
          'android:exported': 'false',
          'android:foregroundServiceType': 'specialUse|microphone',
        },
      });
    }
    if (!app.service.some((s) => s.$['android:name'] === '.VortexHeadlessTaskService')) {
      app.service.push({
        $: {
          'android:name': '.VortexHeadlessTaskService',
          'android:exported': 'false',
        },
      });
    }
    app.receiver = app.receiver || [];
    if (!app.receiver.some((r) => r.$['android:name'] === '.VortexAlarmMacroReceiver')) {
      app.receiver.push({
        $: {
          'android:name': '.VortexAlarmMacroReceiver',
          'android:enabled': 'true',
          'android:exported': 'true',
        },
      });
    }
    return cfg;
  });

  return config;
};

module.exports = withVortexNative;
