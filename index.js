import { AppRegistry } from 'react-native';
import { registerRootComponent } from 'expo';
import App from './App';
import { generateVortexResponse, speakVortexReply } from './src/services/vortexLlmRouter';

AppRegistry.registerHeadlessTask('VortexMacroBackgroundTask', () => async (taskData) => {
  const prompt = taskData?.macroPrompt;
  if (!prompt) return;
  try {
    const res = await generateVortexResponse({ prompt });
    await speakVortexReply(res.text);
  } catch {}
});

registerRootComponent(App);
