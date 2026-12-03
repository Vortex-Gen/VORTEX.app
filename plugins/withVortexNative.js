const {
  withAndroidManifest,
  withAppBuildGradle,
  withMainApplication,
  withDangerousMod,
  withGradleProperties,
} = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

function ensureArray(parent, key) {
  if (!parent[key]) {
    parent[key] = [];
  }
  return parent[key];
}

function upsertByName(list, item) {
  const name = item.$['android:name'];
  const idx = list.findIndex((entry) => entry.$ && entry.$['android:name'] === name);
  if (idx >= 0) {
    list[idx] = item;
  } else {
    list.push(item);
  }
}

const withVortexManifest = (config) => {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    const app = manifest.application[0];

    if (!manifest.$['xmlns:tools']) {
      manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
    }

    const existingReplace = app.$['tools:replace']
      ? app.$['tools:replace'].split(',').map((s) => s.trim())
      : [];
    if (!existingReplace.includes('android:appComponentFactory')) {
      existingReplace.push('android:appComponentFactory');
    }
    app.$['tools:replace'] = existingReplace.join(',');
    app.$['android:appComponentFactory'] = 'androidx.core.app.CoreComponentFactory';

    app.$['android:requestLegacyExternalStorage'] = 'true';
    app.$['android:usesCleartextTraffic'] = 'true';

    const permissions = ensureArray(manifest, 'uses-permission');
    const requiredPermissions = [
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.RECORD_AUDIO',
      'android.permission.FOREGROUND_SERVICE',
      'android.permission.FOREGROUND_SERVICE_MICROPHONE',
      'android.permission.FOREGROUND_SERVICE_DATA_SYNC',
      'android.permission.WAKE_LOCK',
      'android.permission.RECEIVE_BOOT_COMPLETED',
      'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
      'android.permission.MANAGE_EXTERNAL_STORAGE',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.READ_MEDIA_IMAGES',
      'android.permission.QUERY_ALL_PACKAGES',
      'moe.shizuku.manager.permission.API_V23',
    ];

    for (const perm of requiredPermissions) {
      if (!permissions.some((p) => p.$ && p.$['android:name'] === perm)) {
        permissions.push({ $: { 'android:name': perm } });
      }
    }

    const queries = ensureArray(manifest, 'queries');
    const hasMainQuery = queries.some(
      (q) =>
        q.intent &&
        q.intent.some(
          (i) =>
            i.action &&
            i.action.some((a) => a.$['android:name'] === 'android.intent.action.MAIN')
        )
    );
    if (!hasMainQuery) {
      queries.push({
        intent: [
          { action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }] },
          { action: [{ $: { 'android:name': 'android.speech.RecognitionService' } }] },
          { action: [{ $: { 'android:name': 'moe.shizuku.manager.action.API_V23' } }] },
        ],
      });
    }

    const services = ensureArray(app, 'service');
    const receivers = ensureArray(app, 'receiver');
    const providers = ensureArray(app, 'provider');

    upsertByName(providers, {
      $: {
        'android:name': 'rikka.shizuku.ShizukuProvider',
        'android:authorities': '${applicationId}.shizuku',
        'android:multiprocess': 'false',
        'android:enabled': 'true',
        'android:exported': 'true',
        'android:permission': 'android.permission.INTERACT_ACROSS_USERS_FULL',
      },
    });

    upsertByName(services, {
      $: {
        'android:name': 'com.vortex.app.VortexAccessibilityService',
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

    upsertByName(services, {
      $: {
        'android:name': 'com.vortex.app.VortexFloatingService',
        'android:exported': 'false',
        'android:foregroundServiceType': 'specialUse|microphone|dataSync',
      },
      property: [
        {
          $: {
            'android:name': 'android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE',
            'android:value': 'Autonomous floating assistant overlay and accessibility control',
          },
        },
      ],
    });

    upsertByName(services, {
      $: {
        'android:name': 'com.vortex.app.VortexNotificationListener',
        'android:permission': 'android.permission.BIND_NOTIFICATION_LISTENER_SERVICE',
        'android:exported': 'true',
      },
      'intent-filter': [
        {
          action: [
            {
              $: {
                'android:name': 'android.service.notification.NotificationListenerService',
              },
            },
          ],
        },
      ],
    });

    upsertByName(services, {
      $: {
        'android:name': 'com.vortex.app.VortexTileService',
        'android:label': 'Vortex Orb',
        'android:icon': '@mipmap/ic_launcher',
        'android:permission': 'android.permission.BIND_QUICK_SETTINGS_TILE',
        'android:exported': 'true',
      },
      'intent-filter': [
        {
          action: [
            { $: { 'android:name': 'android.service.quicksettings.TileService' } },
          ],
        },
      ],
    });

    upsertByName(services, {
      $: {
        'android:name': 'com.vortex.app.VortexVoiceInteractionService',
        'android:permission': 'android.permission.BIND_VOICE_INTERACTION',
        'android:exported': 'true',
      },
      'intent-filter': [
        {
          action: [
            { $: { 'android:name': 'android.service.voice.VoiceInteractionService' } },
          ],
        },
      ],
      'meta-data': [
        {
          $: {
            'android:name': 'android.voice_interaction',
            'android:resource': '@xml/vortex_voice_interaction',
          },
        },
      ],
    });

    upsertByName(services, {
      $: {
        'android:name': 'com.vortex.app.VortexVoiceSessionService',
        'android:permission': 'android.permission.BIND_VOICE_INTERACTION',
        'android:exported': 'true',
      },
    });

    upsertByName(receivers, {
      $: {
        'android:name': 'com.vortex.app.VortexAlarmMacroReceiver',
        'android:exported': 'false',
      },
    });

    upsertByName(receivers, {
      $: {
        'android:name': 'com.vortex.app.VortexBootReceiver',
        'android:enabled': 'true',
        'android:exported': 'true',
      },
      'intent-filter': [
        {
          action: [
            { $: { 'android:name': 'android.intent.action.BOOT_COMPLETED' } },
            { $: { 'android:name': 'android.intent.action.LOCKED_BOOT_COMPLETED' } },
            { $: { 'android:name': 'android.intent.action.MY_PACKAGE_REPLACED' } },
            { $: { 'android:name': 'android.intent.action.QUICKBOOT_POWERON' } },
          ],
        },
      ],
    });

    return cfg;
  });
};

