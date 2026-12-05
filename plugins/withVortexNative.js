const fs = require('fs');
const path = require('path');
const {
  withAndroidManifest,
  withAppBuildGradle,
  withGradleProperties,
  withDangerousMod,
  withMainApplication,
  withProjectBuildGradle,
} = require('@expo/config-plugins');

const ORT_ANDROID_VERSION = process.env.ORT_ANDROID_VERSION || '1.24.3';

const withVortexProjectGradle = (config) => {
  return withProjectBuildGradle(config, (cfg) => {
    let contents = cfg.modResults.contents;
    if (!contents.includes('onnxruntimeVersion')) {
      contents = contents.replace(
        /buildscript\s*\{/,
        `buildscript {\n    ext {\n        ortVersion = "${ORT_ANDROID_VERSION}"\n        onnxruntimeVersion = "${ORT_ANDROID_VERSION}"\n    }`
      );
    }
    if (!contents.includes('com.microsoft.onnxruntime:onnxruntime-android:')) {
      contents += `
allprojects {
    configurations.all {
        resolutionStrategy {
            force "com.microsoft.onnxruntime:onnxruntime-android:${ORT_ANDROID_VERSION}"
        }
    }
}
`;
    }
    cfg.modResults.contents = contents;
    return cfg;
  });
};

const withVortexGradle = (config) => {
  config = withGradleProperties(config, (cfg) => {
    const props = [
      { type: 'property', key: 'org.gradle.jvmargs', value: '-Xmx3072m -XX:MaxMetaspaceSize=768m -Dfile.encoding=UTF-8' },
      { type: 'property', key: 'android.useAndroidX', value: 'true' },
      { type: 'property', key: 'android.enableJetifier', value: 'true' },
      { type: 'property', key: 'reactNativeArchitectures', value: 'arm64-v8a' },
    ];
    for (const p of props) {
      cfg.modResults = cfg.modResults.filter((item) => item.key !== p.key);
      cfg.modResults.push(p);
    }
    return cfg;
  });

  return withAppBuildGradle(config, (cfg) => {
    let contents = cfg.modResults.contents;
    if (!contents.includes('abiFilters "arm64-v8a"')) {
      contents = contents.replace(
        /defaultConfig\s*\{/,
        `defaultConfig {\n        ndk {\n            abiFilters "arm64-v8a"\n        }`
      );
    }
    if (!contents.includes('libreactnative.so')) {
      contents = contents.replace(
        /android\s*\{/,
        `android {\n    packagingOptions {\n        jniLibs {\n            useLegacyPackaging = true\n            pickFirsts += ['**/libreactnative.so', '**/libjsi.so', '**/libfbjni.so', '**/libonnxruntime.so', '**/libsherpa-onnx-jni.so', '**/librnllama.so', '**/libc++_shared.so']\n        }\n    }`
      );
    }
    const depsBlock = `
    implementation fileTree(dir: 'libs', include: ['*.jar', '*.aar'])
    implementation 'org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1'
    implementation 'androidx.work:work-runtime-ktx:2.9.1'
    implementation 'dev.rikka.shizuku:api:13.1.5'
    implementation 'dev.rikka.shizuku:provider:13.1.5'
    implementation 'com.squareup.okhttp3:okhttp:4.12.0'
    implementation 'androidx.security:security-crypto:1.1.0-alpha06'
`;
    if (!contents.includes('dev.rikka.shizuku:api')) {
      contents = contents.replace(/dependencies\s*\{/, `dependencies {${depsBlock}`);
    }
    cfg.modResults.contents = contents;
    return cfg;
  });
};

const withVortexManifest = (config) => {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    if (!manifest.$) manifest.$ = {};
    if (!manifest.$['xmlns:tools']) {
      manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
    }
    if (!manifest['uses-permission']) {
      manifest['uses-permission'] = [];
    }
    const permissions = [
      'android.permission.INTERNET',
      'android.permission.ACCESS_NETWORK_STATE',
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.RECORD_AUDIO',
      'android.permission.SCHEDULE_EXACT_ALARM',
      'android.permission.POST_NOTIFICATIONS',
      'android.permission.CAMERA',
      'android.permission.FOREGROUND_SERVICE',
      'android.permission.FOREGROUND_SERVICE_MICROPHONE',
      'android.permission.FOREGROUND_SERVICE_DATA_SYNC',
      'android.permission.FOREGROUND_SERVICE_SPECIAL_USE',
      'android.permission.WAKE_LOCK',
      'android.permission.RECEIVE_BOOT_COMPLETED',
      'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
      'android.permission.MANAGE_EXTERNAL_STORAGE',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.READ_MEDIA_IMAGES',
      'android.permission.QUERY_ALL_PACKAGES',
      'android.permission.CALL_PHONE',
      'android.permission.SEND_SMS',
      'android.permission.RECEIVE_SMS',
      'android.permission.READ_SMS',
      'android.permission.BIND_NOTIFICATION_LISTENER_SERVICE',
      'android.permission.REQUEST_INSTALL_PACKAGES',
      'moe.shizuku.manager.permission.API_V23',
    ];
    for (const perm of permissions) {
      if (!manifest['uses-permission'].some((p) => p.$['android:name'] === perm)) {
        manifest['uses-permission'].push({ $: { 'android:name': perm } });
      }
    }

    const app = manifest.application[0];
    app.$['android:requestLegacyExternalStorage'] = 'true';
    app.$['android:largeHeap'] = 'true';
    app.$['android:usesCleartextTraffic'] = 'true';

    if (!app.service) app.service = [];
    if (!app.receiver) app.receiver = [];
    if (!app.provider) app.provider = [];
    if (!app.property) app.property = [];

    const fileProvider = {
      $: {
        'android:name': 'androidx.core.content.FileProvider',
        'android:authorities': '${applicationId}.fileprovider',
        'android:exported': 'false',
        'android:grantUriPermissions': 'true',
      },
      'meta-data': [{
        $: {
          'android:name': 'android.support.FILE_PROVIDER_PATHS',
          'android:resource': '@xml/vortex_file_paths',
        },
      }],
    };
    if (!app.provider.some((p) => p.$['android:name'] === 'androidx.core.content.FileProvider')) {
      app.provider.push(fileProvider);
    }

    if (!app.property.some((p) => p.$['android:name'] === 'android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE')) {
      app.property.push({
        $: {
          'android:name': 'android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE',
          'android:value': 'Vortex Ambient Assistant AI Engine',
        },
      });
    }

    const services = [
      {
        $: {
          'android:name': 'androidx.work.impl.foreground.SystemForegroundService',
          'android:foregroundServiceType': 'dataSync',
          'tools:node': 'merge',
        },
      },
      {
        $: {
          'android:name': '.VortexAccessibilityService',
          'android:permission': 'android.permission.BIND_ACCESSIBILITY_SERVICE',
          'android:exported': 'true',
        },
        'intent-filter': [{ action: [{ $: { 'android:name': 'android.accessibilityservice.AccessibilityService' } }] }],
        'meta-data': [{ $: { 'android:name': 'android.accessibilityservice', 'android:resource': '@xml/vortex_accessibility_config' } }],
      },
      {
        $: {
          'android:name': '.VortexFloatingService',
          'android:enabled': 'true',
          'android:exported': 'false',
          'android:foregroundServiceType': 'microphone|dataSync|specialUse',
        },
      },
      {
        $: {
          'android:name': '.VortexVoiceSessionService',
          'android:enabled': 'true',
          'android:exported': 'true',
          'android:foregroundServiceType': 'microphone',
        },
      },
      {
        $: {
          'android:name': '.VortexHeadlessTaskService',
          'android:enabled': 'true',
          'android:exported': 'false',
          'android:foregroundServiceType': 'dataSync',
        },
      },
      {
        $: {
          'android:name': '.VortexNotificationListener',
          'android:label': 'Vortex Notification Engine',
          'android:permission': 'android.permission.BIND_NOTIFICATION_LISTENER_SERVICE',
          'android:exported': 'true',
        },
        'intent-filter': [{ action: [{ $: { 'android:name': 'android.service.notification.NotificationListenerService' } }] }],
      },
      {
        $: {
          'android:name': '.VortexTileService',
          'android:label': 'Vortex Quick Panel',
          'android:icon': '@drawable/ic_vortex_tile',
          'android:permission': 'android.permission.BIND_QUICK_SETTINGS_TILE',
          'android:exported': 'true',
        },
        'intent-filter': [{ action: [{ $: { 'android:name': 'android.service.quicksettings.action.QS_TILE' } }] }],
      },
      {
        $: {
          'android:name': '.VortexVoiceInteractionService',
          'android:label': 'Vortex Assistant',
          'android:permission': 'android.permission.BIND_VOICE_INTERACTION',
          'android:exported': 'true',
        },
        'intent-filter': [{ action: [{ $: { 'android:name': 'android.service.voice.VoiceInteractionService' } }] }],
        'meta-data': [{ $: { 'android:name': 'android.voice_interaction', 'android:resource': '@xml/vortex_voice_interaction_config' } }],
      },
      {
        $: {
          'android:name': '.VortexAssistSessionService',
          'android:permission': 'android.permission.BIND_VOICE_INTERACTION',
          'android:exported': 'true',
        },
      },
    ];

    for (const svc of services) {
      const idx = app.service.findIndex((s) => s.$['android:name'] === svc.$['android:name']);
      if (idx !== -1) {
        app.service[idx] = svc;
      } else {
        app.service.push(svc);
      }
    }

    const receivers = [
      {
        $: { 'android:name': '.VortexBootReceiver', 'android:enabled': 'true', 'android:exported': 'true' },
        'intent-filter': [
          {
            action: [
              { $: { 'android:name': 'android.intent.action.BOOT_COMPLETED' } },
              { $: { 'android:name': 'android.intent.action.QUICKBOOT_POWERON' } },
              { $: { 'android:name': 'com.htc.intent.action.QUICKBOOT_POWERON' } },
            ],
          },
        ],
      },
      {
        $: { 'android:name': '.VortexAlarmMacroReceiver', 'android:enabled': 'true', 'android:exported': 'false' },
      },
    ];

    for (const rcv of receivers) {
      if (!app.receiver.some((r) => r.$['android:name'] === rcv.$['android:name'])) {
        app.receiver.push(rcv);
      }
    }

    const shizukuProvider = {
      $: {
        'android:name': 'rikka.shizuku.ShizukuProvider',
        'android:authorities': '${applicationId}.shizuku',
        'android:multiprocess': 'false',
        'android:enabled': 'true',
        'android:exported': 'true',
        'android:permission': 'android.permission.INTERACT_ACROSS_USERS_FULL',
      },
    };
    if (!app.provider.some((p) => p.$['android:name'] === 'rikka.shizuku.ShizukuProvider')) {
      app.provider.push(shizukuProvider);
    }

    return cfg;
  });
};

const withVortexNativeSync = (config) => {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const root = cfg.modRequest.projectRoot;
      const srcDir = path.join(root, 'android-native');
      const destDir = path.join(root, 'android', 'app', 'src', 'main', 'java', 'com', 'vortex', 'app');
      const xmlDir = path.join(root, 'android', 'app', 'src', 'main', 'res', 'xml');
      const drawableDir = path.join(root, 'android', 'app', 'src', 'main', 'res', 'drawable');

      fs.mkdirSync(destDir, { recursive: true });
      fs.mkdirSync(xmlDir, { recursive: true });
      fs.mkdirSync(drawableDir, { recursive: true });

      if (fs.existsSync(srcDir)) {
        for (const file of fs.readdirSync(srcDir)) {
          if (file.endsWith('.kt') || file.endsWith('.java')) {
            fs.copyFileSync(path.join(srcDir, file), path.join(destDir, file));
          }
        }
      }

      const drawableXml = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
  <path
      android:fillColor="#FFFFFF"
      android:pathData="M12,2L2,19h20L12,2zM12,6l6,11H6L12,6z"/>
</vector>
`;
      fs.writeFileSync(path.join(drawableDir, 'ic_vortex_tile.xml'), drawableXml, 'utf8');

      const xmlContent = `<?xml version="1.0" encoding="utf-8"?>
<accessibility-service xmlns:android="http://schemas.android.com/apk/res/android"
    android:accessibilityEventTypes="typeAllMask"
    android:accessibilityFeedbackType="feedbackGeneric"
    android:accessibilityFlags="flagDefault|flagRetrieveInteractiveWindows|flagReportViewIds|flagRequestTouchExplorationMode"
    android:canPerformGestures="true"
    android:canRetrieveWindowContent="true"
    android:notificationTimeout="50" />
`;
      fs.writeFileSync(path.join(xmlDir, 'vortex_accessibility_config.xml'), xmlContent, 'utf8');

      const voiceXml = `<?xml version="1.0" encoding="utf-8"?>
<voice-interaction-service xmlns:android="http://schemas.android.com/apk/res/android"
    android:sessionService=".VortexAssistSessionService"
    android:supportsAssist="true"
    android:supportsLaunchVoiceAssistFromKeyguard="true"
    android:supportsLocalInteraction="true" />
`;
      fs.writeFileSync(path.join(xmlDir, 'vortex_voice_interaction_config.xml'), voiceXml, 'utf8');

      const filePathsXml = `<?xml version="1.0" encoding="utf-8"?>
<paths xmlns:android="http://schemas.android.com/apk/res/android">
    <external-path name="external_storage" path="." />
    <external-files-path name="external_files" path="." />
    <files-path name="internal_files" path="." />
    <cache-path name="internal_cache" path="." />
</paths>
`;
      fs.writeFileSync(path.join(xmlDir, 'vortex_file_paths.xml'), filePathsXml, 'utf8');

      return cfg;
    },
  ]);
};

const withReactNativeVoicePatch = (config) => {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const root = cfg.modRequest.projectRoot;
      const gradlePath = path.join(root, 'node_modules', '@react-native-voice', 'voice', 'android', 'build.gradle');
      if (fs.existsSync(gradlePath)) {
        let content = fs.readFileSync(gradlePath, 'utf8');
        if (!content.includes('namespace "com.wenkesj.voice"')) {
          content = content.replace(/android\s*\{/, 'android {\n    namespace "com.wenkesj.voice"');
        }
        if (!content.includes('mavenCentral()')) {
          content = content.replace(/repositories\s*\{/, 'repositories {\n        mavenCentral()');
        }
        fs.writeFileSync(gradlePath, content, 'utf8');
      }
      return cfg;
    },
  ]);
};

const withVortexMainApp = (config) => {
  return withMainApplication(config, (cfg) => {
    let src = cfg.modResults.contents;
    if (!src.includes("VortexBridgePackage")) {
      if (src.includes("PackageList(this).packages.apply {")) {
        src = src.replace(
          /PackageList\(this\)\.packages\.apply\s*\{/,
          "PackageList(this).packages.apply {\n              add(VortexBridgePackage())"
        );
      } else if (src.includes("val packages = PackageList(this).packages")) {
        src = src.replace(
          /val packages = PackageList\(this\)\.packages/,
          "val packages = PackageList(this).packages\n        packages.add(VortexBridgePackage())"
        );
      }
      if (!src.includes("import com.vortex.app.VortexBridgePackage")) {
        src = src.replace(
          /^(package\s+[\w.]+)/m,
          "$1\n\nimport com.vortex.app.VortexBridgePackage"
        );
      }
    }
    cfg.modResults.contents = src;
    return cfg;
  });
};

const withOnnxRuntimePatch = (config) => {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const root = cfg.modRequest.projectRoot;
      const gradlePath = path.join(root, 'node_modules', 'onnxruntime-react-native', 'android', 'build.gradle');
      if (fs.existsSync(gradlePath)) {
        let content = fs.readFileSync(gradlePath, 'utf8');
        content = content
          .replace(/(['"])latest\.integration\1/g, `"${ORT_ANDROID_VERSION}"`)
          .replace(/com\.microsoft\.onnxruntime:onnxruntime-android:\+/g, `com.microsoft.onnxruntime:onnxruntime-android:${ORT_ANDROID_VERSION}`);
        fs.writeFileSync(gradlePath, content, 'utf8');
      }
      return cfg;
    },
  ]);
};

module.exports = (config) => {
  config = withVortexMainApp(config);
  config = withVortexProjectGradle(config);
  config = withVortexGradle(config);
  config = withVortexManifest(config);
  config = withVortexNativeSync(config);
  config = withReactNativeVoicePatch(config);
  config = withOnnxRuntimePatch(config);
  return config;
};
