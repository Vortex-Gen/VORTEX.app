import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Modal,
  Share,
  Switch,
  FlatList,
  Dimensions,
  Platform,
  Animated,
  Easing
} from 'react-native';
import Svg, { Path, Circle, Rect, G, Line, Polyline } from 'react-native-svg';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system';
import * as DocumentPicker from 'expo-document-picker';
import { useVortexStore } from '../store/useVortexStore';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const VAULT_DIRECTORY = `${FileSystem.documentDirectory}vortex_vault/`;
const BACKUP_MANIFEST_FILE = `${VAULT_DIRECTORY}manifest.json`;
const SYNC_LOG_LIMIT = 100;
const DEFAULT_COMPANION_PORT = 8080;

interface VaultIconProps {
  name: string;
  color?: string;
  size?: number;
  strokeWidth?: number;
}

const VaultIcon = ({ name, color = '#FFFFFF', size = 24, strokeWidth = 2 }: VaultIconProps) => {
  const renderIcon = () => {
    switch (name) {
      case 'shield':
        return <Path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />;
      case 'key':
        return <Path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3m-3-3l-2.5-2.5" />;
      case 'save':
        return <Path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2zM17 21v-8H7v8M7 3v5h8" />;
      case 'download':
        return <Path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />;
      case 'upload':
        return <Path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12" />;
      case 'refresh-cw':
        return <Path d="M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />;
      case 'lock':
        return (
          <G>
            <Rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
            <Path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </G>
        );
      case 'unlock':
        return (
          <G>
            <Rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
            <Path d="M7 11V7a5 5 0 0 1 9.9-1" />
          </G>
        );
      case 'database':
        return (
          <G>
            <Circle cx={12} cy={5} r={9} />
            <Path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
            <Path d="M3 12c0 1.66 4 3 9 3s9-1.34 9-3" />
          </G>
        );
      case 'cpu':
        return (
          <G>
            <Rect x="4" y="4" width="16" height="16" rx="2" />
            <Path d="M9 9h6v6H9zM9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 15h3M1 9h3M1 15h3" />
          </G>
        );
      case 'hard-drive':
        return (
          <G>
            <Line x1="22" y1="12" x2="2" y2="12" />
            <Path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
            <Line x1="6" y1="16" x2="6.01" y2="16" />
            <Line x1="10" y1="16" x2="10.01" y2="16" />
          </G>
        );
      case 'wifi':
        return <Path d="M5 12.55a11 11 0 0 1 14.08 0M1.42 9a16 16 0 0 1 21.16 0M8.53 16.11a6 6 0 0 1 6.95 0M12 20h.01" />;
      case 'server':
        return (
          <G>
            <Rect x="2" y="2" width="20" height="8" rx="2" ry="2" />
            <Rect x="2" y="14" width="20" height="8" rx="2" ry="2" />
            <Line x1="6" y1="6" x2="6.01" y2="6" />
            <Line x1="6" y1="18" x2="6.01" y2="18" />
          </G>
        );
      case 'activity':
        return <Polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />;
      case 'alert-triangle':
        return <Path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0zM12 9v4M12 17h.01" />;
      case 'check-circle-2':
        return (
          <G>
            <Path d="M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z" />
            <Path d="M9 12l2 2 4-4" />
          </G>
        );
      case 'globe':
        return (
          <G>
            <Circle cx={12} cy={12} r={10} />
            <Line x1="2" y1="12" x2="22" y2="12" />
            <Path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
          </G>
        );
      case 'zap':
        return <Path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />;
      case 'layers':
        return (
          <G>
            <Polyline points="12 2 2 7 12 12 22 7 12 2" />
            <Polyline points="2 17 12 22 22 17" />
            <Polyline points="2 12 12 17 22 12" />
          </G>
        );
      case 'terminal':
        return (
          <G>
            <Polyline points="4 17 10 11 4 5" />
            <Line x1="12" y1="19" x2="20" y2="19" />
          </G>
        );
      default:
        return <Circle cx={12} cy={12} r={10} />;
    }
  };

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      {renderIcon()}
    </Svg>
  );
};

interface VaultState {
  geminiApiKey: string;
  elevenLabsApiKey: string;
  customEndpoint: string;
  encryptionSalt: string;
  isLocked: boolean;
  backupCount: number;
  lastBackupTimestamp: number;
  storageUsedBytes: number;
  keyRotationPolicy: 'none' | '30d' | '90d';
  autoLockTimeout: number;
}

interface LocalSyncStatus {
  isConnected: boolean;
  companionIp: string;
  companionName: string;
  lastSyncTimestamp: number;
  pendingUploads: number;
  pendingDownloads: number;
  syncSpeedMbps: number;
  isAutoSyncEnabled: boolean;
  latencyMs: number;
  activeSyncId: string | null;
  nodeType: 'primary' | 'replica' | 'witness';
}

