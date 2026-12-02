import { NativeModules, DeviceEventEmitter } from 'react-native';
import * as Speech from 'expo-speech';

const { VortexVoiceEngine } = NativeModules;

export class VortexVoiceWakewordManager {
  private static listener: any = null;

  public static async startListening(onDetect: () => void): Promise<void> {
    try {
      if (VortexVoiceEngine && VortexVoiceEngine.startWakewordListening) {
        await VortexVoiceEngine.startWakewordListening();
        if (!VortexVoiceWakewordManager.listener) {
          VortexVoiceWakewordManager.listener = DeviceEventEmitter.addListener(
            'onWakewordDetected',
            () => {
              onDetect();
            }
          );
        }
      }
    } catch (e) {
    }
  }

  public static async stopListening(): Promise<void> {
    try {
      if (VortexVoiceEngine && VortexVoiceEngine.stopWakewordListening) {
        await VortexVoiceEngine.stopWakewordListening();
      }
      if (VortexVoiceWakewordManager.listener) {
        VortexVoiceWakewordManager.listener.remove();
        VortexVoiceWakewordManager.listener = null;
      }
    } catch (e) {
    }
  }

  public static speakText(text: string): void {
    Speech.speak(text, { language: 'en-US', rate: 1.0 });
  }
}
