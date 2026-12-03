import React, { useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  checkForLatestOtaRelease,
  downloadAndInstallOtaApk,
  fetchCrashBlackboxLogs,
  generateAndVerifyPatch,
  oneTapRollback,
  CrashLogItem,
  OtaReleaseInfo,
} from '../engines/vortexSelfEvolve';

interface VortexSelfEvolveSheetProps {
  onClose: () => void;
}

export function VortexSelfEvolveSheet({ onClose }: VortexSelfEvolveSheetProps) {
  const [activeTab, setActiveTab] = useState<'evolve' | 'ota'>('evolve');
  const [crashLogs, setCrashLogs] = useState<CrashLogItem[]>([]);
  const [selectedCrash, setSelectedCrash] = useState<CrashLogItem | null>(null);
  const [patchLog, setPatchLog] = useState('');
  const [otaRelease, setOtaRelease] = useState<OtaReleaseInfo | null>(null);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [otaStatus, setOtaStatus] = useState('');

  const refreshLogs = async () => {
    const logs = await fetchCrashBlackboxLogs();
    setCrashLogs(logs);
    if (logs.length > 0 && !selectedCrash) {
      setSelectedCrash(logs[0]);
    }
  };

  useEffect(() => {
    refreshLogs();
    checkForLatestOtaRelease().then((rel) => setOtaRelease(rel));
  }, []);

  const handleGeneratePatch = async () => {
    if (!selectedCrash) return;
    setPatchLog('Initializing 2-stage verification pipeline...');
    try {
      await generateAndVerifyPatch(selectedCrash.id, (msg) => setPatchLog((prev) => prev + '\n' + msg));
      await refreshLogs();
    } catch (e: any) {
      setPatchLog((prev) => prev + '\nError: ' + e?.message);
    }
  };

  const handleRollback = async () => {
    if (!selectedCrash) return;
    await oneTapRollback(selectedCrash.id);
    setPatchLog('Rolled back patch successfully.');
    await refreshLogs();
  };

  const handleInstallOta = async () => {
    if (!otaRelease || !otaRelease.apkUrl) return;
    setOtaStatus('Downloading update APK...');
    try {
      await downloadAndInstallOtaApk(otaRelease.apkUrl, (progress) => {
        setDownloadProgress(progress);
        setOtaStatus(`Downloading: ${Math.round(progress * 100)}%`);
      });
      setOtaStatus('Triggering native APK installer...');
    } catch (e: any) {
      setOtaStatus(`Update error: ${e?.message}`);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.tabRow}>
        <Pressable
          onPress={() => setActiveTab('evolve')}
          style={[styles.tabBtn, activeTab === 'evolve' && styles.tabBtnActive]}
        >
          <Text style={[styles.tabText, activeTab === 'evolve' && styles.tabTextActive]}>
            Code Self-Evolve ({crashLogs.length})
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setActiveTab('ota')}
          style={[styles.tabBtn, activeTab === 'ota' && styles.tabBtnActive]}
        >
          <Text style={[styles.tabText, activeTab === 'ota' && styles.tabTextActive]}>
            APK Self-Update
          </Text>
        </Pressable>
      </View>

      {activeTab === 'evolve' ? (
        <ScrollView style={styles.tabContent} contentContainerStyle={{ gap: 10 }}>
          <Text style={styles.sectionHeader}>CRASH BLACKBOX LOGS</Text>
          {crashLogs.length === 0 ? (
            <Text style={styles.mutedText}>No runtime crashes recorded in blackbox.</Text>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 70 }}>
              {crashLogs.map((log) => {
                const sel = selectedCrash?.id === log.id;
                return (
                  <Pressable
                    key={log.id}
                    onPress={() => setSelectedCrash(log)}
                    style={[styles.logPill, sel && styles.logPillActive]}
                  >
                    <Text style={[styles.logPillText, sel && { color: '#000000' }]}>
                      {log.sourceModule || 'App'} ({log.patchStatus})
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          {selectedCrash ? (
            <View style={styles.inspectBox}>
              <Text style={styles.inspectTitle}>{selectedCrash.errorMessage}</Text>
              <Text style={styles.inspectStack} numberOfLines={4}>
                {selectedCrash.stackTrace}
              </Text>
              <View style={styles.row}>
                <Pressable onPress={handleGeneratePatch} style={styles.primaryBtn}>
                  <Text style={styles.primaryBtnText}>Generate & Verify Patch</Text>
                </Pressable>
                <Pressable onPress={handleRollback} style={styles.dangerBtn}>
                  <Text style={styles.dangerBtnText}>1-Tap Rollback</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {patchLog ? (
            <View style={styles.diffBox}>
              <Text style={styles.diffTitle}>VERIFICATION & PATCH STREAM</Text>
              <Text style={styles.diffContent}>{patchLog}</Text>
              {selectedCrash?.patchDiff ? (
                <Text style={[styles.diffContent, { color: '#34D399', marginTop: 6 }]}>
                  {selectedCrash.patchDiff}
                </Text>
              ) : null}
            </View>
          ) : null}
        </ScrollView>
      ) : (
        <ScrollView style={styles.tabContent} contentContainerStyle={{ gap: 12 }}>
          <Text style={styles.sectionHeader}>GITHUB OTA RELEASE INSPECTOR</Text>
          {otaRelease ? (
            <View style={styles.inspectBox}>
              <Text style={styles.inspectTitle}>Latest Tag: {otaRelease.tagName}</Text>
              <Text style={styles.inspectStack}>{otaRelease.name}</Text>
              <Text style={styles.mutedText}>{otaRelease.body}</Text>
              <Text style={styles.mutedText}>
                Size: {(otaRelease.downloadSize / (1024 * 1024)).toFixed(2)} MB
              </Text>

              {downloadProgress > 0 && downloadProgress < 1 ? (
                <View style={styles.progressBarBg}>
                  <View style={[styles.progressBarFill, { width: `${downloadProgress * 100}%` }]} />
                </View>
              ) : null}

              {otaStatus ? <Text style={styles.statusText}>{otaStatus}</Text> : null}

              <Pressable onPress={handleInstallOta} style={styles.primaryBtn}>
                <Text style={styles.primaryBtnText}>Download & Install APK Update</Text>
              </Pressable>
            </View>
          ) : (
            <Text style={styles.mutedText}>Checking GitHub for latest release...</Text>
          )}
        </ScrollView>
      )}
    </View>
  );
}

export default VortexSelfEvolveSheet;

const styles = StyleSheet.create({
  container: { flex: 1, gap: 12 },
  tabRow: { flexDirection: 'row', backgroundColor: '#0A0D14', borderRadius: 12, padding: 4, borderWidth: 1, borderColor: '#1E293B' },
  tabBtn: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 10 },
  tabBtnActive: { backgroundColor: '#38BDF8' },
  tabText: { color: '#94A3B8', fontSize: 12, fontWeight: '700' },
  tabTextActive: { color: '#000000', fontWeight: '800' },
  tabContent: { flex: 1 },
  sectionHeader: { color: '#38BDF8', fontSize: 10, fontWeight: '800', letterSpacing: 1.1 },
  mutedText: { color: '#94A3B8', fontSize: 12 },
  logPill: { backgroundColor: '#0A0D14', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: '#1E293B', marginRight: 8 },
  logPillActive: { backgroundColor: '#38BDF8', borderColor: '#38BDF8' },
  logPillText: { color: '#F8FAFC', fontSize: 11, fontWeight: '700' },
  inspectBox: { backgroundColor: '#0A0D14', borderRadius: 12, padding: 12, borderWidth: 1, borderColor: '#1E293B', gap: 8 },
  inspectTitle: { color: '#F8FAFC', fontSize: 13, fontWeight: '800' },
  inspectStack: { color: '#94A3B8', fontSize: 11, fontFamily: 'monospace' },
  row: { flexDirection: 'row', gap: 10 },
  primaryBtn: { flex: 1, backgroundColor: '#38BDF8', paddingVertical: 12, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { color: '#000000', fontSize: 12, fontWeight: '800' },
  dangerBtn: { backgroundColor: '#7F1D1D', paddingHorizontal: 14, paddingVertical: 12, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  dangerBtnText: { color: '#FCA5A5', fontSize: 12, fontWeight: '800' },
  diffBox: { backgroundColor: '#05070B', borderRadius: 12, padding: 12, borderWidth: 1, borderColor: '#38BDF8', gap: 6 },
  diffTitle: { color: '#38BDF8', fontSize: 11, fontWeight: '800' },
  diffContent: { color: '#E2E8F0', fontSize: 11, fontFamily: 'monospace' },
  progressBarBg: { height: 6, backgroundColor: '#1E293B', borderRadius: 3, overflow: 'hidden' },
  progressBarFill: { height: '100%', backgroundColor: '#34D399' },
  statusText: { color: '#34D399', fontSize: 11, fontWeight: '700' },
});
