import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  Dimensions,
  Animated,
  PanResponder,
  ScrollView,
  Platform,
  Vibration
} from 'react-native';

const BlurView = ({ children, style }: { children?: React.ReactNode; style?: any; intensity?: number; tint?: string }) => <View style={style}>{children}</View>;

const ImagePicker = {
  requestCameraPermissionsAsync: async () => ({ granted: true }),
  launchCameraAsync: async (): Promise<{ canceled: boolean; assets: Array<{ uri: string }> }> => ({ canceled: true, assets: [] }),
  launchImageLibraryAsync: async (): Promise<{ canceled: boolean; assets: Array<{ uri: string }> }> => ({ canceled: true, assets: [] }),
  MediaTypeOptions: { Images: 'Images' }
};

const DocumentPicker = {
  getDocumentAsync: async (): Promise<{ canceled: boolean; assets: Array<{ uri: string; name: string; size: number }> }> => ({ canceled: true, assets: [] })
};

const Haptics = {
  impactAsync: async () => {}
};

const Clipboard = {
  getStringAsync: async () => ''
};

const Plus = ({ size, color }: { size: number; color: string }) => <Text style={{ color, fontSize: size }}>+</Text>;
const Camera = ({ size, color }: { size: number; color: string }) => <Text style={{ color, fontSize: size }}>[C]</Text>;
const ImageIcon = ({ size, color }: { size: number; color: string }) => <Text style={{ color, fontSize: size }}>[I]</Text>;
const FileText = ({ size, color }: { size: number; color: string }) => <Text style={{ color, fontSize: size }}>[F]</Text>;
const Mic = ({ size, color }: { size: number; color: string }) => <Text style={{ color, fontSize: size }}>[M]</Text>;
const Terminal = ({ size, color }: { size: number; color: string }) => <Text style={{ color, fontSize: size }}>[T]</Text>;
const Sparkles = ({ size, color }: { size: number; color: string }) => <Text style={{ color, fontSize: size }}>[*]</Text>;
const Cpu = ({ size, color }: { size: number; color: string }) => <Text style={{ color, fontSize: size }}>[CPU]</Text>;
const Zap = ({ size, color }: { size: number; color: string }) => <Text style={{ color, fontSize: size }}>[Z]</Text>;
const Layers = ({ size, color }: { size: number; color: string }) => <Text style={{ color, fontSize: size }}>[L]</Text>;
const ShieldAlert = ({ size, color }: { size: number; color: string }) => <Text style={{ color, fontSize: size }}>[S]</Text>;
const RefreshCw = ({ size, color }: { size: number; color: string }) => <Text style={{ color, fontSize: size }}>[R]</Text>;
const X = ({ size, color }: { size: number; color: string }) => <Text style={{ color, fontSize: size }}>[X]</Text>;
const CheckCircle2 = ({ size, color }: { size: number; color: string }) => <Text style={{ color, fontSize: size }}>[OK]</Text>;
const Workflow = ({ size, color }: { size: number; color: string }) => <Text style={{ color, fontSize: size }}>[W]</Text>;

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

interface VortexPlusActionSheetProps {
  visible: boolean;
  onClose: () => void;
  onSelectAction: (actionType: string, payload?: any) => void;
  projectId?: string;
  activeRamMb?: number;
}

