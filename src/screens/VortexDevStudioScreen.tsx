import * as FileSystem from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import { CheckCircle2, Code2, Cpu, FolderGit2, Play, Plus, Upload, X } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  DeviceEventEmitter,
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
  approveAndLaunchAutonomousBuild,
  compileMasterBlueprint,
  createDiscoveryProject,
  ProjectBlueprint,
  pushProjectToGithubAndMonitorCi,
} from '../engines/vortexDevTeamEngine';
import { injectWebViewErrorBridge } from '../engines/vortexSandboxVerifier';
import {
  getProjectAssets,
  getProjectFiles,
  getProjectTasks,
  listProjects,
  ProjectTask,
  VortexProject,
} from '../db/vortexSqliteRag';
import { VortexSelfEvolveSheet } from '../components/VortexSelfEvolveSheet';

export const VortexDevStudioScreen: React.FC = () => {
  const [projects, setProjects] = useState<VortexProject[]>([]);
  const [activeProject, setActiveProject] = useState<VortexProject | null>(null);
  const [tasks, setTasks] = useState<ProjectTask[]>([]);
  const [files, setFiles] = useState<Array<{ filePath: string; content: string; verified: number }>>([]);
  const [assetsCount, setAssetsCount] = useState(0);

  const [newName, setNewName] = useState('');
  const [newIdea, setNewIdea] = useState('');
  const [newStack, setNewStack] = useState('HTML5 / Three.js / WebGL Mobile Game');
  const [discoveryNotes, setDiscoveryNotes] = useState('60fps touch controls, pure OLED #000000 aesthetic, offline single-bundle');
  const [statusLog, setStatusLog] = useState('');
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [codeViewerOpen, setCodeViewerOpen] = useState(false);
  const [selfEvolveOpen, setSelfEvolveOpen] = useState(false);

  const refreshAll = async (selectId?: string) => {
    const all = await listProjects();
    setProjects(all);
    const chosen = all.find((p) => p.id === (selectId || activeProject?.id)) || all[0] || null;
    setActiveProject(chosen);
    if (chosen) {
      setTasks(await getProjectTasks(chosen.id));
      setFiles(await getProjectFiles(chosen.id));
      const a = await getProjectAssets(chosen.id);
      setAssetsCount(a.length);
    }
  };

  useEffect(() => {
    refreshAll();
    const sub = DeviceEventEmitter.addListener('onDevWorkerProgress', (evt: any) => {
      if (evt?.projectId) {
        setStatusLog(`[Worker ${evt.step}/${evt.total}] ${evt.state}: ${evt.taskId || ''}`);
      }
    });
    return () => sub.remove();
  }, []);

  const handleCreateProject = async () => {
    if (!newName.trim() || !newIdea.trim()) return;
    const proj = await createDiscoveryProject(newName, newIdea, newStack);
    setNewName('');
    setNewIdea('');
    await refreshAll(proj.id);
  };

  const handleCompileBlueprint = async () => {
    if (!activeProject) return;
    setStatusLog('Chief Architect compiling blueprint...');
    await compileMasterBlueprint(activeProject, discoveryNotes);
    setStatusLog('Blueprint ready. Review and approve to start build.');
    await refreshAll(activeProject.id);
  };

  const handleApproveBuild = async () => {
    if (!activeProject) return;
    await approveAndLaunchAutonomousBuild(activeProject.id, (msg) => setStatusLog(msg));
    await refreshAll(activeProject.id);
  };

  const handleLaunchPreview = () => {
    const htmlFile = files.find((f) => f.filePath.endsWith('.html'));
    const jsFiles = files.filter((f) => f.filePath.endsWith('.js')).map((f) => f.content).join('\n');
    const cssFiles = files.filter((f) => f.filePath.endsWith('.css')).map((f) => f.content).join('\n');

    let doc: string;
    if (htmlFile) {
      doc = htmlFile.content
        .replace(/<link[^>]+href=["'][^"']+\.css["'][^>]*>/gi, '')
        .replace(/<script[^>]+src=["'][^"']+\.js["'][^>]*><\/script>/gi, '');
      if (cssFiles) {
        doc = doc.includes('</head>')
          ? doc.replace('</head>', `<style>${cssFiles}</style></head>`)
          : `<style>${cssFiles}</style>${doc}`;
      }
      if (jsFiles) {
        doc = doc.includes('</body>')
          ? doc.replace('</body>', `<script>${jsFiles}</script></body>`)
          : `${doc}<script>${jsFiles}</script>`;
      }
    } else {
      doc = `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{background:#000;color:#38BDF8;font-family:sans-serif;padding:20px}${cssFiles}</style></head><body><h2>${activeProject?.name}</h2><script>${jsFiles}</script></body></html>`;
    }
    setPreviewHtml(injectWebViewErrorBridge(doc));
  };

  const handleGithubPush = async () => {
    if (!activeProject) return;
    const pat = (await SecureStore.getItemAsync('vortex_github_pat_v5')) || '';
    if (!pat) {
      setStatusLog('Add GitHub PAT in Vault & OS Control first.');
      return;
    }
    try {
      await pushProjectToGithubAndMonitorCi(activeProject.id, pat, activeProject.slug, (m) =>
        setStatusLog(m)
      );
      await refreshAll(activeProject.id);
    } catch (e: any) {
      setStatusLog(`GitHub error: ${e?.message}`);
    }
  };

  const blueprint: ProjectBlueprint | null = React.useMemo(() => {
    if (!activeProject?.blueprintJson || activeProject.blueprintJson === '{}') return null;
    try {
      return JSON.parse(activeProject.blueprintJson);
    } catch {
      return null;
    }
  }, [activeProject]);

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={styles.cardTitle}>NEW ISOLATED PROJECT & NAMESPACE</Text>
          <Pressable onPress={() => setSelfEvolveOpen(true)} style={styles.evolveBtn}>
            <Cpu size={13} color="#38BDF8" />
            <Text style={styles.evolveBtnText}>Self-Evolve Sheet</Text>
          </Pressable>
        </View>
        <TextInput
          value={newName}
          onChangeText={setNewName}
          placeholder="Project Name (e.g., Cyber Drift 3D)"
          placeholderTextColor="#64748B"
          style={styles.input}
        />
        <TextInput
          value={newStack}
          onChangeText={setNewStack}
          placeholder="Tech Stack"
          placeholderTextColor="#64748B"
          style={styles.input}
        />
        <TextInput
          value={newIdea}
          onChangeText={newIdea => setNewIdea(newIdea)}
          placeholder="Describe game mechanics, UI, or app features..."
          placeholderTextColor="#64748B"
          multiline
          style={[styles.input, { minHeight: 64 }]}
        />
        <Pressable onPress={handleCreateProject} style={styles.primaryBtn}>
          <Plus size={16} color="#000000" />
          <Text style={styles.primaryBtnText}>Initialize Isolated Workspace</Text>
        </Pressable>
      </View>

      {projects.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {projects.map((p) => {
            const selected = p.id === activeProject?.id;
            return (
              <Pressable
                key={p.id}
                onPress={() => refreshAll(p.id)}
                style={[styles.projPill, selected && styles.projPillActive]}
              >
                <Code2 size={14} color={selected ? '#000000' : '#38BDF8'} />
                <Text style={[styles.projPillText, selected && { color: '#000000' }]}>{p.name}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {activeProject ? (
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.projHeading}>{activeProject.name}</Text>
            <Text style={styles.statusBadge}>{activeProject.status}</Text>
          </View>

          {statusLog ? <Text style={styles.logLine}>{statusLog}</Text> : null}

          {activeProject.status === 'DISCOVERY' ? (
            <>
              <TextInput
                value={discoveryNotes}
                onChangeText={setDiscoveryNotes}
                placeholder="Architecture constraints & controls..."
                placeholderTextColor="#64748B"
                multiline
                style={styles.input}
              />
              <Pressable onPress={handleCompileBlueprint} style={styles.primaryBtn}>
                <Text style={styles.primaryBtnText}>Compile Master Blueprint</Text>
              </Pressable>
            </>
          ) : null}

          {blueprint ? (
            <View style={styles.bpBox}>
              <Text style={styles.bpTitle}>MASTER BLUEPRINT GATE</Text>
              <Text style={styles.bpSummary}>{blueprint.summary}</Text>
              <Text style={styles.bpMeta}>
                Files: {blueprint.fileTree.join(', ')} | Assets Provisioned: {assetsCount}
              </Text>
              {activeProject.status === 'AWAITING_APPROVAL' ? (
                <Pressable onPress={handleApproveBuild} style={styles.approveBtn}>
                  <CheckCircle2 size={16} color="#000000" />
                  <Text style={styles.primaryBtnText}>Approve & Start Autonomous Build</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {tasks.length > 0 ? (
            <View style={styles.taskList}>
              <Text style={styles.cardTitle}>6-AGENT EXECUTION QUEUE</Text>
              {tasks.map((t) => (
                <View key={t.id} style={styles.taskRow}>
                  <Text style={styles.taskRole}>{t.agentRole}</Text>
                  <Text style={styles.taskTitle}>{t.title}</Text>
                  <Text
                    style={[
                      styles.taskStatus,
                      t.status === 'COMPLETED' && { color: '#34D399' },
                      t.status === 'FAILED' && { color: '#F87171' },
                    ]}
                  >
                    {t.status}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

          {files.length > 0 ? (
            <View style={styles.row}>
              <Pressable onPress={handleLaunchPreview} style={styles.primaryBtn}>
                <Play size={16} color="#000000" />
                <Text style={styles.primaryBtnText}>Live Preview ({files.length} files)</Text>
              </Pressable>
              <Pressable onPress={() => setCodeViewerOpen(true)} style={styles.secondaryBtn}>
                <Code2 size={16} color="#34D399" />
                <Text style={[styles.secondaryBtnText, { color: '#34D399' }]}>View Code</Text>
              </Pressable>
              <Pressable onPress={handleGithubPush} style={styles.secondaryBtn}>
                <FolderGit2 size={16} color="#38BDF8" />
                <Text style={styles.secondaryBtnText}>Push GitHub</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}

      <Modal visible={previewHtml !== null} animationType="slide">
        <View style={styles.previewModal}>
          <View style={styles.previewHeader}>
            <Text style={styles.previewTitle}>VORTEX LIVE SANDBOX</Text>
            <Pressable onPress={() => setPreviewHtml(null)} style={styles.closeBtn}>
              <X size={20} color="#F8FAFC" />
            </Pressable>
          </View>
          {previewHtml ? (
            <WebView
              source={{ html: previewHtml }}
              originWhitelist={['*']}
              javaScriptEnabled={true}
              domStorageEnabled={true}
              onMessage={(e) => setStatusLog(`Sandbox: ${e.nativeEvent.data}`)}
              style={{ flex: 1, backgroundColor: '#000000' }}
            />
          ) : null}
        </View>
      </Modal>

      <Modal visible={selfEvolveOpen} animationType="slide" transparent>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'flex-end' }}>
          <View style={{ height: '80%', backgroundColor: '#05070B', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 16 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <Text style={{ color: '#38BDF8', fontSize: 13, fontWeight: '800' }}>VORTEX SELF-EVOLVE ENGINE</Text>
              <Pressable onPress={() => setSelfEvolveOpen(false)}>
                <X size={20} color="#F8FAFC" />
              </Pressable>
            </View>
            <VortexSelfEvolveSheet onClose={() => setSelfEvolveOpen(false)} />
          </View>
        </View>
      </Modal>

      <Modal visible={codeViewerOpen} animationType="slide">
        <View style={styles.previewModal}>
          <View style={styles.previewHeader}>
            <Text style={styles.previewTitle}>GENERATED FILES ({files.length})</Text>
            <Pressable onPress={() => setCodeViewerOpen(false)} style={styles.closeBtn}>
              <X size={20} color="#F8FAFC" />
            </Pressable>
          </View>
          <ScrollView style={{ flex: 1, padding: 14 }}>
            {files.map((f) => (
              <View key={f.filePath} style={[styles.bpBox, { marginBottom: 12 }]}>
                <Text style={styles.bpTitle}>{f.filePath} {f.verified ? '• VERIFIED' : '• UNVERIFIED'}</Text>
                <Text style={{ color: '#E2E8F0', fontSize: 11, fontFamily: 'monospace' }}>{f.content}</Text>
              </View>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  content: { padding: 14, gap: 12 },
  card: {
    backgroundColor: '#05070B',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
    gap: 10,
  },
  cardTitle: { color: '#38BDF8', fontSize: 10, fontWeight: '800', letterSpacing: 1.1 },
  evolveBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#0A0D14', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, borderWidth: 1, borderColor: '#38BDF8' },
  evolveBtnText: { color: '#38BDF8', fontSize: 11, fontWeight: '700' },
  input: {
    backgroundColor: '#0A0D14',
    color: '#F8FAFC',
    borderRadius: 12,
    padding: 11,
    borderWidth: 1,
    borderColor: '#1E293B',
    fontSize: 13,
  },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#38BDF8',
    paddingVertical: 12,
    borderRadius: 14,
  },
  approveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#34D399',
    paddingVertical: 12,
    borderRadius: 14,
    marginTop: 6,
  },
  primaryBtnText: { color: '#000000', fontSize: 12, fontWeight: '800' },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#0A0D14',
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  secondaryBtnText: { color: '#38BDF8', fontSize: 12, fontWeight: '700' },
  projPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#0A0D14',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1E293B',
    marginRight: 8,
  },
  projPillActive: { backgroundColor: '#38BDF8', borderColor: '#38BDF8' },
  projPillText: { color: '#F8FAFC', fontSize: 12, fontWeight: '700' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  projHeading: { color: '#F8FAFC', fontSize: 16, fontWeight: '800' },
  statusBadge: { color: '#A78BFA', fontSize: 10, fontWeight: '800' },
  logLine: { color: '#34D399', fontSize: 12, fontWeight: '600' },
  bpBox: {
    backgroundColor: '#0A0D14',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#38BDF8',
    gap: 6,
  },
  bpTitle: { color: '#38BDF8', fontSize: 11, fontWeight: '800' },
  bpSummary: { color: '#E2E8F0', fontSize: 13 },
  bpMeta: { color: '#94A3B8', fontSize: 11 },
  taskList: { gap: 6 },
  taskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#0A0D14',
    padding: 10,
    borderRadius: 10,
  },
  taskRole: { color: '#A78BFA', fontSize: 10, fontWeight: '800', width: 88 },
  taskTitle: { color: '#E2E8F0', fontSize: 12, flex: 1 },
  taskStatus: { color: '#94A3B8', fontSize: 10, fontWeight: '800' },
  row: { flexDirection: 'row', gap: 10 },
  previewModal: { flex: 1, backgroundColor: '#000000' },
  previewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 14,
    backgroundColor: '#05070B',
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  previewTitle: { color: '#38BDF8', fontSize: 13, fontWeight: '800' },
  closeBtn: { padding: 4 },
});
