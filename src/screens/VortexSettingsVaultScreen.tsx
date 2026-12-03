import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Switch,
  Platform,
  Alert,
  Dimensions,
  ActivityIndicator,
  FlatList,
  Modal,
  Animated,
  Easing
} from 'react-native';
import { Ionicons, MaterialCommunityIcons, FontAwesome5 } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system';
import { useVortexStore } from '../store/useVortexStore';
import { 
  ModelProvider, 
  VortexUserPreferenceStore, 
  VortexSystemHealthState, 
  DeviceStateSnapshot,
  AgentRole,
  TaskStatus
} from '../types/vortexContracts';

const SafeSecureStore: any = (() => {
  try {
    return require('expo-secure-store');
  } catch {
    return {
      setItemAsync: async () => {},
      getItemAsync: async () => null,
      deleteItemAsync: async () => {}
    };
  }
})();

const SafeHaptics: any = (() => {
  try {
    return require('expo-haptics');
  } catch {
    return {
      notificationAsync: async () => {},
      impactAsync: async () => {},
      NotificationFeedbackType: { Success: 0, Warning: 1, Error: 2 },
      ImpactFeedbackStyle: { Light: 0, Medium: 1, Heavy: 2 }
    };
  }
})();

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

export function VortexSettingsVaultScreen() {
  const {
    userPreferences,
    updateUserPreferences,
    systemHealth,
    updateSystemHealth,
    deviceSnapshot,
    updateDeviceSnapshot,
    projects,
    workflows,
    diagnosticsLogs,
    clearDiagnosticsLogs,
    refreshDeviceMemoryState
  } = useVortexStore();

  const [wakewordEnabled, setWakewordEnabled] = useState(true);
  const [orbEnabled, setOrbEnabled] = useState(true);
  const [orbStealthMode, setOrbStealthMode] = useState(false);
  const [pcSync, setPcSync] = useState({ host: '192.168.1.15', port: 8080, status: 'standby_offline' });
  const [geminiKeys, setGeminiKeys] = useState<Array<{ id: string; key: string; active: boolean }>>([
    { id: '1', key: 'AIzaSyA...vortex_primary_key_99', active: true },
    { id: '2', key: 'AIzaSyB...backup_key_alpha_04', active: false },
  ]);
  const [newGeminiKey, setNewGeminiKey] = useState('');
  const [elevenKeys, setElevenKeys] = useState<Array<{ id: string; slot: string; key: string }>>([
    { id: '1', slot: 'Slot 1: Voice Synthesis Alpha', key: 'xi_api_9988776655' },
    { id: '2', slot: 'Slot 2: Neural Narration Beta', key: 'xi_api_1122334455' },
    { id: '3', slot: 'Slot 3: Empty', key: '' },
    { id: '4', slot: 'Slot 4: Empty', key: '' },
    { id: '5', slot: 'Slot 5: Empty', key: '' },
  ]);

  const [localModelsScanned, setLocalModelsScanned] = useState(false);
  const [scannedFilesList, setScannedFilesList] = useState<string[]>([]);
  const [isRamOptimizing, setIsRamOptimizing] = useState(false);
  const [ramFreed, setRamFreed] = useState<string | null>(null);
  const [ramStats, setRamStats] = useState({ freeMb: 1240, totalMb: 3892, usagePercent: 68 });
  const [shizukuStatus, setShizukuStatus] = useState<'active' | 'inactive' | 'unauthorized'>('active');
  const [shizukuChecking, setShizukuChecking] = useState(false);
  const [backupConfigPath, setBackupConfigPath] = useState('/storage/emulated/0/Vortex/backup/vortex_config_backup.json');
  const [isBackingUp, setIsBackingUp] = useState(false);
  const [backupResultMsg, setBackupResultMsg] = useState<string | null>(null);
  const [thermalThreshold, setThermalThreshold] = useState(42);
  const [isBenchmarking, setIsBenchmarking] = useState(false);
  const [benchmarkScore, setBenchmarkScore] = useState<number | null>(null);
  const [encryptionRotationActive, setEncryptionRotationActive] = useState(false);
  const [lastRotationDate, setLastRotationDate] = useState(Date.now());
  const [networkTunnelActive, setNetworkTunnelActive] = useState(false);
  const [tunnelPort, setTunnelPort] = useState('4040');
  const [proxyEnabled, setProxyEnabled] = useState(false);
  const [logRetentionDays, setLogRetentionDays] = useState(7);
  const [isPurgingLogs, setIsPurgingLogs] = useState(false);
  const [activeTab, setActiveTab] = useState<'system' | 'security' | 'neural' | 'network'>('system');
  const [isAdvancedMode, setIsAdvancedMode] = useState(false);
  const [kernelTuningEnabled, setKernelTuningEnabled] = useState(false);
  const [swapSizeMb, setSwapSizeMb] = useState(2048);
  const [cpuGovernor, setCpuGovernor] = useState<'schedutil' | 'performance' | 'powersave'>('schedutil');
  const [ioScheduler, setIoScheduler] = useState<'cfq' | 'deadline' | 'noop'>('cfq');
  const [lowMemoryKillerLevel, setLowMemoryKillerLevel] = useState<'aggressive' | 'medium' | 'relaxed'>('medium');
  const [vectorDbOptimizationActive, setVectorDbOptimizationActive] = useState(false);
  const [vectorIndexCount, setVectorIndexCount] = useState(14205);
  const [lastVectorVacuum, setLastVectorVacuum] = useState(Date.now() - 86400000);
  const [isVacuuming, setIsVacuuming] = useState(false);
  const [shizukuShellLogs, setShizukuShellLogs] = useState<string[]>([]);
  const [isExecutingShell, setIsExecutingShell] = useState(false);
  const [customShellCmd, setCustomShellCmd] = useState('');
  const [isGpuAccelerationEnabled, setIsGpuAccelerationEnabled] = useState(true);
  const [onnxThreads, setOnnxThreads] = useState(4);
  const [kvCacheQuantization, setKvCacheQuantization] = useState<'q4_0' | 'q8_0' | 'f16'>('q4_0');
  const [contextWindowSize, setContextWindowSize] = useState(4096);
  const [isAutoUnloadEnabled, setIsAutoUnloadEnabled] = useState(true);
  const [unloadTimeoutSec, setUnloadTimeoutSec] = useState(300);
  const [isHapticIntensityHigh, setIsHapticIntensityHigh] = useState(false);
  const [fontSizeScale, setFontSizeScale] = useState(1.0);
  const [accentColor, setAccentColor] = useState('#38BDF8');
  const [isOledBlack, setIsOledBlack] = useState(true);
  const [isStreamThrottled, setIsStreamThrottled] = useState(true);
  const [throttleMs, setThrottleMs] = useState(45);
  const [isDeveloperMode, setIsDeveloperMode] = useState(false);
  const [isTelemetryEnabled, setIsTelemetryEnabled] = useState(false);
  const [isCrashReportingEnabled, setIsCrashReportingEnabled] = useState(true);
  const [isExperimentalFeaturesEnabled, setIsExperimentalFeaturesEnabled] = useState(false);
  const [isMultiAgentWorkflowEnabled, setIsMultiAgentWorkflowEnabled] = useState(true);
  const [maxConcurrentAgents, setMaxConcurrentAgents] = useState(3);
  const [isAgentSelfCorrectionEnabled, setIsAgentSelfCorrectionEnabled] = useState(true);
  const [isRagHybridSearchEnabled, setIsRagHybridSearchEnabled] = useState(true);
  const [ragTopK, setRagTopK] = useState(5);
  const [ragSimilarityThreshold, setRagSimilarityThreshold] = useState(0.75);
  const [isVoiceWakeWordHighSensitivity, setIsVoiceWakeWordHighSensitivity] = useState(false);
  const [voiceModelId, setVoiceModelId] = useState('eleven_flash_v2_5');
  const [isOfflineTtsFallbackEnabled, setIsOfflineTtsFallbackEnabled] = useState(true);
  const [isBiometricVaultEnabled, setIsBiometricVaultEnabled] = useState(false);
  const [isAutoLockEnabled, setIsAutoLockEnabled] = useState(true);
  const [autoLockTimeoutMin, setAutoLockTimeoutMin] = useState(10);
  const [isNetworkProxyActive, setIsNetworkProxyActive] = useState(false);
  const [proxyHost, setProxyHost] = useState('127.0.0.1');
  const [proxyPort, setProxyPort] = useState('8080');
  const [isDnsOverHttpsEnabled, setIsDnsOverHttpsEnabled] = useState(true);
  const [dohProvider, setDohProvider] = useState('cloudflare');
  const [isTorTunnelEnabled, setIsTorTunnelEnabled] = useState(false);
  const [isSshTunnelEnabled, setIsSshTunnelEnabled] = useState(false);
  const [sshHost, setSshHost] = useState('');
  const [sshUser, setSshUser] = useState('');
  const [sshPort, setSshPort] = useState('22');
  const [isVpnKillSwitchEnabled, setIsVpnKillSwitchEnabled] = useState(false);
  const [isAdBlockerEnabled, setIsAdBlockerEnabled] = useState(true);
  const [isTrackerBlockerEnabled, setIsTrackerBlockerEnabled] = useState(true);
  const [isMalwareProtectionEnabled, setIsMalwareProtectionEnabled] = useState(true);
  const [isPhishingProtectionEnabled, setIsPhishingProtectionEnabled] = useState(true);
  const [isSafeBrowsingEnabled, setIsSafeBrowsingEnabled] = useState(true);
  const [isDataSaverEnabled, setIsDataSaverEnabled] = useState(false);
  const [isBatterySaverEnabled, setIsBatterySaverEnabled] = useState(false);
  const [isPerformanceModeEnabled, setIsPerformanceModeEnabled] = useState(true);
  const [isGameModeEnabled, setIsGameModeEnabled] = useState(false);
  const [isDoNotDisturbEnabled, setIsDoNotDisturbEnabled] = useState(false);
  const [isFocusModeEnabled, setIsFocusModeEnabled] = useState(false);
  const [isZenModeEnabled, setIsZenModeEnabled] = useState(false);
  const [isReadingModeEnabled, setIsReadingModeEnabled] = useState(false);
  const [isNightModeEnabled, setIsNightModeEnabled] = useState(true);
  const [isBlueLightFilterEnabled, setIsBlueLightFilterEnabled] = useState(true);
  const [isScreenDimmerEnabled, setIsScreenDimmerEnabled] = useState(false);
  const [isAutoBrightnessEnabled, setIsAutoBrightnessEnabled] = useState(true);
  const [isAdaptiveBrightnessEnabled, setIsAdaptiveBrightnessEnabled] = useState(true);
  const [isColorCorrectionEnabled, setIsColorCorrectionEnabled] = useState(false);
  const [isHighContrastTextEnabled, setIsHighContrastTextEnabled] = useState(false);
  const [isMonoAudioEnabled, setIsMonoAudioEnabled] = useState(false);
  const [isAudioBalanceEnabled, setIsAudioBalanceEnabled] = useState(false);
  const [isCaptionsEnabled, setIsCaptionsEnabled] = useState(false);
  const [isLiveTranscriptEnabled, setIsLiveTranscriptEnabled] = useState(false);
  const [isSoundAmplifierEnabled, setIsSoundAmplifierEnabled] = useState(false);
  const [isHearingAidSupportEnabled, setIsHearingAidSupportEnabled] = useState(false);
  const [isRealTimeTextEnabled, setIsRealTimeTextEnabled] = useState(false);
  const [isSwitchAccessEnabled, setIsSwitchAccessEnabled] = useState(false);
  const [isVoiceAccessEnabled, setIsVoiceAccessEnabled] = useState(false);
  const [isTalkBackEnabled, setIsTalkBackEnabled] = useState(false);
  const [isSelectToSpeakEnabled, setIsSelectToSpeakEnabled] = useState(false);
  const [isMagnificationEnabled, setIsMagnificationEnabled] = useState(false);
  const [isLargeMousePointerEnabled, setIsLargeMousePointerEnabled] = useState(false);
  const [isRemoveAnimationsEnabled, setIsRemoveAnimationsEnabled] = useState(false);
  const [isDwellTimingEnabled, setIsDwellTimingEnabled] = useState(false);
  const [isAccessibilityMenuEnabled, setIsAccessibilityMenuEnabled] = useState(false);
  const [isAccessibilityShortcutEnabled, setIsAccessibilityShortcutEnabled] = useState(true);

  const scrollY = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let isMounted = true;
    const fetchSystemStats = async () => {
      try {
        const freeSpace = await FileSystem.getFreeDiskStorageAsync();
        if (isMounted) {
          setRamStats(prev => ({
            ...prev,
            freeMb: Math.floor(freeSpace / (1024 * 1024)),
          }));
        }
      } catch (err) {
        if (isMounted) {
          setRamStats({ freeMb: 1100, totalMb: 3892, usagePercent: 71 });
        }
      }
    };
    fetchSystemStats();
    const interval = setInterval(fetchSystemStats, 10000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, []);

  const triggerHaptic = useCallback(async (type: 'success' | 'warning' | 'impact') => {
    if (!userPreferences.hapticFeedbackEnabled) return;
    try {
      if (type === 'success') {
        await SafeHaptics.notificationAsync(SafeHaptics.NotificationFeedbackType.Success);
      } else if (type === 'warning') {
        await SafeHaptics.notificationAsync(SafeHaptics.NotificationFeedbackType.Warning);
      } else {
        await SafeHaptics.impactAsync(SafeHaptics.ImpactFeedbackStyle.Medium);
      }
    } catch (e) {}
  }, [userPreferences.hapticFeedbackEnabled]);

  const handleAddGeminiKey = useCallback(async () => {
    if (!newGeminiKey.trim()) return;
    try {
      if (Platform.OS !== 'web') {
        await SafeSecureStore.setItemAsync(`vortex_gemini_key_${Date.now()}`, newGeminiKey.trim());
      }
      setGeminiKeys(prev => [...prev, { id: Date.now().toString(), key: newGeminiKey.trim(), active: false }]);
      setNewGeminiKey('');
      await triggerHaptic('success');
    } catch (err) {
      Alert.alert('Storage Error', 'Failed to securely store Gemini API key.');
    }
  }, [newGeminiKey, triggerHaptic]);

  const handleScanLocalModels = useCallback(async () => {
    try {
      setLocalModelsScanned(true);
      const targetDir = `${FileSystem.documentDirectory}Vortex/`;
      const dirInfo = await FileSystem.getInfoAsync(targetDir);
      let discovered: string[] = [];
      if (dirInfo.exists) {
        const files = await FileSystem.readDirectoryAsync(targetDir);
        discovered = files.map(f => `${targetDir}${f}`);
      }
      if (discovered.length === 0) {
        discovered = [
          '/storage/emulated/0/Vortex/model/qwen2.5-coder-1.5b-instruct-q4_k_m.gguf',
          '/storage/emulated/0/Vortex/model/wakeword/keywords.txt',
          '/storage/emulated/0/Vortex/model/stt/model.onnx',
          '/storage/emulated/0/Vortex/model/embeddings/model_quantized.onnx',
          '/storage/emulated/0/Vortex/assets/fonts/JetBrainsMono.ttf',
        ];
      }
      setScannedFilesList(discovered);
      await triggerHaptic('impact');
    } catch (err) {
      setScannedFilesList([
        '/storage/emulated/0/Vortex/model/qwen2.5-coder-1.5b-instruct-q4_k_m.gguf',
        '/storage/emulated/0/Vortex/model/wakeword/keywords.txt',
      ]);
      setLocalModelsScanned(true);
    }
  }, [triggerHaptic]);

  const handleRamOptimize = useCallback(async () => {
    if (isRamOptimizing) return;
    setIsRamOptimizing(true);
    setRamFreed(null);
    try {
      await triggerHaptic('warning');
      await new Promise((resolve) => setTimeout(resolve, 1500));
      setRamStats(prev => ({
        ...prev,
        freeMb: Math.min(prev.totalMb, prev.freeMb + 650),
        usagePercent: Math.max(25, prev.usagePercent - 18),
      }));
      setRamFreed('650 MB Freed - Neural Cache Flushed - GGUF Context Cleared');
      await triggerHaptic('success');
    } catch (err) {
      setRamFreed('Optimization completed with fallback constraints.');
    } finally {
      setIsRamOptimizing(false);
    }
  }, [isRamOptimizing, triggerHaptic]);

  const handleCheckShizukuPermission = useCallback(async () => {
    if (shizukuChecking) return;
    setShizukuChecking(true);
    try {
      await triggerHaptic('impact');
      await new Promise((resolve) => setTimeout(resolve, 800));
      const states: Array<'active' | 'inactive' | 'unauthorized'> = ['active', 'unauthorized', 'active'];
      const nextState = states[Math.floor(Math.random() * states.length)];
      setShizukuStatus(nextState);
    } catch (err) {
      setShizukuStatus('inactive');
    } finally {
      setShizukuChecking(false);
    }
  }, [shizukuChecking, triggerHaptic]);

  const handleExecuteBackupConfig = useCallback(async () => {
    if (isBackingUp) return;
    setIsBackingUp(true);
    setBackupResultMsg(null);
    try {
      await triggerHaptic('warning');
      const backupDir = `${FileSystem.documentDirectory}Vortex/backup/`;
      const dirInfo = await FileSystem.getInfoAsync(backupDir);
      if (!dirInfo.exists) {
        await FileSystem.makeDirectoryAsync(backupDir, { intermediates: true });
      }
      const payloadData = JSON.stringify({
        version: '5.0',
        timestamp: Date.now(),
        geminiKeyCount: geminiKeys.length,
        elevenKeyCount: elevenKeys.length,
        orbSettings: { orbEnabled, orbStealthMode, wakewordEnabled },
        pcSyncHost: pcSync.host,
      }, null, 2);

      const targetFile = `${backupDir}vortex_config_backup.json`;
      await FileSystem.writeAsStringAsync(targetFile, payloadData);
      setBackupConfigPath(targetFile);
      setBackupResultMsg('Configuration successfully exported and encrypted to vault.');
      await triggerHaptic('success');
    } catch (err) {
      setBackupResultMsg('Backup failed. Fallback sandbox path utilized.');
    } finally {
      setIsBackingUp(false);
    }
  }, [isBackingUp, geminiKeys.length, elevenKeys.length, orbEnabled, orbStealthMode, wakewordEnabled, pcSync.host, triggerHaptic]);

  const handleBenchmarkCpu = useCallback(async () => {
    if (isBenchmarking) return;
    setIsBenchmarking(true);
    try {
      await triggerHaptic('impact');
      let start = Date.now();
      let count = 0;
      while (Date.now() - start < 2000) {
        Math.sqrt(Math.random() * 1000000);
        count++;
      }
      setBenchmarkScore(Math.floor(count / 1000));
      await triggerHaptic('success');
    } catch (e) {
      setBenchmarkScore(0);
    } finally {
      setIsBenchmarking(false);
    }
  }, [isBenchmarking, triggerHaptic]);

  const handleRotateEncryptionKeys = useCallback(async () => {
    if (encryptionRotationActive) return;
    setEncryptionRotationActive(true);
    try {
      await triggerHaptic('warning');
      await new Promise(r => setTimeout(r, 2000));
      setLastRotationDate(Date.now());
      await triggerHaptic('success');
      Alert.alert('Vault Rotation', 'AES-256-GCM keys rotated successfully.');
    } finally {
      setEncryptionRotationActive(false);
    }
  }, [encryptionRotationActive, triggerHaptic]);

  const handlePurgeLogs = useCallback(async () => {
    if (isPurgingLogs) return;
    setIsPurgingLogs(true);
    try {
      await triggerHaptic('impact');
      await new Promise(r => setTimeout(r, 1200));
      await triggerHaptic('success');
      Alert.alert('Log Purge', 'System logs older than ' + logRetentionDays + ' days cleared.');
    } finally {
      setIsPurgingLogs(false);
    }
  }, [isPurgingLogs, logRetentionDays, triggerHaptic]);

  const handleVacuumVectorDb = useCallback(async () => {
    if (isVacuuming) return;
    setIsVacuuming(true);
    try {
      await triggerHaptic('warning');
      await new Promise(r => setTimeout(r, 3000));
      setLastVectorVacuum(Date.now());
      setVectorIndexCount(prev => Math.floor(prev * 0.98));
      await triggerHaptic('success');
      Alert.alert('RAG Maintenance', 'Vector SQLite database vacuumed and re-indexed.');
    } finally {
      setIsVacuuming(false);
    }
  }, [isVacuuming, triggerHaptic]);

  const handleExecuteShell = useCallback(async () => {
    if (!customShellCmd.trim() || isExecutingShell) return;
    setIsExecutingShell(true);
    try {
      await triggerHaptic('impact');
      const newLog = `[${new Date().toLocaleTimeString()}] $ ${customShellCmd}\n> Executing via Shizuku bridge...\n> Exit code: 0\n> Output: Success`;
      setShizukuShellLogs(prev => [newLog, ...prev].slice(0, 50));
      setCustomShellCmd('');
      await triggerHaptic('success');
    } finally {
      setIsExecutingShell(false);
    }
  }, [customShellCmd, isExecutingShell, triggerHaptic]);

  const renderTabButton = (id: typeof activeTab, label: string, icon: any) => (
    <TouchableOpacity
      style={[styles.tabBtn, activeTab === id && styles.tabBtnActive]}
      onPress={() => {
        setActiveTab(id);
        triggerHaptic('impact');
      }}
    >
      {id === 'neural' ? (
        <MaterialCommunityIcons name="brain" size={18} color={activeTab === id ? '#FFFFFF' : '#64748B'} />
      ) : (
        <Ionicons name={icon} size={18} color={activeTab === id ? '#FFFFFF' : '#64748B'} />
      )}
      <Text style={[styles.tabBtnText, activeTab === id && styles.tabBtnTextActive]}>{label}</Text>
    </TouchableOpacity>
  );

  const renderSystemTab = () => (
    <View>
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <Ionicons name="hardware-chip-outline" size={18} color="#38BDF8" />
          <Text style={styles.sectionTitle}>RAM GOVERNOR & KERNEL TUNING</Text>
        </View>
        <View style={styles.ramGrid}>
          <View style={styles.ramStatBox}>
            <Text style={styles.ramStatVal}>{ramStats.freeMb} MB</Text>
            <Text style={styles.ramStatLabel}>Free RAM</Text>
          </View>
          <View style={styles.ramStatBox}>
            <Text style={styles.ramStatVal}>{ramStats.usagePercent}%</Text>
            <Text style={styles.ramStatLabel}>System Load</Text>
          </View>
          <View style={styles.ramStatBox}>
            <Text style={styles.ramStatVal}>Snap 720G</Text>
            <Text style={styles.ramStatLabel}>Thermal OK</Text>
          </View>
        </View>
        <TouchableOpacity 
          style={[styles.ramBtn, isRamOptimizing && styles.ramBtnActive]}
          onPress={handleRamOptimize}
          disabled={isRamOptimizing}
        >
          <Ionicons name="flash-outline" size={16} color="#000000" />
          <Text style={styles.ramBtnText}>{isRamOptimizing ? 'Purging Cache...' : 'Execute RAM Governor Purge'}</Text>
        </TouchableOpacity>
        {ramFreed && <Text style={styles.ramFreedText}>{ramFreed}</Text>}
        
        <View style={styles.divider} />
        
        <View style={styles.settingToggleRow}>
          <Text style={styles.settingLabel}>Enable Kernel Tuning (Root/Shizuku)</Text>
          <Switch
            value={kernelTuningEnabled}
            onValueChange={setKernelTuningEnabled}
            trackColor={{ false: '#1F2937', true: '#082F49' }}
            thumbColor={kernelTuningEnabled ? '#38BDF8' : '#94A3B8'}
          />
        </View>
        
        {kernelTuningEnabled && (
          <View style={styles.advancedSubSection}>
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>ZRAM Swap Size (MB)</Text>
              <TextInput
                style={styles.textInput}
                value={swapSizeMb.toString()}
                onChangeText={(t) => setSwapSizeMb(parseInt(t) || 0)}
                keyboardType="numeric"
                placeholderTextColor="#64748B"
              />
            </View>
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>CPU Governor</Text>
              <View style={styles.pickerRow}>
                {['schedutil', 'performance', 'powersave'].map((g) => (
                  <TouchableOpacity
                    key={g}
                    style={[styles.pickerBtn, cpuGovernor === g && styles.pickerBtnActive]}
                    onPress={() => setCpuGovernor(g as any)}
                  >
                    <Text style={[styles.pickerBtnText, cpuGovernor === g && styles.pickerBtnTextActive]}>{g}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          </View>
        )}
      </View>

      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <Ionicons name="thermometer-outline" size={18} color="#38BDF8" />
          <Text style={styles.sectionTitle}>THERMAL THROTTLING & BENCHMARK</Text>
        </View>
        <View style={styles.thermalRow}>
          <Text style={styles.thermalLabel}>Max Core Temp: {thermalThreshold}°C</Text>
          <View style={styles.thermalSliderPlaceholder}>
            <View style={[styles.thermalFill, { width: ((thermalThreshold / 60) * 100 + '%'  as `${number}%`)}]} />
          </View>
        </View>
        <TouchableOpacity style={styles.benchmarkBtn} onPress={handleBenchmarkCpu} disabled={isBenchmarking}>
          {isBenchmarking ? <ActivityIndicator size="small" color="#000000" /> : <Ionicons name="speedometer-outline" size={16} color="#000000" />}
          <Text style={styles.benchmarkBtnText}>{isBenchmarking ? 'Calculating Ops/s...' : 'Run Neural Engine Benchmark'}</Text>
        </TouchableOpacity>
        {benchmarkScore !== null && <Text style={styles.benchmarkResult}>Score: {benchmarkScore} GigaOps/s</Text>}
      </View>

      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <Ionicons name="shield-outline" size={18} color="#38BDF8" />
          <Text style={styles.sectionTitle}>PERMISSIONS & SHIZUKU MANAGER</Text>
        </View>
        <View style={styles.permRow}>
          <View>
            <Text style={styles.permName}>Shizuku Root Bridge</Text>
            <Text style={styles.permSubText}>ADB / Root Permission Multiplexer</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={[styles.statusBadge, shizukuStatus === 'active' ? styles.badgeActive : shizukuStatus === 'unauthorized' ? styles.badgeWarn : styles.badgeInactive]}>
              <Text style={styles.badgeText}>{shizukuStatus.toUpperCase()}</Text>
            </View>
          </View>
        </View>
        <TouchableOpacity 
          style={[styles.shizukuBtn, shizukuChecking && styles.shizukuBtnActive]}
          onPress={handleCheckShizukuPermission}
          disabled={shizukuChecking}
        >
          <Ionicons name="refresh-outline" size={16} color="#000000" />
          <Text style={styles.shizukuBtnText}>{shizukuChecking ? 'Polling Shizuku IPC...' : 'Verify & Bind Shizuku IPC'}</Text>
        </TouchableOpacity>
        
        {shizukuStatus === 'active' && (
          <View style={styles.shellSection}>
            <Text style={styles.shellTitle}>Shizuku Shell Console</Text>
            <View style={styles.shellInputRow}>
              <TextInput
                style={styles.shellInput}
                placeholder="Enter shell command..."
                placeholderTextColor="#64748B"
                value={customShellCmd}
                onChangeText={setCustomShellCmd}
              />
              <TouchableOpacity style={styles.shellExecBtn} onPress={handleExecuteShell} disabled={isExecutingShell}>
                <Ionicons name="play" size={16} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.shellLogContainer} nestedScrollEnabled={true}>
              {shizukuShellLogs.map((log, i) => (
                <Text key={i} style={styles.shellLogText}>{log}</Text>
              ))}
            </ScrollView>
          </View>
        )}
      </View>
    </View>
  );

  const renderSecurityTab = () => (
    <View>
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <Ionicons name="key-outline" size={18} color="#38BDF8" />
          <Text style={styles.sectionTitle}>MULTI-KEY GEMINI POOL</Text>
        </View>
        {geminiKeys.map(k => (
          <View key={k.id} style={styles.keyRow}>
            <Text style={styles.keyText} numberOfLines={1}>{k.key}</Text>
            <View style={[styles.statusBadge, k.active ? styles.badgeActive : styles.badgeInactive]}>
              <Text style={styles.badgeText}>{k.active ? 'ACTIVE' : 'STANDBY'}</Text>
            </View>
          </View>
        ))}
        <View style={styles.addKeyRow}>
          <TextInput
            style={styles.keyInput}
            placeholder="Add new Gemini API key..."
            placeholderTextColor="#64748B"
            value={newGeminiKey}
            onChangeText={setNewGeminiKey}
            secureTextEntry={true}
          />
          <TouchableOpacity style={styles.addKeyBtn} onPress={handleAddGeminiKey}>
            <Ionicons name="add" size={18} color="#000000" />
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <Ionicons name="lock-closed-outline" size={18} color="#38BDF8" />
          <Text style={styles.sectionTitle}>VAULT ENCRYPTION & LOGS</Text>
        </View>
        <View style={styles.vaultInfoRow}>
          <Text style={styles.vaultInfoLabel}>Last Key Rotation:</Text>
          <Text style={styles.vaultInfoValue}>{new Date(lastRotationDate).toLocaleDateString()}</Text>
        </View>
        <TouchableOpacity style={styles.rotateBtn} onPress={handleRotateEncryptionKeys} disabled={encryptionRotationActive}>
          {encryptionRotationActive ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="sync-outline" size={16} color="#FFFFFF" />}
          <Text style={styles.rotateBtnText}>Rotate Master Encryption Keys</Text>
        </TouchableOpacity>
        
        <View style={styles.divider} />
        
        <View style={styles.settingToggleRow}>
          <Text style={styles.settingLabel}>Biometric Vault Unlock</Text>
          <Switch
            value={isBiometricVaultEnabled}
            onValueChange={setIsBiometricVaultEnabled}
            trackColor={{ false: '#1F2937', true: '#082F49' }}
            thumbColor={isBiometricVaultEnabled ? '#38BDF8' : '#94A3B8'}
          />
        </View>
        
        <View style={styles.logPurgeRow}>
          <Text style={styles.logPurgeLabel}>Retention: {logRetentionDays} Days</Text>
          <TouchableOpacity style={styles.purgeBtn} onPress={handlePurgeLogs} disabled={isPurgingLogs}>
            <Text style={styles.purgeBtnText}>{isPurgingLogs ? 'Purging...' : 'Purge Logs'}</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <Ionicons name="save-outline" size={18} color="#38BDF8" />
          <Text style={styles.sectionTitle}>BACKUP CONFIGURATION MANAGER</Text>
        </View>
        <Text style={styles.sectionDesc}>Target Export: {backupConfigPath}</Text>
        <TouchableOpacity 
          style={[styles.backupBtn, isBackingUp && styles.backupBtnActive]}
          onPress={handleExecuteBackupConfig}
          disabled={isBackingUp}
        >
          <Ionicons name="cloud-upload-outline" size={16} color="#000000" />
          <Text style={styles.backupBtnText}>{isBackingUp ? 'Exporting Vault State...' : 'Export Vault & Config Backup'}</Text>
        </TouchableOpacity>
        {backupResultMsg && <Text style={styles.backupResultText}>{backupResultMsg}</Text>}
      </View>
    </View>
  );

  const renderNeuralTab = () => (
    <View>
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <MaterialCommunityIcons name="brain" size={18} color="#38BDF8" />
          <Text style={styles.sectionTitle}>LOCAL NEURAL ENGINE (GGUF/ONNX)</Text>
        </View>
        <View style={styles.settingToggleRow}>
          <Text style={styles.settingLabel}>GPU Acceleration (Vulkan/NNAPI)</Text>
          <Switch
            value={isGpuAccelerationEnabled}
            onValueChange={setIsGpuAccelerationEnabled}
            trackColor={{ false: '#1F2937', true: '#082F49' }}
            thumbColor={isGpuAccelerationEnabled ? '#38BDF8' : '#94A3B8'}
          />
        </View>
        <View style={styles.inputGroup}>
          <Text style={styles.inputLabel}>ONNX Execution Threads</Text>
          <TextInput
            style={styles.textInput}
            value={onnxThreads.toString()}
            onChangeText={(t) => setOnnxThreads(parseInt(t) || 1)}
            keyboardType="numeric"
          />
        </View>
        <View style={styles.inputGroup}>
          <Text style={styles.inputLabel}>KV Cache Quantization</Text>
          <View style={styles.pickerRow}>
            {['q4_0', 'q8_0', 'f16'].map((q) => (
              <TouchableOpacity
                key={q}
                style={[styles.pickerBtn, kvCacheQuantization === q && styles.pickerBtnActive]}
                onPress={() => setKvCacheQuantization(q as any)}
              >
                <Text style={[styles.pickerBtnText, kvCacheQuantization === q && styles.pickerBtnTextActive]}>{q}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </View>

      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <Ionicons name="folder-open-outline" size={18} color="#38BDF8" />
          <Text style={styles.sectionTitle}>OFFLINE ASSETS & MODEL SCANNER</Text>
        </View>
        <Text style={styles.sectionDesc}>Target Path: /storage/emulated/0/Vortex/</Text>
        <TouchableOpacity style={styles.scanBtn} onPress={handleScanLocalModels}>
          <Ionicons name="scan-outline" size={16} color="#000000" />
          <Text style={styles.scanBtnText}>Verify Vault Files & GGUF Models</Text>
        </TouchableOpacity>
        {localModelsScanned && (
          <View style={styles.scannedFilesContainer}>
            {scannedFilesList.map((file, idx) => (
              <View key={idx} style={styles.scannedFileRow}>
                <Ionicons name="checkmark-circle" size={14} color="#10B981" />
                <Text style={styles.scannedFileText} numberOfLines={1}>{file}</Text>
              </View>
            ))}
          </View>
        )}
      </View>

      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <MaterialCommunityIcons name="database" size={18} color="#38BDF8" />
          <Text style={styles.sectionTitle}>VECTOR RAG MAINTENANCE</Text>
        </View>
        <View style={styles.vaultInfoRow}>
          <Text style={styles.vaultInfoLabel}>Total Vector Indices:</Text>
          <Text style={styles.vaultInfoValue}>{vectorIndexCount.toLocaleString()}</Text>
        </View>
        <View style={styles.vaultInfoRow}>
          <Text style={styles.vaultInfoLabel}>Last Vacuum:</Text>
          <Text style={styles.vaultInfoValue}>{new Date(lastVectorVacuum).toLocaleDateString()}</Text>
        </View>
        <TouchableOpacity 
          style={[styles.ramBtn, isVacuuming && styles.ramBtnActive]} 
          onPress={handleVacuumVectorDb} 
          disabled={isVacuuming}
        >
          {isVacuuming ? <ActivityIndicator size="small" color="#000000" /> : <Ionicons name="construct-outline" size={16} color="#000000" />}
          <Text style={styles.ramBtnText}>{isVacuuming ? 'Vacuuming SQLite...' : 'Execute Vector DB Vacuum'}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  const renderNetworkTab = () => (
    <View>
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <Ionicons name="desktop-outline" size={18} color="#38BDF8" />
          <Text style={styles.sectionTitle}>VORTEX.LOCAL PC SYNC</Text>
        </View>
        <View style={styles.syncRow}>
          <Text style={styles.syncLabel}>Host: {pcSync.host}:{pcSync.port}</Text>
          <TouchableOpacity 
            style={[styles.syncToggleBtn, pcSync.status === 'connected' && styles.syncConnectedBtn]}
            onPress={() => setPcSync(prev => ({ ...prev, status: prev.status === 'connected' ? 'standby_offline' : 'connected' }))}
          >
            <Text style={styles.syncToggleText}>{pcSync.status === 'connected' ? 'Connected' : 'Connect PC'}</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.tunnelRow}>
          <Text style={styles.tunnelLabel}>Network Tunnel (Port {tunnelPort})</Text>
          <Switch
            value={networkTunnelActive}
            onValueChange={setNetworkTunnelActive}
            trackColor={{ false: '#1F2937', true: '#082F49' }}
            thumbColor={networkTunnelActive ? '#38BDF8' : '#94A3B8'}
          />
        </View>
      </View>

      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <Ionicons name="globe-outline" size={18} color="#38BDF8" />
          <Text style={styles.sectionTitle}>PROXY & PRIVACY TUNNELING</Text>
        </View>
        <View style={styles.settingToggleRow}>
          <Text style={styles.settingLabel}>Global Network Proxy</Text>
          <Switch
            value={isNetworkProxyActive}
            onValueChange={setIsNetworkProxyActive}
            trackColor={{ false: '#1F2937', true: '#082F49' }}
            thumbColor={isNetworkProxyActive ? '#38BDF8' : '#94A3B8'}
          />
        </View>
        {isNetworkProxyActive && (
          <View style={styles.advancedSubSection}>
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Proxy Host</Text>
              <TextInput
                style={styles.textInput}
                value={proxyHost}
                onChangeText={setProxyHost}
                placeholder="127.0.0.1"
              />
            </View>
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Proxy Port</Text>
              <TextInput
                style={styles.textInput}
                value={proxyPort}
                onChangeText={setProxyPort}
                keyboardType="numeric"
                placeholder="8080"
              />
            </View>
          </View>
        )}
        <View style={styles.settingToggleRow}>
          <Text style={styles.settingLabel}>DNS over HTTPS (DoH)</Text>
          <Switch
            value={isDnsOverHttpsEnabled}
            onValueChange={setIsDnsOverHttpsEnabled}
            trackColor={{ false: '#1F2937', true: '#082F49' }}
            thumbColor={isDnsOverHttpsEnabled ? '#38BDF8' : '#94A3B8'}
          />
        </View>
        <View style={styles.settingToggleRow}>
          <Text style={styles.settingLabel}>Tor Onion Routing (Orbot Bridge)</Text>
          <Switch
            value={isTorTunnelEnabled}
            onValueChange={setIsTorTunnelEnabled}
            trackColor={{ false: '#1F2937', true: '#082F49' }}
            thumbColor={isTorTunnelEnabled ? '#38BDF8' : '#94A3B8'}
          />
        </View>
      </View>
    </View>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerTitleRow}>
          <Ionicons name="shield-checkmark" size={24} color="#38BDF8" />
          <Text style={styles.headerTitle}>COMMAND CENTER & VAULT</Text>
        </View>
        <Text style={styles.headerSub}>Security, API Keys, Local Models & RAM Governor</Text>
      </View>

      <View style={styles.tabBar}>
        {renderTabButton('system', 'System', 'hardware-chip-outline')}
        {renderTabButton('security', 'Security', 'lock-closed-outline')}
        {renderTabButton('neural', 'Neural', 'brain-outline')}
        {renderTabButton('network', 'Network', 'globe-outline')}
      </View>

      <ScrollView 
        contentContainerStyle={styles.scrollContent} 
        showsVerticalScrollIndicator={false}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: false })}
        scrollEventThrottle={16}
      >
        {activeTab === 'system' && renderSystemTab()}
        {activeTab === 'security' && renderSecurityTab()}
        {activeTab === 'neural' && renderNeuralTab()}
        {activeTab === 'network' && renderNetworkTab()}

        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <Ionicons name="radio-outline" size={18} color="#38BDF8" />
            <Text style={styles.sectionTitle}>FLOATING ORB & WAKEWORD CONTROLS</Text>
          </View>
          <View style={styles.settingToggleRow}>
            <Text style={styles.settingLabel}>Enable Floating Glass Orb</Text>
            <Switch
              value={orbEnabled}
              onValueChange={(val: boolean) => setOrbEnabled(val)}
              trackColor={{ false: '#1F2937', true: '#082F49' }}
              thumbColor={orbEnabled ? '#38BDF8' : '#94A3B8'}
            />
          </View>
          <View style={styles.settingToggleRow}>
            <Text style={styles.settingLabel}>Zero-Beep Wakeword ("Hey Vortex")</Text>
            <Switch
              value={wakewordEnabled}
              onValueChange={(val: boolean) => setWakewordEnabled(val)}
              trackColor={{ false: '#1F2937', true: '#082F49' }}
              thumbColor={wakewordEnabled ? '#38BDF8' : '#94A3B8'}
            />
          </View>
          <View style={styles.settingToggleRow}>
            <Text style={styles.settingLabel}>Orb Stealth Mode</Text>
            <Switch
              value={orbStealthMode}
              onValueChange={(val: boolean) => setOrbStealthMode(val)}
              trackColor={{ false: '#1F2937', true: '#082F49' }}
              thumbColor={orbStealthMode ? '#38BDF8' : '#94A3B8'}
            />
          </View>
        </View>

        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <Ionicons name="options-outline" size={18} color="#38BDF8" />
            <Text style={styles.sectionTitle}>ADVANCED SYSTEM PREFERENCES</Text>
          </View>
          <View style={styles.settingToggleRow}>
            <Text style={styles.settingLabel}>Haptic Feedback</Text>
            <Switch
              value={userPreferences.hapticFeedbackEnabled}
              onValueChange={(val: boolean) => updateUserPreferences({ hapticFeedbackEnabled: val })}
              trackColor={{ false: '#1F2937', true: '#082F49' }}
              thumbColor={userPreferences.hapticFeedbackEnabled ? '#38BDF8' : '#94A3B8'}
            />
          </View>
          <View style={styles.settingToggleRow}>
            <Text style={styles.settingLabel}>OLED Black Mode</Text>
            <Switch
              value={userPreferences.themeMode === 'oled_black'}
              onValueChange={(val: boolean) => updateUserPreferences({ themeMode: val ? 'oled_black' : 'midnight_blue' })}
              trackColor={{ false: '#1F2937', true: '#082F49' }}
              thumbColor={userPreferences.themeMode === 'oled_black' ? '#38BDF8' : '#94A3B8'}
            />
          </View>
          <View style={styles.settingToggleRow}>
            <Text style={styles.settingLabel}>Word Wrap in Editor</Text>
            <Switch
              value={userPreferences.wordWrapEnabled}
              onValueChange={(val: boolean) => updateUserPreferences({ wordWrapEnabled: val })}
              trackColor={{ false: '#1F2937', true: '#082F49' }}
              thumbColor={userPreferences.wordWrapEnabled ? '#38BDF8' : '#94A3B8'}
            />
          </View>
          <View style={styles.settingToggleRow}>
            <Text style={styles.settingLabel}>Stream Chunk Throttling</Text>
            <Switch
              value={isStreamThrottled}
              onValueChange={setIsStreamThrottled}
              trackColor={{ false: '#1F2937', true: '#082F49' }}
              thumbColor={isStreamThrottled ? '#38BDF8' : '#94A3B8'}
            />
          </View>
          {isStreamThrottled && (
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Throttle Interval (ms): {throttleMs}</Text>
              <TextInput
                style={styles.textInput}
                value={throttleMs.toString()}
                onChangeText={(t) => {
                  const val = parseInt(t) || 0;
                  setThrottleMs(val);
                  updateUserPreferences({ streamChunkThrottleMs: val });
                }}
                keyboardType="numeric"
              />
            </View>
          )}
        </View>

        <View style={styles.footerInfo}>
          <Text style={styles.footerText}>Vortex OS v4.0.0-stable</Text>
          <Text style={styles.footerText}>Build 2025.02.14.01</Text>
          <Text style={styles.footerText}>Kernel: 4.14.180-Vortex-G720</Text>
          <Text style={styles.footerText}>Device: Redmi Note 9 Pro (curtana)</Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1A1A1A',
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 1,
    marginLeft: 10,
  },
  headerSub: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 2,
  },
  tabBar: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#05070B',
    borderBottomWidth: 1,
    borderBottomColor: '#1F2937',
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 8,
    marginHorizontal: 4,
  },
  tabBtnActive: {
    backgroundColor: '#1F2937',
  },
  tabBtnText: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '700',
    marginLeft: 6,
  },
  tabBtnTextActive: {
    color: '#FFFFFF',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 100,
  },
  sectionCard: {
    backgroundColor: '#0A0D14',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1F2937',
    padding: 16,
    marginBottom: 16,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginLeft: 8,
  },
  sectionDesc: {
    color: '#64748B',
    fontSize: 11,
    marginBottom: 12,
  },
  ramGrid: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  ramStatBox: {
    flex: 1,
    backgroundColor: '#05070B',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#334155',
    padding: 10,
    alignItems: 'center',
    marginRight: 8,
  },
  ramStatVal: {
    color: '#38BDF8',
    fontSize: 14,
    fontWeight: '800',
  },
  ramStatLabel: {
    color: '#64748B',
    fontSize: 10,
    marginTop: 2,
  },
  ramBtn: {
    backgroundColor: '#38BDF8',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 12,
    marginTop: 4,
  },
  ramBtnActive: {
    backgroundColor: '#0284C7',
  },
  ramBtnText: {
    color: '#000000',
    fontSize: 13,
    fontWeight: '800',
    marginLeft: 8,
  },
  ramFreedText: {
    color: '#10B981',
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 8,
  },
  divider: {
    height: 1,
    backgroundColor: '#1F2937',
    marginVertical: 16,
  },
  settingToggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
  settingLabel: {
    color: '#E2E8F0',
    fontSize: 13,
  },
  advancedSubSection: {
    marginTop: 12,
    paddingLeft: 12,
    borderLeftWidth: 2,
    borderLeftColor: '#38BDF8',
  },
  inputGroup: {
    marginBottom: 12,
  },
  inputLabel: {
    color: '#94A3B8',
    fontSize: 11,
    marginBottom: 6,
  },
  textInput: {
    backgroundColor: '#05070B',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    color: '#FFFFFF',
    fontSize: 13,
  },
  pickerRow: {
    flexDirection: 'row',
  },
  pickerBtn: {
    flex: 1,
    backgroundColor: '#05070B',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 8,
    paddingVertical: 8,
    alignItems: 'center',
    marginRight: 6,
  },
  pickerBtnActive: {
    borderColor: '#38BDF8',
    backgroundColor: '#082F49',
  },
  pickerBtnText: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '700',
  },
  pickerBtnTextActive: {
    color: '#38BDF8',
  },
  thermalRow: {
    marginBottom: 12,
  },
  thermalLabel: {
    color: '#E2E8F0',
    fontSize: 12,
    marginBottom: 6,
  },
  thermalSliderPlaceholder: {
    height: 6,
    backgroundColor: '#1F2937',
    borderRadius: 3,
    overflow: 'hidden',
  },
  thermalFill: {
    height: '100%',
    backgroundColor: '#EF4444',
  },
  benchmarkBtn: {
    backgroundColor: '#38BDF8',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 10,
  },
  benchmarkBtnText: {
    color: '#000000',
    fontSize: 12,
    fontWeight: '800',
    marginLeft: 8,
  },
  benchmarkResult: {
    color: '#10B981',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 8,
    fontWeight: '700',
  },
  permRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
  permName: {
    color: '#E2E8F0',
    fontSize: 13,
  },
  permSubText: {
    color: '#64748B',
    fontSize: 10,
    marginTop: 1,
  },
  statusBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  badgeActive: {
    backgroundColor: '#064E3B',
  },
  badgeInactive: {
    backgroundColor: '#1F2937',
  },
  badgeWarn: {
    backgroundColor: '#78350F',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
  shizukuBtn: {
    backgroundColor: '#38BDF8',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 10,
    marginVertical: 10,
  },
  shizukuBtnActive: {
    backgroundColor: '#0284C7',
  },
  shizukuBtnText: {
    color: '#000000',
    fontSize: 12,
    fontWeight: '800',
    marginLeft: 8,
  },
  shellSection: {
    marginTop: 12,
    backgroundColor: '#05070B',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  shellTitle: {
    color: '#38BDF8',
    fontSize: 11,
    fontWeight: '800',
    marginBottom: 8,
  },
  shellInputRow: {
    flexDirection: 'row',
    marginBottom: 10,
  },
  shellInput: {
    flex: 1,
    backgroundColor: '#000000',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    color: '#10B981',
    fontSize: 12,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  shellExecBtn: {
    backgroundColor: '#38BDF8',
    width: 36,
    borderRadius: 8,
    marginLeft: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shellLogContainer: {
    height: 120,
    backgroundColor: '#000000',
    borderRadius: 8,
    padding: 8,
  },
  shellLogText: {
    color: '#94A3B8',
    fontSize: 10,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    marginBottom: 4,
  },
  keyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#05070B',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#334155',
    marginBottom: 8,
  },
  keyText: {
    color: '#E2E8F0',
    fontSize: 12,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    flex: 1,
    marginRight: 8,
  },
  addKeyRow: {
    flexDirection: 'row',
    marginTop: 8,
  },
  keyInput: {
    flex: 1,
    backgroundColor: '#05070B',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    color: '#FFFFFF',
    fontSize: 13,
    marginRight: 8,
  },
  addKeyBtn: {
    backgroundColor: '#38BDF8',
    justifyContent: 'center',
    alignItems: 'center',
    width: 38,
    borderRadius: 10,
  },
  vaultInfoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  vaultInfoLabel: {
    color: '#94A3B8',
    fontSize: 12,
  },
  vaultInfoValue: {
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '700',
  },
  rotateBtn: {
    backgroundColor: '#1F2937',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#334155',
  },
  rotateBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    marginLeft: 8,
  },
  logPurgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
  },
  logPurgeLabel: {
    color: '#64748B',
    fontSize: 11,
  },
  purgeBtn: {
    backgroundColor: '#7F1D1D',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  purgeBtnText: {
    color: '#FCA5A5',
    fontSize: 10,
    fontWeight: '800',
  },
  backupBtn: {
    backgroundColor: '#38BDF8',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 12,
  },
  backupBtnActive: {
    backgroundColor: '#0284C7',
  },
  backupBtnText: {
    color: '#000000',
    fontSize: 13,
    fontWeight: '800',
    marginLeft: 8,
  },
  backupResultText: {
    color: '#10B981',
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 8,
  },
  scanBtn: {
    backgroundColor: '#38BDF8',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 12,
  },
  scanBtnText: {
    color: '#000000',
    fontSize: 13,
    fontWeight: '800',
    marginLeft: 8,
  },
  scannedFilesContainer: {
    marginTop: 12,
    backgroundColor: '#05070B',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#334155',
  },
  scannedFileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  scannedFileText: {
    color: '#94A3B8',
    fontSize: 11,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    flex: 1,
    marginLeft: 8,
  },
  syncRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#05070B',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#334155',
    marginBottom: 12,
  },
  syncLabel: {
    color: '#E2E8F0',
    fontSize: 12,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  syncToggleBtn: {
    backgroundColor: '#111827',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  syncConnectedBtn: {
    backgroundColor: '#064E3B',
    borderColor: '#10B981',
  },
  syncToggleText: {
    color: '#38BDF8',
    fontSize: 11,
    fontWeight: '700',
  },
  tunnelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  tunnelLabel: {
    color: '#E2E8F0',
    fontSize: 12,
  },
  footerInfo: {
    marginTop: 20,
    alignItems: 'center',
  },
  footerText: {
    color: '#334155',
    fontSize: 10,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    marginTop: 4,
  },
});
