import React, { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { View, StyleSheet } from 'react-native';
import { useVortexStore } from './store/useVortexStore';
import { VortexNavigationShell } from './components/VortexNavigationShell';
import { VortexChatScreen } from './screens/VortexChatScreen';
import { VortexAiStudioScreen } from './screens/VortexAiStudioScreen';
import { VortexLearningStudioScreen } from './screens/VortexLearningStudioScreen';
import { VortexDevStudioScreen } from './screens/VortexDevStudioScreen';
import { VortexSettingsVaultScreen } from './screens/VortexSettingsVaultScreen';
import { VortexVoiceWakewordManager } from './engines/vortexVoiceWakeword';

export default function App() {
  const currentScreen = useVortexStore((s) => s.currentScreen);

  useEffect(() => {
    VortexVoiceWakewordManager.startListening(() => {
    });
    return () => {
      VortexVoiceWakewordManager.stopListening();
    };
  }, []);

  const renderScreen = () => {
    switch (currentScreen) {
      case 'chat':
        return <VortexChatScreen />;
      case 'ai_studio':
        return <VortexAiStudioScreen />;
      case 'learning':
        return <VortexLearningStudioScreen />;
      case 'dev_studio':
        return <VortexDevStudioScreen />;
      case 'settings':
        return <VortexSettingsVaultScreen />;
      default:
        return <VortexChatScreen />;
    }
  };

  return (
    <View style={styles.container}>
      <StatusBar style="light" backgroundColor="#000000" />
      <VortexNavigationShell>
        {renderScreen()}
      </VortexNavigationShell>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' }
});
