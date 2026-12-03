import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  PermissionsAndroid,
  Platform,
  NativeModules,
  DeviceEventEmitter,
  KeyboardAvoidingView,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Ionicons } from '@expo/vector-icons';
import { VortexNavigationShell, VortexScreenId } from './src/components/VortexNavigationShell';
import { VortexPlusActionSheet } from './src/components/VortexPlusActionSheet';
import {
  VortexAIStudioScreen,
  VortexLearningScreen,
  VortexDevStudioScreen,
  VortexVaultScreen,
} from './src/screens/VortexWorkspaces';
import { provisionVortexLocalAssets, VortexLocalInventory } from './src/services/vortexAssetProvisioner';
import { VortexVault } from './src/services/vortexBrainVault';
import { generateVortexResponse, speakVortexReply, ChatTurn } from './src/services/vortexLlmRouter';

interface UiMessage extends ChatTurn {
  id: string;
  provider?: string;
}

export default function App() {
  const [screen, setScreen] = useState<VortexScreenId>('chat');
  const [messages, setMessages] = useState<UiMessage[]>([
    { id: 'boot', role: 'assistant', content: 'VORTEX ß online. Say "Hey Vortex" or type below.' },
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [voiceReply, setVoiceReply] = useState(true);
  const [offlineMode, setOfflineMode] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [providerLabel, setProviderLabel] = useState('Gemini 2.5 Flash');
  const [ramLabel, setRamLabel] = useState('RAM OK');
  const [inventory, setInventory] = useState<VortexLocalInventory | null>(null);
  const listRef = useRef<FlatList>(null);

  useEffect(() => {
    const boot = async () => {
      if (Platform.OS === 'android') {
        await PermissionsAndroid.requestMultiple([
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
          PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
        ]);
      }
      await VortexVault.init();
      const inv = await provisionVortexLocalAssets();
      setInventory(inv);

      const bridge = NativeModules.VortexBridge;
      if (bridge?.getSystemTelemetry) {
        try {
          const t = JSON.parse(await bridge.getSystemTelemetry());
          setRamLabel(`${t.availRamMb}MB Free`);
        } catch {}
      }
      bridge?.startWakewordDetection?.();
    };
    boot();

    const subWake = DeviceEventEmitter.addListener('onVortexWakewordDetected', (evt) => {
      const cmd = evt?.data?.trim();
      if (cmd) sendPrompt(cmd);
    });
    const subSpeech = DeviceEventEmitter.addListener('onVortexSpeechResult', (evt) => {
      const cmd = evt?.data?.trim();
      if (cmd) sendPrompt(cmd);
    });
    return () => {
      subWake.remove();
      subSpeech.remove();
    };
  }, []);

  const sendPrompt = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || busy) return;
    if (!overrideText) setInput('');

    const userMsg: UiMessage = { id: `u_${Date.now()}`, role: 'user', content: text };
    setMessages((prev) => [...prev, userMsg]);
    setBusy(true);

    try {
      const res = await generateVortexResponse({
        prompt: text,
        history: messages.slice(-8),
        preferOffline: offlineMode,
      });
      setProviderLabel(res.provider);
      const botMsg: UiMessage = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        content: res.text,
        provider: res.provider,
      };
      setMessages((prev) => [...prev, botMsg]);
      if (voiceReply) speakVortexReply(res.text);
    } catch (e: any) {
      setMessages((prev) => [
        ...prev,
        { id: `e_${Date.now()}`, role: 'assistant', content: `Error: ${e?.message || 'Check API keys or local GGUF.'}` },
      ]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: '#050507' }}>
      <VortexNavigationShell
        activeScreen={screen}
        onSelectScreen={setScreen}
        providerLabel={providerLabel}
        ramLabel={ramLabel}
        fontFamily={inventory?.loadedFontFamilies?.[0]}
      >
        {screen === 'aiStudio' ? (
          <VortexAIStudioScreen />
        ) : screen === 'learningStudio' ? (
          <VortexLearningScreen />
        ) : screen === 'devStudio' ? (
          <VortexDevStudioScreen />
        ) : screen === 'vault' ? (
          <VortexVaultScreen inventory={inventory} />
        ) : (
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <FlatList
              ref={listRef}
              data={messages}
              keyExtractor={(item) => item.id}
              contentContainerStyle={{ padding: 14, paddingBottom: 24 }}
              onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
              renderItem={({ item }) => (
                <View style={[styles.bubble, item.role === 'user' ? styles.userBubble : styles.botBubble]}>
                  <Text style={styles.msgText}>{item.content}</Text>
                  {item.provider ? <Text style={styles.providerTag}>{item.provider}</Text> : null}
                </View>
              )}
            />
            <View style={styles.composer}>
              <TouchableOpacity onPress={() => setSheetOpen(true)} style={styles.circleBtn}>
                <Ionicons name="add" size={22} color="#38BDF8" />
              </TouchableOpacity>
              <TextInput
                style={styles.chatInput}
                placeholder={busy ? 'Thinking...' : 'Message VORTEX...'}
                placeholderTextColor="#64748B"
                value={input}
                onChangeText={setInput}
                multiline
              />
              <TouchableOpacity
                onPress={() => {
                  setVoiceReply((v) => !v);
                  NativeModules.VortexBridge?.stopSpeaking?.();
                }}
                style={styles.circleBtn}
              >
                <Ionicons name={voiceReply ? 'volume-high-outline' : 'volume-mute-outline'} size={20} color="#94A3B8" />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => (input.trim() ? sendPrompt() : NativeModules.VortexBridge?.startSingleCommandCapture?.())}
                style={[styles.circleBtn, { backgroundColor: '#0284C7' }]}
              >
                <Ionicons name={input.trim() ? 'arrow-up' : 'mic-outline'} size={20} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        )}
      </VortexNavigationShell>

      <VortexPlusActionSheet
        visible={sheetOpen}
        offlineMode={offlineMode}
        onToggleOffline={() => setOfflineMode((o) => !o)}
        onClose={() => setSheetOpen(false)}
        onAttachmentPicked={(att) => setInput((prev) => `${prev} [Attached ${att.type}: ${att.name}]`.trim())}
      />
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  bubble: { maxWidth: '86%', padding: 13, borderRadius: 16, marginBottom: 10 },
  userBubble: { alignSelf: 'flex-end', backgroundColor: '#0C4A6E' },
  botBubble: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.16)',
  },
  msgText: { color: '#F8FAFC', fontSize: 14, lineHeight: 20 },
  providerTag: { color: '#38BDF8', fontSize: 10, marginTop: 6 },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: '#090D16',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
  },
  chatInput: { flex: 1, color: '#F8FAFC', maxHeight: 100, paddingHorizontal: 10, fontSize: 14 },
  circleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
    marginHorizontal: 3,
  },
});
