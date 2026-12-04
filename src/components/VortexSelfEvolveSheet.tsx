import React, { useEffect, useState } from 'react';
import {
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { WebView } from 'react-native-webview';
import {
  checkForLatestOtaRelease,
  CiWorkflowRunStatus,
  CrashLogItem,
  createAndVerifyLivePlugin,
  createEvolutionPlan,
  downloadAndInstallOtaApk,
  EvolutionPlan,
  EvolutionRevision,
  executeEvolutionPlanWithFallback,
  fetchCrashBlackboxLogs,
  generateAndVerifyPatch,
  getTargetGithubRepo,
  listEvolutionRevisions,
  listLivePlugins,
  LiveMicroPlugin,
  mergeEvolutionRevision,
  oneTapRollback,
  OtaReleaseInfo,
  pollLatestApkWorkflowRun,
  rollbackEvolutionRevision,
  setTargetGithubRepo,
  toggleLivePlugin,
  triggerApkBuildWorkflow,
} from '../engines/vortexSelfEvolve';

interface VortexSelfEvolveSheetProps {
  onClose: () => void;
}

type SheetTab = 'plan' | 'live' | 'crashes' | 'ota';

export function VortexSelfEvolveSheet({ onClose }: VortexSelfEvolveSheetProps) {
  const [activeTab, setActiveTab] = useState<SheetTab>('plan');
  const [repoSlug, setRepoSlug] = useState('Vortex-Gen/VORTEX.app');
  const [goalInput, setGoalInput] = useState('');
  const [currentPlan, setCurrentPlan] = useState<EvolutionPlan | null>(null);
  const [revisions, setRevisions] = useState<EvolutionRevision[]>([]);
  const [evolveLog, setEvolveLog] = useState('');
  const [busy, setBusy] = useState(false);

  const [pluginName, setPluginName] = useState('');
  const [pluginSpec, setPluginSpec] = useState('');
  const [plugins, setPlugins] = useState<LiveMicroPlugin[]>([]);
  const [activePluginHtml, setActivePluginHtml] = useState<string | null>(null);

  const [crashLogs, setCrashLogs] = useState<CrashLogItem[]>([]);
  const [selectedCrash, setSelectedCrash] = useState<CrashLogItem | null>(null);
  const [patchLog, setPatchLog] = useState('');

  const [otaRelease, setOtaRelease] = useState<OtaReleaseInfo | null>(null);
  const [ciRun, setCiRun] = useState<CiWorkflowRunStatus | null>(null);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [otaStatus, setOtaStatus] = useState('');

  const refreshAll = async () => {
    const [r, revs, plugs, logs, rel, run] = await Promise.all([
      getTargetGithubRepo(),
      listEvolutionRevisions(),
      listLivePlugins(),
      fetchCrashBlackboxLogs(),
      checkForLatestOtaRelease(),
      pollLatestApkWorkflowRun(),
    ]);
    setRepoSlug(r);
    setRevisions(revs);
    setPlugins(plugs);
    setCrashLogs(logs);
    if (logs.length > 0 && !selectedCrash) setSelectedCrash(logs[0]);
    setOtaRelease(rel);
    setCiRun(run);
  };

  useEffect(() => {
    refreshAll();
  }, []);

  const handleDraftPlan = async () => {
    if (!goalInput.trim() || busy) return;
    setBusy(true);
    setEvolveLog('Creating read-only architecture plan...');
    try {
      await setTargetGithubRepo(repoSlug);
      const plan = await createEvolutionPlan(goalInput, (m) => setEvolveLog((p) => `${p}\n${m}`));
      setCurrentPlan(plan);
    } catch (e: any) {
      setEvolveLog(`Plan error: ${e?.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleExecutePlan = async () => {
    if (!currentPlan || busy) return;
    setBusy(true);
    setEvolveLog('Snapshotting files & executing on safe branch...');
    try {
      await executeEvolutionPlanWithFallback(currentPlan, (m) => setEvolveLog((p) => `${p}\n${m}`));
      setCurrentPlan(null);
      setGoalInput('');
      await refreshAll();
    } catch (e: any) {
      setEvolveLog((p) => `${p}\nExecution error: ${e?.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleMergeRevision = async (revId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await mergeEvolutionRevision(revId, (m) => setEvolveLog(m));
      await refreshAll();
    } catch (e: any) {
      setEvolveLog(`Merge error: ${e?.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleRollbackRevision = async (revId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await rollbackEvolutionRevision(revId, (m) => setEvolveLog(m));
      await refreshAll();
    } catch (e: any) {
      setEvolveLog(`Fallback error: ${e?.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleBuildLivePlugin = async () => {
    if (!pluginSpec.trim() || busy) return;
    setBusy(true);
    setEvolveLog('Synthesizing live micro-plugin...');
    try {
      const p = await createAndVerifyLivePlugin(pluginName || 'Vortex Tool', pluginSpec, (m) => setEvolveLog(m));
      setPluginName('');
      setPluginSpec('');
      await refreshAll();
      setActivePluginHtml(p.htmlBundle);
    } catch (e: any) {
      setEvolveLog(`Plugin error: ${e?.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleGeneratePatch = async () => {
    if (!selectedCrash || busy) return;
    setBusy(true);
    setPatchLog('Initializing 2-stage verification pipeline...');
    try {
      await generateAndVerifyPatch(selectedCrash.id, (msg) => setPatchLog((prev) => `${prev}\n${msg}`));
      await refreshAll();
    } catch (e: any) {
      setPatchLog((prev) => `${prev}\nError: ${e?.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleCrashRollback = async () => {
    if (!selectedCrash) return;
    await oneTapRollback(selectedCrash.id);
    setPatchLog('Rolled back patch successfully.');
    await refreshAll();
  };

  const handleTriggerApkBuild = async () => {
    setOtaStatus('Dispatching build-apk.yml on GitHub Actions...');
    try {
      await triggerApkBuildWorkflow('main');
      setOtaStatus('APK build dispatched! Refreshing CI status...');
      const run = await pollLatestApkWorkflowRun();
      setCiRun(run);
    } catch (e: any) {
      setOtaStatus(`CI trigger error: ${e?.message}`);
    }
  };

  const handleInstallOta = async () => {
    if (!otaRelease?.apkUrl) return;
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
        {(
          [
            { id: 'plan', label: 'Plan+Evolve' },
            { id: 'live', label: `Tools(${plugins.length})` },
            { id: 'crashes', label: `Crashes(${crashLogs.length})` },
            { id: 'ota', label: 'APK+OTA' },
          ] as Array<{ id: SheetTab; label: string }>
        ).map((t) => (
          <Pressable
            key={t.id}
            onPress={() => setActiveTab(t.id)}
            style={[styles.tabBtn, activeTab === t.id && styles.tabBtnActive]}
          >
            <Text style={[styles.tabText, activeTab === t.id && styles.tabTextActive]}>
              {t.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {activeTab === 'plan' ? (
        <ScrollView style={styles.tabContent} contentContainerStyle={{ gap: 10, paddingBottom: 20 }}>
          <Text style={styles.sectionHeader}>1. TARGET REPO & FEATURE / FIX GOAL</Text>
          <TextInput
            value={repoSlug}
            onChangeText={setRepoSlug}
            placeholder="owner/repo"
            placeholderTextColor="#64748B"
            style={styles.input}
          />
          <TextInput
            value={goalInput}
            onChangeText={setGoalInput}
            placeholder="Describe new feature or fix (e.g., Add Pomodoro timer tab in Learning Studio)"
            placeholderTextColor="#64748B"
            multiline
            style={[styles.input, { minHeight: 72 }]}
          />
          <Pressable onPress={handleDraftPlan} disabled={busy} style={[styles.primaryBtn, busy && { opacity: 0.5 }]}>
            <Text style={styles.primaryBtnText}>Step 1: Generate Safe Plan (No Overwrite)</Text>
          </Pressable>

          {currentPlan ? (
            <View style={styles.inspectBox}>
              <View style={styles.rowBetween}>
                <Text style={styles.inspectTitle}>PROPOSED PLAN</Text>
                <Text style={styles.riskBadge}>RISK: {currentPlan.riskLevel}</Text>
              </View>
              <Text style={styles.mutedText}>{currentPlan.summary}</Text>
              {currentPlan.files.map((f, idx) => (
                <Text key={idx} style={styles.fileLine}>
                  [{f.action.toUpperCase()}] {f.path} — {f.reason}
                </Text>
              ))}
              <View style={styles.row}>
                <Pressable onPress={handleExecutePlan} disabled={busy} style={styles.approveBtn}>
                  <Text style={styles.primaryBtnText}>Step 2: Snapshot & Apply Branch</Text>
                </Pressable>
                <Pressable onPress={() => setCurrentPlan(null)} style={styles.dangerBtn}>
                  <Text style={styles.dangerBtnText}>Discard</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {evolveLog ? (
            <View style={styles.diffBox}>
              <Text style={styles.diffTitle}>EVOLUTION ENGINE LOG</Text>
              <Text style={styles.diffContent}>{evolveLog}</Text>
            </View>
          ) : null}

          <Text style={styles.sectionHeader}>REVISION HISTORY & 1-TAP FALLBACK ({revisions.length})</Text>
          {revisions.map((rev) => (
            <View key={rev.id} style={styles.inspectBox}>
              <View style={styles.rowBetween}>
                <Text style={styles.inspectTitle} numberOfLines={1}>{rev.goal}</Text>
                <Text style={styles.statusChip}>{rev.status}</Text>
              </View>
              <Text style={styles.inspectStack}>{rev.branchName}</Text>
              <View style={styles.row}>
                {rev.prUrl ? (
                  <Pressable onPress={() => Linking.openURL(rev.prUrl)} style={styles.secondaryBtn}>
                    <Text style={styles.secondaryBtnText}>Open PR</Text>
                  </Pressable>
                ) : null}
                {rev.status === 'APPLIED_BRANCH' ? (
                  <Pressable onPress={() => handleMergeRevision(rev.id)} style={styles.approveBtn}>
                    <Text style={styles.primaryBtnText}>Merge</Text>
                  </Pressable>
                ) : null}
                {rev.status !== 'ROLLED_BACK' ? (
                  <Pressable onPress={() => handleRollbackRevision(rev.id)} style={styles.dangerBtn}>
                    <Text style={styles.dangerBtnText}>1-Tap Fallback</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ))}
        </ScrollView>
      ) : null}

      {activeTab === 'live' ? (
        <ScrollView style={styles.tabContent} contentContainerStyle={{ gap: 10, paddingBottom: 20 }}>
          <Text style={styles.sectionHeader}>INSTANT IN-APP MICRO-TOOLS (NO REBUILD NEEDED)</Text>
          <TextInput
            value={pluginName}
            onChangeText={setPluginName}
            placeholder="Tool name (e.g. Base64 & JWT Inspector)"
            placeholderTextColor="#64748B"
            style={styles.input}
          />
          <TextInput
            value={pluginSpec}
            onChangeText={setPluginSpec}
            placeholder="Describe tool UI and behavior..."
            placeholderTextColor="#64748B"
            multiline
            style={[styles.input, { minHeight: 68 }]}
          />
          <Pressable onPress={handleBuildLivePlugin} disabled={busy} style={styles.primaryBtn}>
            <Text style={styles.primaryBtnText}>Verify & Install Live Micro-Tool</Text>
          </Pressable>
          {plugins.map((p) => (
            <View key={p.id} style={styles.inspectBox}>
              <View style={styles.rowBetween}>
                <Text style={styles.inspectTitle}>{p.name}</Text>
                <Text style={styles.statusChip}>{p.enabled ? 'ACTIVE' : 'DISABLED'}</Text>
              </View>
              <Text style={styles.mutedText}>{p.description}</Text>
              <View style={styles.row}>
                <Pressable
                  onPress={() => setActivePluginHtml(p.htmlBundle)}
                  disabled={!p.enabled}
                  style={[styles.primaryBtn, !p.enabled && { opacity: 0.4 }]}
                >
                  <Text style={styles.primaryBtnText}>Launch Tool</Text>
                </Pressable>
                <Pressable
                  onPress={async () => {
                    await toggleLivePlugin(p.id, !p.enabled);
                    await refreshAll();
                  }}
                  style={styles.dangerBtn}
                >
                  <Text style={styles.dangerBtnText}>{p.enabled ? 'Fallback Off' : 'Enable'}</Text>
                </Pressable>
              </View>
            </View>
          ))}
        </ScrollView>
      ) : null}

      {activeTab === 'crashes' ? (
        <ScrollView style={styles.tabContent} contentContainerStyle={{ gap: 10, paddingBottom: 20 }}>
          <Text style={styles.sectionHeader}>CRASH BLACKBOX LOGS</Text>
          {crashLogs.length === 0 ? (
            <Text style={styles.mutedText}>No runtime crashes recorded in blackbox.</Text>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 54 }}>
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
              <Text style={styles.inspectStack} numberOfLines={4}>{selectedCrash.stackTrace}</Text>
              <View style={styles.row}>
                <Pressable onPress={handleGeneratePatch} style={styles.primaryBtn}>
                  <Text style={styles.primaryBtnText}>Generate & Verify Patch</Text>
                </Pressable>
                <Pressable onPress={handleCrashRollback} style={styles.dangerBtn}>
                  <Text style={styles.dangerBtnText}>1-Tap Rollback</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
          {patchLog ? (
            <View style={styles.diffBox}>
              <Text style={styles.diffTitle}>VERIFICATION & PATCH STREAM</Text>
              <Text style={styles.diffContent}>{patchLog}</Text>
            </View>
          ) : null}
        </ScrollView>
      ) : null}

      {activeTab === 'ota' ? (
        <ScrollView style={styles.tabContent} contentContainerStyle={{ gap: 12, paddingBottom: 20 }}>
          <Text style={styles.sectionHeader}>CLOUD APK BUILD PIPELINE (GITHUB ACTIONS)</Text>
          <View style={styles.inspectBox}>
            <Text style={styles.inspectTitle}>
              Latest CI Run: {ciRun ? `${ciRun.status.toUpperCase()} (${ciRun.conclusion || 'running'})` : 'Not fetched'}
            </Text>
            <View style={styles.row}>
              <Pressable onPress={handleTriggerApkBuild} style={styles.primaryBtn}>
                <Text style={styles.primaryBtnText}>Trigger .APK Build</Text>
              </Pressable>
              <Pressable onPress={refreshAll} style={styles.secondaryBtn}>
                <Text style={styles.secondaryBtnText}>Refresh Status</Text>
              </Pressable>
            </View>
            {ciRun?.htmlUrl ? (
              <Pressable onPress={() => Linking.openURL(ciRun.htmlUrl)} style={styles.secondaryBtn}>
                <Text style={styles.secondaryBtnText}>View Live Build Logs</Text>
              </Pressable>
            ) : null}
          </View>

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
              <Pressable
                onPress={handleInstallOta}
                disabled={!otaRelease.apkUrl}
                style={[styles.approveBtn, !otaRelease.apkUrl && { opacity: 0.45 }]}
              >
                <Text style={styles.primaryBtnText}>
                  {otaRelease.apkUrl ? 'Download & Install APK Update' : 'No APK Asset in Release'}
                </Text>
              </Pressable>
            </View>
          ) : (
            <Text style={styles.mutedText}>No GitHub release found yet. Trigger an APK build above or publish a release.</Text>
          )}
        </ScrollView>
      ) : null}

      <Modal visible={activePluginHtml !== null} animationType="slide">
        <View style={{ flex: 1, backgroundColor: '#000000' }}>
          <View style={styles.pluginModalHeader}>
            <Text style={styles.inspectTitle}>VORTEX LIVE MICRO-TOOL SANDBOX</Text>
            <Pressable onPress={() => setActivePluginHtml(null)} style={styles.dangerBtn}>
              <Text style={styles.dangerBtnText}>Close</Text>
            </Pressable>
          </View>
          {activePluginHtml ? (
            <WebView
              source={{ html: activePluginHtml }}
              originWhitelist={['*']}
              javaScriptEnabled={true}
              domStorageEnabled={true}
              style={{ flex: 1, backgroundColor: '#000000' }}
            />
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

export default VortexSelfEvolveSheet;

const styles = StyleSheet.create({
  container: { flex: 1, gap: 12 },
  tabRow: { flexDirection: 'row', backgroundColor: '#0A0D14', borderRadius: 12, padding: 4, borderWidth: 1, borderColor: '#1E293B', gap: 4 },
  tabBtn: { flex: 1, paddingVertical: 9, alignItems: 'center', borderRadius: 9 },
  tabBtnActive: { backgroundColor: '#38BDF8' },
  tabText: { color: '#94A3B8', fontSize: 10.5, fontWeight: '700' },
  tabTextActive: { color: '#000000', fontWeight: '800' },
  tabContent: { flex: 1 },
  sectionHeader: { color: '#38BDF8', fontSize: 10, fontWeight: '800', letterSpacing: 1.1 },
  mutedText: { color: '#94A3B8', fontSize: 12 },
  input: { backgroundColor: '#0A0D14', color: '#F8FAFC', borderRadius: 12, padding: 10, borderWidth: 1, borderColor: '#1E293B', fontSize: 12 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  riskBadge: { color: '#FBBF24', fontSize: 10, fontWeight: '800' },
  statusChip: { color: '#34D399', fontSize: 10, fontWeight: '800' },
  fileLine: { color: '#CBD5E1', fontSize: 11 },
  logPill: { backgroundColor: '#0A0D14', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: '#1E293B', marginRight: 8 },
  logPillActive: { backgroundColor: '#38BDF8', borderColor: '#38BDF8' },
  logPillText: { color: '#F8FAFC', fontSize: 11, fontWeight: '700' },
  inspectBox: { backgroundColor: '#0A0D14', borderRadius: 12, padding: 12, borderWidth: 1, borderColor: '#1E293B', gap: 8 },
  inspectTitle: { color: '#F8FAFC', fontSize: 13, fontWeight: '800', flex: 1 },
  inspectStack: { color: '#94A3B8', fontSize: 11, fontFamily: 'monospace' },
  row: { flexDirection: 'row', gap: 8 },
  primaryBtn: { flex: 1, backgroundColor: '#38BDF8', paddingVertical: 11, paddingHorizontal: 10, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  approveBtn: { flex: 1, backgroundColor: '#34D399', paddingVertical: 11, paddingHorizontal: 10, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { color: '#000000', fontSize: 11.5, fontWeight: '800' },
  secondaryBtn: { backgroundColor: '#0F172A', paddingHorizontal: 12, paddingVertical: 11, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#1E293B' },
  secondaryBtnText: { color: '#38BDF8', fontSize: 11.5, fontWeight: '700' },
  dangerBtn: { backgroundColor: '#7F1D1D', paddingHorizontal: 12, paddingVertical: 11, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  dangerBtnText: { color: '#FCA5A5', fontSize: 11.5, fontWeight: '800' },
  diffBox: { backgroundColor: '#05070B', borderRadius: 12, padding: 12, borderWidth: 1, borderColor: '#38BDF8', gap: 6 },
  diffTitle: { color: '#38BDF8', fontSize: 11, fontWeight: '800' },
  diffContent: { color: '#E2E8F0', fontSize: 11, fontFamily: 'monospace' },
  progressBarBg: { height: 6, backgroundColor: '#1E293B', borderRadius: 3, overflow: 'hidden' },
  progressBarFill: { height: '100%', backgroundColor: '#34D399' },
  statusText: { color: '#34D399', fontSize: 11, fontWeight: '700' },
  pluginModalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 14, backgroundColor: '#05070B', borderBottomWidth: 1, borderBottomColor: '#1E293B' },
});
