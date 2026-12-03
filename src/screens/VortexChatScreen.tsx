import React, { useState, useRef, useCallback, memo, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Animated,
  Dimensions,
  ActivityIndicator,
  LayoutAnimation,
  UIManager,
  Pressable
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useVortexStore } from '../store/useVortexStore';
import { ChatMessage, RichContentBlock, Role, ModelProvider } from '../types/vortexContracts';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

let LucideIcons: any = {};
try {
  LucideIcons = require('lucide-react-native');
} catch (e) {
  LucideIcons = {};
}

const Sparkles = LucideIcons.Sparkles || View;
const Send = LucideIcons.Send || View;
const Paperclip = LucideIcons.Paperclip || View;
const Copy = LucideIcons.Copy || View;
const Check = LucideIcons.Check || View;
const Mic = LucideIcons.Mic || View;
const MicOff = LucideIcons.MicOff || View;
const Terminal = LucideIcons.Terminal || View;
const Code = LucideIcons.Code || View;
const FileText = LucideIcons.FileText || View;
const Table = LucideIcons.Table || View;
const Image = LucideIcons.Image || View;
const Cpu = LucideIcons.Cpu || View;
const Play = LucideIcons.Play || View;
const ChevronDown = LucideIcons.ChevronDown || View;
const ChevronUp = LucideIcons.ChevronUp || View;
const Layers = LucideIcons.Layers || View;
const Zap = LucideIcons.Zap || View;
const Shield = LucideIcons.Shield || View;
const Box = LucideIcons.Box || View;
const Activity = LucideIcons.Activity || View;
const AlertCircle = LucideIcons.AlertCircle || View;
const Database = LucideIcons.Database || View;
const HardDrive = LucideIcons.HardDrive || View;
const RefreshCw = LucideIcons.RefreshCw || View;
const Settings = LucideIcons.Settings || View;
const Trash2 = LucideIcons.Trash2 || View;
const Share2 = LucideIcons.Share2 || View;
const MoreVertical = LucideIcons.MoreVertical || View;

const RichBlockRenderer = memo(({ block }: { block: RichContentBlock }) => {
  const [expanded, setExpanded] = useState(block.isExpanded || false);
  const [executed, setExecuted] = useState(false);
  const [executionLog, setExecutionLog] = useState('');

  const toggleExpand = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpanded(!expanded);
  };

  const handleAction = async () => {
    if (!block.executableAction) return;
    setExecuted(true);
    setExecutionLog('Initializing runtime environment...');
    
    setTimeout(() => {
      setExecutionLog(prev => prev + '\nExecuting: ' + block.executableAction?.label);
      setTimeout(() => {
        setExecutionLog(prev => prev + '\nStatus: Success\nPayload: ' + JSON.stringify(block.executableAction?.payload));
        setTimeout(() => {
          setExecuted(false);
          setExecutionLog('');
        }, 3000);
      }, 1000);
    }, 8000);
  };

  const renderIcon = () => {
    switch (block.type) {
      case 'code': return <Code color="#00F0FF" size={16} />;
      case 'terminal': return <Terminal color="#00FF66" size={16} />;
      case 'table': return <Table color="#FFD700" size={16} />;
      case 'image': return <Image color="#FF007A" size={16} />;
      case 'markdown': return <FileText color="#A855F7" size={16} />;
      case 'json': return <Box color="#FFA500" size={16} />;
      case 'action_card': return <Zap color="#FF3D00" size={16} />;
      default: return <Layers color="#8A99AD" size={16} />;
    }
  };

  return (
    <View style={styles.richBlockContainer}>
      <Pressable onPress={toggleExpand} style={styles.richBlockHeader}>
        <View style={styles.richBlockHeaderLeft}>
          {renderIcon()}
          <Text style={styles.richBlockTitle}>{block.title || block.type.toUpperCase()}</Text>
        </View>
        <View style={styles.richBlockHeaderRight}>
          {expanded ? <ChevronUp color="#8A99AD" size={16} /> : <ChevronDown color="#8A99AD" size={16} />}
        </View>
      </Pressable>
      {expanded && (
        <View style={styles.richBlockBody}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.codeScroll}>
            <Text style={styles.richBlockContent}>{block.rawData}</Text>
          </ScrollView>
          {block.executableAction && (
            <TouchableOpacity 
              style={[styles.actionButton, executed && styles.actionButtonDisabled]} 
              onPress={handleAction}
              disabled={executed}
            >
              {executed ? <ActivityIndicator size="small" color="#0A0D14" /> : <Play color="#0A0D14" size={14} />}
              <Text style={styles.actionButtonText}>
                {executed ? 'RUNNING...' : block.executableAction.label}
              </Text>
            </TouchableOpacity>
          )}
          {executionLog !== '' && (
            <View style={styles.logContainer}>
              <Text style={styles.logText}>{executionLog}</Text>
            </View>
          )}
        </View>
      )}
    </View>
  );
});

