import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, Image, StyleSheet, NativeModules } from 'react-native';
import { VortexVault, DevProject } from '../services/vortexBrainVault';
import { runDevTeamWorkflow, runBroadTutor, runImageStudioPipeline, runGhostAgentGoal } from '../services/vortexStudioEngines';
import { VortexLocalInventory } from '../services/vortexAssetProvisioner';

export const VortexAIStudioScreen: React.FC = () => {
  const [prompt, setPrompt] = useState('');
  const [ghostGoal, setGhostGoal] = useState('');
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [status, setStatus] = useState('Ready');

  const generateImg = async () => {
    if (!prompt.trim()) return;
    setStatus('Generating image...');
    const res = await runImageStudioPipeline('generate', prompt);
    setStatus(res.status);
    if (res.outputUri) setImageUri(res.outputUri);
  };

  const executeGhost = async () => {
    if (!ghostGoal.trim()) return;
    setStatus('Running Ghost OS Agent...');
    const res = await runGhostAgentGoal(ghostGoal);
    setStatus(res.log);
  };

  return (
    <ScrollView style={s.page} contentContainerStyle={s.pad}>
      <Text style={s.h1}>AI Image & Ghost OS Studio</Text>
      <TextInput style={s.input} placeholder="Image generation prompt..." placeholderTextColor="#64748B" value={prompt} onChangeText={setPrompt} />
      <TouchableOpacity style={s.btn} onPress={generateImg}><Text style={s.btnTxt}>Generate Visual</Text></TouchableOpacity>
      {imageUri ? <Image source={{ uri: imageUri }} style={s.preview} /> : null}

      <Text style={[s.h1, { marginTop: 22 }]}>Autonomous Screen Goal</Text>
      <TextInput style={s.input} placeholder="e.g. Open Settings or Click Wi-Fi..." placeholderTextColor="#64748B" value={ghostGoal} onChangeText={setGhostGoal} />
      <TouchableOpacity style={s.btn} onPress={executeGhost}><Text style={s.btnTxt}>Run Ghost Action</Text></TouchableOpacity>
      <Text style={s.meta}>{status}</Text>
    </ScrollView>
  );
};

