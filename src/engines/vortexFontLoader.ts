import * as Font from 'expo-font';
import { NativeModules } from 'react-native';

export interface LoadedVortexFont {
  name: string;
  path: string;
}

let cachedFonts: LoadedVortexFont[] = [];

export async function loadLocalVortexFonts(): Promise<LoadedVortexFont[]> {
  try {
    const bridge = NativeModules.VortexBridge;
    if (!bridge?.scanLocalVortexAssets) return [];
    const scan = await bridge.scanLocalVortexAssets();
    const fonts: LoadedVortexFont[] = scan?.fonts || [];
    if (fonts.length === 0) return [];

    const fontMap: Record<string, string> = {};
    for (const f of fonts) {
      if (f.name && f.path) {
        fontMap[f.name] = f.path;
      }
    }
    await Font.loadAsync(fontMap);
    cachedFonts = fonts;
    return fonts;
  } catch {
    return [];
  }
}

export function getLoadedVortexFonts(): LoadedVortexFont[] {
  return cachedFonts;
}
