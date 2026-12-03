import * as Font from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useState } from 'react';
import { DeviceEventEmitter, NativeModules, StyleSheet, Text, View } from 'react-native';
import { VortexNavigationShell, WorkspaceId } from './src/components/VortexNavigationShell';
import { scanVortexAssets } from './src/engines/vortexAssetProvisioner';
import {
  applyContextProfile,
  ContextProfileMode,
  startClipboardErrorRadar,
} from './src/engines/vortexAutomationWatchers';
import { generateVortexStream } from './src/engines/vortexLlmRouter';
import { memoryGovernor } from './src/engines/vortexMemoryGovernor';
import { ChatThread, getVortexDb, listThreads, upsertThread } from './src/db/vortexSqliteRag';
import { startNativeWakewordDaemon } from './src/engines/vortexVoiceWakeword';
import { VortexAiStudioScreen } from './src/screens/VortexAiStudioScreen';
import { VortexChatScreen } from './src/screens/VortexChatScreen';
import { VortexDevStudioScreen } from './src/screens/VortexDevStudioScreen';
import { VortexLearningStudioScreen } from './src/screens/VortexLearningStudioScreen';
import { VortexSettingsVaultScreen } from './src/screens/VortexSettingsVaultScreen';

const PROFILE_ORDER: ContextProfileMode[] = ['BALANCED', 'GAMING', 'STUDY', 'ULTRA_LIGHT_4GB'];

export default function App() {
  const [workspace, setWorkspace] = useState<WorkspaceId>('CHAT');
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string>('default_main_thread');
  const [freeRamMb, setFreeRamMb] = useState<number>(1800);
  const [profileMode, setProfileMode] = useState<ContextProfileMode>('BALANCED');
  const [uiFont, setUiFont] = useState<string | undefined>(undefined);
  const [monoFont, setMonoFont] = useState<string | undefined>(undefined);
  const [bootError, setBootError] = useState<string | null>(null);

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
    let mounted = true;

    (async () => {
      try {
        memoryGovernor.init();
        await getVortexDb();
        await refreshThreads();

        const assets = await scanVortexAssets();
        const fontKeys = Object.keys(assets.fonts);
        if (fontKeys.length > 0) {
          const loadMap: Record<string, string> = {};
          for (const k of fontKeys) {
            loadMap[k] = assets.fonts[k];
          }
          await Font.loadAsync(loadMap).catch(() => {});
          if (mounted) {
            if (loadMap.SpaceGrotesk) setUiFont('SpaceGrotesk');
            else if (loadMap.Inter) setUiFont('Inter');
            if (loadMap.JetBrainsMono) setMonoFont('JetBrainsMono');
            else if (loadMap.FiraCode) setMonoFont('FiraCode');
          }
        }

        await startNativeWakewordDaemon(
          () => {},
          async (transcript) => {
            NativeModules.VortexBridge?.updateAssistantOverlay?.(transcript, 'THINKING');
            const res = await generateVortexStream({
              messages: [{ role: 'user', text: transcript }],
              onToken: (acc) => {
                NativeModules.VortexBridge?.updateAssistantOverlay?.(acc, 'STREAMING');
              },
            });
            NativeModules.VortexBridge?.updateAssistantOverlay?.(res.text, 'DONE');
          }
        ).catch(() => {});
      } catch (e: any) {
        if (mounted) setBootError(e?.message || 'Boot sequence error');
      }
    })();

    const overlaySub = DeviceEventEmitter.addListener(
      'onOverlayAction',
      async (evt: { action?: string; payload?: string }) => {
        if (!evt?.action || !evt?.payload) return;
        const prompt =
          evt.action === 'READ_SCREEN'
            ? `Summarize and extract key actions from this screen UI JSON:\n${evt.payload.slice(0, 3500)}`
            : evt.action === 'DOUBT_LENS'
            ? `Solve any question or error visible in this screen UI JSON:\n${evt.payload.slice(0, 3500)}`
            : evt.payload;

        const res = await generateVortexStream({
          messages: [{ role: 'user', text: prompt }],
          onToken: (acc) => {
            NativeModules.VortexBridge?.updateAssistantOverlay?.(acc, 'STREAMING');
          },
        });
        NativeModules.VortexBridge?.updateAssistantOverlay?.(res.text, 'DONE');
      }
    );

    const stopRadar = startClipboardErrorRadar(() => {});

    const ramTimer = setInterval(async () => {
      try {
        const stats = await NativeModules.VortexBridge?.getSystemTelemetry?.();
        if (mounted && stats && typeof stats.availMemMb === 'number') {
          setFreeRamMb(stats.availMemMb);
        }
      } catch {}
    }, 5000);

    return () => {
      mounted = false;
      overlaySub.remove();
      stopRadar();
      clearInterval(ramTimer);
    };
  }, [refreshThreads]);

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
      </View>
    );
  }

  return (
    <>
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
    </>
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