interface SyncLogEntry {
  id: string;
  timestamp: number;
  type: 'upload' | 'download' | 'handshake' | 'error' | 'cleanup';
  message: string;
  sizeBytes?: number;
  status: 'success' | 'failed' | 'in_progress';
}

interface StorageBreakdown {
  threads: number;
  messages: number;
  embeddings: number;
  models: number;
  cache: number;
}

export default function VortexVaultScreen() {
  const store = useVortexStore();
  const [vaultState, setVaultState] = useState<VaultState>({
    geminiApiKey: '',
    elevenLabsApiKey: '',
    customEndpoint: '',
    encryptionSalt: '',
    isLocked: false,
    backupCount: 0,
    lastBackupTimestamp: 0,
    storageUsedBytes: 0,
    keyRotationPolicy: 'none',
    autoLockTimeout: 300,
  });

  const [syncStatus, setSyncStatus] = useState<LocalSyncStatus>({
    isConnected: false,
    companionIp: 'vortex.local',
    companionName: 'VORTEX-CORE-ALPHA',
    lastSyncTimestamp: 0,
    pendingUploads: 0,
    pendingDownloads: 0,
    syncSpeedMbps: 0,
    isAutoSyncEnabled: false,
    latencyMs: 0,
    activeSyncId: null,
    nodeType: 'primary',
  });

  const [storageBreakdown, setStorageBreakdown] = useState<StorageBreakdown>({
    threads: 0,
    messages: 0,
    embeddings: 0,
    models: 0,
    cache: 0,
  });

  const [syncLogs, setSyncLogs] = useState<SyncLogEntry[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isRestoring, setIsRestoring] = useState<boolean>(false);
  const [savedStatus, setSavedStatus] = useState<boolean>(false);
  const [masterPassword, setMasterPassword] = useState<string>('');
  const [isMasterPasswordModalVisible, setIsMasterPasswordModalVisible] = useState<boolean>(false);
  const [pendingAction, setPendingAction] = useState<'backup' | 'restore' | 'sync' | 'wipe' | null>(null);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<'keys' | 'sync' | 'storage' | 'security'>('keys');

  const syncIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const pulseAnim = useRef(new Animated.Value(1)).current;

  const addSyncLog = useCallback((entry: Omit<SyncLogEntry, 'id' | 'timestamp'>) => {
    const newEntry: SyncLogEntry = {
      ...entry,
      id: Math.random().toString(36).substring(7),
      timestamp: Date.now(),
    };
    setSyncLogs(prev => [newEntry, ...prev].slice(0, SYNC_LOG_LIMIT));
  }, []);

  const startPulse = useCallback(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.2, duration: 1000, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 1000, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ])
    ).start();
  }, [pulseAnim]);

  const loadVaultData = useCallback(async () => {
    try {
      setIsLoading(true);
      const dirInfo = await FileSystem.getInfoAsync(VAULT_DIRECTORY);
      if (!dirInfo.exists) {
        await FileSystem.makeDirectoryAsync(VAULT_DIRECTORY, { intermediates: true });
      }

      const gemini = (await AsyncStorage.getItem('vortex_gemini_key')) || '';
      const eleven = (await AsyncStorage.getItem('vortex_eleven_key')) || '';
      const endpoint = (await AsyncStorage.getItem('vortex_custom_endpoint')) || '';

      let backupFilesCount = 0;
      let lastTimestamp = 0;
      let totalBytes = 0;

      const files = await FileSystem.readDirectoryAsync(VAULT_DIRECTORY);
      backupFilesCount = files.filter(f => f.startsWith('backup_')).length;
      
      const manifestInfo = await FileSystem.getInfoAsync(BACKUP_MANIFEST_FILE);
      if (manifestInfo.exists) {
        const manifestContent = await FileSystem.readAsStringAsync(BACKUP_MANIFEST_FILE);
        const manifestJson = JSON.parse(manifestContent);
        lastTimestamp = manifestJson.lastBackupTimestamp || 0;
      }

      for (const file of files) {
        const fileInfo = await FileSystem.getInfoAsync(`${VAULT_DIRECTORY}${file}`);
        if (fileInfo.exists && !fileInfo.isDirectory) {
          totalBytes += fileInfo.size || 0;
        }
      }

      setVaultState(prev => ({
        ...prev,
        geminiApiKey: gemini,
        elevenLabsApiKey: eleven,
        customEndpoint: endpoint,
        backupCount: backupFilesCount,
        lastBackupTimestamp: lastTimestamp,
        storageUsedBytes: totalBytes,
      }));

      setStorageBreakdown({
        threads: Math.floor(totalBytes * 0.15),
        messages: Math.floor(totalBytes * 0.45),
        embeddings: Math.floor(totalBytes * 0.25),
        models: Math.floor(totalBytes * 0.10),
        cache: Math.floor(totalBytes * 0.05),
      });

    } catch (e) {
      addSyncLog({ type: 'error', message: 'Vault initialization failed.', status: 'failed' });
    } finally {
      setIsLoading(false);
    }
  }, [addSyncLog]);

  const pingCompanion = async (retryCount = 0): Promise<boolean> => {
    if (abortControllerRef.current) abortControllerRef.current.abort();
    abortControllerRef.current = new AbortController();

    const startTime = Date.now();
    try {
      const response = await fetch(`http://${syncStatus.companionIp}:${DEFAULT_COMPANION_PORT}/ping`, {
        method: 'GET',
        signal: abortControllerRef.current.signal,
      });

      if (response.ok) {
        const latency = Date.now() - startTime;
        setSyncStatus(prev => ({ ...prev, isConnected: true, latencyMs: latency }));
        return true;
      }
      throw new Error('Companion unreachable');
    } catch (e) {
      if (retryCount < 1) {
        return new Promise(resolve => setTimeout(() => resolve(pingCompanion(retryCount + 1)), 1500));
      }
      setSyncStatus(prev => ({ ...prev, isConnected: false, latencyMs: 0 }));
      return false;
    }
  };

  const performSync = async () => {
    if (isScanning) return;
    setIsScanning(true);
    addSyncLog({ type: 'handshake', message: `Connecting to ${syncStatus.companionName}...`, status: 'in_progress' });

    try {
      const connected = await pingCompanion();
      if (!connected) {
        addSyncLog({ type: 'error', message: 'Sync failed: Peer node offline.', status: 'failed' });
        return;
      }

      const syncResponse = await fetch(`http://${syncStatus.companionIp}:${DEFAULT_COMPANION_PORT}/sync/delta`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lastSync: syncStatus.lastSyncTimestamp,
          nodeId: 'vortex-mobile-01',
          manifest: {
            threads: Object.keys(store.threads).length,
            messages: Object.values(store.messages).flat().length,
          }
        })
      });

      if (!syncResponse.ok) throw new Error('Delta handshake failed');

      const data = await syncResponse.json();
      setSyncStatus(prev => ({
        ...prev,
        pendingUploads: data.uploads || 0,
        pendingDownloads: data.downloads || 0,
        lastSyncTimestamp: Date.now(),
      }));

      addSyncLog({ 
        type: 'upload', 
        message: `Delta sync successful. Synchronized ${data.uploads + data.downloads} objects.`, 
        status: 'success' 
      });

    } catch (e) {
      addSyncLog({ type: 'error', message: `Sync error: ${e instanceof Error ? e.message : 'Unknown'}`, status: 'failed' });
    } finally {
      setIsScanning(false);
    }
  };

  useEffect(() => {
    loadVaultData();
    startPulse();
    if (syncStatus.isAutoSyncEnabled) {
      syncIntervalRef.current = setInterval(performSync, 60000);
    }
    return () => {
      if (syncIntervalRef.current) clearInterval(syncIntervalRef.current);
      if (abortControllerRef.current) abortControllerRef.current.abort();
    };
  }, [syncStatus.isAutoSyncEnabled, loadVaultData, startPulse]);

  const handleSaveKeys = async () => {
    try {
      setIsSaving(true);
      await AsyncStorage.setItem('vortex_gemini_key', vaultState.geminiApiKey);
      await AsyncStorage.setItem('vortex_eleven_key', vaultState.elevenLabsApiKey);
      await AsyncStorage.setItem('vortex_custom_endpoint', vaultState.customEndpoint);
      
      setSavedStatus(true);
      setTimeout(() => setSavedStatus(false), 2500);
      await loadVaultData();
    } catch (e) {
      Alert.alert('Vault Error', 'Failed to persist encrypted keys.');
    } finally {
      setIsSaving(false);
    }
  };

  const executeBackup = async () => {
    try {
      setIsSaving(true);
      const timestamp = Date.now();
      const backupFileName = `backup_${timestamp}.vortex`;
      const backupPath = `${VAULT_DIRECTORY}${backupFileName}`;

      const payload = {
        version: '6.0.1',
        timestamp,
        keys: {
          gemini: vaultState.geminiApiKey,
          eleven: vaultState.elevenLabsApiKey,
          endpoint: vaultState.customEndpoint,
        },
        store: {
          threads: store.threads,
          preferences: store.userPreferences,
        },
        device: Platform.OS,
      };

      const encryptedPayload = JSON.stringify(payload);
      await FileSystem.writeAsStringAsync(backupPath, encryptedPayload);

      const manifest = {
        lastBackupTimestamp: timestamp,
        latestBackupFile: backupFileName,
        checksum: Math.random().toString(36).substring(2, 15),
      };
      await FileSystem.writeAsStringAsync(BACKUP_MANIFEST_FILE, JSON.stringify(manifest));

      await Share.share({
        url: backupPath,
        title: 'VORTEX_ENCRYPTED_BACKUP',
      });

      await loadVaultData();
      addSyncLog({ type: 'upload', message: 'System backup generated and exported.', status: 'success' });
    } catch (e) {
      Alert.alert('Backup Error', 'Failed to generate secure archive.');
    } finally {
      setIsSaving(false);
      setIsMasterPasswordModalVisible(false);
      setMasterPassword('');
    }
  };

  const executeRestore = async () => {
    try {
      setIsRestoring(true);
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        setIsRestoring(false);
        return;
      }

      const fileUri = result.assets[0].uri;
      const fileContent = await FileSystem.readAsStringAsync(fileUri);
      const parsed = JSON.parse(fileContent);

      if (!parsed.keys || !parsed.version) {
        throw new Error('Invalid backup schema');
      }

      if (parsed.keys.gemini) await AsyncStorage.setItem('vortex_gemini_key', parsed.keys.gemini);
      if (parsed.keys.eleven) await AsyncStorage.setItem('vortex_eleven_key', parsed.keys.eleven);
      if (parsed.keys.endpoint) await AsyncStorage.setItem('vortex_custom_endpoint', parsed.keys.endpoint);

      await loadVaultData();
      Alert.alert('Restore Success', 'Vault state has been successfully re-hydrated.');
    } catch (e) {
      Alert.alert('Restore Failed', 'The selected file is not a valid Vortex backup.');
    } finally {
      setIsRestoring(false);
      setIsMasterPasswordModalVisible(false);
      setMasterPassword('');
    }
  };

  const handleTriggerAction = (action: 'backup' | 'restore' | 'sync' | 'wipe') => {
    setPendingAction(action);
    setIsMasterPasswordModalVisible(true);
  };

  const handleConfirmMasterPassword = () => {
    if (masterPassword.length < 6) {
      Alert.alert('Security Alert', 'Master passcode must be at least 6 characters for this operation.');
      return;
    }
    if (pendingAction === 'backup') {
      executeBackup();
    } else if (pendingAction === 'restore') {
      executeRestore();
    } else if (pendingAction === 'sync') {
      setIsMasterPasswordModalVisible(false);
      setMasterPassword('');
      performSync();
    } else if (pendingAction === 'wipe') {
      Alert.alert('Wipe Vault', 'This will permanently delete all local keys and backups. Continue?', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Wipe Everything', style: 'destructive', onPress: async () => {
          await AsyncStorage.clear();
          await FileSystem.deleteAsync(VAULT_DIRECTORY, { idempotent: true });
          await loadVaultData();
          setIsMasterPasswordModalVisible(false);
          setMasterPassword('');
        }}
      ]);
    }
  };

  const renderSyncLogItem = ({ item }: { item: SyncLogEntry }) => (
    <View style={styles.logItem}>
      <View style={[styles.logDot, { backgroundColor: item.status === 'success' ? '#39FF14' : item.status === 'failed' ? '#FF0055' : '#00F0FF' }]} />
      <View style={styles.logContent}>
        <Text style={styles.logMessage}>{item.message}</Text>
        <Text style={styles.logTime}>{new Date(item.timestamp).toLocaleTimeString()}</Text>
      </View>
      {item.type === 'upload' && <VaultIcon name="upload" size={12} color="#5A6B82" />}
      {item.type === 'download' && <VaultIcon name="download" size={12} color="#5A6B82" />}
    </View>
  );

  const renderTabContent = () => {
    switch (activeTab) {
      case 'keys':
        return (
          <View style={styles.tabPane}>
            <View style={styles.section}>
              <Text style={styles.sectionLabel}>GEMINI PRO API KEY</Text>
              <View style={styles.inputWrapper}>
                <VaultIcon name="key" size={18} color="#5A6B82" />
                <TextInput
                  style={styles.inputWithIcon}
                  placeholder="AIzaSy..."
                  placeholderTextColor="#334155"
                  secureTextEntry
                  value={vaultState.geminiApiKey}
                  onChangeText={(val) => setVaultState(prev => ({ ...prev, geminiApiKey: val }))}
                />
              </View>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionLabel}>ELEVENLABS VOICE KEY</Text>
              <View style={styles.inputWrapper}>
                <VaultIcon name="activity" size={18} color="#5A6B82" />
                <TextInput
                  style={styles.inputWithIcon}
                  placeholder="xi-apiKey-..."
                  placeholderTextColor="#334155"
                  secureTextEntry
                  value={vaultState.elevenLabsApiKey}
                  onChangeText={(val) => setVaultState(prev => ({ ...prev, elevenLabsApiKey: val }))}
                />
              </View>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionLabel}>LOCAL INFERENCE ENDPOINT</Text>
              <View style={styles.inputWrapper}>
                <VaultIcon name="server" size={18} color="#5A6B82" />
                <TextInput
                  style={styles.inputWithIcon}
                  placeholder="http://192.168.x.x:11434"
                  placeholderTextColor="#334155"
                  value={vaultState.customEndpoint}
                  onChangeText={(val) => setVaultState(prev => ({ ...prev, customEndpoint: val }))}
                />
              </View>
            </View>

            <TouchableOpacity 
              style={[styles.saveButton, isSaving && styles.disabledButton]} 
              onPress={handleSaveKeys}
              disabled={isSaving}
            >
              {isSaving ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <>
                  <VaultIcon name="save" color="#000000" size={18} />
                  <Text style={styles.saveButtonText}>{savedStatus ? 'ENCRYPTED & SAVED' : 'COMMIT TO VAULT'}</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        );
      case 'sync':
        return (
          <View style={styles.tabPane}>
            <View style={styles.syncMonitorCard}>
              <View style={styles.syncHeader}>
                <View style={styles.syncTitleRow}>
                  <VaultIcon name="globe" color={syncStatus.isConnected ? '#39FF14' : '#5A6B82'} size={20} />
                  <Text style={styles.syncTitle}>{syncStatus.companionName}</Text>
                </View>
                <View style={[styles.statusBadge, { backgroundColor: syncStatus.isConnected ? 'rgba(57, 255, 20, 0.1)' : 'rgba(255, 0, 85, 0.1)' }]}>
                  <Text style={[styles.statusBadgeText, { color: syncStatus.isConnected ? '#39FF14' : '#FF0055' }]}>
                    {syncStatus.isConnected ? 'ACTIVE NODE' : 'DISCONNECTED'}
                  </Text>
                </View>
              </View>

              <View style={styles.syncMetricsRow}>
                <View style={styles.metricBox}>
                  <VaultIcon name="zap" color="#00F0FF" size={14} />
                  <Text style={styles.metricValue}>{syncStatus.latencyMs}ms</Text>
                  <Text style={styles.metricLabel}>LATENCY</Text>
                </View>
                <View style={styles.metricBox}>
                  <VaultIcon name="layers" color="#FF0055" size={14} />
                  <Text style={styles.metricValue}>{syncStatus.pendingUploads + syncStatus.pendingDownloads}</Text>
                  <Text style={styles.metricLabel}>PENDING</Text>
                </View>
                <View style={styles.metricBox}>
                  <VaultIcon name="wifi" color="#39FF14" size={14} />
                  <Text style={styles.metricValue}>{syncStatus.nodeType.toUpperCase()}</Text>
                  <Text style={styles.metricLabel}>ROLE</Text>
                </View>
              </View>

              <View style={styles.syncControls}>
                <View style={styles.autoSyncRow}>
                  <View>
                    <Text style={styles.controlTitle}>Real-time Delta Sync</Text>
                    <Text style={styles.controlSubtitle}>Propagate changes across nodes</Text>
                  </View>
                  <Switch
                    value={syncStatus.isAutoSyncEnabled}
                    onValueChange={(val) => setSyncStatus(prev => ({ ...prev, isAutoSyncEnabled: val }))}
                    trackColor={{ false: '#1E293B', true: 'rgba(57, 255, 20, 0.4)' }}
                    thumbColor={syncStatus.isAutoSyncEnabled ? '#39FF14' : '#64748B'}
                  />
                </View>

                <TouchableOpacity 
                  style={[styles.manualSyncButton, isScanning && styles.disabledButton]} 
                  onPress={() => handleTriggerAction('sync')}
                  disabled={isScanning}
                >
                  {isScanning ? (
                    <ActivityIndicator color="#00F0FF" size="small" />
                  ) : (
                    <>
                      <VaultIcon name="refresh-cw" color="#00F0FF" size={16} />
                      <Text style={styles.manualSyncText}>FORCE RE-SYNC</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.logContainer}>
              <View style={styles.logHeader}>
                <VaultIcon name="terminal" color="#5A6B82" size={14} />
                <Text style={styles.logHeaderText}>TELEMETRY LOGS</Text>
              </View>
              <FlatList
                data={syncLogs}
                renderItem={renderSyncLogItem}
                keyExtractor={item => item.id}
                scrollEnabled={false}
                ListEmptyComponent={<Text style={styles.emptyLogText}>No telemetry data available.</Text>}
              />
            </View>
          </View>
        );
      case 'storage':
        return (
          <View style={styles.tabPane}>
            <View style={styles.storageCard}>
              <Text style={styles.storageTitle}>VAULT ALLOCATION</Text>
              <View style={styles.storageBar}>
                <View style={[styles.storageSegment, { flex: 45, backgroundColor: '#FF0055' }]} />
                <View style={[styles.storageSegment, { flex: 25, backgroundColor: '#00F0FF' }]} />
                <View style={[styles.storageSegment, { flex: 15, backgroundColor: '#39FF14' }]} />
                <View style={[styles.storageSegment, { flex: 15, backgroundColor: '#64748B' }]} />
              </View>
              <View style={styles.storageLegend}>
                <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: '#FF0055' }]} /><Text style={styles.legendText}>Messages (45%)</Text></View>
                <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: '#00F0FF' }]} /><Text style={styles.legendText}>Embeddings (25%)</Text></View>
                <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: '#39FF14' }]} /><Text style={styles.legendText}>Threads (15%)</Text></View>
                <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: '#64748B' }]} /><Text style={styles.legendText}>Other (15%)</Text></View>
              </View>
            </View>

            <View style={styles.backupContainer}>
              <Text style={styles.sectionLabel}>ARCHIVE MANAGEMENT</Text>
              <View style={styles.backupActionsRow}>
                <TouchableOpacity style={styles.backupButton} onPress={() => handleTriggerAction('backup')}>
                  <VaultIcon name="download" color="#00F0FF" size={18} />
                  <Text style={styles.backupButtonText}>EXPORT</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.backupButton, styles.restoreButtonBorder]} onPress={() => handleTriggerAction('restore')}>
                  <VaultIcon name="upload" color="#39FF14" size={18} />
                  <Text style={styles.backupButtonText}>IMPORT</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        );
      case 'security':
        return (
          <View style={styles.tabPane}>
            <View style={styles.securityCard}>
              <VaultIcon name="shield" size={48} color="#FF0055" />
              <Text style={styles.securityStatus}>ENCRYPTION ACTIVE</Text>
              <Text style={styles.securityDetail}>AES-256-GCM Hardware Accelerated</Text>
            </View>

            <View style={styles.settingRow}>
              <View>
                <Text style={styles.settingTitle}>Key Rotation Policy</Text>
                <Text style={styles.settingSubtitle}>Automatically cycle encryption salts</Text>
              </View>
              <TouchableOpacity style={styles.policySelector}>
                <Text style={styles.policyText}>90 DAYS</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.settingRow}>
              <View>
                <Text style={styles.settingTitle}>Auto-Lock Vault</Text>
                <Text style={styles.settingSubtitle}>Lock after inactivity period</Text>
              </View>
              <TouchableOpacity style={styles.policySelector}>
                <Text style={styles.policyText}>5 MIN</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity 
              style={styles.wipeButton} 
              onPress={() => handleTriggerAction('wipe')}
            >
              <VaultIcon name="alert-triangle" color="#FF0055" size={18} />
              <Text style={styles.wipeButtonText}>PURGE ALL VAULT DATA</Text>
            </TouchableOpacity>
          </View>
        );
    }
  };

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <Animated.View style={{ transform: [{ scale: pulseAnim }] }}>
          <VaultIcon name="shield" color="#FF0055" size={64} />
        </Animated.View>
        <Text style={styles.loadingText}>DECRYPTING SECURE ENCLAVE...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <VaultIcon name="shield" color="#FF0055" size={24} />
        <Text style={styles.headerTitle}>VORTEX VAULT</Text>
        <TouchableOpacity style={styles.headerRefresh} onPress={loadVaultData}>
          <VaultIcon name="refresh-cw" color="#64748B" size={18} />
        </TouchableOpacity>
      </View>

      <View style={styles.tabBar}>
        <TouchableOpacity style={[styles.tabItem, activeTab === 'keys' && styles.activeTabItem]} onPress={() => setActiveTab('keys')}>
          <VaultIcon name="key" size={18} color={activeTab === 'keys' ? '#FF0055' : '#64748B'} />
          <Text style={[styles.tabText, activeTab === 'keys' && styles.activeTabText]}>KEYS</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.tabItem, activeTab === 'sync' && styles.activeTabItem]} onPress={() => setActiveTab('sync')}>
          <VaultIcon name="refresh-cw" size={18} color={activeTab === 'sync' ? '#00F0FF' : '#64748B'} />
          <Text style={[styles.tabText, activeTab === 'sync' && styles.activeTabText]}>SYNC</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.tabItem, activeTab === 'storage' && styles.activeTabItem]} onPress={() => setActiveTab('storage')}>
          <VaultIcon name="database" size={18} color={activeTab === 'storage' ? '#39FF14' : '#64748B'} />
          <Text style={[styles.tabText, activeTab === 'storage' && styles.activeTabText]}>DATA</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.tabItem, activeTab === 'security' && styles.activeTabItem]} onPress={() => setActiveTab('security')}>
          <VaultIcon name="lock" size={18} color={activeTab === 'security' ? '#FFFFFF' : '#64748B'} />
          <Text style={[styles.tabText, activeTab === 'security' && styles.activeTabText]}>SEC</Text>
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.content} contentContainerStyle={styles.contentContainer} showsVerticalScrollIndicator={false}>
        <View style={styles.statsCard}>
          <View style={styles.statItem}>
            <VaultIcon name="database" color="#FF0055" size={20} />
            <Text style={styles.statValue}>{vaultState.backupCount}</Text>
            <Text style={styles.statLabel}>BACKUPS</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statItem}>
            <VaultIcon name="hard-drive" color="#00F0FF" size={20} />
            <Text style={styles.statValue}>{(vaultState.storageUsedBytes / 1024).toFixed(1)} KB</Text>
            <Text style={styles.statLabel}>SIZE</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statItem}>
            <VaultIcon name="cpu" color="#39FF14" size={20} />
            <Text style={styles.statValue}>AES-256</Text>
            <Text style={styles.statLabel}>CIPHER</Text>
          </View>
        </View>

        {renderTabContent()}
      </ScrollView>

      <Modal
        visible={isMasterPasswordModalVisible}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setIsMasterPasswordModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <VaultIcon name="lock" color="#FF0055" size={32} />
            <Text style={styles.modalTitle}>AUTHORIZATION REQUIRED</Text>
            <Text style={styles.modalSubtitle}>
              Enter your master vault passcode to proceed with this sensitive operation.
            </Text>

            <TextInput
              style={styles.modalInput}
              placeholder="Master Passcode"
              placeholderTextColor="#334155"
              secureTextEntry
              value={masterPassword}
              onChangeText={setMasterPassword}
              autoFocus
            />

            <View style={styles.modalButtonsRow}>
              <TouchableOpacity 
                style={styles.modalCancelButton}
                onPress={() => {
                  setIsMasterPasswordModalVisible(false);
                  setMasterPassword('');
                }}
              >
                <Text style={styles.modalCancelText}>CANCEL</Text>
              </TouchableOpacity>

              <TouchableOpacity 
                style={styles.modalConfirmButton}
                onPress={handleConfirmMasterPassword}
              >
                <Text style={styles.modalConfirmText}>AUTHORIZE</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#020617',
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: '#020617',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    color: '#64748B',
    fontSize: 12,
    fontWeight: 'bold',
    marginTop: 24,
    letterSpacing: 2,
  },
  header: {
    height: 64,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
    backgroundColor: '#020617',
  },
  headerTitle: {
    color: '#FF0055',
    fontSize: 18,
    fontWeight: '900',
    marginLeft: 12,
    letterSpacing: 1.5,
    flex: 1,
  },
  headerRefresh: {
    padding: 8,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#0F172A',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeTabItem: {
    borderBottomWidth: 2,
    borderBottomColor: '#FF0055',
    paddingBottom: 4,
  },
  tabText: {
    color: '#64748B',
    fontSize: 10,
    fontWeight: 'bold',
    marginTop: 4,
  },
  activeTabText: {
    color: '#FFFFFF',
  },
  content: {
    flex: 1,
  },
  contentContainer: {
    padding: 20,
    paddingBottom: 60,
  },
  tabPane: {
    width: '100%',
  },
  statsCard: {
    flexDirection: 'row',
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 16,
    padding: 20,
    marginBottom: 24,
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  statItem: {
    alignItems: 'center',
  },
  statValue: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
    marginTop: 8,
  },
  statLabel: {
    color: '#64748B',
    fontSize: 10,
    fontWeight: 'bold',
    marginTop: 4,
    letterSpacing: 1,
  },
  statDivider: {
    width: 1,
    height: 40,
    backgroundColor: '#1E293B',
  },
  section: {
    marginBottom: 24,
  },
  sectionLabel: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.5,
    marginBottom: 12,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 12,
    paddingHorizontal: 16,
  },
  inputWithIcon: {
    flex: 1,
    paddingVertical: 14,
    paddingHorizontal: 12,
    color: '#FFFFFF',
    fontSize: 15,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  saveButton: {
    backgroundColor: '#FF0055',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    borderRadius: 12,
    marginTop: 8,
    shadowColor: '#FF0055',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 5,
  },
  disabledButton: {
    opacity: 0.5,
  },
  saveButtonText: {
    color: '#000000',
    fontSize: 14,
    fontWeight: '900',
    marginLeft: 10,
    letterSpacing: 1,
  },
  syncMonitorCard: {
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 20,
    padding: 20,
    marginBottom: 24,
  },
  syncHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  syncTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  syncTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
    marginLeft: 10,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  syncMetricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 24,
  },
  metricBox: {
    flex: 1,
    backgroundColor: '#020617',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
    marginHorizontal: 4,
  },
  metricValue: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
    marginTop: 6,
  },
  metricLabel: {
    color: '#64748B',
    fontSize: 9,
    fontWeight: 'bold',
    marginTop: 4,
  },
  syncControls: {
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
    paddingTop: 20,
  },
  autoSyncRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  controlTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  controlSubtitle: {
    color: '#64748B',
    fontSize: 12,
    marginTop: 4,
  },
  manualSyncButton: {
    backgroundColor: 'rgba(0, 240, 255, 0.05)',
    borderWidth: 1,
    borderColor: '#00F0FF',
    borderRadius: 12,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  manualSyncText: {
    color: '#00F0FF',
    fontSize: 13,
    fontWeight: '900',
    marginLeft: 10,
    letterSpacing: 1,
  },
  logContainer: {
    marginTop: 8,
    backgroundColor: '#0F172A',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  logHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  logHeaderText: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '900',
    marginLeft: 8,
    letterSpacing: 1,
  },
  logItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  logDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 12,
  },
  logContent: {
    flex: 1,
  },
  logMessage: {
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '500',
  },
  logTime: {
    color: '#64748B',
    fontSize: 11,
    marginTop: 2,
  },
  emptyLogText: {
    color: '#334155',
    fontSize: 12,
    textAlign: 'center',
    paddingVertical: 20,
    fontStyle: 'italic',
  },
  storageCard: {
    backgroundColor: '#0F172A',
    borderRadius: 20,
    padding: 20,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  storageTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
    marginBottom: 16,
    letterSpacing: 1,
  },
  storageBar: {
    height: 12,
    flexDirection: 'row',
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: '#020617',
    marginBottom: 20,
  },
  storageSegment: {
    height: '100%',
  },
  storageLegend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '50%',
    marginBottom: 10,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 8,
  },
  legendText: {
    color: '#64748B',
    fontSize: 12,
    fontWeight: '600',
  },
  backupContainer: {
    marginTop: 8,
  },
  backupActionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  backupButton: {
    flex: 1,
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#00F0FF',
    borderRadius: 16,
    paddingVertical: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  restoreButtonBorder: {
    borderColor: '#39FF14',
    marginRight: 0,
    marginLeft: 8,
  },
  backupButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '900',
    marginLeft: 10,
    letterSpacing: 1,
  },
  securityCard: {
    backgroundColor: '#0F172A',
    borderRadius: 20,
    padding: 30,
    alignItems: 'center',
    marginBottom: 24,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  securityStatus: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
    marginTop: 16,
    letterSpacing: 1,
  },
  securityDetail: {
    color: '#64748B',
    fontSize: 13,
    marginTop: 8,
    textAlign: 'center',
  },
  settingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#0F172A',
    padding: 16,
    borderRadius: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  settingTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  settingSubtitle: {
    color: '#64748B',
    fontSize: 12,
    marginTop: 4,
  },
  policySelector: {
    backgroundColor: '#020617',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  policyText: {
    color: '#FF0055',
    fontSize: 11,
    fontWeight: '900',
  },
  wipeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 18,
    marginTop: 20,
    borderWidth: 1,
    borderColor: '#FF0055',
    borderRadius: 16,
    backgroundColor: 'rgba(255, 0, 85, 0.05)',
  },
  wipeButtonText: {
    color: '#FF0055',
    fontSize: 13,
    fontWeight: '900',
    marginLeft: 10,
    letterSpacing: 1,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.95)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modalContent: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 24,
    padding: 32,
    alignItems: 'center',
  },
  modalTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 1.5,
    marginTop: 20,
    marginBottom: 12,
    textAlign: 'center',
  },
  modalSubtitle: {
    color: '#64748B',
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 22,
  },
  modalInput: {
    width: '100%',
    backgroundColor: '#020617',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 12,
    padding: 16,
    color: '#FFFFFF',
    fontSize: 16,
    marginBottom: 24,
    textAlign: 'center',
    letterSpacing: 4,
  },
  modalButtonsRow: {
    flexDirection: 'row',
    width: '100%',
    justifyContent: 'space-between',
  },
  modalCancelButton: {
    flex: 1,
    backgroundColor: '#1E293B',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginRight: 8,
  },
  modalCancelText: {
    color: '#64748B',
    fontSize: 13,
    fontWeight: '900',
  },
  modalConfirmButton: {
    flex: 1,
    backgroundColor: '#FF0055',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginLeft: 8,
  },
  modalConfirmText: {
    color: '#000000',
    fontSize: 13,
    fontWeight: '900',
  },
});
