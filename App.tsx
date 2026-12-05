import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useState } from 'react';
import { AppState, DeviceEventEmitter, NativeModules, PermissionsAndroid, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { VortexErrorBoundary } from './src/components/VortexErrorBoundary';
import { VortexNavigationShell, WorkspaceId } from './src/components/VortexNavigationShell';
import { logCrashToBlackbox } from './src/engines/vortexSelfEvolve';
import { scanVortexAssets } from './src/engines/vortexAssetProvisioner';
import {
  applyContextProfile,
  ContextProfileMode,
  startClipboardErrorRadar,
} from './src/engines/vortexAutomationWatchers';
import { generateVortexStream } from './src/engines/vortexLlmRouter';
import { memoryGovernor } from './src/engines/vortexMemoryGovernor';
import { ChatThread, getVortexDb, listThreads, upsertThread, insertMessage } from './src/db/vortexSqliteRag';
import { startNativeWakewordDaemon, speakVortexResponse } from './src/engines/vortexVoiceWakeword';
import { useVortexStore } from './src/store/useVortexStore';
import { vortexMacroScheduler } from './src/engines/vortexMacroScheduler';
import { VortexAiStudioScreen } from './src/screens/VortexAiStudioScreen';
import { VortexChatScreen } from './src/screens/VortexChatScreen';
import { VortexDevStudioScreen } from './src/screens/VortexDevStudioScreen';
import { VortexLearningStudioScreen } from './src/screens/VortexLearningStudioScreen';
import { VortexSettingsVaultScreen } from './src/screens/VortexSettingsVaultScreen';

const PROFILE_ORDER: ContextProfileMode[] = ['BALANCED', 'GAMING', 'STUDY', 'ULTRA_LIGHT_4GB'];

async function persistOverlayExchange(userText: string, assistantText: string, modelUsed: string) {
  const threadId = useVortexStore.getState().activeThreadId || 'default_main_thread';
  const now = Date.now();
  await insertMessage({
    id: `ov_u_${now}`,
    threadId,
    role: 'user',
    content: userText,
    modelUsed: '',
    citationsJson: '[]',
    timestamp: now,
    createdAt: now,
    status: 'complete',
  }).catch(() => {});
  await insertMessage({
    id: `ov_a_${now + 1}`,
    threadId,
    role: 'assistant',
    content: assistantText,
    modelUsed,
    citationsJson: '[]',
    timestamp: now + 1,
    createdAt: now + 1,
    status: 'complete',
  }).catch(() => {});
  DeviceEventEmitter.emit('VORTEX_THREAD_UPDATED', { threadId });
}


async function requestAndroidPermissionsWhenAttached() {
  if (Platform.OS !== 'android') return;
  try {
    if (AppState.currentState !== 'active') {
      await new Promise<void>((resolve) => {
        const sub = AppState.addEventListener('change', (state) => {
          if (state === 'active') {
            sub.remove();
            resolve();
          }
        });
        setTimeout(() => {
          sub.remove();
          resolve();
        }, 2500);
      });
    }
    await new Promise((r) => setTimeout(r, 500));
    if (AppState.currentState !== 'active') return;

    const perms = [
      PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
      PermissionsAndroid.PERMISSIONS.CAMERA,
    ];
    if (Number(Platform.Version) >= 33 && PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS) {
      perms.push(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
    }
    await PermissionsAndroid.requestMultiple(perms).catch(() => {});
  } catch {}
}

export default function App() {
  const [workspace, setWorkspace] = useState<WorkspaceId>('CHAT');
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string>('default_main_thread');
  useEffect(() => {
    useVortexStore.getState().setActiveThread?.(activeThreadId);
  }, [activeThreadId]);
  const [freeRamMb, setFreeRamMb] = useState<number>(1800);
  const [profileMode, setProfileMode] = useState<ContextProfileMode>('BALANCED');
  const [uiFont, setUiFont] = useState<string | undefined>(undefined);
  const [monoFont, setMonoFont] = useState<string | undefined>(undefined);
  const [bootError, setBootError] = useState<string | null>(null);

  const setLoadedFontFamilies = useVortexStore((s) => s.setLoadedFontFamilies);

  const refreshThreads = useCallback(async () => {
    const list = await listThreads();
    if (list.length === 0) {
      const now = Date.now();
      const initial: ChatThread = {
        id: 'default_main_thread',
        title: 'Primary Co-Pilot Thread',
        pinned: 1,
        createdAt: now,
        updatedAt: now,
        timestamp: now,
      };
      await upsertThread(initial);
      setThreads([initial]);
      setActiveThreadId(initial.id);
    } else {
      setThreads(list);
    }
  }, []);

  useEffect(() => {
    const navSub = DeviceEventEmitter.addListener('VORTEX_NAVIGATE_WORKSPACE', (evt: { workspace?: WorkspaceId }) => {
      if (evt?.workspace) setWorkspace(evt.workspace);
    });
    let mounted = true;
    vortexMacroScheduler.start();
    const g = globalThis as any;
    const prevHandler = g.ErrorUtils?.getGlobalHandler?.();
    g.ErrorUtils?.setGlobalHandler?.((err: Error, isFatal?: boolean) => {
      logCrashToBlackbox(err?.message || 'FatalJS', err?.stack || '', isFatal ? 'GlobalFatal' : 'GlobalError').catch(() => {});
      if (typeof prevHandler === 'function') prevHandler(err, isFatal);
    });

    (async () => {
      try {
        memoryGovernor.init();
        await useVortexStore.getState().hydrateStateFromLocalStorage();
        await getVortexDb();
        await refreshThreads();

        const assets = await scanVortexAssets();
        if (mounted && assets.loadedFontFamilies) {
          setLoadedFontFamilies(assets.loadedFontFamilies);
          const sansMatch = assets.loadedFontFamilies.find((f) => /inter|space|grotesk|roboto|sans|aero/i.test(f)) || assets.loadedFontFamilies[0];
          const monoMatch = assets.loadedFontFamilies.find((f) => /mono|code|jetbrains|fira|consolas/i.test(f)) || assets.loadedFontFamilies[0];
          if (sansMatch) setUiFont(sansMatch);
          if (monoMatch) setMonoFont(monoMatch);
        }

        requestAndroidPermissionsWhenAttached().catch(() => {});
      } catch (e: any) {
        if (mounted) setBootError(e?.message || 'Boot sequence error');
      }
    })();

    const overlaySub = DeviceEventEmitter.addListener(
      'onOverlayAction',
      async (evt: { action?: string; payload?: string }) => {
        if (!evt?.action) return;
        const act = evt.action.toUpperCase();
        if (act === 'OPTIMIZE_RAM') {
          try {
            await NativeModules.VortexBridge?.runTurboSweep?.();
            memoryGovernor.releaseAllHeavyModels();
          } catch {}
          return;
        }
        if (act === 'TOGGLE_TORCH') {
          try {
            const curState = (globalThis as any)._vortexTorchState || false;
            const nextState = !curState;
            (globalThis as any)._vortexTorchState = nextState;
            await NativeModules.VortexBridge?.toggleTorch?.(nextState);
          } catch {}
          return;
        }
        if (act === 'TOGGLE_WIFI') {
          try {
            await NativeModules.VortexBridge?.openDeviceSettingsCategory?.('wifi');
          } catch {}
          return;
        }
        if (act === 'SUBMIT_QUERY' || act === 'READ_SCREEN' || act === 'DOUBT_LENS') {
          const prompt =
            act === 'READ_SCREEN'
              ? `Summarize and extract key actions from this screen UI JSON:\n${(evt.payload || '').slice(0, 3500)}`
              : act === 'DOUBT_LENS'
              ? `Solve any question or error visible in this screen UI JSON:\n${(evt.payload || '').slice(0, 3500)}`
              : (evt.payload || '');

          const res = await generateVortexStream({
            messages: [{ role: 'user', text: prompt }],
            onToken: (acc) => {
              NativeModules.VortexBridge?.updateAssistantOverlay?.(acc, 'STREAMING');
            },
          });
          NativeModules.VortexBridge?.updateAssistantOverlay?.(res.text, 'DONE');
          const label = act === 'SUBMIT_QUERY' ? prompt : `[${act}]`;
          await persistOverlayExchange(label, res.text, res.modelUsed);
          speakVortexResponse(res.text).catch(() => {});
        }
      }
    );

    const stopRadar = startClipboardErrorRadar((snippet) => {
      DeviceEventEmitter.emit('VORTEX_CLIPBOARD_RADAR', { text: snippet });
    });

    const ramTimer = setInterval(async () => {
      try {
        const stats = await NativeModules.VortexBridge?.getSystemTelemetry?.();
        if (mounted && stats && typeof stats.availMemMb === 'number') {
          setFreeRamMb(stats.availMemMb);
        }
      } catch {}
    }, 5000);

    return () => {
      navSub.remove();
      mounted = false;
      vortexMacroScheduler.stop();
      overlaySub.remove();
      stopRadar();
      clearInterval(ramTimer);
    };
  }, [refreshThreads, setLoadedFontFamilies]);

  const handleCycleProfile = async () => {
    const nextIdx = (PROFILE_ORDER.indexOf(profileMode) + 1) % PROFILE_ORDER.length;
    const nextMode = PROFILE_ORDER[nextIdx];
    setProfileMode(nextMode);
    await applyContextProfile(nextMode);
  };

  const handleCreateNewThread = async () => {
    const newId = `thread_${Date.now()}`;
    const now = Date.now();
    await upsertThread({
      id: newId,
      title: 'New Session',
      pinned: 0,
      createdAt: now,
      updatedAt: now,
      timestamp: now,
    });
    await refreshThreads();
    setActiveThreadId(newId);
  };

  if (bootError) {
    return (
      <View style={styles.errorScreen}>
        <Text style={styles.errorTitle}>VORTEX RECOVERY</Text>
        <Text style={styles.errorBody}>{bootError}</Text>
        <Pressable
          onPress={() => setBootError(null)}
          style={{ marginTop: 18, backgroundColor: '#38BDF8', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 12 }}
        >
          <Text style={{ color: '#000000', fontWeight: '800', fontSize: 12 }}>CONTINUE TO VORTEX</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <VortexErrorBoundary>
      <StatusBar style="light" backgroundColor="#000000" />
      <VortexNavigationShell
        activeWorkspace={workspace}
        onSelectWorkspace={setWorkspace}
        threads={threads}
        activeThreadId={activeThreadId}
        onSelectThread={setActiveThreadId}
        onCreateNewThread={handleCreateNewThread}
        freeRamMb={freeRamMb}
        profileMode={profileMode}
        onCycleProfileMode={handleCycleProfile}
      >
        {workspace === 'CHAT' ? (
          <VortexChatScreen
            threadId={activeThreadId}
            onRefreshThreads={refreshThreads}
            fontFamily={uiFont}
            monoFamily={monoFont}
          />
        ) : null}
        {workspace === 'AI_STUDIO' ? <VortexAiStudioScreen /> : null}
        {workspace === 'LEARNING_STUDIO' ? <VortexLearningStudioScreen /> : null}
        {workspace === 'DEV_STUDIO' ? <VortexDevStudioScreen /> : null}
        {workspace === 'VAULT' ? <VortexSettingsVaultScreen /> : null}
      </VortexNavigationShell>
    </VortexErrorBoundary>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  errorScreen: {
    flex: 1,
    backgroundColor: '#000000',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  errorTitle: { color: '#F87171', fontSize: 16, fontWeight: '800', marginBottom: 8 },
  errorBody: { color: '#E2E8F0', fontSize: 13, textAlign: 'center' },
});