const withVortexGradle = (config) => {
  return withAppBuildGradle(config, (cfg) => {
    let contents = cfg.modResults.contents;

    if (!contents.includes('androidx.security:security-crypto')) {
      contents = contents.replace(
        /dependencies\s*\{/,
        `dependencies {\n    implementation("androidx.security:security-crypto:1.1.0-alpha06")\n    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")\n    implementation("androidx.work:work-runtime-ktx:2.9.1")\n    implementation("dev.rikka.shizuku:api:13.1.5")\n    implementation("dev.rikka.shizuku:provider:13.1.5")\n    implementation("com.squareup.okhttp3:okhttp:4.12.0")`
      );
    }

    if (!contents.includes('pickFirst("**/libc++_shared.so")')) {
      contents = contents.replace(
        /android\s*\{/,
        `android {\n    packagingOptions {\n        pickFirst("**/libc++_shared.so")\n        pickFirst("**/libonnxruntime.so")\n        pickFirst("**/libsherpa-onnx-jni.so")\n        pickFirst("**/libllama.so")\n        pickFirst("**/libggml.so")\n        exclude("META-INF/DEPENDENCIES")\n    }\n    ndkVersion "26.1.10909125"\n    defaultConfig {\n        ndk {\n            abiFilters "arm64-v8a"\n        }\n    }`
      );
    } else {
      if (!contents.includes('pickFirst("**/libllama.so")')) {
        contents = contents.replace(
          /packagingOptions\s*\{/,
          `packagingOptions {\n        pickFirst("**/libllama.so")\n        pickFirst("**/libggml.so")`
        );
      }
    }

    if (!contents.includes('abiFilters "arm64-v8a"')) {
      contents = contents.replace(
        /defaultConfig\s*\{/,
        `defaultConfig {\n        ndk {\n            abiFilters "arm64-v8a"\n        }`
      );
    }

    const vortexAbiExpansionPassBlock = `
    flavorDimensions "abi"
    productFlavors {
        arm64 {
            dimension "abi"
            ndk {
                abiFilters "arm64-v8a"
            }
        }
    }
    `;

    if (!contents.includes('dimension "abi"')) {
      contents = contents.replace(
        /defaultConfig\s*\{/,
        `${vortexAbiExpansionPassBlock}\n    defaultConfig {`
      );
    }

    cfg.modResults.contents = contents;
    return cfg;
  });
};

const withVortexMainApp = (config) => {
  return withMainApplication(config, (cfg) => {
    let contents = cfg.modResults.contents;
    if (!contents.includes('import com.vortex.app.VortexBridgePackage')) {
      contents = contents.replace(
        /(package\s+[^\n]+)/,
        `$1\nimport com.vortex.app.VortexBridgePackage`
      );
    }
    if (!contents.includes('VortexBridgePackage()')) {
      contents = contents.replace(
        /(PackageList\(this\)\.packages\.apply\s*\{)/,
        `$1\n              add(VortexBridgePackage())`
      );
    }
    cfg.modResults.contents = contents;
    return cfg;
  });
};

const withVortexFiles = (config) => {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const root = cfg.modRequest.projectRoot;
      const androidMain = path.join(root, 'android', 'app', 'src', 'main');
      const javaDest = path.join(androidMain, 'java', 'com', 'vortex', 'app');
      const xmlDest = path.join(androidMain, 'res', 'xml');
      const valuesDest = path.join(androidMain, 'res', 'values');

      fs.mkdirSync(javaDest, { recursive: true });
      fs.mkdirSync(xmlDest, { recursive: true });
      fs.mkdirSync(valuesDest, { recursive: true });

      const nativeSrc = path.join(root, 'android-native');
      const requiredKotlinFiles = [
        'VortexAccessibilityService.kt',
        'VortexAlarmMacroReceiver.kt',
        'VortexBootReceiver.kt',
        'VortexBridgeModule.kt',
        'VortexBridgePackage.kt',
        'VortexFloatingService.kt',
        'VortexMemoryArbiter.kt',
        'VortexNotificationListener.kt',
        'VortexTileService.kt',
        'VortexVoiceEngine.kt',
        'VortexVoiceInteractionService.kt',
        'VortexVoiceSessionService.kt',
      ];

      if (fs.existsSync(nativeSrc)) {
        for (const file of requiredKotlinFiles) {
          const srcFile = path.join(nativeSrc, file);
          const destFile = path.join(javaDest, file);
          if (fs.existsSync(srcFile)) {
            fs.copyFileSync(srcFile, destFile);
          }
        }
        const files = fs.readdirSync(nativeSrc).filter((f) => f.endsWith('.kt'));
        for (const file of files) {
          const destFile = path.join(javaDest, file);
          if (!fs.existsSync(destFile)) {
            fs.copyFileSync(path.join(nativeSrc, file), destFile);
          }
        }
      }

      const accXml = `<?xml version="1.0" encoding="utf-8"?>
<accessibility-service xmlns:android="http://schemas.android.com/apk/res/android"
    android:description="@string/vortex_accessibility_desc"
    android:accessibilityEventTypes="typeAllMask"
    android:accessibilityFeedbackType="feedbackGeneric"
    android:accessibilityFlags="flagDefault|flagReportViewIds|flagRetrieveInteractiveWindows|flagRequestFilterKeyEvents"
    android:canRetrieveWindowContent="true"
    android:canPerformGestures="true"
    android:notificationTimeout="50" />
`;
      fs.writeFileSync(path.join(xmlDest, 'vortex_accessibility_config.xml'), accXml);

      const voiceXml = `<?xml version="1.0" encoding="utf-8"?>
<voice-interaction-service xmlns:android="http://schemas.android.com/apk/res/android"
    android:sessionService="com.vortex.app.VortexVoiceSessionService"
    android:recognitionService="com.google.android.googlequicksearchbox/com.google.android.voicesearch.serviceapi.GoogleRecognitionService"
    android:supportsAssist="true"
    android:supportsLaunchVoiceAssistFromKeyguard="true" />
`;
      fs.writeFileSync(path.join(xmlDest, 'vortex_voice_interaction.xml'), voiceXml);

      const stringsPath = path.join(valuesDest, 'strings.xml');
      if (fs.existsSync(stringsPath)) {
        let strContent = fs.readFileSync(stringsPath, 'utf8');
        if (!strContent.includes('vortex_accessibility_desc')) {
          strContent = strContent.replace(
            '</resources>',
            '  <string name="vortex_accessibility_desc">VORTEX Autonomous Screen Reader and Ghost Touch Engine</string>\n</resources>'
          );
          fs.writeFileSync(stringsPath, strContent);
        }
      }

      const voiceGradlePath = path.join(
        root,
        'node_modules',
        '@react-native-voice',
        'voice',
        'android',
        'build.gradle'
      );
      if (fs.existsSync(voiceGradlePath)) {
        let vg = fs.readFileSync(voiceGradlePath, 'utf8');
        if (!vg.includes('namespace')) {
          vg = vg.replace(/android\s*\{/, 'android {\n    namespace "com.wenkesj.voice"');
        }
        vg = vg.replace(/jcenter\(\)/g, 'mavenCentral()');
        fs.writeFileSync(voiceGradlePath, vg);
      }

      const localPropsPath = path.join(root, 'android', 'local.properties');
      if (!fs.existsSync(localPropsPath)) {
        const sdkDir = process.env.ANDROID_HOME || '/root/android-sdk';
        fs.writeFileSync(localPropsPath, `sdk.dir=${sdkDir}\n`);
      }

      const vortexAbiRegistryFile = path.join(javaDest, 'VortexAbiRegistry.kt');
      if (!fs.existsSync(vortexAbiRegistryFile)) {
        const registryContent = `package com.vortex.app

import android.os.Build
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.Promise

class VortexAbiRegistry(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {
    override fun getName(): String {
        return "VortexAbiRegistry"
    }

    @ReactMethod
    fun getSupportedAbis(promise: Promise) {
        try {
            val abis = Build.SUPPORTED_ABIS
            val result = com.facebook.react.bridge.Arguments.createArray()
            for (abi in abis) {
                result.pushString(abi)
            }
            promise.resolve(result)
        } catch (e: Exception) {
            promise.reject("ABI_ERROR", e.message ?: "Unknown error")
        }
    }
}
`;
        fs.writeFileSync(vortexAbiRegistryFile, registryContent);
      }

      return cfg;
    },
  ]);
};

module.exports = function withVortexNative(config) {
  config = withVortexManifest(config);
  config = withVortexGradle(config);
  config = withVortexMainApp(config);
  config = withVortexFiles(config);
  config = withGradleProperties(config, (modConfig) => {
    const props = modConfig.modResults;
    const setProp = (key, value) => {
      const idx = props.findIndex((item) => item.type === 'property' && item.key === key);
      const entry = { type: 'property', key, value };
      if (idx >= 0) {
        props[idx] = entry;
      } else {
        props.push(entry);
      }
    };
    setProp('reactNativeArchitectures', 'arm64-v8a');
    setProp('android.useAndroidX', 'true');
    setProp('android.enableJetifier', 'true');
    setProp('org.gradle.jvmargs', '-Xmx4096m -XX:MaxMetaspaceSize=1024m -Dfile.encoding=UTF-8');
    setProp('org.gradle.parallel', 'true');
    setProp('org.gradle.caching', 'true');
    setProp('org.gradle.configureondemand', 'true');
    return modConfig;
  });
  return config;
};
