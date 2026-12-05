import * as FileSystem from 'expo-file-system';
import * as DocumentPicker from 'expo-document-picker';
import * as SecureStore from 'expo-secure-store';
import { CheckCircle2, Cpu, Download, Key, RefreshCw, Shield, Sparkles, Upload, Volume2, X } from 'lucide-react-native';
import React, { useEffect, useState, useCallback } from 'react';
import {
  Modal,
  NativeModules,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { VortexSelfEvolveSheet } from '../components/VortexSelfEvolveSheet';
import { scanVortexAssets, VortexAssetManifest } from '../engines/vortexAssetProvisioner';
import { exportEncryptedBrainBackup, importEncryptedBrainBackup } from '../engines/vortexBrainVault';
import { getGeminiApiKeys, saveGeminiApiKeys } from '../engines/vortexLlmRouter';
import { formatDaysMaskLabel, formatTime12Hour, vortexMacroScheduler } from '../engines/vortexMacroScheduler';
import { vortexGhostAgent } from '../engines/vortexGhostAgent';
import { syncWithPcCompanion } from '../engines/vortexPcSync';
import { importFontFileToVortexStorage } from '../theme/typography';
import { useVortexStore } from '../store/useVortexStore';
import {
  ELEVENLABS_VOICES,
  ElevenLabsConfig,
  ElevenLabsKeySlot,
  getElevenLabsConfig,
  getElevenLabsSlots,
  saveElevenLabsConfig,
  saveElevenLabsSlots,
  speakVortexResponse,
} from '../engines/vortexVoiceWakeword';

export const VortexSettingsVaultScreen: React.FC = () => {
  const [geminiKeysRaw, setGeminiKeysRaw] = useState('');
  const [elSlots, setElSlots] = useState<ElevenLabsKeySlot[]>([]);
  const [elCfg, setElCfg] = useState<ElevenLabsConfig>({
    voiceId: ELEVENLABS_VOICES.Adam,
    modelId: 'eleven_flash_v2_5',
  });
  const [githubPat, setGithubPat] = useState('');
  const [backupPass, setBackupPass] = useState('vortex-sdaifny-2026');
  const [pcHostUrl, setPcHostUrl] = useState('http://vortex.local:8765');
  const [pcSyncToken, setPcSyncToken] = useState('');
  const [evolveOpen, setEvolveOpen] = useState(false);
  const [assets, setAssets] = useState<VortexAssetManifest | null>(null);
  const [statusMsg, setStatusMsg] = useState('');
  
  const loadedFontFamilies = useVortexStore((s) => s.loadedFontFamilies);
  const setLoadedFontFamilies = useVortexStore((s) => s.setLoadedFontFamilies);
  const [macroPrompt, setMacroPrompt] = useState('');
  const [workflowName, setWorkflowName] = useState('');
  const macros = useVortexStore((s) => s.macros);
  const deleteMacro = useVortexStore((s) => s.deleteMacro);
  const toggleMacroEnabled = useVortexStore((s) => s.toggleMacroEnabled);
  const workflows = useVortexStore((s) => s.workflows);
  const isRecordingWorkflow = useVortexStore((s) => s.isRecordingWorkflow);
  const recordedDraftSteps = useVortexStore((s) => s.recordedDraftSteps);
  const setWorkflowRecording = useVortexStore((s) => s.setWorkflowRecording);
  const saveRecordedWorkflow = useVortexStore((s) => s.saveRecordedWorkflow);

  const loadAll = useCallback(async () => {
    const gKeys = await getGeminiApiKeys();
    setGeminiKeysRaw(gKeys.join('\n'));
    setElSlots(await getElevenLabsSlots());
    setElCfg(await getElevenLabsConfig());
    setGithubPat((await SecureStore.getItemAsync('vortex_github_pat_v5')) || '');
    setPcHostUrl((await SecureStore.getItemAsync('vortex_pc_host_v5')) || 'http://vortex.local:8765');
    try {
      const tok = await NativeModules.VortexBridge?.getSecureVaultItem?.('vortex_pc_sync_token');
      if (tok) setPcSyncToken(tok);
    } catch {}
    const sc = await scanVortexAssets();
    setAssets(sc);
    if (sc.loadedFontFamilies) {
      setLoadedFontFamilies(sc.loadedFontFamilies);
    }
  }, [setLoadedFontFamilies]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveVault = async () => {
    const splitKeys = geminiKeysRaw.split(/\r?\n/).map((k) => k.trim()).filter(Boolean);
    await saveGeminiApiKeys(splitKeys);
    await saveElevenLabsSlots(elSlots);
    await saveElevenLabsConfig(elCfg);
    await SecureStore.setItemAsync('vortex_github_pat_v5', githubPat.trim());
    await SecureStore.setItemAsync('vortex_pc_host_v5', pcHostUrl.trim());
    if (pcSyncToken.trim()) {
      await NativeModules.VortexBridge?.saveSecureVaultItem?.('vortex_pc_sync_token', pcSyncToken.trim());
    }
    setStatusMsg(`Saved ${splitKeys.length} Gemini keys & 5 ElevenLabs slots`);
  };

  const handleBoostRam = async () => {
    const out = await NativeModules.VortexBridge?.executeShizukuCommand?.('pm trim-caches 1024M');
    setStatusMsg(`Shizuku RAM Boost: ${out || 'Done'}`);
  };

  const handleExportBrain = async () => {
    try {
      const uri = await exportEncryptedBrainBackup(backupPass);
      setStatusMsg(`AES-256 Backup saved: ${uri.split('/').pop()}`);
    } catch (e: any) {
      setStatusMsg(`Backup error: ${e?.message}`);
    }
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      {statusMsg ? (
        <View style={styles.banner}>
          <Text style={styles.bannerText}>{statusMsg}</Text>
        </View>
      ) : null}

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>LOCAL STORAGE MODELS (/Vortex/)</Text>
          <Pressable onPress={loadAll}>
            <RefreshCw size={15} color="#38BDF8" />
          </Pressable>
        </View>
        {assets ? (
          <View style={styles.assetGrid}>
            <Text style={styles.assetLine}>
              Qwen 1.5B GGUF: {assets.qwenModelPath ? `READY (${(assets.qwenSizeBytes / 1e9).toFixed(2)} GB)` : 'MISSING'}
            </Text>
            <Text style={styles.assetLine}>
              Sherpa Wakeword: {assets.wakewordFiles.ready ? 'READY' : 'MISSING'}
            </Text>
            <Text style={styles.assetLine}>
              Sherpa STT: {assets.sttFiles.ready ? 'READY' : 'MISSING'}
            </Text>
            <Text style={styles.assetLine}>
              Piper TTS: {assets.ttsFiles.ready ? 'READY' : 'SYSTEM WAV FALLBACK'}
            </Text>
            <Text style={styles.assetLine}>
              MiniLM Embeddings: {assets.embeddingsFiles.ready ? 'READY' : 'MISSING'}
            </Text>
            <Text style={styles.assetLine}>
              MODNet Vision: {assets.visionModelPath ? 'READY' : 'MISSING'}
            </Text>
            <Text style={styles.assetLine}>
              Scanned Font Families: {loadedFontFamilies.length} total
            </Text>
            {loadedFontFamilies.length > 0 ? (
              <View style={{ marginTop: 4, gap: 2 }}>
                {loadedFontFamilies.map((fam) => (
                  <Text key={fam} style={{ color: '#38BDF8', fontSize: 11, fontFamily: fam }}>
                    - {fam}
                  </Text>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}
        <View style={styles.row}>
          <Pressable
            onPress={async () => {
              await NativeModules.VortexBridge?.requestAllFilesAccess?.().catch(() => {});
              const base = 'file:///storage/emulated/0/Vortex/';
              const dirs = [
                `${base}model/wakeword/`,
                `${base}model/stt/`,
                `${base}model/tts/`,
                `${base}model/embeddings/`,
                `${base}model/vision/`,
                `${base}assets/fonts/`,
                `${base}projects/`,
              ];
              for (const d of dirs) {
                await FileSystem.makeDirectoryAsync(d, { intermediates: true }).catch(() => {});
              }
              await loadAll();
              setStatusMsg('Initialized /storage/emulated/0/Vortex/ folders');
            }}
            style={styles.secondaryBtn}
          >
            <Text style={styles.secondaryBtnText}>Init /Vortex/ Dirs</Text>
          </Pressable>
          <Pressable
            onPress={async () => {
              const picked = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
              if (picked.canceled || !picked.assets?.[0]) return;
              const asset = picked.assets[0];
              const famName = asset.name.replace(/\.(ttf|otf)$/i, '').replace(/[^a-zA-Z0-9_-]/g, '') || `CustomFont_${Date.now()}`;
              const ok = await importFontFileToVortexStorage(asset.uri, famName);
              if (ok) {
                await loadAll();
                setStatusMsg(`Imported font: ${famName}`);
              } else {
                setStatusMsg('Font import failed (use .ttf or .otf)');
              }
            }}
            style={styles.secondaryBtn}
          >
            <Text style={styles.secondaryBtnText}>Import .TTF/.OTF</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>GEMINI MULTI-KEY POOL (1 PER LINE)</Text>
        <TextInput
          value={geminiKeysRaw}
          onChangeText={setGeminiKeysRaw}
          placeholder="AIzaSy..."
          placeholderTextColor="#64748B"
          multiline
          style={[styles.input, { minHeight: 84 }]}
        />

        <Text style={styles.cardTitle}>ELEVENLABS 5-SLOT KEY POOL</Text>
        {elSlots.map((slot, idx) => (
          <View key={slot.slot} style={styles.slotRow}>
            <Text style={styles.slotNum}>#{idx + 1}</Text>
            <TextInput
              value={slot.key}
              onChangeText={(val) =>
                setElSlots((prev) =>
                  prev.map((s) =>
                    s.slot === slot.slot ? { ...s, key: val, status: 'HEALTHY', cooldownUntil: 0 } : s
                  )
                )
              }
              placeholder={`ElevenLabs Key Slot ${idx + 1}`}
              placeholderTextColor="#64748B"
              secureTextEntry
              style={[styles.input, { flex: 1 }]}
            />
            <Text style={styles.slotStatus}>{slot.status}</Text>
          </View>
        ))}

        <View style={styles.voiceRow}>
          {Object.entries(ELEVENLABS_VOICES).map(([name, id]) => (
            <Pressable
              key={name}
              onPress={() => setElCfg((c) => ({ ...c, voiceId: id }))}
              style={[styles.voiceChip, elCfg.voiceId === id && styles.voiceChipActive]}
            >
              <Text style={[styles.voiceText, elCfg.voiceId === id && { color: '#000000' }]}>
                {name}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.cardTitle}>GITHUB PERSONAL ACCESS TOKEN</Text>
        <TextInput
          value={githubPat}
          onChangeText={setGithubPat}
          placeholder="ghp_..."
          placeholderTextColor="#64748B"
          secureTextEntry
          style={styles.input}
        />

        <View style={styles.row}>
          <Pressable onPress={handleSaveVault} style={styles.primaryBtn}>
            <Key size={15} color="#000000" />
            <Text style={styles.primaryBtnText}>Save Encrypted Vault</Text>
          </Pressable>
          <Pressable
            onPress={async () => {
              if (Platform.OS === 'android') {
                const perms = [PermissionsAndroid.PERMISSIONS.RECORD_AUDIO];
                if (Number(Platform.Version) >= 33 && PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS) {
                  perms.push(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
                }
                await PermissionsAndroid.requestMultiple(perms);
              }
              speakVortexResponse('Vortex neural voice pool online.');
            }}
            style={styles.secondaryBtn}
          >
            <Volume2 size={15} color="#38BDF8" />
            <Text style={styles.secondaryBtnText}>Test Voice</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>MIUI 14 GUARDIAN & SHIZUKU OS</Text>
        <View style={styles.row}>
          <Pressable
            onPress={() => NativeModules.VortexBridge?.openMiuiAutostartSettings?.()}
            style={styles.secondaryBtn}
          >
            <Text style={styles.secondaryBtnText}>MIUI Autostart</Text>
          </Pressable>
          <Pressable
            onPress={() => NativeModules.VortexBridge?.openBatteryUnrestrictedSettings?.()}
            style={styles.secondaryBtn}
          >
            <Text style={styles.secondaryBtnText}>No Battery Limit</Text>
          </Pressable>
        </View>
        <View style={styles.row}>
          <Pressable
            onPress={() => NativeModules.VortexBridge?.openOverlaySettings?.()}
            style={styles.secondaryBtn}
          >
            <Text style={styles.secondaryBtnText}>Overlay Perm</Text>
          </Pressable>
          <Pressable
            onPress={() => NativeModules.VortexBridge?.openAccessibilitySettings?.()}
            style={styles.secondaryBtn}
          >
            <Text style={styles.secondaryBtnText}>Accessibility</Text>
          </Pressable>
          <Pressable
            onPress={() => NativeModules.VortexBridge?.openSystemSettingsScreen?.('notifications')}
            style={styles.secondaryBtn}
          >
            <Text style={styles.secondaryBtnText}>Notif Read</Text>
          </Pressable>
        </View>
        
        <View style={styles.row}>
          <Pressable
            onPress={async () => {
              if (Platform.OS === 'android') {
                const perms = [PermissionsAndroid.PERMISSIONS.RECORD_AUDIO];
                if (Number(Platform.Version) >= 33 && PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS) {
                  perms.push(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
                }
                await PermissionsAndroid.requestMultiple(perms);
              }
              NativeModules.VortexBridge?.startFloatingOrb?.(false);
            }}
            style={styles.primaryBtn}
          >
            <Shield size={15} color="#000000" />
            <Text style={styles.primaryBtnText}>Launch Floating Orb</Text>
          </Pressable>
          <Pressable onPress={handleBoostRam} style={styles.secondaryBtn}>
            <Cpu size={15} color="#34D399" />
            <Text style={[styles.secondaryBtnText, { color: '#34D399' }]}>Shizuku RAM Boost</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>ALARMS, MACROS & GHOST WORKFLOW RECORDER</Text>
        <View style={styles.row}>
          <TextInput
            value={macroPrompt}
            onChangeText={setMacroPrompt}
            placeholder="e.g. 7:30 am daily turbo sweep"
            placeholderTextColor="#64748B"
            style={[styles.input, { flex: 1 }]}
          />
          <Pressable
            onPress={async () => {
              const m = await vortexMacroScheduler.createMacroFromNaturalPrompt(macroPrompt);
              if (m) {
                setMacroPrompt('');
                setStatusMsg(`Scheduled: ${m.name}`);
              } else {
                setStatusMsg('Include a time like "7:30 am" or "10 pm"');
              }
            }}
            style={styles.secondaryBtn}
          >
            <Text style={styles.secondaryBtnText}>Schedule</Text>
          </Pressable>
        </View>

        {macros.map((m) => (
          <View key={m.id} style={styles.slotRow}>
            <Pressable onPress={() => toggleMacroEnabled(m.id)} style={{ flex: 1 }}>
              <Text style={styles.assetLine}>
                {m.enabled !== false ? '[ON] ' : '[OFF] '}
                {formatTime12Hour(m.hour, m.minute)} • {formatDaysMaskLabel(m.daysMask)} • {m.trigger || m.name}
              </Text>
            </Pressable>
            <Pressable onPress={() => deleteMacro(m.id)}>
              <Text style={{ color: '#F87171', fontSize: 11, fontWeight: '700' }}>Del</Text>
            </Pressable>
          </View>
        ))}

        <Text style={styles.cardTitle}>
          WORKFLOW RECORDER ({isRecordingWorkflow ? `RECORDING ${recordedDraftSteps.length} STEPS` : `${workflows.length} SAVED`})
        </Text>
        <View style={styles.row}>
          <TextInput
            value={workflowName}
            onChangeText={setWorkflowName}
            placeholder="Workflow name (e.g. College Login)"
            placeholderTextColor="#64748B"
            style={[styles.input, { flex: 1 }]}
          />
          <Pressable
            onPress={() => {
              if (!isRecordingWorkflow) {
                setWorkflowRecording(true);
                setStatusMsg('Recording taps & text across apps...');
              } else {
                saveRecordedWorkflow(workflowName || `Workflow ${workflows.length + 1}`);
                setWorkflowName('');
                setStatusMsg('Workflow saved!');
              }
            }}
            style={isRecordingWorkflow ? styles.primaryBtn : styles.secondaryBtn}
          >
            <Text style={isRecordingWorkflow ? styles.primaryBtnText : styles.secondaryBtnText}>
              {isRecordingWorkflow ? 'Stop & Save' : 'Record'}
            </Text>
          </Pressable>
        </View>

        {workflows.map((wf: any) => (
          <View key={wf.id} style={styles.slotRow}>
            <Text style={[styles.assetLine, { flex: 1 }]}>
              {wf.name || wf.workflowName} ({(wf.steps || wf.tasks || []).length} steps)
            </Text>
            <Pressable
              onPress={async () => {
                const res = await vortexGhostAgent.executeCommand(wf.name || wf.workflowName);
                setStatusMsg(res.replyText);
              }}
            >
              <Text style={{ color: '#34D399', fontSize: 11, fontWeight: '800' }}>Replay</Text>
            </Pressable>
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>AES-256 BRAIN BACKUP (STANDALONE PHONE SAFE • PC OPTIONAL)</Text>
        <TextInput
          value={backupPass}
          onChangeText={setBackupPass}
          placeholder="Encryption Passphrase"
          placeholderTextColor="#64748B"
          style={styles.input}
        />
        <TextInput
          value={pcHostUrl}
          onChangeText={setPcHostUrl}
          placeholder="http://192.168.1.100:8765"
          placeholderTextColor="#64748B"
          style={styles.input}
        />
        <TextInput
          value={pcSyncToken}
          onChangeText={setPcSyncToken}
          placeholder="PC Companion Auth Bearer Token (optional)"
          placeholderTextColor="#64748B"
          secureTextEntry
          style={styles.input}
        />
        <View style={styles.row}>
          <Pressable onPress={handleExportBrain} style={styles.secondaryBtn}>
            <Download size={15} color="#38BDF8" />
            <Text style={styles.secondaryBtnText}>Export .vortex</Text>
          </Pressable>
          <Pressable
            onPress={async () => {
              try {
                const picked = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
                if (picked.canceled || !picked.assets?.[0]) return;
                const ok = await importEncryptedBrainBackup(picked.assets[0].uri, backupPass);
                setStatusMsg(ok ? 'Encrypted Brain restored!' : 'Invalid backup or passphrase');
              } catch (e: any) {
                setStatusMsg(`Restore error: ${e?.message}`);
              }
            }}
            style={styles.secondaryBtn}
          >
            <Upload size={15} color="#34D399" />
            <Text style={[styles.secondaryBtnText, { color: '#34D399' }]}>Import .vortex</Text>
          </Pressable>
          <Pressable
            onPress={async () => {
              const res = await syncWithPcCompanion(pcHostUrl);
              setStatusMsg(res.ok ? `PC Synced ${res.syncedItems} items` : 'PC Companion offline');
            }}
            style={styles.secondaryBtn}
          >
            <CheckCircle2 size={15} color="#A78BFA" />
            <Text style={[styles.secondaryBtnText, { color: '#A78BFA' }]}>Sync PC LAN</Text>
          </Pressable>
          
        </View>
      </View>

      <Pressable onPress={() => setEvolveOpen(true)} style={styles.primaryBtn}>
        <Sparkles size={16} color="#000000" />
        <Text style={styles.primaryBtnText}>Open Self-Evolve, Live Tools & APK OTA</Text>
      </Pressable>

      <Modal visible={evolveOpen} animationType="slide" transparent>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.88)', justifyContent: 'flex-end' }}>
          <View style={{ height: '86%', backgroundColor: '#05070B', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 16 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <Text style={{ color: '#38BDF8', fontSize: 13, fontWeight: '800' }}>VORTEX SELF-EVOLVE & OTA</Text>
              <Pressable onPress={() => setEvolveOpen(false)}>
                <X size={20} color="#F8FAFC" />
              </Pressable>
            </View>
            <VortexSelfEvolveSheet onClose={() => setEvolveOpen(false)} />
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  content: { padding: 14, gap: 12, paddingBottom: 30 },
  banner: {
    backgroundColor: '#0F172A',
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#38BDF8',
  },
  bannerText: { color: '#34D399', fontSize: 12, fontWeight: '700' },
  card: {
    backgroundColor: '#05070B',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
    gap: 10,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { color: '#38BDF8', fontSize: 10, fontWeight: '800', letterSpacing: 1.1 },
  assetGrid: { gap: 4 },
  assetLine: { color: '#CBD5E1', fontSize: 12 },
  input: {
    backgroundColor: '#0A0D14',
    color: '#F8FAFC',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: '#1E293B',
    fontSize: 12,
  },
  slotRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  slotNum: { color: '#64748B', fontSize: 11, fontWeight: '800', width: 22 },
  slotStatus: { color: '#34D399', fontSize: 9, fontWeight: '800', width: 68, textAlign: 'right' },
  voiceRow: { flexDirection: 'row', gap: 6 },
  voiceChip: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#0A0D14',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  voiceChipActive: { backgroundColor: '#38BDF8', borderColor: '#38BDF8' },
  voiceText: { color: '#94A3B8', fontSize: 11, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 10 },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#38BDF8',
    paddingVertical: 11,
    borderRadius: 12,
  },
  primaryBtnText: { color: '#000000', fontSize: 12, fontWeight: '800' },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#0A0D14',
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  secondaryBtnText: { color: '#38BDF8', fontSize: 12, fontWeight: '700' },
});