export const VortexLearningScreen: React.FC = () => {
  const [subject, setSubject] = useState('Physics & Mathematics');
  const [topic, setTopic] = useState('');
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<'explain' | 'solve' | 'quiz'>('explain');
  const [output, setOutput] = useState('');
  const [loading, setLoading] = useState(false);

  const runTutor = async () => {
    if (!query.trim()) return;
    setLoading(true);
    const ans = await runBroadTutor(subject, topic || 'General', mode, query);
    setOutput(ans);
    setLoading(false);
  };

  return (
    <ScrollView style={s.page} contentContainerStyle={s.pad}>
      <Text style={s.h1}>Universal Learning Studio</Text>
      <TextInput style={s.input} placeholder="Subject (Physics, Economics, Law, CSE...)" placeholderTextColor="#64748B" value={subject} onChangeText={setSubject} />
      <TextInput style={s.input} placeholder="Topic name" placeholderTextColor="#64748B" value={topic} onChangeText={setTopic} />
      <View style={s.row}>
        {(['explain', 'solve', 'quiz'] as const).map((m) => (
          <TouchableOpacity key={m} style={[s.chip, mode === m && s.chipActive]} onPress={() => setMode(m)}>
            <Text style={s.chipTxt}>{m.toUpperCase()}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <TextInput style={[s.input, { minHeight: 80 }]} multiline placeholder="Ask any question or paste a problem..." placeholderTextColor="#64748B" value={query} onChangeText={setQuery} />
      <TouchableOpacity style={s.btn} onPress={runTutor}><Text style={s.btnTxt}>{loading ? 'Analyzing...' : 'Start Session'}</Text></TouchableOpacity>
      {output ? <View style={s.card}><Text style={s.bodyTxt}>{output}</Text></View> : null}
    </ScrollView>
  );
};

export const VortexDevStudioScreen: React.FC = () => {
  const [projects, setProjects] = useState<DevProject[]>([]);
  const [activeProj, setActiveProj] = useState<DevProject | null>(null);
  const [newName, setNewName] = useState('');
  const [newStack, setNewStack] = useState('Android Kotlin / Python');
  const [task, setTask] = useState('');
  const [stage, setStage] = useState('');
  const [result, setResult] = useState('');

  useEffect(() => {
    VortexVault.init().then(() => {
      const list = VortexVault.listProjects();
      setProjects(list);
      if (list[0]) setActiveProj(list[0]);
    });
  }, []);

  const createProj = async () => {
    if (!newName.trim()) return;
    const p = await VortexVault.createProject(newName, newStack, newName);
    setProjects(VortexVault.listProjects());
    setActiveProj(p);
    setNewName('');
  };

  const runTeam = async () => {
    if (!activeProj || !task.trim()) return;
    setStage('Initializing Dev Team...');
    const out = await runDevTeamWorkflow(activeProj, task, setStage);
    setStage('Completed & Saved to Project Memory');
    setResult(`ARCHITECTURE:\n${out.architectPlan}\n\nCODE:\n${out.generatedCode}\n\nREVIEW:\n${out.reviewNotes}`);
  };

  return (
    <ScrollView style={s.page} contentContainerStyle={s.pad}>
      <Text style={s.h1}>Isolated Project Dev Studio</Text>
      <View style={s.row}>
        <TextInput style={[s.input, { flex: 1, marginRight: 8 }]} placeholder="New Project Name" placeholderTextColor="#64748B" value={newName} onChangeText={setNewName} />
        <TouchableOpacity style={s.btn} onPress={createProj}><Text style={s.btnTxt}>Create</Text></TouchableOpacity>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
        {projects.map((p) => (
          <TouchableOpacity key={p.id} style={[s.chip, activeProj?.id === p.id && s.chipActive]} onPress={() => setActiveProj(p)}>
            <Text style={s.chipTxt}>{p.name}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      {activeProj ? (
        <>
          <Text style={s.meta}>Active Memory: {activeProj.name} ({VortexVault.getProjectHistory(activeProj.id).length} entries)</Text>
          <TextInput style={[s.input, { minHeight: 80 }]} multiline placeholder="Describe module, feature, or 3D game mechanic..." placeholderTextColor="#64748B" value={task} onChangeText={setTask} />
          <TouchableOpacity style={s.btn} onPress={runTeam}><Text style={s.btnTxt}>Run Architect → Builder → Reviewer</Text></TouchableOpacity>
        </>
      ) : null}
      {stage ? <Text style={s.meta}>{stage}</Text> : null}
      {result ? <View style={s.card}><Text style={s.codeTxt}>{result}</Text></View> : null}
    </ScrollView>
  );
};

export const VortexVaultScreen: React.FC<{ inventory: VortexLocalInventory | null }> = ({ inventory }) => {
  const [geminiRaw, setGeminiRaw] = useState('');
  const [elevenRaw, setElevenRaw] = useState('');
  const [voiceId, setVoiceId] = useState('N2lEZeeBudC5cNxqDtxf');
  const [savedMsg, setSavedMsg] = useState('');

  useEffect(() => {
    VortexVault.init().then(() => {
      setGeminiRaw(VortexVault.getGeminiKeys().join('\n'));
      setElevenRaw(VortexVault.getElevenLabsKeys().join('\n'));
      setVoiceId(VortexVault.getVoiceId());
    });
  }, []);

  const saveAll = async () => {
    await VortexVault.saveGeminiKeys(geminiRaw.split(/[\n,]+/));
    await VortexVault.saveElevenLabsKeys(elevenRaw.split(/[\n,]+/));
    await VortexVault.setVoiceId(voiceId);
    setSavedMsg(`Saved ${VortexVault.getGeminiKeys().length} Gemini keys & ${VortexVault.getElevenLabsKeys().length} ElevenLabs keys`);
  };

  const bridge = NativeModules.VortexBridge;

  return (
    <ScrollView style={s.page} contentContainerStyle={s.pad}>
      <Text style={s.h1}>Multi-Key Rotation Vault</Text>
      <Text style={s.meta}>Paste 10–20 Gemini API keys (one per line):</Text>
      <TextInput style={[s.input, { minHeight: 90 }]} multiline placeholder="AIzaSy..." placeholderTextColor="#64748B" value={geminiRaw} onChangeText={setGeminiRaw} />
      <Text style={s.meta}>Paste 3–5 ElevenLabs API keys (one per line):</Text>
      <TextInput style={[s.input, { minHeight: 70 }]} multiline placeholder="sk_..." placeholderTextColor="#64748B" value={elevenRaw} onChangeText={setElevenRaw} />
      <TextInput style={s.input} placeholder="ElevenLabs Voice ID" placeholderTextColor="#64748B" value={voiceId} onChangeText={setVoiceId} />
      <TouchableOpacity style={s.btn} onPress={saveAll}><Text style={s.btnTxt}>Save Keys to Vault</Text></TouchableOpacity>
      {savedMsg ? <Text style={s.meta}>{savedMsg}</Text> : null}

      <Text style={[s.h1, { marginTop: 20 }]}>Local Storage Assets (/Vortex/)</Text>
      <View style={s.card}>
        <Text style={s.bodyTxt}>
          GGUF: {inventory?.gguf.length || 0} | Embeddings: {inventory?.embeddings.length || 0} | STT: {inventory?.stt.length || 0} | TTS: {inventory?.tts.length || 0} | Vision: {inventory?.vision.length || 0} | Wakeword: {inventory?.wakeword.length || 0} | Fonts: {inventory?.fonts.length || 0}
        </Text>
      </View>

      <Text style={[s.h1, { marginTop: 18 }]}>Android System Permissions & Orb</Text>
      <View style={s.row}>
        <TouchableOpacity style={s.chip} onPress={() => bridge?.requestAllFilesPermission?.()}><Text style={s.chipTxt}>All Files Access</Text></TouchableOpacity>
        <TouchableOpacity style={s.chip} onPress={() => bridge?.requestOverlayPermission?.()}><Text style={s.chipTxt}>Overlay Perm</Text></TouchableOpacity>
        <TouchableOpacity style={s.chip} onPress={() => bridge?.openAccessibilitySettings?.()}><Text style={s.chipTxt}>Accessibility</Text></TouchableOpacity>
        <TouchableOpacity style={s.chip} onPress={() => bridge?.startFloatingOrb?.()}><Text style={s.chipTxt}>Start 40% Orb</Text></TouchableOpacity>
      </View>
    </ScrollView>
  );
};

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#050507' },
  pad: { padding: 16, paddingBottom: 40 },
  h1: { color: '#F8FAFC', fontSize: 16, fontWeight: '700', marginBottom: 10 },
  meta: { color: '#38BDF8', fontSize: 12, marginBottom: 8 },
  input: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    color: '#F8FAFC',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
  },
  btn: { backgroundColor: '#0284C7', paddingVertical: 12, paddingHorizontal: 16, borderRadius: 12, alignItems: 'center', marginBottom: 10 },
  btnTxt: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  chip: { backgroundColor: 'rgba(255,255,255,0.07)', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, marginRight: 6, marginBottom: 6 },
  chipActive: { backgroundColor: 'rgba(56,189,248,0.22)', borderWidth: 1, borderColor: '#38BDF8' },
  chipTxt: { color: '#E2E8F0', fontSize: 12, fontWeight: '600' },
  card: { backgroundColor: 'rgba(15,23,42,0.75)', padding: 14, borderRadius: 14, marginTop: 10, borderWidth: 1, borderColor: 'rgba(56,189,248,0.18)' },
  bodyTxt: { color: '#E2E8F0', fontSize: 13, lineHeight: 20 },
  codeTxt: { color: '#A5F3FC', fontSize: 12, lineHeight: 18 },
  preview: { width: '100%', height: 240, borderRadius: 14, marginTop: 10 },
});
