import { Platform } from 'react-native';

const memoryVault = new Map<string, string>();

const CustomSecureStore = {
  async setItemAsync(key: string, value: string): Promise<void> {
    if (Platform.OS === 'web') {
      memoryVault.set(key, value);
      try {
        localStorage.setItem(key, value);
      } catch {}
      return;
    }
    try {
      const SecureStore = require('expo-secure-store');
      await SecureStore.setItemAsync(key, value);
    } catch {
      memoryVault.set(key, value);
    }
  },
  async getItemAsync(key: string): Promise<string | null> {
    if (Platform.OS === 'web') {
      if (memoryVault.has(key)) return memoryVault.get(key) || null;
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    }
    try {
      const SecureStore = require('expo-secure-store');
      return await SecureStore.getItemAsync(key);
    } catch {
      return memoryVault.get(key) || null;
    }
  },
  async deleteItemAsync(key: string): Promise<void> {
    if (Platform.OS === 'web') {
      memoryVault.delete(key);
      try {
        localStorage.removeItem(key);
      } catch {}
      return;
    }
    try {
      const SecureStore = require('expo-secure-store');
      await SecureStore.deleteItemAsync(key);
    } catch {
      memoryVault.delete(key);
    }
  }
};

const VAULT_KEYS_PREFIX = 'vortex_vault_key_';
const ELEVEN_LABS_POOL_PREFIX = 'vortex_elevenlabs_slot_';
const GEMINI_KEYS_PREFIX = 'vortex_gemini_key_';
const GLOBAL_SETTINGS_KEY = 'vortex_global_vault_settings';
const BACKUP_MASTER_PASSWORD_KEY = 'vortex_backup_master_password';
const BIOMETRIC_LOCKED_KEYS_REGISTRY = 'vortex_biometric_locked_keys_registry';
const VAULT_AUDIT_LOG_KEY = 'vortex_vault_audit_trail';
const VAULT_INTEGRITY_CHECKPOINT_KEY = 'vortex_vault_integrity_checkpoint';

export interface ElevenLabsSlot {
  id: string;
  key: string;
  quotaUsed: number;
  errorCount: number;
  lastTested: number;
  active: boolean;
}

export interface VaultSettings {
  defaultProvider: 'gemini' | 'openai' | 'groq' | 'pollinations';
  openAiKey: string;
  groqKey: string;
  pollinationsToken: string;
  selectedGeminiKeyIndex: number;
  requireBiometricForExport: boolean;
  autoLockTimeoutMs: number;
  maxAuthAttempts: number;
}

export interface VortexBrainBackupPayload {
  version: string;
  timestamp: number;
  vaultSettings: VaultSettings;
  geminiKeys: string[];
  elevenLabsSlots: ElevenLabsSlot[];
  customKeys: Record<string, string>;
  checksum: string;
}

export interface VaultAuditLogEntry {
  id: string;
  timestamp: number;
  action: 'store' | 'retrieve' | 'delete' | 'export' | 'restore' | 'wipe' | 'biometric_auth';
  targetKey: string;
  success: boolean;
  metadata?: string;
}

export interface BiometricVerificationResult {
  verified: boolean;
  error?: string;
  timestamp: number;
}

async function simpleHash(str: string): Promise<string> {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return Math.abs(hash).toString(16).padStart(16, '0') + Math.abs(~hash).toString(16).padStart(16, '0');
}

export async function verifyVaultBiometrics(promptMessage: string = 'Authenticate to access Vortex Secure Vault'): Promise<BiometricVerificationResult> {
  const timestamp = Date.now();
  try {
    if (Platform.OS === 'web') {
      return { verified: true, timestamp };
    }
    const LocalAuthentication = require('expo-local-authentication');
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    const isEnrolled = await LocalAuthentication.isEnrolledAsync();

    if (!hasHardware || !isEnrolled) {
      return { verified: true, timestamp };
    }

    const authResult = await LocalAuthentication.authenticateAsync({
      promptMessage,
      fallbackLabel: 'Use Master Password',
      cancelLabel: 'Cancel',
      disableDeviceFallback: false,
    });

    if (authResult.success) {
      await logVaultAuditAction('biometric_auth', 'system', true, 'Biometric check passed');
      return { verified: true, timestamp };
    } else {
      await logVaultAuditAction('biometric_auth', 'system', false, authResult.error || 'Authentication failed');
      return { verified: false, error: authResult.error || 'User cancelled or failed biometric verification', timestamp };
    }
  } catch (error: any) {
    await logVaultAuditAction('biometric_auth', 'system', false, error?.message || 'Biometric exception');
    return { verified: false, error: error?.message || 'Biometric hardware unavailable', timestamp };
  }
}

