import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { Mic, Plus, Radio, Send, Volume2, VolumeX } from 'lucide-react-native';
import { VortexPlusActionSheet } from '../components/VortexPlusActionSheet';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  DeviceEventEmitter,
  FlatList,
  KeyboardAvoidingView,
  NativeModules,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { VortexRichBlocks } from '../components/VortexRichBlocks';
import { VortexGeminiLiveSession } from '../engines/vortexGeminiLive';
import { generateVortexStream, LlmMessage } from '../engines/vortexLlmRouter';
import { vortexGhostAgent } from '../engines/vortexGhostAgent';
import {
  ChatMessage,
  getThreadMessages,
  insertMessage,
  upsertThread,
} from '../db/vortexSqliteRag';
import { indexDocumentText, queryHybridRag, RagCitation } from '../engines/vortexVectorRag';
import { speakVortexResponse, stopCurrentSpeech } from '../engines/vortexVoiceWakeword';

interface Props {
  threadId: string;
  onRefreshThreads: () => void;
  fontFamily?: string;
  monoFamily?: string;
}

const MessageRow = React.memo(
  ({
    item,
    fontFamily,
    monoFamily,
  }: {
    item: ChatMessage;
    fontFamily?: string;
    monoFamily?: string;
  }) => {
    const isUser = item.role === 'user';
    const citations: RagCitation[] = React.useMemo(() => {
      try {
        return JSON.parse(item.citationsJson || '[]');
      } catch {
        return [];
      }
    }, [item.citationsJson]);

    if (isUser) {
      return (
        <View style={styles.userBubbleWrap}>
          <View style={styles.userBubble}>
            <Text style={[styles.userText, { fontFamily }]}>{item.content}</Text>
          </View>
        </View>
      );
    }

    return (
      <View style={styles.assistantRow}>
        <View style={styles.assistantMeta}>
          <Text style={[styles.modelTag, { fontFamily: monoFamily }]}>
            {item.modelUsed || 'VORTEX'}
          </Text>
        </View>
        <VortexRichBlocks markdown={item.content} fontFamily={fontFamily} monoFamily={monoFamily} />
        {citations.length > 0 ? (
          <View style={styles.citationRow}>
            {citations.map((c, idx) => (
              <View key={idx} style={styles.citationPill}>
                <Text style={styles.citationText}>
                  {c.sourceName} [{c.locationTag}]
                </Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>
    );
  }
);

export const VortexChatScreen: React.FC<Props> = ({
  threadId,
  onRefreshThreads,
  fontFamily,
  monoFamily,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [voiceReplyEnabled, setVoiceReplyEnabled] = useState(false);
  const [liveState, setLiveState] = useState<'OFF' | 'CONNECTING' | 'LIVE'>('OFF');
  const [attachedNotice, setAttachedNotice] = useState<string | null>(null);
  const [plusSheetOpen, setPlusSheetOpen] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);
  const [pendingImage, setPendingImage] = useState<{ name: string; base64: string; mimeType: string } | null>(null);

  const handleAttachmentPicked = async (item: { name: string; uri: string; type: string }) => {
    const lowerName = item.name.toLowerCase();
    const isImage =
      item.type === 'image' ||
      lowerName.endsWith('.png') ||
      lowerName.endsWith('.jpg') ||
      lowerName.endsWith('.jpeg') ||
      lowerName.endsWith('.webp');
    if (isImage) {
      const base64 = await FileSystem.readAsStringAsync(item.uri, {
        encoding: FileSystem.EncodingType.Base64,
      }).catch(() => '');
      if (base64) {
        const mimeType = lowerName.endsWith('.png') ? 'image/png' : 'image/jpeg';
        setPendingImage({ name: item.name, base64, mimeType });
        setAttachedNotice(`Vision Ready: ${item.name}`);
      } else {
        setAttachedNotice(`Attached image: ${item.name}`);
      }
    } else if (item.type === 'document') {
      const info = await FileSystem.getInfoAsync(item.uri).catch(() => null);
      const sizeBytes = info && info.exists && !info.isDirectory ? info.size || 0 : 0;
      if (lowerName.endsWith('.pdf') || sizeBytes > 1_500_000) {
        setAttachedNotice(`Skipped raw indexing for binary/large file: ${item.name}`);
        setTimeout(() => setAttachedNotice(null), 3500);
        return;
      }
      const raw = await FileSystem.readAsStringAsync(item.uri).catch(() => '');
      if (raw.length > 0) {
        const count = await indexDocumentText(item.name, raw);
        setAttachedNotice(`Indexed ${item.name} (${count} chunks)`);
      } else {
        setAttachedNotice(`Attached document: ${item.name}`);
      }
    } else {
      setAttachedNotice(`Attached ${item.type}: ${item.name}`);
      setInputText((prev) => (prev ? `${prev}\n[Attached ${item.type}: ${item.name}]` : `Analyze ${item.name}`));
    }
    setTimeout(() => setAttachedNotice(null), 3500);
  };

  const flatListRef = useRef<FlatList<ChatMessage>>(null);
  const liveSessionRef = useRef<VortexGeminiLiveSession | null>(null);
  const livePcmSubRef = useRef<{ remove: () => void } | null>(null);

  const loadHistory = useCallback(async () => {
    const rows = await getThreadMessages(threadId, 100);
    setMessages(rows);
  }, [threadId]);

  useEffect(() => {
    loadHistory();
    const sub = DeviceEventEmitter.addListener('VORTEX_THREAD_UPDATED', (evt: { threadId?: string }) => {
      if (!evt?.threadId || evt.threadId === threadId) {
        loadHistory();
      }
    });
    return () => sub.remove();
  }, [loadHistory, threadId]);

  useEffect(() => {
    return () => {
      livePcmSubRef.current?.remove();
      NativeModules.VortexBridge?.setLiveStreamingMode?.(false).catch(() => {});
      liveSessionRef.current?.disconnect();
    };
  }, []);

  const handleAttachDocument = async () => {
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ['text/*', 'application/json', 'application/pdf', 'image/*'],
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets?.[0]) return;
      const asset = picked.assets[0];
      const lowerName = asset.name.toLowerCase();
      const isImage =
        Boolean(asset.mimeType && asset.mimeType.startsWith('image/')) ||
        lowerName.endsWith('.png') ||
        lowerName.endsWith('.jpg') ||
        lowerName.endsWith('.jpeg') ||
        lowerName.endsWith('.webp');
      if (isImage) {
        const base64 = await FileSystem.readAsStringAsync(asset.uri, {
          encoding: FileSystem.EncodingType.Base64,
        }).catch(() => '');
        if (base64) {
          const mimeType =
            asset.mimeType && asset.mimeType.startsWith('image/')
              ? asset.mimeType
              : lowerName.endsWith('.png')
              ? 'image/png'
              : 'image/jpeg';
          setPendingImage({ name: asset.name, base64, mimeType });
          setAttachedNotice(`Vision Ready: ${asset.name}`);
          setTimeout(() => setAttachedNotice(null), 3500);
        }
        return;
      }
      const raw = await FileSystem.readAsStringAsync(asset.uri).catch(() => '');
      if (raw.length > 0) {
        const count = await indexDocumentText(asset.name, raw);
        setAttachedNotice(`Indexed ${asset.name} (${count} chunks)`);
        setTimeout(() => setAttachedNotice(null), 3000);
      }
    } catch {}
  };

  const toggleGeminiLive = async () => {
    if (liveState !== 'OFF') {
      livePcmSubRef.current?.remove();
      livePcmSubRef.current = null;
      NativeModules.VortexBridge?.setLiveStreamingMode?.(false).catch(() => {});
      liveSessionRef.current?.disconnect();
      liveSessionRef.current = null;
      setLiveState('OFF');
      return;
    }

    const session = new VortexGeminiLiveSession({
      onStateChange: (st) => {
        if (st === 'LIVE') {
          setLiveState('LIVE');
          NativeModules.VortexBridge?.setLiveStreamingMode?.(true).catch(() => {});
        } else if (st === 'CONNECTING') {
          setLiveState('CONNECTING');
        } else {
          livePcmSubRef.current?.remove();
          livePcmSubRef.current = null;
          NativeModules.VortexBridge?.setLiveStreamingMode?.(false).catch(() => {});
          setLiveState('OFF');
        }
      },
      onTranscriptDelta: (delta) => {
        setMessages((prev) => {
          const last = prev[prev.length - 1];
          const now = Date.now();
          if (last && last.id.startsWith('live_')) {
            return [...prev.slice(0, -1), { ...last, content: last.content + delta }];
          }
          return [
            ...prev,
            {
              id: `live_${now}`,
              threadId,
              role: 'assistant',
              content: delta,
              modelUsed: 'gemini-live',
              citationsJson: '[]',
              timestamp: now,
              createdAt: now,
              status: 'complete',
            },
          ];
        });
      },
      onAudioChunkBase64: (pcmBase64) => {
        NativeModules.VortexVoiceEngine?.playPcmChunk?.(pcmBase64);
      },
      onBargeInDetected: () => {
        NativeModules.VortexVoiceEngine?.flushAudioTrack?.();
      },
    });
    livePcmSubRef.current?.remove();
    livePcmSubRef.current = DeviceEventEmitter.addListener('onLivePcmChunk', (evt: { text?: string }) => {
      if (evt?.text) {
        session.sendPcm16kChunk(evt.text);
      }
    });
    liveSessionRef.current = session;
    await session.connect();
  };

  const handleSend = async () => {
    const prompt = inputText.trim();
    if (!prompt || isStreaming) return;
    setInputText('');

    if (liveState === 'LIVE' && liveSessionRef.current) {
      const nowLive = Date.now();
      const userLiveMsg: ChatMessage = {
        id: `u_${nowLive}`,
        threadId,
        role: 'user',
        content: prompt,
        modelUsed: '',
        citationsJson: '[]',
        timestamp: nowLive,
        createdAt: nowLive,
        status: 'complete',
      };
      await insertMessage(userLiveMsg);
      setMessages((prev) => [...prev, userLiveMsg]);
      liveSessionRef.current.sendUserTextTurn(prompt);
      return;
    }

    const now = Date.now();
    const userMsg: ChatMessage = {
      id: `u_${now}`,
      threadId,
      role: 'user',
      content: prompt,
      modelUsed: '',
      citationsJson: '[]',
      timestamp: now,
      createdAt: now,
      status: 'complete',
    };

    if (messages.length === 0) {
      await upsertThread({
        id: threadId,
        title: prompt.slice(0, 42),
        pinned: 0,
        createdAt: now,
        updatedAt: now,
        timestamp: now,
      });
      onRefreshThreads();
    }
    await insertMessage(userMsg);

    const streamingId = `a_${now + 1}`;
    const placeholderAssistant: ChatMessage = {
      id: streamingId,
      threadId,
      role: 'assistant',
      content: '...',
      modelUsed: 'routing',
      citationsJson: '[]',
      timestamp: now + 1,
      createdAt: now + 1,
      status: 'streaming',
    };

    setMessages((prev) => [...prev, userMsg, placeholderAssistant]);
    setIsStreaming(true);

    try {
      const ghostResult = await vortexGhostAgent.executeCommand(prompt);
      if (ghostResult.handled) {
        const finalAssistant: ChatMessage = {
          id: streamingId,
          threadId,
          role: 'assistant',
          content: ghostResult.replyText || `Executed autonomous command: ${prompt}`,
          modelUsed: 'vortex-ghost-agent',
          citationsJson: '[]',
          timestamp: Date.now(),
          createdAt: Date.now(),
          status: 'complete',
        };
        await insertMessage(finalAssistant);
        setMessages((prev) => prev.map((m) => (m.id === streamingId ? finalAssistant : m)));
        setIsStreaming(false);
        return;
      }

      const citations = await queryHybridRag(prompt, 3);
      const ragContext =
        citations.length > 0
          ? `\nRelevant Local Knowledge:\n${citations
              .map((c) => `[${c.sourceName} ${c.locationTag}]: ${c.snippet}`)
              .join('\n')}`
          : '';

      const historyPayload: LlmMessage[] = [...messages.slice(-10), userMsg].map((m) => ({
        role: m.role === 'user' ? 'user' : 'model',
        text: m.content,
      }));

      const imageAttach = pendingImage
        ? [{ base64: pendingImage.base64, mimeType: pendingImage.mimeType }]
        : undefined;
      if (pendingImage) setPendingImage(null);

      const result = await generateVortexStream({
        messages: historyPayload,
        preferOffline: imageAttach ? false : offlineMode,
        inlineImages: imageAttach,
        systemInstruction: `You are VORTEX, an autonomous Android AI assistant. Answer directly with clean formatting and zero code comments.${ragContext}`,
        onToken: (acc, modelTag) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === streamingId ? { ...m, content: acc, modelUsed: modelTag } : m
            )
          );
        },
      });

      const finalAssistant: ChatMessage = {
        id: streamingId,
        threadId,
        role: 'assistant',
        content: result.text,
        modelUsed: result.modelUsed,
        citationsJson: JSON.stringify(citations),
        timestamp: Date.now(),
        createdAt: Date.now(),
        status: 'complete',
      };
      await insertMessage(finalAssistant);
      setMessages((prev) => prev.map((m) => (m.id === streamingId ? finalAssistant : m)));

      if (voiceReplyEnabled) {
        speakVortexResponse(result.text).catch(() => {});
      }
    } catch (err: any) {
      const errText = `Execution failed: ${err?.message || 'Check API keys or local GGUF model in Vault.'}`;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === streamingId ? { ...m, content: errText, modelUsed: 'error', status: 'error' } : m
        )
      );
    } finally {
      setIsStreaming(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={64}
    >
      <FlatList
        ref={flatListRef}
        data={messages}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <MessageRow item={item} fontFamily={fontFamily} monoFamily={monoFamily} />
        )}
        contentContainerStyle={styles.listContent}
        removeClippedSubviews={true}
        onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: false })}
        ListEmptyComponent={
          <View style={styles.emptyWrap}>
            <Text style={[styles.emptyHeading, { fontFamily }]}>VORTEX Autonomous Core</Text>
            <Text style={[styles.emptySub, { fontFamily }]}>
              Streaming Gemini 2.5 + Offline Qwen 1.5B + Hybrid Vector RAG
            </Text>
          </View>
        }
      />

      {pendingImage ? (
        <View style={[styles.noticeBanner, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}>
          <Text style={styles.noticeText}>Vision Attached: {pendingImage.name}</Text>
          <Pressable onPress={() => setPendingImage(null)}>
            <Text style={{ color: '#F87171', fontSize: 11, fontWeight: '800' }}>Remove</Text>
          </Pressable>
        </View>
      ) : null}

      {attachedNotice ? (
        <View style={styles.noticeBanner}>
          <Text style={styles.noticeText}>{attachedNotice}</Text>
        </View>
      ) : null}

      <View style={styles.composerBar}>
        <Pressable onPress={() => setPlusSheetOpen(true)} style={styles.toolBtn}>
          <Plus size={20} color={offlineMode ? '#FBBF24' : '#38BDF8'} />
        </Pressable>

        <Pressable
          onPress={() => {
            if (voiceReplyEnabled) stopCurrentSpeech().catch(() => {});
            setVoiceReplyEnabled((v) => !v);
          }}
          style={styles.toolBtn}
        >
          {voiceReplyEnabled ? (
            <Volume2 size={18} color="#38BDF8" />
          ) : (
            <VolumeX size={18} color="#64748B" />
          )}
        </Pressable>

        <Pressable onPress={toggleGeminiLive} style={styles.toolBtn}>
          <Radio size={18} color={liveState === 'LIVE' ? '#34D399' : '#94A3B8'} />
        </Pressable>

        <TextInput
          value={inputText}
          onChangeText={setInputText}
          placeholder="Ask VORTEX anything..."
          placeholderTextColor="#64748B"
          multiline
          style={[styles.input, { fontFamily }]}
        />

        <Pressable
          onPress={() => NativeModules.VortexBridge?.triggerCommandCapture?.()}
          style={styles.toolBtn}
        >
          <Mic size={18} color="#A78BFA" />
        </Pressable>

        <Pressable
          onPress={handleSend}
          disabled={isStreaming || !inputText.trim()}
          style={[styles.sendBtn, (!inputText.trim() || isStreaming) && { opacity: 0.45 }]}
        >
          <Send size={17} color="#000000" />
        </Pressable>
      </View>
    <VortexPlusActionSheet
        visible={plusSheetOpen}
        offlineMode={offlineMode}
        onToggleOffline={() => setOfflineMode((v) => !v)}
        onClose={() => setPlusSheetOpen(false)}
        onAttachmentPicked={handleAttachmentPicked}
      />
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  listContent: { padding: 14, paddingBottom: 24, gap: 14 },
  emptyWrap: { paddingTop: 110, alignItems: 'center', paddingHorizontal: 24 },
  emptyHeading: { color: '#F8FAFC', fontSize: 22, fontWeight: '800', marginBottom: 6 },
  emptySub: { color: '#64748B', fontSize: 13, textAlign: 'center' },
  userBubbleWrap: { alignItems: 'flex-end' },
  userBubble: {
    maxWidth: '84%',
    backgroundColor: '#111827',
    borderRadius: 18,
    borderBottomRightRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  userText: { color: '#F8FAFC', fontSize: 15, lineHeight: 21 },
  assistantRow: { gap: 6 },
  assistantMeta: { flexDirection: 'row', alignItems: 'center' },
  modelTag: { color: '#38BDF8', fontSize: 10, fontWeight: '700', letterSpacing: 0.8 },
  citationRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  citationPill: {
    backgroundColor: '#0A0D14',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  citationText: { color: '#A78BFA', fontSize: 10, fontWeight: '600' },
  noticeBanner: {
    backgroundColor: '#0F172A',
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
  },
  noticeText: { color: '#34D399', fontSize: 11, fontWeight: '600' },
  composerBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: '#05070B',
    borderTopWidth: 1,
    borderTopColor: '#111827',
  },
  toolBtn: { padding: 8, justifyContent: 'center', alignItems: 'center' },
  input: {
    flex: 1,
    color: '#F8FAFC',
    backgroundColor: '#0A0D14',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 8,
    maxHeight: 110,
    fontSize: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  sendBtn: {
    backgroundColor: '#38BDF8',
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