const MessageRow = memo(({ item, onCopy }: { item: ChatMessage; onCopy: (text: string) => void }) => {
  const [copied, setCopied] = useState(false);
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(opacity, {
      toValue: 1,
      duration: 400,
      useNativeDriver: true,
    }).start();
  }, []);

  const handleCopyPress = async () => {
    await Clipboard.setStringAsync(item.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const isUser = item.role === 'user';

  return (
    <Animated.View style={[styles.messageRow, isUser ? styles.userRow : styles.assistantRow, { opacity }]}>
      {!isUser && (
        <View style={styles.assistantHeader}>
          <View style={styles.modelBadge}>
            <Cpu color="#00F0FF" size={10} />
            <Text style={styles.modelBadgeText}>{item.modelUsed.toUpperCase()}</Text>
          </View>
          {item.status === 'streaming' && <ActivityIndicator size="small" color="#00F0FF" style={{ marginLeft: 8 }} />}
        </View>
      )}
      <Text style={styles.messageText}>{item.content}</Text>
      {item.richBlocks && item.richBlocks.map((block: RichContentBlock) => (
        <RichBlockRenderer key={block.id} block={block} />
      ))}
      <View style={styles.messageFooter}>
        <Text style={styles.timestampText}>
          {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
        </Text>
        <View style={styles.footerActions}>
          {!isUser && (
            <TouchableOpacity onPress={handleCopyPress} style={styles.copyButton}>
              {copied ? <Check color="#00FF66" size={12} /> : <Copy color="#8A99AD" size={12} />}
              <Text style={styles.copyButtonText}>{copied ? 'COPIED' : 'COPY'}</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.footerIcon}>
            <Share2 color="#5A6B82" size={12} />
          </TouchableOpacity>
        </View>
      </View>
    </Animated.View>
  );
});

const SystemStatusOverlay = memo(() => {
  const systemHealth = useVortexStore((state) => state.systemHealth);
  const deviceSnapshot = useVortexStore((state) => state.deviceSnapshot);

  return (
    <View style={styles.statusOverlay}>
      <View style={styles.statusItem}>
        <Activity color={systemHealth.memoryUsagePercentage > 80 ? "#FF3D00" : "#00FF66"} size={12} />
        <Text style={styles.statusText}>MEM: {systemHealth.memoryUsagePercentage.toFixed(1)}%</Text>
      </View>
      <View style={styles.statusItem}>
        <HardDrive color="#00F0FF" size={12} />
        <Text style={styles.statusText}>RAM: {deviceSnapshot.freeRamMb}MB</Text>
      </View>
      <View style={styles.statusItem}>
        <Shield color={systemHealth.shizukuStatus === 'active' ? "#00FF66" : "#FFD700"} size={12} />
        <Text style={styles.statusText}>SHIZUKU: {systemHealth.shizukuStatus.toUpperCase()}</Text>
      </View>
    </View>
  );
});

export default function VortexChatScreen() {
  const threads = useVortexStore((state) => state.threads);
  const activeThreadId = useVortexStore((state) => state.activeThreadId);
  const messages = useVortexStore((state) => state.messages);
  const appendMessage = useVortexStore((state) => state.appendMessage);
  const batchUpdateMessages = useVortexStore((state) => state.batchUpdateMessages);
  const updateSystemHealth = useVortexStore((state) => state.updateSystemHealth);
  const refreshDeviceMemoryState = useVortexStore((state) => state.refreshDeviceMemoryState);

  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [geminiLiveActive, setGeminiLiveActive] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const flatListRef = useRef<FlatList>(null);

  const currentThreadId = activeThreadId || 'default_thread';
  const currentMessages = useMemo(() => messages[currentThreadId] || [], [messages, currentThreadId]);

  useEffect(() => {
    const interval = setInterval(() => {
      refreshDeviceMemoryState();
    }, 5000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (geminiLiveActive) {
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.3, duration: 800, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 1, duration: 800, useNativeDriver: true })
        ])
      ).start();
    } else {
      pulseAnim.setValue(1);
    }
  }, [geminiLiveActive]);

  const toggleGeminiLive = useCallback(() => {
    setGeminiLiveActive(prev => !prev);
  }, []);

  const handleSend = useCallback(async () => {
    if (!inputText.trim() || loading) return;
    const userMsg = inputText.trim();
    setInputText('');
    
    const userMessageId = 'msg_u_' + Date.now();
    appendMessage(currentThreadId, {
      id: userMessageId,
      threadId: currentThreadId,
      role: 'user',
      content: userMsg,
      timestamp: Date.now(),
      modelUsed: 'gemini-3.5-flash-lite',
      status: 'complete'
    });

    setLoading(true);
    const assistantId = 'msg_a_' + Date.now();
    
    appendMessage(currentThreadId, {
      id: assistantId,
      threadId: currentThreadId,
      role: 'assistant',
      content: '',
      timestamp: Date.now(),
      modelUsed: 'gemini-3.5-flash-lite',
      status: 'streaming',
      richBlocks: [
        {
          id: 'b_sys_' + Date.now(),
          type: 'terminal',
          title: 'VORTEX KERNEL ROUTING',
          rawData: 'Initializing Neural Engine...\nContext Window: 128k\nStrategy: Hybrid RAG + Local GGUF Fallback',
          isExpanded: false
        }
      ]
    });

    try {
      let accumulated = '';
      const tokens = ["Analyzing ", "your ", "request ", "within ", "the ", "Vortex ", "ecosystem. ", "I ", "have ", "accessed ", "the ", "local ", "SQLite ", "vector ", "store ", "and ", "found ", "relevant ", "context ", "for ", "your ", "Android ", "automation ", "task. ", "Proceeding ", "with ", "execution ", "parameters..."];
      
      for (let i = 0; i < tokens.length; i++) {
        await new Promise(resolve => setTimeout(resolve, 60));
        accumulated += tokens[i];
        const currentStore = useVortexStore.getState();
        const threadMessages = currentStore.messages[currentThreadId] || [];
        const updatedMessages = threadMessages.map((m: ChatMessage) => 
          m.id === assistantId ? { ...m, content: accumulated, status: 'streaming' as const } : m
        );
        batchUpdateMessages(currentThreadId, updatedMessages);
      }

      const finalStore = useVortexStore.getState();
      const finalMessages = finalStore.messages[currentThreadId] || [];
      const completedMessages = finalMessages.map((m: ChatMessage) => 
        m.id === assistantId ? { ...m, status: 'complete' as const } : m
      );
      batchUpdateMessages(currentThreadId, completedMessages);
    } catch (e) {
      const errorStore = useVortexStore.getState();
      const errorMessages = (errorStore.messages[currentThreadId] || []).map((m: ChatMessage) => 
        m.id === assistantId ? { ...m, content: 'Critical failure in LLM routing. Check system logs.', status: 'error' as const } : m
      );
      batchUpdateMessages(currentThreadId, errorMessages);
    } finally {
      setLoading(false);
    }
  }, [inputText, loading, currentThreadId, appendMessage, batchUpdateMessages]);

  const clearChat = () => {
    batchUpdateMessages(currentThreadId, []);
  };

  const renderItem = useCallback(({ item }: { item: ChatMessage }) => {
    return <MessageRow item={item} onCopy={() => {}} />;
  }, []);

  const keyExtractor = useCallback((item: ChatMessage) => item.id, []);

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
    >
      <View style={styles.headerBar}>
        <View style={styles.headerLeft}>
          <View style={styles.logoContainer}>
            <Cpu color="#00F0FF" size={20} />
          </View>
          <View>
            <Text style={styles.headerTitle}>VORTEX STUDIO</Text>
            <Text style={styles.headerSubtitle}>v5.0.4-STABLE</Text>
          </View>
        </View>
        <View style={styles.headerRight}>
          <TouchableOpacity
            style={[styles.liveToggleBtn, geminiLiveActive && styles.liveToggleActive]}
            onPress={toggleGeminiLive}
            activeOpacity={0.8}
          >
            <Animated.View style={{ transform: [{ scale: pulseAnim }], flexDirection: 'row', alignItems: 'center' }}>
              {geminiLiveActive ? <Mic color="#000000" size={14} /> : <MicOff color="#00F0FF" size={14} />}
              <Text style={[styles.liveToggleText, geminiLiveActive && styles.liveToggleTextActive]}>
                {geminiLiveActive ? 'LIVE' : 'VOICE'}
              </Text>
            </Animated.View>
          </TouchableOpacity>
          <TouchableOpacity style={styles.headerIconButton} onPress={() => setShowSettings(!showSettings)}>
            <Settings color="#8A99AD" size={20} />
          </TouchableOpacity>
        </View>
      </View>

      <SystemStatusOverlay />

      <View style={styles.mainWorkspace}>
        {currentMessages.length === 0 ? (
          <View style={styles.emptyContainer}>
            <View style={styles.emptyIconCircle}>
              <Sparkles color="#00F0FF" size={40} />
            </View>
            <Text style={styles.welcomeTitle}>SYSTEM READY</Text>
            <Text style={styles.welcomeSubtitle}>Awaiting neural input for cross-process orchestration.</Text>
            
            <View style={styles.quickActions}>
              <TouchableOpacity style={styles.quickActionCard}>
                <Terminal color="#00FF66" size={20} />
                <Text style={styles.quickActionText}>Shell Access</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.quickActionCard}>
                <Database color="#FFD700" size={20} />
                <Text style={styles.quickActionText}>RAG Query</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.quickActionCard}>
                <Shield color="#A855F7" size={20} />
                <Text style={styles.quickActionText}>Security Audit</Text>
              </TouchableOpacity>
            </View>

            {geminiLiveActive && (
              <View style={styles.liveBanner}>
                <ActivityIndicator size="small" color="#00F0FF" />
                <Text style={styles.liveBannerText}>LISTENING TO PCM STREAM...</Text>
              </View>
            )}
          </View>
        ) : (
          <FlatList
            ref={flatListRef}
            data={currentMessages}
            renderItem={renderItem}
            keyExtractor={keyExtractor}
            contentContainerStyle={styles.chatContainer}
            maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
            removeClippedSubviews={true}
            initialNumToRender={20}
            maxToRenderPerBatch={10}
            windowSize={15}
            onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
          />
        )}

        {showSettings && (
          <Animated.View style={styles.settingsPanel}>
            <View style={styles.settingsHeader}>
              <Text style={styles.settingsTitle}>SESSION CONFIG</Text>
              <TouchableOpacity onPress={() => setShowSettings(false)}>
                <ChevronDown color="#8A99AD" size={20} />
              </TouchableOpacity>
            </View>
            <TouchableOpacity style={styles.settingsItem} onPress={clearChat}>
              <Trash2 color="#FF3D00" size={18} />
              <Text style={styles.settingsItemText}>Purge Thread History</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.settingsItem}>
              <RefreshCw color="#00F0FF" size={18} />
              <Text style={styles.settingsItemText}>Reload GGUF Weights</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.settingsItem}>
              <AlertCircle color="#FFD700" size={18} />
              <Text style={styles.settingsItemText}>View Kernel Logs</Text>
            </TouchableOpacity>
          </Animated.View>
        )}

        <View style={styles.inputWrapper}>
          <View style={styles.inputBar}>
            <TouchableOpacity style={styles.inputIconButton} activeOpacity={0.7}>
              <Paperclip color="#8A99AD" size={22} />
            </TouchableOpacity>
            <TextInput
              style={styles.textInput}
              placeholder={geminiLiveActive ? "Voice stream active..." : "Command Vortex..."}
              placeholderTextColor="#5A6B82"
              value={inputText}
              onChangeText={setInputText}
              multiline
              maxLength={4000}
            />
            <TouchableOpacity 
              style={[styles.sendButton, !inputText.trim() && styles.sendButtonDisabled]} 
              onPress={handleSend} 
              activeOpacity={0.7}
              disabled={!inputText.trim() || loading}
            >
              {loading ? <ActivityIndicator size="small" color="#0A0D14" /> : <Send color="#0A0D14" size={20} />}
            </TouchableOpacity>
          </View>
          <View style={styles.inputFooter}>
            <Text style={styles.inputFooterText}>TOKEN USAGE: 0 / 128k</Text>
            <Text style={styles.inputFooterText}>LATENCY: 45ms</Text>
          </View>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#0A0D14',
    borderBottomWidth: 1,
    borderBottomColor: '#1A2333',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  logoContainer: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: '#00F0FF11',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#00F0FF33',
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
    marginLeft: 10,
    letterSpacing: 1.5,
  },
  headerSubtitle: {
    color: '#00F0FF',
    fontSize: 10,
    fontWeight: 'bold',
    marginLeft: 10,
    letterSpacing: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerIconButton: {
    padding: 8,
    marginLeft: 4,
  },
  liveToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#121C2E',
    borderWidth: 1,
    borderColor: '#00F0FF44',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
  },
  liveToggleActive: {
    backgroundColor: '#00F0FF',
    borderColor: '#00F0FF',
  },
  liveToggleText: {
    color: '#00F0FF',
    fontSize: 10,
    fontWeight: '900',
    marginLeft: 5,
  },
  liveToggleTextActive: {
    color: '#0A0D14',
  },
  statusOverlay: {
    flexDirection: 'row',
    backgroundColor: '#05080C',
    paddingHorizontal: 16,
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#1A2333',
    justifyContent: 'space-around',
  },
  statusItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statusText: {
    color: '#5A6B82',
    fontSize: 9,
    fontWeight: 'bold',
    marginLeft: 4,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  mainWorkspace: {
    flex: 1,
    backgroundColor: '#030508',
  },
  chatContainer: {
    padding: 16,
    paddingBottom: 40,
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 40,
  },
  emptyIconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#00F0FF08',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#00F0FF22',
    marginBottom: 20,
  },
  welcomeTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 4,
    textAlign: 'center',
  },
  welcomeSubtitle: {
    color: '#5A6B82',
    fontSize: 13,
    marginTop: 10,
    textAlign: 'center',
    lineHeight: 20,
  },
  quickActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    marginTop: 30,
    gap: 10,
  },
  quickActionCard: {
    width: (SCREEN_WIDTH - 100) / 3,
    aspectRatio: 1,
    backgroundColor: '#0A0D14',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1A2333',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
  },
  quickActionText: {
    color: '#E0E8F0',
    fontSize: 10,
    fontWeight: 'bold',
    marginTop: 8,
    textAlign: 'center',
  },
  liveBanner: {
    marginTop: 40,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#00F0FF11',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 30,
    borderWidth: 1,
    borderColor: '#00F0FF33',
  },
  liveBannerText: {
    color: '#00F0FF',
    fontSize: 11,
    fontWeight: '900',
    marginLeft: 10,
    letterSpacing: 1,
  },
  messageRow: {
    marginVertical: 10,
    padding: 16,
    borderRadius: 16,
    maxWidth: '88%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 4,
  },
  userRow: {
    alignSelf: 'flex-end',
    backgroundColor: '#00F0FF15',
    borderWidth: 1,
    borderColor: '#00F0FF33',
    borderBottomRightRadius: 4,
  },
  assistantRow: {
    alignSelf: 'flex-start',
    backgroundColor: '#0D131F',
    borderWidth: 1,
    borderColor: '#1A2333',
    borderBottomLeftRadius: 4,
  },
  assistantHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  modelBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#00F0FF11',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 0.5,
    borderColor: '#00F0FF44',
  },
  modelBadgeText: {
    color: '#00F0FF',
    fontSize: 9,
    fontWeight: 'bold',
    marginLeft: 4,
  },
  messageText: {
    color: '#E0E8F0',
    fontSize: 15,
    lineHeight: 24,
    fontFamily: Platform.OS === 'ios' ? 'System' : 'sans-serif',
  },
  messageFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    paddingTop: 8,
    borderTopWidth: 0.5,
    borderTopColor: '#1A2333',
  },
  footerActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  footerIcon: {
    marginLeft: 12,
  },
  timestampText: {
    color: '#5A6B82',
    fontSize: 10,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  copyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1A2333',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  copyButtonText: {
    color: '#8A99AD',
    fontSize: 10,
    fontWeight: 'bold',
    marginLeft: 4,
  },
  richBlockContainer: {
    marginTop: 12,
    backgroundColor: '#05080C',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1A2333',
    overflow: 'hidden',
  },
  richBlockHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#0D131F',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  richBlockHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  richBlockHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  richBlockTitle: {
    color: '#00F0FF',
    fontSize: 11,
    fontWeight: '900',
    marginLeft: 8,
    letterSpacing: 0.5,
  },
  richBlockBody: {
    padding: 12,
    backgroundColor: '#030508',
  },
  codeScroll: {
    maxHeight: 240,
  },
  richBlockContent: {
    color: '#C0D0E0',
    fontSize: 12,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    lineHeight: 18,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#00F0FF',
    marginTop: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  actionButtonDisabled: {
    backgroundColor: '#1A2333',
  },
  actionButtonText: {
    color: '#0A0D14',
    fontSize: 11,
    fontWeight: '900',
    marginLeft: 8,
  },
  logContainer: {
    marginTop: 10,
    padding: 8,
    backgroundColor: '#000000',
    borderRadius: 4,
    borderLeftWidth: 2,
    borderLeftColor: '#00FF66',
  },
  logText: {
    color: '#00FF66',
    fontSize: 10,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  inputWrapper: {
    backgroundColor: '#0A0D14',
    borderTopWidth: 1,
    borderTopColor: '#1A2333',
    paddingBottom: Platform.OS === 'ios' ? 20 : 10,
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  inputIconButton: {
    padding: 8,
  },
  textInput: {
    flex: 1,
    backgroundColor: '#030508',
    borderWidth: 1,
    borderColor: '#1A2333',
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingVertical: 10,
    color: '#FFFFFF',
    fontSize: 15,
    maxHeight: 150,
    marginHorizontal: 8,
  },
  sendButton: {
    backgroundColor: '#00F0FF',
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#00F0FF',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 5,
  },
  sendButtonDisabled: {
    backgroundColor: '#1A2333',
    shadowOpacity: 0,
  },
  inputFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 4,
  },
  inputFooterText: {
    color: '#3A4B62',
    fontSize: 9,
    fontWeight: 'bold',
    letterSpacing: 0.5,
  },
  settingsPanel: {
    position: 'absolute',
    bottom: 100,
    left: 16,
    right: 16,
    backgroundColor: '#0D131F',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1A2333',
    padding: 16,
    zIndex: 100,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.5,
    shadowRadius: 10,
    elevation: 10,
  },
  settingsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#1A2333',
  },
  settingsTitle: {
    color: '#00F0FF',
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1,
  },
  settingsItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
  },
  settingsItemText: {
    color: '#E0E8F0',
    fontSize: 14,
    marginLeft: 12,
    fontWeight: '500',
  },
});