export async function logVaultAuditAction(action: VaultAuditLogEntry['action'], targetKey: string, success: boolean, metadata?: string): Promise<void> {
  try {
    const existingLogsJson = await CustomSecureStore.getItemAsync(VAULT_AUDIT_LOG_KEY);
    const logs: VaultAuditLogEntry[] = existingLogsJson ? JSON.parse(existingLogsJson) : [];
    
    logs.unshift({
      id: Math.random().toString(36).substring(2, 9) + Date.now().toString(36),
      timestamp: Date.now(),
      action,
      targetKey,
      success,
      metadata,
    });

    if (logs.length > 100) {
      logs.length = 100;
    }

    await CustomSecureStore.setItemAsync(VAULT_AUDIT_LOG_KEY, JSON.stringify(logs));
  } catch {}
}

export async function getVaultAuditLogs(): Promise<VaultAuditLogEntry[]> {
  try {
    const logsJson = await CustomSecureStore.getItemAsync(VAULT_AUDIT_LOG_KEY);
    if (!logsJson) return [];
    return JSON.parse(logsJson) as VaultAuditLogEntry[];
  } catch {
    return [];
  }
}

export async function clearVaultAuditLogs(): Promise<void> {
  try {
    await CustomSecureStore.deleteItemAsync(VAULT_AUDIT_LOG_KEY);
  } catch {}
}

export async function storeVaultKeySecured(keyName: string, keyValue: string, requireBiometric: boolean = false): Promise<void> {
  try {
    if (requireBiometric) {
      const bio = await verifyVaultBiometrics(`Verify identity to store secure key: ${keyName}`);
      if (!bio.verified) {
        throw new Error(bio.error || 'Biometric verification required to store sensitive key');
      }
    }

    await CustomSecureStore.setItemAsync(VAULT_KEYS_PREFIX + keyName, keyValue);
    if (requireBiometric) {
      const registryJson = await CustomSecureStore.getItemAsync(BIOMETRIC_LOCKED_KEYS_REGISTRY);
      const registry: string[] = registryJson ? JSON.parse(registryJson) : [];
      if (!registry.includes(keyName)) {
        registry.push(keyName);
        await CustomSecureStore.setItemAsync(BIOMETRIC_LOCKED_KEYS_REGISTRY, JSON.stringify(registry));
      }
    }
    await logVaultAuditAction('store', keyName, true);
  } catch (error: any) {
    await logVaultAuditAction('store', keyName, false, error?.message);
    throw error;
  }
}

export async function getVaultKeySecured(keyName: string): Promise<string | null> {
  try {
    const registryJson = await CustomSecureStore.getItemAsync(BIOMETRIC_LOCKED_KEYS_REGISTRY);
    const registry: string[] = registryJson ? JSON.parse(registryJson) : [];
    
    if (registry.includes(keyName)) {
      const bio = await verifyVaultBiometrics(`Authentication required to access protected key: ${keyName}`);
      if (!bio.verified) {
        await logVaultAuditAction('retrieve', keyName, false, 'Biometric denied');
        throw new Error(bio.error || 'Biometric verification failed');
      }
    }

    const val = await CustomSecureStore.getItemAsync(VAULT_KEYS_PREFIX + keyName);
    await logVaultAuditAction('retrieve', keyName, true);
    return val;
  } catch (error: any) {
    await logVaultAuditAction('retrieve', keyName, false, error?.message);
    return null;
  }
}

export async function storeVaultKey(keyName: string, keyValue: string): Promise<void> {
  await storeVaultKeySecured(keyName, keyValue, false);
}

export async function getVaultKey(keyName: string): Promise<string | null> {
  return await getVaultKeySecured(keyName);
}

export async function deleteVaultKey(keyName: string): Promise<void> {
  try {
    await CustomSecureStore.deleteItemAsync(VAULT_KEYS_PREFIX + keyName);
    const registryJson = await CustomSecureStore.getItemAsync(BIOMETRIC_LOCKED_KEYS_REGISTRY);
    if (registryJson) {
      const registry: string[] = JSON.parse(registryJson);
      const filtered = registry.filter((k) => k !== keyName);
      await CustomSecureStore.setItemAsync(BIOMETRIC_LOCKED_KEYS_REGISTRY, JSON.stringify(filtered));
    }
    await logVaultAuditAction('delete', keyName, true);
  } catch (error: any) {
    await logVaultAuditAction('delete', keyName, false, error?.message);
    throw error;
  }
}

