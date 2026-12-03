import React, { useEffect, useState } from 'react';
import { AppRegistry, NativeModules, StatusBar } from 'react-native';
import { VortexErrorBoundary } from './src/components/VortexErrorBoundary';
import { VortexNavigationShell, VortexScreenId } from './src/components/VortexNavigationShell';
import VortexChatScreen from './src/screens/VortexChatScreen';
import { VortexAiStudioScreen } from './src/screens/VortexAiStudioScreen';
import { VortexLearningStudioScreen } from './src/screens/VortexLearningStudioScreen';
import { VortexDevStudioScreen } from './src/screens/VortexDevStudioScreen';
import VortexVaultScreen from './src/screens/VortexVaultScreen';
import { loadLocalVortexFonts } from './src/engines/vortexFontLoader';
import { getVortexDatabase } from './src/db/vortexSqliteRag';
import { generateVortexResponse } from './src/engines/vortexLlmRouter';

AppRegistry.registerHeadlessTask('VortexMacroHeadlessTask', () => async (taskData: any) => {
  if (taskData?.prompt) {
    await generateVortexResponse({
      prompt: String(taskData.prompt),
      tier: 'fast',
    });
  }
});

export default function App() {
  const [activeScreen, setActiveScreen] = useState<VortexScreenId>('chat');
  const [activeFont, setActiveFont] = useState<string | undefined>(undefined);
  const [ramLabel, setRamLabel] = useState<string>('RAM READY');
  const [providerLabel, setProviderLabel] = useState<string>('GEMINI 3.8 + QWEN');

  useEffect(() => {
    let mounted = true;
    (async () => {
      await getVortexDatabase().catch(() => {});
      const loaded = await loadLocalVortexFonts();
      if (mounted && loaded.length > 0) {
        setActiveFont(loaded[0].name);
      }
    })();

    const refreshTelemetry = async () => {
      try {
        const stats = await NativeModules.VortexBridge?.getSystemTelemetry?.();
        if (mounted && stats?.freeRamMb) {
          setRamLabel(`${(stats.freeRamMb / 1024).toFixed(1)} GB FREE`);
        }
      } catch {}
    };

    refreshTelemetry();
    const timer = setInterval(refreshTelemetry, 12000);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, []);

  const renderScreen = () => {
    switch (activeScreen) {
      case 'aiStudio':
        return <VortexAiStudioScreen />;
      case 'learningStudio':
        return <VortexLearningStudioScreen />;
      case 'devStudio':
        return <VortexDevStudioScreen />;
      case 'vault':
        return <VortexVaultScreen />;
      case 'chat':
      default:
        return <VortexChatScreen />;
    }
  };

  return (
    <VortexErrorBoundary>
      <StatusBar barStyle="light-content" backgroundColor="#000000" />
      <VortexNavigationShell
        activeScreen={activeScreen}
        onSelectScreen={setActiveScreen}
        providerLabel={providerLabel}
        ramLabel={ramLabel}
        fontFamily={activeFont}
      >
        {renderScreen()}
      </VortexNavigationShell>
    </VortexErrorBoundary>
  );
}