export function VortexPlusActionSheet({
  visible,
  onClose,
  onSelectAction,
  projectId,
  activeRamMb = 4096,
}: VortexPlusActionSheetProps) {
  const slideAnim = useRef(new Animated.Value(SCREEN_HEIGHT)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const [isProcessing, setIsProcessing] = useState(false);
  const [activeTab, setActiveTab] = useState<'quick' | 'studio' | 'tools'>('quick');

  const triggerHaptic = useCallback(() => {
    try {
      if (Platform.OS === 'android') {
        Vibration.vibrate(20);
      } else {
        Haptics.impactAsync();
      }
    } catch {
      Vibration.vibrate(15);
    }
  }, []);

  useEffect(() => {
    if (visible) {
      triggerHaptic();
      Animated.parallel([
        Animated.timing(slideAnim, {
          toValue: 0,
          duration: 250,
          useNativeDriver: true,
        }),
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(slideAnim, {
          toValue: SCREEN_HEIGHT,
          duration: 200,
          useNativeDriver: true,
        }),
        Animated.timing(fadeAnim, {
          toValue: 0,
          duration: 150,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [visible, slideAnim, fadeAnim, triggerHaptic]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderMove: (_, gestureState) => {
        if (gestureState.dy > 0) {
          slideAnim.setValue(gestureState.dy);
        }
      },
      onPanResponderRelease: (_, gestureState) => {
        if (gestureState.dy > 100 || gestureState.vy > 0.5) {
          onClose();
        } else {
          Animated.spring(slideAnim, {
            toValue: 0,
            useNativeDriver: true,
            bounciness: 4,
          }).start();
        }
      },
    })
  ).current;

  const handleCameraCapture = async () => {
    try {
      setIsProcessing(true);
      const permissionResult = await ImagePicker.requestCameraPermissionsAsync();
      if (!permissionResult.granted) {
        setIsProcessing(false);
        return;
      }
      const result = await ImagePicker.launchCameraAsync();
      if (!result.canceled && result.assets && result.assets.length > 0) {
        onSelectAction('camera_capture', { uri: result.assets[0].uri });
        onClose();
      }
    } catch {
      try {
        onSelectAction('error', { message: 'Camera capture failed under MIUI resource limits' });
      } catch {
      }
    } finally {
      setIsProcessing(false);
    }
  };

  const handlePickImage = async () => {
    try {
      setIsProcessing(true);
      const result = await ImagePicker.launchImageLibraryAsync();
      if (!result.canceled && result.assets && result.assets.length > 0) {
        onSelectAction('image_picked', { uri: result.assets[0].uri });
        onClose();
      }
    } catch {
    } finally {
      setIsProcessing(false);
    }
  };

  const handlePickDocument = async () => {
    try {
      setIsProcessing(true);
      const result = await DocumentPicker.getDocumentAsync();
      if (!result.canceled && result.assets && result.assets.length > 0) {
        onSelectAction('document_attached', { 
          uri: result.assets[0].uri,
          name: result.assets[0].name,
          size: result.assets[0].size 
        });
        onClose();
      }
    } catch {
    } finally {
      setIsProcessing(false);
    }
  };

  const handleClipboardPaste = async () => {
    try {
      const content = await Clipboard.getStringAsync();
      if (content) {
        onSelectAction('clipboard_paste', { content });
        onClose();
      }
    } catch {
    }
  };

  const handleStudioTrigger = (studioType: string) => {
    try {
      triggerHaptic();
      onSelectAction('studio_trigger', { studioType, projectId });
      onClose();
    } catch {
    }
  };

  if (!visible) {
    return null;
  }

  function renderSheetContent() {
    return (
      <View style={styles.contentWrapper}>
        <View style={styles.handleBarContainer}>
          <View style={styles.handleBar} />
        </View>

        <View style={styles.headerRow}>
          <View style={styles.headerTitleContainer}>
            <Sparkles size={18} color="#A78BFA" />
            <Text style={styles.headerTitle}>VORTEX STUDIO ACTION</Text>
          </View>
          <View style={styles.ramBadge}>
            <Cpu size={12} color="#34D399" />
            <Text style={styles.ramText}>{activeRamMb}MB RAM</Text>
          </View>
          <TouchableOpacity onPress={onClose} style={styles.closeButton}>
            <X size={18} color="#94A3B8" />
          </TouchableOpacity>
        </View>

        <View style={styles.tabRow}>
          <TouchableOpacity 
            style={[styles.tabButton, activeTab === 'quick' && styles.tabButtonActive]}
            onPress={() => { triggerHaptic(); setActiveTab('quick'); }}
          >
            <Zap size={14} color={activeTab === 'quick' ? '#FFFFFF' : '#94A3B8'} />
            <Text style={[styles.tabText, activeTab === 'quick' && styles.tabTextActive]}>Quick</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.tabButton, activeTab === 'studio' && styles.tabButtonActive]}
            onPress={() => { triggerHaptic(); setActiveTab('studio'); }}
          >
            <Layers size={14} color={activeTab === 'studio' ? '#FFFFFF' : '#94A3B8'} />
            <Text style={[styles.tabText, activeTab === 'studio' && styles.tabTextActive]}>Studios</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.tabButton, activeTab === 'tools' && styles.tabButtonActive]}
            onPress={() => { triggerHaptic(); setActiveTab('tools'); }}
          >
            <Terminal size={14} color={activeTab === 'tools' ? '#FFFFFF' : '#94A3B8'} />
            <Text style={[styles.tabText, activeTab === 'tools' && styles.tabTextActive]}>Tools</Text>
          </TouchableOpacity>
        </View>

        <ScrollView 
          style={styles.actionScroll}
          contentContainerStyle={styles.actionScrollContent}
          showsVerticalScrollIndicator={false}
          nestedScrollEnabled
        >
          {activeTab === 'quick' && (
            <View style={styles.gridContainer}>
              <TouchableOpacity style={styles.actionCard} onPress={handleCameraCapture} disabled={isProcessing}>
                <View style={[styles.iconBox, { backgroundColor: 'rgba(239, 68, 68, 0.15)' }]}>
                  <Camera size={22} color="#F87171" />
                </View>
                <Text style={styles.actionCardTitle}>Camera Capture</Text>
                <Text style={styles.actionCardSubtitle}>Doubt lens OCR</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.actionCard} onPress={handlePickImage} disabled={isProcessing}>
                <View style={[styles.iconBox, { backgroundColor: 'rgba(59, 130, 246, 0.15)' }]}>
                  <ImageIcon size={22} color="#60A5FA" />
                </View>
                <Text style={styles.actionCardTitle}>Image Gallery</Text>
                <Text style={styles.actionCardSubtitle}>Attach photo</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.actionCard} onPress={handlePickDocument} disabled={isProcessing}>
                <View style={[styles.iconBox, { backgroundColor: 'rgba(234, 179, 8, 0.15)' }]}>
                  <FileText size={22} color="#FACC15" />
                </View>
                <Text style={styles.actionCardTitle}>Document / PDF</Text>
                <Text style={styles.actionCardSubtitle}>RAG ingest source</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.actionCard} onPress={handleClipboardPaste}>
                <View style={[styles.iconBox, { backgroundColor: 'rgba(168, 85, 247, 0.15)' }]}>
                  <Plus size={22} color="#C084FC" />
                </View>
                <Text style={styles.actionCardTitle}>Paste Clipboard</Text>
                <Text style={styles.actionCardSubtitle}>Inject context</Text>
              </TouchableOpacity>
            </View>
          )}

          {activeTab === 'studio' && (
            <View style={styles.gridContainer}>
              <TouchableOpacity style={styles.actionCard} onPress={() => handleStudioTrigger('code')}>
                <View style={[styles.iconBox, { backgroundColor: 'rgba(16, 185, 129, 0.15)' }]}>
                  <Terminal size={22} color="#34D399" />
                </View>
                <Text style={styles.actionCardTitle}>Code Studio</Text>
                <Text style={styles.actionCardSubtitle}>Qwen 1.5B GGUF</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.actionCard} onPress={() => handleStudioTrigger('image')}>
                <View style={[styles.iconBox, { backgroundColor: 'rgba(236, 72, 153, 0.15)' }]}>
                  <Sparkles size={22} color="#F472B6" />
                </View>
                <Text style={styles.actionCardTitle}>Skia Vision</Text>
                <Text style={styles.actionCardSubtitle}>Canvas & MODNet</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.actionCard} onPress={() => handleStudioTrigger('voice')}>
                <View style={[styles.iconBox, { backgroundColor: 'rgba(14, 165, 233, 0.15)' }]}>
                  <Mic size={22} color="#38BDF8" />
                </View>
                <Text style={styles.actionCardTitle}>Voice Studio</Text>
                <Text style={styles.actionCardSubtitle}>Sherpa-ONNX ASR</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.actionCard} onPress={() => handleStudioTrigger('rag')}>
                <View style={[styles.iconBox, { backgroundColor: 'rgba(249, 115, 22, 0.15)' }]}>
                  <Workflow size={22} color="#FB923C" />
                </View>
                <Text style={styles.actionCardTitle}>Vector Vault</Text>
                <Text style={styles.actionCardSubtitle}>SQLite Local RAG</Text>
              </TouchableOpacity>
            </View>
          )}

          {activeTab === 'tools' && (
            <View style={styles.listContainer}>
              <TouchableOpacity style={styles.listItem} onPress={() => { triggerHaptic(); onSelectAction('shizuku_exec'); onClose(); }}>
                <Terminal size={18} color="#38BDF8" />
                <View style={styles.listTextContainer}>
                  <Text style={styles.listTitle}>Execute Shizuku Shell</Text>
                  <Text style={styles.listSubtitle}>Rootless ADB privilege execution</Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity style={styles.listItem} onPress={() => { triggerHaptic(); onSelectAction('memory_gc'); onClose(); }}>
                <RefreshCw size={18} color="#34D399" />
                <View style={styles.listTextContainer}>
                  <Text style={styles.listTitle}>Force Memory GC</Text>
                  <Text style={styles.listSubtitle}>Free unmanaged GGUF/ONNX buffers</Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity style={styles.listItem} onPress={() => { triggerHaptic(); onSelectAction('diagnostics'); onClose(); }}>
                <ShieldAlert size={18} color="#FACC15" />
                <View style={styles.listTextContainer}>
                  <Text style={styles.listTitle}>Run Diagnostics</Text>
                  <Text style={styles.listSubtitle}>Redmi Note 9 Pro thermal & RAM check</Text>
                </View>
              </TouchableOpacity>
            </View>
          )}
        </ScrollView>

        <View style={styles.footerRow}>
          <CheckCircle2 size={14} color="#34D399" />
          <Text style={styles.footerText}>MIUI 14 Optimized | Zero Latency Bridge</Text>
        </View>
      </View>
    );
  }

  return (
    <Modal
      transparent
      visible={visible}
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <Animated.View style={[styles.backdrop, { opacity: fadeAnim }]}>
        <TouchableOpacity 
          style={styles.backdropTouch} 
          activeOpacity={1} 
          onPress={onClose} 
        />
        <Animated.View
          style={[
            styles.sheetContainer,
            { transform: [{ translateY: slideAnim }] },
          ]}
          {...panResponder.panHandlers}
        >
          {Platform.OS === 'android' ? (
            <View style={[styles.glassContainer, { backgroundColor: 'rgba(10, 13, 20, 0.94)' }]}>
              {renderSheetContent()}
            </View>
          ) : (
            <BlurView intensity={80} tint="dark" style={styles.glassContainer}>
              {renderSheetContent()}
            </BlurView>
          )}
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'flex-end',
  },
  backdropTouch: {
    flex: 1,
  },
  sheetContainer: {
    width: SCREEN_WIDTH,
    maxHeight: SCREEN_HEIGHT * 0.75,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.12)',
  },
  glassContainer: {
    width: '100%',
    paddingBottom: Platform.OS === 'android' ? 24 : 34,
  },
  contentWrapper: {
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  handleBarContainer: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  handleBar: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
  },
  headerTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#F1F5F9',
    letterSpacing: 1.2,
  },
  ramBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(52, 211, 153, 0.1)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.2)',
  },
  ramText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#34D399',
  },
  closeButton: {
    padding: 4,
  },
  tabRow: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 10,
    padding: 4,
    marginVertical: 14,
  },
  tabButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 8,
  },
  tabButtonActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  tabText: {
    fontSize: 12,
    fontWeight: '500',
    color: '#94A3B8',
  },
  tabTextActive: {
    fontWeight: '700',
    color: '#FFFFFF',
  },
  actionScroll: {
    maxHeight: 280,
  },
  actionScrollContent: {
    paddingBottom: 12,
  },
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    justifyContent: 'space-between',
  },
  actionCard: {
    width: (SCREEN_WIDTH - 52) / 2,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    gap: 8,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionCardTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#F8FAFC',
  },
  actionCardSubtitle: {
    fontSize: 11,
    color: '#94A3B8',
  },
  listContainer: {
    gap: 10,
  },
  listItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  listTextContainer: {
    flex: 1,
    gap: 2,
  },
  listTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#F8FAFC',
  },
  listSubtitle: {
    fontSize: 11,
    color: '#94A3B8',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
  },
  footerText: {
    fontSize: 10,
    color: '#64748B',
    fontWeight: '500',
    letterSpacing: 0.5,
  },
});
