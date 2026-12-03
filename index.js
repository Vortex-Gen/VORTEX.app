import { registerRootComponent } from 'expo';
import { AppRegistry, NativeModules } from 'react-native';
import App from './App';
import { generateVortexStream } from './src/engines/vortexLlmRouter';

AppRegistry.registerHeadlessTask('VortexMacroHeadlessTask', () => async (taskData) => {
  const macroId = taskData?.macroId || 'scheduled_macro';
  const res = await generateVortexStream({
    messages: [{ role: 'user', text: `Execute scheduled autonomous macro check for ID: ${macroId}` }],
    onToken: () => {},
  });
  if (NativeModules.VortexBridge?.updateAssistantOverlay) {
    await NativeModules.VortexBridge.updateAssistantOverlay(res.text, 'MACRO_DONE');
  }
});

registerRootComponent(App);
