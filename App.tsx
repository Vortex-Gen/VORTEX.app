import React, { useEffect, useState } from 'react';
import { AppRegistry, SafeAreaView, StatusBar, StyleSheet, View } from 'react-native';
import { VortexErrorBoundary } from './src/components/VortexErrorBoundary';
import { VortexNavigationShell } from './src/components/VortexNavigationShell';
import { VortexChatScreen } from './src/screens/VortexChatScreen';
import { VortexDevStudioScreen } from './src/screens/VortexDevStudioScreen';
import { VortexImageStudioScreen } from './src/screens/VortexImageStudioScreen';
import { VortexLearningStudioScreen } from './src/screens/VortexLearningStudioScreen';
import { VortexAutomationScreen } from './src/screens/VortexAutomationScreen';
import { VortexVaultScreen } from './src/screens/VortexVaultScreen';
import { loadLocalVortexFonts, LoadedVortexFont } from './src/engines/vortexFontLoader';
import { initVortexSqliteRag } from './src/db/vortexSqliteRag';
import { generateVortexResponse } from './src/engines/vortexLlmRouter';

AppRegistry.registerHeadlessTask('VortexMacroHeadlessTask', () => async (taskData: any) => {
  if (taskData?.prompt) {
    await generateVortexResponse({
      prompt: String(taskData.prompt),
      tier: 'fast',
    });
  }
});

export type VortexStudioRoute = 'chat' | 'dev' | 'image' | 'learning' | 'automation' | 'vault';

export default function App() {
  const [activeRoute, setActiveRoute] = useState<VortexStudioRoute>('chat');
  const [fonts, setFonts] = useState<LoadedVortexFont[]>([]);
  const [activeFont, setActiveFont] = useState<string | undefined>(undefined);

  useEffect(() => {
    (async () => {
      await initVortexSqliteRag();
      const loaded = await loadLocalVortexFonts();
      setFonts(loaded);
      if (loaded.length > 0) {
        setActiveFont(loaded[0].name);
      }
    })();
  }, []);

  const renderActiveStudio = () => {
    switch (activeRoute) {
      case 'dev':
        return <VortexDevStudioScreen activeFont={activeFont} />;
      case 'image':
        return <VortexImageStudioScreen activeFont={activeFont} />;
      case 'learning':
        return <VortexLearningStudioScreen activeFont={activeFont} />;
      case 'automation':
        return <VortexAutomationScreen activeFont={activeFont} />;
      case 'vault':
        return (
          <VortexVaultScreen
            fonts={fonts}
            activeFont={activeFont}
            onSelectFont={setActiveFont}
          />
        );
      case 'chat':
      default:
        return <VortexChatScreen activeFont={activeFont} />;
    }
  };

  return (
    <VortexErrorBoundary>
      <SafeAreaView style={styles.root}>
        <StatusBar barStyle="light-content" backgroundColor="#000000" />
        <VortexNavigationShell
          activeRoute={activeRoute}
          onNavigate={setActiveRoute}
          activeFont={activeFont}
        >
          <View style={styles.container}>{renderActiveStudio()}</View>
        </VortexNavigationShell>
      </SafeAreaView>
    </VortexErrorBoundary>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000000',
  },
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
});
