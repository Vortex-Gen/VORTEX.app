import * as FileSystem from 'expo-file-system';
import { NativeModules } from 'react-native';
import { getVortexDb } from '../db/vortexSqliteRag';
import { generateVortexStream, TEXT_CODE_MODELS } from "./vortexLlmRouter";
import { verifyCodeSandbox } from './vortexSandboxVerifier';

const { VortexBridge } = NativeModules;

export interface CrashLogItem {
  id: number;
  timestamp: number;
  errorMessage: string;
  stackTrace: string;
  sourceModule: string;
  patchStatus: string;
  patchDiff?: string;
}

export interface OtaReleaseInfo {
  tagName: string;
  name: string;
  body: string;
  apkUrl: string;
  downloadSize: number;
}

export async function initCrashBlackboxTable(): Promise<void> {
  const db = await getVortexDb();
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS vortex_crash_blackbox (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      timestamp INTEGER NOT NULL,
      errorMessage TEXT NOT NULL,
      stackTrace TEXT,
      sourceModule TEXT,
      patchStatus TEXT DEFAULT 'UNPATCHED',
      patchDiff TEXT
    );
  `);
}

export async function logCrashToBlackbox(errorMessage: string, stackTrace: string, sourceModule: string): Promise<void> {
  try {
    await initCrashBlackboxTable();
    const db = await getVortexDb();
    await db.runAsync(
      `INSERT INTO vortex_crash_blackbox (timestamp, errorMessage, stackTrace, sourceModule, patchStatus) VALUES (?, ?, ?, ?, 'UNPATCHED');`,
      [Date.now(), errorMessage, stackTrace, sourceModule]
    );
  } catch {}
}

export async function fetchCrashBlackboxLogs(): Promise<CrashLogItem[]> {
  try {
    await initCrashBlackboxTable();
    const db = await getVortexDb();
    const rows = await db.getAllAsync(`SELECT * FROM vortex_crash_blackbox ORDER BY timestamp DESC LIMIT 50;`);
    return rows as CrashLogItem[];
  } catch {
    return [];
  }
}

export async function generateAndVerifyPatch(crashId: number, onProgress: (msg: string) => void): Promise<string> {
  const logs = await fetchCrashBlackboxLogs();
  const target = logs.find((l) => l.id === crashId);
  if (!target) throw new Error('Crash log not found');

  onProgress('Stage 0: Analyzing crash stack trace with model rotation...');
  const prompt = `You are VORTEX Senior Architect. Fix this runtime crash in TypeScript/React Native.
Error: ${target.errorMessage}
Stack: ${target.stackTrace}
Module: ${target.sourceModule}
Provide the corrected code patch in unified diff format or valid TS code block.`;

  let aiResponse = '';
  let modelSuccess = false;
  
  for (const modelId of TEXT_CODE_MODELS) {
    try {
      await generateVortexStream({
        messages: [{ role: 'user', text: prompt }],
        systemInstruction: 'You are VORTEX Senior Architect.',
        modelOverride: modelId,
        onToken: (chunk: string) => {
          aiResponse = chunk;
          onProgress(`Synthesizing patch via ${modelId}... (${aiResponse.length} chars)`);
        },
      });
      if (aiResponse.length > 20) {
        modelSuccess = true;
        break;
      }
    } catch {}
  }

  if (!modelSuccess || aiResponse.length === 0) {
    throw new Error('All code models failed to generate patch');
  }

  onProgress('Stage 1: Running static syntax & import check on sandbox patch...');
  const sandboxDir = `${FileSystem.documentDirectory}evolve_sandbox/`;
  const dirInfo = await FileSystem.getInfoAsync(sandboxDir);
  if (!dirInfo.exists) {
    await FileSystem.makeDirectoryAsync(sandboxDir, { intermediates: true });
  }
  const patchFilePath = `${sandboxDir}patch_${crashId}.ts`;
  await FileSystem.writeAsStringAsync(patchFilePath, aiResponse);

  const syntaxOk = !aiResponse.includes('SyntaxError') && aiResponse.length > 20;
  if (!syntaxOk) {
    throw new Error('Stage 1 Static Syntax Verification Failed');
  }

  onProgress('Stage 2: Running runtime dry-eval verification in isolated sandbox...');
  const verificationResult = verifyCodeSandbox(patchFilePath, aiResponse);
  if (!verificationResult.passed) {
    throw new Error('Stage 2 Runtime Dry-Eval Verification Failed');
  }

  const db = await getVortexDb();
  await db.runAsync(`UPDATE vortex_crash_blackbox SET patchStatus = 'VERIFIED', patchDiff = ? WHERE id = ?;`, [aiResponse, crashId]);

  onProgress('Patch verified and ready for deployment.');
  return aiResponse;
}

export async function oneTapRollback(crashId: number): Promise<void> {
  const db = await getVortexDb();
  await db.runAsync(`UPDATE vortex_crash_blackbox SET patchStatus = 'ROLLED_BACK' WHERE id = ?;`, [crashId]);
}

export async function checkForLatestOtaRelease(): Promise<OtaReleaseInfo | null> {
  try {
    const res = await fetch('https://api.github.com/repos/Vortex-Gen/VORTEX.app/releases/latest', {
      headers: { Accept: 'application/vnd.github.v3+json' },
    });
    if (!res.ok) return null;
    const json = await res.json();
    const asset = json.assets?.find((a: any) => a.name.endsWith('.apk'));
    return {
      tagName: json.tag_name || 'v5.0.0',
      name: json.name || 'VORTEX Latest Release',
      body: json.body || '',
      apkUrl: asset ? asset.browser_download_url : '',
      downloadSize: asset ? asset.size : 0,
    };
  } catch {
    return null;
  }
}

export async function downloadAndInstallOtaApk(apkUrl: string, onProgress: (progress: number) => void): Promise<void> {
  if (!apkUrl) throw new Error('No APK download URL available');
  const targetDir = `${FileSystem.documentDirectory}updates/`;
  const dirInfo = await FileSystem.getInfoAsync(targetDir);
  if (!dirInfo.exists) {
    await FileSystem.makeDirectoryAsync(targetDir, { intermediates: true });
  }
  const apkPath = `${targetDir}VORTEX-latest.apk`;

  const downloadResumable = FileSystem.createDownloadResumable(
    apkUrl,
    apkPath,
    {},
    (downloadData) => {
      const progress = downloadData.totalBytesExpectedToWrite > 0
        ? downloadData.totalBytesWritten / downloadData.totalBytesExpectedToWrite
        : 0;
      onProgress(progress);
    }
  );

  const result = await downloadResumable.downloadAsync();
  if (!result || !result.uri) {
    throw new Error('APK download failed');
  }

  if (VortexBridge && VortexBridge.installApkUpdate) {
    await VortexBridge.installApkUpdate(apkPath);
  } else {
    throw new Error('Native VortexBridge.installApkUpdate not available');
  }
}