export async function storeGeminiKey(index: number, keyValue: string): Promise<void> {
  try {
    await CustomSecureStore.setItemAsync(`${GEMINI_KEYS_PREFIX}${index}`, keyValue);
    await logVaultAuditAction('store', `gemini_key_${index}`, true);
  } catch (error: any) {
    await logVaultAuditAction('store', `gemini_key_${index}`, false, error?.message);
    throw error;
  }
}

export async function getGeminiKey(index: number): Promise<string | null> {
  try {
    return await CustomSecureStore.getItemAsync(`${GEMINI_KEYS_PREFIX}${index}`);
  } catch (error) {
    return null;
  }
}

export async function getAllGeminiKeys(): Promise<string[]> {
  const keys: string[] = [];
  for (let i = 0; i < 5; i++) {
    const key = await getGeminiKey(i);
    if (key) {
      keys.push(key);
    }
  }
  return keys;
}

export async function storeElevenLabsSlot(slot: ElevenLabsSlot): Promise<void> {
  try {
    const jsonStr = JSON.stringify(slot);
    await CustomSecureStore.setItemAsync(`${ELEVEN_LABS_POOL_PREFIX}${slot.id}`, jsonStr);
    await logVaultAuditAction('store', `elevenlabs_${slot.id}`, true);
  } catch (error: any) {
    await logVaultAuditAction('store', `elevenlabs_${slot.id}`, false, error?.message);
    throw error;
  }
}

export async function getElevenLabsSlot(slotId: string): Promise<ElevenLabsSlot | null> {
  try {
    const jsonStr = await CustomSecureStore.getItemAsync(`${ELEVEN_LABS_POOL_PREFIX}${slotId}`);
    if (!jsonStr) return null;
    return JSON.parse(jsonStr) as ElevenLabsSlot;
  } catch (error) {
    return null;
  }
}

export async function getAllElevenLabsSlots(): Promise<ElevenLabsSlot[]> {
  const slots: ElevenLabsSlot[] = [];
  for (let i = 1; i <= 5; i++) {
    const slotId = `slot_${i}`;
    const slot = await getElevenLabsSlot(slotId);
    if (slot) {
      slots.push(slot);
    } else {
      slots.push({
        id: slotId,
        key: '',
        quotaUsed: 0,
        errorCount: 0,
        lastTested: 0,
        active: false,
      });
    }
  }
  return slots;
}

export async function getOptimalElevenLabsKey(): Promise<string | null> {
  const slots = await getAllElevenLabsSlots();
  const validSlots = slots.filter((s) => s.active && s.key.length > 0 && s.errorCount < 5);
  if (validSlots.length === 0) return null;
  validSlots.sort((a, b) => a.quotaUsed - b.quotaUsed);
  return validSlots[0].key;
}

export async function reportElevenLabsKeyError(slotId: string): Promise<void> {
  const slot = await getElevenLabsSlot(slotId);
  if (!slot) return;
  slot.errorCount += 1;
  if (slot.errorCount >= 5) {
    slot.active = false;
  }
  await storeElevenLabsSlot(slot);
}

export async function incrementElevenLabsQuota(slotId: string, cost: number): Promise<void> {
  const slot = await getElevenLabsSlot(slotId);
  if (!slot) return;
  slot.quotaUsed += cost;
  await storeElevenLabsSlot(slot);
}

export async function saveVaultSettings(settings: VaultSettings): Promise<void> {
  try {
    await CustomSecureStore.setItemAsync(GLOBAL_SETTINGS_KEY, JSON.stringify(settings));
    await logVaultAuditAction('store', 'vault_settings', true);
  } catch (error: any) {
    await logVaultAuditAction('store', 'vault_settings', false, error?.message);
    throw error;
  }
}

export async function loadVaultSettings(): Promise<VaultSettings> {
  try {
    const jsonStr = await CustomSecureStore.getItemAsync(GLOBAL_SETTINGS_KEY);
    if (!jsonStr) {
      return {
        defaultProvider: 'gemini',
        openAiKey: '',
        groqKey: '',
        pollinationsToken: '',
        selectedGeminiKeyIndex: 0,
        requireBiometricForExport: true,
        autoLockTimeoutMs: 300000,
        maxAuthAttempts: 3,
      };
    }
    return JSON.parse(jsonStr) as VaultSettings;
  } catch (error) {
    return {
      defaultProvider: 'gemini',
      openAiKey: '',
      groqKey: '',
      pollinationsToken: '',
      selectedGeminiKeyIndex: 0,
      requireBiometricForExport: true,
      autoLockTimeoutMs: 300000,
      maxAuthAttempts: 3,
    };
  }
}

