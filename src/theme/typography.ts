import * as FileSystem from 'expo-file-system';
import * as Font from 'expo-font';
import { TextStyle } from 'react-native';

export const VORTEX_STORAGE_DIRS = {
  fontsPrimary: 'file:///storage/emulated/0/Vortex/assets/fonts/',
  fontsSecondary: 'file:///storage/emulated/0/Vortex/fonts/',
  fontsUpper: 'file:///storage/emulated/0/VORTEX/fonts/',
  appFonts: `${FileSystem.documentDirectory || ''}Vortex/assets/fonts/`,
};

export const EXTERNAL_FONT_FILES: Record<string, string> = {
  'AeroMatics-Regular': 'Aero Matics Regular.ttf',
  'AeroMatics-Bold': 'Aero Matics Bold.ttf',
  'AeroMatics-Italic': 'Aero Matics Italic.ttf',
  'AeroMatics-Display': 'Aero Matics Display Regular.ttf',
  'AeroMatics-DisplayBold': 'Aero Matics Display Bold.ttf',
  DeadlyAdvance: 'Deadly Advance.otf',
  'DeadlyAdvance-Italic': 'Deadly Advance Italic.otf',
  Ethnocentric: 'Ethnocentric-Regular.otf',
  GoodTimes: 'Good Times Rg.otf',
  VerminVibes: 'Vermin Vibes.ttf',
};

async function scanDirectoryForFonts(dirUri: string, fontMap: Record<string, string>, seen: Set<string>) {
  try {
    const info = await FileSystem.getInfoAsync(dirUri);
    if (!info.exists || !info.isDirectory) return;
    const entries = await FileSystem.readDirectoryAsync(dirUri);
    for (const fileName of entries) {
      const lower = fileName.toLowerCase();
      if (lower.endsWith('.ttf') || lower.endsWith('.otf')) {
        const rawName = fileName.replace(/\.(ttf|otf)$/i, '');
        const cleanKey = rawName.replace(/\[.*?\]/g, '').replace(/[^a-zA-Z0-9_-]/g, '');
        if (cleanKey && !seen.has(cleanKey)) {
          seen.add(cleanKey);
          fontMap[cleanKey] = `${dirUri}${fileName}`;
        }
      }
    }
  } catch {}
}

export async function loadVortexFontsFromStorage(): Promise<Record<string, boolean>> {
  const loadedStatus: Record<string, boolean> = {};
  const fontMapToLoad: Record<string, string> = {};
  const seen = new Set<string>();

  const candidateDirs = [
    VORTEX_STORAGE_DIRS.fontsPrimary,
    VORTEX_STORAGE_DIRS.fontsSecondary,
    VORTEX_STORAGE_DIRS.fontsUpper,
    VORTEX_STORAGE_DIRS.appFonts,
  ];

  for (const dir of candidateDirs) {
    await scanDirectoryForFonts(dir, fontMapToLoad, seen);
  }

  for (const [fontFamily, fileName] of Object.entries(EXTERNAL_FONT_FILES)) {
    const encodedName = encodeURIComponent(fileName).replace(/%20/g, ' ');
    for (const dir of candidateDirs) {
      const uri = `${dir}${encodedName}`;
      try {
        const info = await FileSystem.getInfoAsync(uri);
        if (info.exists && !info.isDirectory) {
          fontMapToLoad[fontFamily] = uri;
          seen.add(fontFamily);
          break;
        }
      } catch {}
    }
  }

  for (const key of seen) {
    loadedStatus[key] = Boolean(fontMapToLoad[key]);
  }

  if (Object.keys(fontMapToLoad).length > 0) {
    try {
      await Font.loadAsync(fontMapToLoad);
    } catch {}
  }

  return loadedStatus;
}

export async function importFontFileToVortexStorage(
  pickedUri: string,
  targetFontFamily: string
): Promise<boolean> {
  try {
    await FileSystem.makeDirectoryAsync(VORTEX_STORAGE_DIRS.appFonts, { intermediates: true });
    const destUri = `${VORTEX_STORAGE_DIRS.appFonts}${targetFontFamily}.ttf`;
    await FileSystem.copyAsync({ from: pickedUri, to: destUri });
    await Font.loadAsync({ [targetFontFamily]: destUri });
    return true;
  } catch {
    return false;
  }
}

export const FontFamily = {
  body: 'AeroMatics-Regular',
  bodyBold: 'AeroMatics-Bold',
  bodyItalic: 'AeroMatics-Italic',
  hud: 'AeroMatics-Display',
  hudBold: 'AeroMatics-DisplayBold',
  alert: 'DeadlyAdvance',
  alertItalic: 'DeadlyAdvance-Italic',
  core: 'Ethnocentric',
  header: 'GoodTimes',
  brand: 'VerminVibes',
} as const;

export const Typography: Record<string, TextStyle> = {
  heroTitle: {
    fontFamily: FontFamily.brand,
    fontSize: 28,
    letterSpacing: 1.5,
  },
  coreStatus: {
    fontFamily: FontFamily.core,
    fontSize: 13,
    letterSpacing: 1.2,
  },
  sectionHeader: {
    fontFamily: FontFamily.header,
    fontSize: 16,
    letterSpacing: 0.8,
  },
  alertBadge: {
    fontFamily: FontFamily.alert,
    fontSize: 12,
    letterSpacing: 1,
  },
  alertTag: {
    fontFamily: FontFamily.alertItalic,
    fontSize: 11,
    letterSpacing: 0.8,
  },
  blockTitle: {
    fontFamily: FontFamily.hudBold,
    fontSize: 15,
    letterSpacing: 0.5,
  },
  hudLabel: {
    fontFamily: FontFamily.hud,
    fontSize: 12,
    letterSpacing: 0.6,
  },
  body: {
    fontFamily: FontFamily.body,
    fontSize: 15,
    lineHeight: 22,
  },
  bodyBold: {
    fontFamily: FontFamily.bodyBold,
    fontSize: 15,
    lineHeight: 22,
  },
  bodyItalic: {
    fontFamily: FontFamily.bodyItalic,
    fontSize: 14,
    lineHeight: 20,
  },
};
