const {
  withAndroidManifest,
  withMainApplication,
  withAppBuildGradle,
  withDangerousMod,
} = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const ACCESSIBILITY_XML = `<?xml version="1.0" encoding="utf-8"?>
<accessibility-service xmlns:android="http://schemas.android.com/apk/res/android"
    android:accessibilityEventTypes="typeAllMask"
    android:accessibilityFeedbackType="feedbackGeneric"
    android:accessibilityFlags="flagDefault|flagRetrieveInteractiveWindows|flagReportViewIds|flagRequestTouchExplorationMode"
    android:canPerformGestures="true"
    android:canRetrieveWindowContent="true"
    android:notificationTimeout="50"
    android:description="@string/app_name" />
`;

const REQUIRED_PERMISSIONS = [
  'android.permission.RECORD_AUDIO',
  'android.permission.MODIFY_AUDIO_SETTINGS',
  'android.permission.SYSTEM_ALERT_WINDOW',
  'android.permission.MANAGE_EXTERNAL_STORAGE',
  'android.permission.READ_EXTERNAL_STORAGE',
  'android.permission.WRITE_EXTERNAL_STORAGE',
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.FOREGROUND_SERVICE_MICROPHONE',
  'android.permission.FOREGROUND_SERVICE_SPECIAL_USE',
  'android.permission.WAKE_LOCK',
  'android.permission.SCHEDULE_EXACT_ALARM',
  'android.permission.USE_EXACT_ALARM',
  'android.permission.RECEIVE_BOOT_COMPLETED',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
];

function withVortexNative(config) {
  config = withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest['uses-permission'] = manifest['uses-permission'] || [];
    for (const perm of REQUIRED_PERMISSIONS) {
      const exists = manifest['uses-permission'].some(
        (p) => p.$ && p.$['android:name'] === perm
      );
      if (!exists) {
        manifest['uses-permission'].push({ $: { 'android:name': perm } });
      }
    }

    const app = manifest.application[0];
    app.$['android:requestLegacyExternalStorage'] = 'true';
    app.service = app.service || [];
    app.receiver = app.receiver || [];

    const hasAcc = app.service.some(
      (s) => s.$ && s.$['android:name'] === '.VortexAccessibilityService'
    );
    if (!hasAcc) {
      app.service.push({
        $: {
          'android:name': '.VortexAccessibilityService',
          'android:permission': 'android.permission.BIND_ACCESSIBILITY_SERVICE',
          'android:exported': 'true',
        },
        'intent-filter': [
          {
            action: [
              { $: { 'android:name': 'android.accessibilityservice.AccessibilityService' } },
            ],
          },
        ],
        'meta-data': [
          {
            $: {
              'android:name': 'android.accessibilityservice',
              'android:resource': '@xml/vortex_accessibility_config',
            },
          },
        ],
      });
    }

    const extraServices = [
      {
        $: {
          'android:name': '.VortexFloatingService',
          'android:exported': 'false',
          'android:foregroundServiceType': 'microphone|specialUse',
        },
      },
      {
        $: {
          'android:name': '.VortexHeadlessTaskService',
          'android:exported': 'false',
        },
      },
    ];
    for (const svc of extraServices) {
      if (!app.service.some((s) => s.$ && s.$['android:name'] === svc.$['android:name'])) {
        app.service.push(svc);
      }
    }

    if (!app.receiver.some((r) => r.$ && r.$['android:name'] === '.VortexAlarmMacroReceiver')) {
      app.receiver.push({
        $: {
          'android:name': '.VortexAlarmMacroReceiver',
          'android:exported': 'false',
        },
      });
    }

    return cfg;
  });

  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      const xmlDir = path.join(
        cfg.modRequest.platformProjectRoot,
        'app/src/main/res/xml'
      );
      fs.mkdirSync(xmlDir, { recursive: true });
      fs.writeFileSync(path.join(xmlDir, 'vortex_accessibility_config.xml'), ACCESSIBILITY_XML);
      return cfg;
    },
  ]);

  config = withMainApplication(config, (cfg) => {
    let contents = cfg.modResults.contents;
    if (!contents.includes('VortexBridgePackage')) {
      if (contents.includes('PackageList(this).packages.apply {')) {
        contents = contents.replace(
          'PackageList(this).packages.apply {',
          'PackageList(this).packages.apply {\n              add(VortexBridgePackage())'
        );
      } else if (contents.includes('new PackageList(this).getPackages();')) {
        contents = contents.replace(
          'new PackageList(this).getPackages();',
          'new PackageList(this).getPackages();\n      packages.add(new VortexBridgePackage());'
        );
      }
    }
    cfg.modResults.contents = contents;
    return cfg;
  });

  config = withAppBuildGradle(config, (cfg) => {
    let gradle = cfg.modResults.contents;
    if (!gradle.includes('libllama.so')) {
      const block = `
    packagingOptions {
        jniLibs {
            pickFirsts += ['**/libllama.so', '**/libonnxruntime.so', '**/libc++_shared.so']
        }
    }
    defaultConfig {
        ndk {
            abiFilters 'arm64-v8a'
        }
    }
`;
      gradle = gradle.replace(/android\s*\{/, `android {\n${block}`);
    }
    cfg.modResults.contents = gradle;
    return cfg;
  });

  return config;
}

module.exports = withVortexNative;