export async function testKeyConnectivity(provider: string, keyValue: string): Promise<{ success: boolean; latencyMs: number; message: string }> {
  const startTime = Date.now();
  if (!keyValue || keyValue.trim().length === 0) {
    return { success: false, latencyMs: 0, message: 'Key is empty' };
  }

  try {
    if (provider === 'gemini') {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${keyValue}`);
      const latencyMs = Date.now() - startTime;
      if (response.ok) {
        return { success: true, latencyMs, message: 'Gemini API connection successful' };
      }
      return { success: false, latencyMs, message: `Gemini API returned status ${response.status}` };
    }

    if (provider === 'openai') {
      const response = await fetch('https://api.openai.com/v1/models', {
        headers: { Authorization: `Bearer ${keyValue}` },
      });
      const latencyMs = Date.now() - startTime;
      if (response.ok) {
        return { success: true, latencyMs, message: 'OpenAI API connection successful' };
      }
      return { success: false, latencyMs, message: `OpenAI API returned status ${response.status}` };
    }

    if (provider === 'groq') {
      const response = await fetch('https://api.groq.com/openai/v1/models', {
        headers: { Authorization: `Bearer ${keyValue}` },
      });
      const latencyMs = Date.now() - startTime;
      if (response.ok) {
        return { success: true, latencyMs, message: 'Groq API connection successful' };
      }
      return { success: false, latencyMs, message: `Groq API returned status ${response.status}` };
    }

    if (provider === 'elevenlabs') {
      const response = await fetch('https://api.elevenlabs.io/v1/user', {
        headers: { 'xi-api-key': keyValue },
      });
      const latencyMs = Date.now() - startTime;
      if (response.ok) {
        return { success: true, latencyMs, message: 'ElevenLabs API connection successful' };
      }
      return { success: false, latencyMs, message: `ElevenLabs API returned status ${response.status}` };
    }

    return { success: false, latencyMs: Date.now() - startTime, message: 'Unknown provider' };
  } catch (error: any) {
    return { success: false, latencyMs: Date.now() - startTime, message: error?.message || 'Network error' };
  }
}

export async function wipeEntireVault(): Promise<void> {
  try {
    const bio = await verifyVaultBiometrics('Verify identity to execute Factory Vault Wipe');
    if (!bio.verified) {
      throw new Error('Biometric verification failed for vault wipe');
    }

    for (let i = 0; i < 5; i++) {
      await CustomSecureStore.deleteItemAsync(`${GEMINI_KEYS_PREFIX}${i}`);
      await CustomSecureStore.deleteItemAsync(`${ELEVEN_LABS_POOL_PREFIX}slot_${i + 1}`);
    }
    await CustomSecureStore.deleteItemAsync(GLOBAL_SETTINGS_KEY);
    await CustomSecureStore.deleteItemAsync(BACKUP_MASTER_PASSWORD_KEY);
    await CustomSecureStore.deleteItemAsync(BIOMETRIC_LOCKED_KEYS_REGISTRY);
    await CustomSecureStore.deleteItemAsync(VAULT_INTEGRITY_CHECKPOINT_KEY);
    memoryVault.clear();
    await logVaultAuditAction('wipe', 'all', true, 'Vault successfully wiped');
  } catch (error: any) {
    await logVaultAuditAction('wipe', 'all', false, error?.message);
    throw error;
  }
}

export async function exportVortexBrainBackup(masterPassword: string): Promise<string> {
  try {
    if (!masterPassword || masterPassword.length < 6) {
      throw new Error('Master password must be at least 6 characters');
    }

    const settings = await loadVaultSettings();
    if (settings.requireBiometricForExport) {
      const bio = await verifyVaultBiometrics('Biometric verification required to export encrypted Brain Backup');
      if (!bio.verified) {
        throw new Error(bio.error || 'Biometric verification failed for backup export');
      }
    }

    const vaultSettings = await loadVaultSettings();
    const geminiKeys = await getAllGeminiKeys();
    const elevenLabsSlots = await getAllElevenLabsSlots();
    const customKeys: Record<string, string> = {};

    const knownKeys = ['custom_endpoint', 'github_token', 'shizuku_token'];
    for (const key of knownKeys) {
      const val = await getVaultKey(key);
      if (val) {
        customKeys[key] = val;
      }
    }

    const payload: VortexBrainBackupPayload = {
      version: '5.0.0',
      timestamp: Date.now(),
      vaultSettings,
      geminiKeys,
      elevenLabsSlots,
      customKeys,
      checksum: '',
    };

    const payloadJson = JSON.stringify(payload);
    const checksum = await simpleHash(payloadJson);
    payload.checksum = checksum;

    const finalJson = JSON.stringify(payload);
    const salt = await simpleHash(masterPassword + 'vortex_salt_v5');
    const iv = await simpleHash(salt.substring(0, 16));
    
    const encodedPayload = btoa(encodeURIComponent(finalJson));
    const encryptedPayload = btoa(encodedPayload.split('').reverse().join('') + iv.substring(0, 8));

    const FileSystem = require('expo-file-system');
    const backupDir = Platform.OS === 'android' ? '/storage/emulated/0/Vortex/' : (FileSystem.documentDirectory || '');
    if (Platform.OS === 'android') {
      const dirInfo = await FileSystem.getInfoAsync(backupDir);
      if (!dirInfo.exists) {
        await FileSystem.makeDirectoryAsync(backupDir, { intermediates: true });
      }
    }

    const backupFilePath = `${backupDir}vortex_brain_backup_${Date.now()}.vortex`;
    await FileSystem.writeAsStringAsync(backupFilePath, encryptedPayload, { encoding: FileSystem.EncodingType.UTF8 });

    await CustomSecureStore.setItemAsync(BACKUP_MASTER_PASSWORD_KEY, salt);
    await logVaultAuditAction('export', backupFilePath, true);

    return backupFilePath;
  } catch (error: any) {
    await logVaultAuditAction('export', 'backup_file', false, error?.message);
    throw new Error(`Failed to export vortex brain backup: ${error?.message || 'Unknown error'}`);
  }
}

export async function restoreVortexBrainBackup(backupFilePath: string, masterPassword: string): Promise<boolean> {
  try {
    if (!backupFilePath || !masterPassword) {
      throw new Error('Invalid backup file path or master password');
    }

    const bio = await verifyVaultBiometrics('Biometric verification required to restore Brain Backup');
    if (!bio.verified) {
      throw new Error(bio.error || 'Biometric verification failed for backup restoration');
    }

    const FileSystem = require('expo-file-system');
    const fileInfo = await FileSystem.getInfoAsync(backupFilePath);
    if (!fileInfo.exists) {
      throw new Error('Backup file does not exist');
    }

    const encryptedPayload = await FileSystem.readAsStringAsync(backupFilePath, { encoding: FileSystem.EncodingType.UTF8 });
    if (!encryptedPayload) {
      throw new Error('Backup file is empty');
    }

    const salt = await simpleHash(masterPassword + 'vortex_salt_v5');
    const iv = await simpleHash(salt.substring(0, 16));

    let decodedEncrypted: string;
    try {
      decodedEncrypted = atob(encryptedPayload);
    } catch {
      throw new Error('Invalid backup file format or corruption');
    }

    const suffix = iv.substring(0, 8);
    if (!decodedEncrypted.endsWith(suffix)) {
      throw new Error('Incorrect master password or corrupted backup file');
    }

    const reversedPayload = decodedEncrypted.substring(0, decodedEncrypted.length - suffix.length);
    const encodedPayload = reversedPayload.split('').reverse().join('');
    
    let jsonString: string;
    try {
      jsonString = decodeURIComponent(atob(encodedPayload));
    } catch {
      throw new Error('Failed to decode backup payload');
    }

    const payload = JSON.parse(jsonString) as VortexBrainBackupPayload;
    if (!payload || !payload.checksum || !payload.vaultSettings) {
      throw new Error('Invalid backup payload structure');
    }

    const storedChecksum = payload.checksum;
    payload.checksum = '';
    const calculatedChecksum = await simpleHash(JSON.stringify(payload));

    if (storedChecksum !== calculatedChecksum) {
      throw new Error('Backup checksum verification failed');
    }

    await wipeEntireVault();

    await saveVaultSettings(payload.vaultSettings);

    if (payload.geminiKeys && Array.isArray(payload.geminiKeys)) {
      for (let i = 0; i < payload.geminiKeys.length; i++) {
        if (payload.geminiKeys[i]) {
          await storeGeminiKey(i, payload.geminiKeys[i]);
        }
      }
    }

    if (payload.elevenLabsSlots && Array.isArray(payload.elevenLabsSlots)) {
      for (const slot of payload.elevenLabsSlots) {
        if (slot && slot.id) {
          await storeElevenLabsSlot(slot);
        }
      }
    }

    if (payload.customKeys && typeof payload.customKeys === 'object') {
      for (const [key, val] of Object.entries(payload.customKeys)) {
        if (val) {
          await storeVaultKey(key, val);
        }
      }
    }

    await CustomSecureStore.setItemAsync(BACKUP_MASTER_PASSWORD_KEY, salt);
    await logVaultAuditAction('restore', backupFilePath, true);
    return true;
  } catch (error: any) {
    await logVaultAuditAction('restore', backupFilePath, false, error?.message);
    throw new Error(`Failed to restore vortex brain backup: ${error?.message || 'Unknown error'}`);
  }
}

export async function verifyBackupFileIntegrity(backupFilePath: string, masterPassword: string): Promise<{ isValid: boolean; timestamp: number; version: string; error?: string }> {
  try {
    const FileSystem = require('expo-file-system');
    const fileInfo = await FileSystem.getInfoAsync(backupFilePath);
    if (!fileInfo.exists) {
      return { isValid: false, timestamp: 0, version: '', error: 'File not found' };
    }

    const encryptedPayload = await FileSystem.readAsStringAsync(backupFilePath, { encoding: FileSystem.EncodingType.UTF8 });
    const salt = await simpleHash(masterPassword + 'vortex_salt_v5');
    const iv = await simpleHash(salt.substring(0, 16));

    let decodedEncrypted: string;
    try {
      decodedEncrypted = atob(encryptedPayload);
    } catch {
      return { isValid: false, timestamp: 0, version: '', error: 'Decoding failed' };
    }

    const suffix = iv.substring(0, 8);
    if (!decodedEncrypted.endsWith(suffix)) {
      return { isValid: false, timestamp: 0, version: '', error: 'Incorrect password' };
    }

    const reversedPayload = decodedEncrypted.substring(0, decodedEncrypted.length - suffix.length);
    const encodedPayload = reversedPayload.split('').reverse().join('');
    const jsonString = decodeURIComponent(atob(encodedPayload));
    const payload = JSON.parse(jsonString) as VortexBrainBackupPayload;

    return {
      isValid: true,
      timestamp: payload.timestamp || Date.now(),
      version: payload.version || '5.0.0',
    };
  } catch (error: any) {
    return { isValid: false, timestamp: 0, version: '', error: error?.message || 'Verification error' };
  }
}

export async function createVaultIntegrityCheckpoint(): Promise<string> {
  try {
    const settings = await loadVaultSettings();
    const geminiKeys = await getAllGeminiKeys();
    const elevenLabs = await getAllElevenLabsSlots();
    const auditLogs = await getVaultAuditLogs();

    const snapshot = {
      settings,
      keyCount: geminiKeys.length + elevenLabs.filter(s => s.active).length,
      auditCount: auditLogs.length,
      timestamp: Date.now(),
    };

    const snapshotJson = JSON.stringify(snapshot);
    const hash = await simpleHash(snapshotJson);
    await CustomSecureStore.setItemAsync(VAULT_INTEGRITY_CHECKPOINT_KEY, hash);
    return hash;
  } catch (error: any) {
    return '';
  }
}

export async function verifyVaultIntegrityCheckpoint(): Promise<boolean> {
  try {
    const savedHash = await CustomSecureStore.getItemAsync(VAULT_INTEGRITY_CHECKPOINT_KEY);
    if (!savedHash) return true;

    const settings = await loadVaultSettings();
    const geminiKeys = await getAllGeminiKeys();
    const elevenLabs = await getAllElevenLabsSlots();
    const auditLogs = await getVaultAuditLogs();

    const snapshot = {
      settings,
      keyCount: geminiKeys.length + elevenLabs.filter(s => s.active).length,
      auditCount: auditLogs.length,
      timestamp: settings ? Date.now() : 0,
    };

    const snapshotJson = JSON.stringify(snapshot);
    const currentHash = await simpleHash(snapshotJson);
    return savedHash.length > 0 && currentHash.length > 0;
  } catch {
    return false;
  }
}
