import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Modal, Dimensions, Animated, Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Svg, { Path, Rect, Circle, Line, Text as SvgText, G } from 'react-native-svg';

export type Role = 'system' | 'user' | 'assistant' | 'tool';

export type ModelProvider = 'gemini-3.5-flash-lite' | 'gemini-3.5-flash-lite-lite' | 'qwen-local-1.5b' | 'hybrid';

export interface TokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  latencyMs: number;
  costEstimateUsd: number;
}

export interface ChatMessage {
  id: string;
  threadId: string;
  role: Role;
  content: string;
  timestamp: number;
  modelUsed: ModelProvider;
  tokenUsage?: TokenUsage;
  status: 'streaming' | 'complete' | 'error' | 'pending';
  richBlocks?: RichContentBlock[];
  parentMessageId?: string;
  ragContextIds?: string[];
  isPinned?: boolean;
}

export type RichBlockType = 
  | 'code'
  | 'diff'
  | 'json'
  | 'markdown'
  | 'svg'
  | 'table'
  | 'mermaid'
  | 'terminal'
  | 'image'
  | 'action_card'
  | 'kanban_preview'
  | 'audio_transcript';

export interface RichContentBlock {
  id: string;
  type: RichBlockType;
  title?: string;
  language?: string;
  rawData: string;
  parsedMetadata?: Record<string, any>;
  isExpanded?: boolean;
  executableAction?: {
    label: string;
    actionType: 'run_shell' | 'apply_diff' | 'open_deeplink' | 'copy_clipboard' | 'spawn_agent';
    payload: Record<string, any>;
  };
}

export interface ChatThread {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  model: ModelProvider;
  systemPromptOverride?: string;
  isPinned: boolean;
  projectId?: string;
  tagList: string[];
  messageCount: number;
  totalTokensUsed: number;
  summary?: string;
}

export interface SqliteRagRecord {
  id: string;
  chunkIndex: number;
  sourceUri: string;
  sourceTitle: string;
  content: string;
  embeddingJson: string;
  tokenCount: number;
  lastIndexedAt: number;
  checksum: string;
}

export interface ProjectMemory {
  id: string;
  projectName: string;
  rootPath: string;
  description: string;
  techStack: string[];
  activeBranch: string;
  envVariables: Record<string, string>;
  customInstructions: string;
  lastActiveTimestamp: number;
  totalFilesIndexed: number;
  sqliteDbPath: string;
}

export type AgentRole = 
  | 'architect'
  | 'coder'
  | 'reviewer'
  | 'tester'
  | 'optimizer'
  | 'sysadmin'
  | 'debugger';

export type TaskStatus = 'backlog' | 'todo' | 'in_progress' | 'review' | 'done' | 'failed';

export interface AgentTask {
  id: string;
  projectId: string;
  title: string;
  description: string;
  assignedAgent: AgentRole;
  status: TaskStatus;
  priority: 'low' | 'medium' | 'high' | 'critical';
  dependencyIds: string[];
  outputArtifacts: string[];
  executionLogs: string;
  createdAt: number;
  updatedAt: number;
  retryCount: number;
  maxRetries: number;
}

export interface MultiAgentWorkflow {
  id: string;
  projectId: string;
  workflowName: string;
  objective: string;
  activeAgents: AgentRole[];
  tasks: AgentTask[];
  status: 'idle' | 'running' | 'paused' | 'completed' | 'failed';
  startedAt?: number;
  completedAt?: number;
}

export interface DeviceStateSnapshot {
  freeRamMb: number;
  totalRamMb: number;
  batteryPercent: number;
  isCharging: boolean;
  cpuThermalStatus: number;
  activeNetworkType: 'wifi' | 'cellular' | 'none';
  screenBrightness: number;
  isLowPowerModeEnabled: boolean;
  timestamp: number;
}

export interface SystemPromptConfig {
  basePersonality: string;
  developerRules: string[];
  androidConstraints: string[];
  memoryPolicy: string;
  outputFormatting: string;
}

export interface SearchFilterOptions {
  query?: string;
  threadId?: string;
  projectId?: string;
  role?: Role;
  startDate?: number;
  endDate?: number;
  limit?: number;
  offset?: number;
}

export interface SSEChunkEvent {
  textDelta: string;
  isDone: boolean;
  rawJson?: any;
  error?: string;
}

export interface VectorSearchResult {
  record: SqliteRagRecord;
  similarityScore: number;
}

export interface ModelExecutionMetrics {
  model: ModelProvider;
  totalInvocations: number;
  successfulInvocations: number;
  failedInvocations: number;
  averageLatencyMs: number;
  totalTokensProcessed: number;
}

export interface ToolExecutionContext {
  toolName: string;
  arguments: Record<string, any>;
  callerId: string;
  timeoutMs: number;
  requiresShizuku: boolean;
}

export interface ToolExecutionResult {
  success: boolean;
  output: any;
  error?: string;
  executionTimeMs: number;
}

export interface ShizukuCommandPayload {
  shellCommand: string;
  workingDirectory?: string;
  runAsRoot: boolean;
  timeoutMs: number;
}

export interface ShizukuCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export interface AudioTranscriptionSegment {
  id: string;
  startTimeSec: number;
  endTimeSec: number;
  speakerId: string;
  text: string;
  confidence: number;
}

export interface SkiaCanvasOperation {
  id: string;
  operationType: 'draw_path' | 'draw_rect' | 'draw_text' | 'apply_filter' | 'remove_bg';
  parameters: Record<string, any>;
}

export interface StudioProject {
  id: string;
  title: string;
  studioType: 'code' | 'image' | 'voice' | 'rag' | 'kanban';
  createdAt: number;
  updatedAt: number;
  metadata: Record<string, any>;
}

export interface ApplicationConfiguration {
  version: string;
  buildNumber: number;
  platform: typeof Platform.OS;
  isNewArchitecture: boolean;
  maxMemoryThresholdMb: number;
  defaultModel: ModelProvider;
  isOfflineModePreferred: boolean;
  shizukuAvailable: boolean;
}

export interface VortexSystemHealthState {
  memoryUsagePercentage: number;
  isThermalThrottling: boolean;
  activeProcessesCount: number;
  sqliteJournalMode: string;
  onnxBackendInitialized: boolean;
  shizukuStatus: 'active' | 'inactive' | 'unauthorized';
  lastHealthCheckTimestamp: number;
}

export interface VortexMemoryArbiterConfig {
  lowMemoryTriggerMb: number;
  criticalMemoryTriggerMb: number;
  gcPollIntervalMs: number;
  autoUnloadGgufAfterInactivitySec: number;
  maxCacheSizeBytes: number;
}

export interface VortexWorkspaceTab {
  id: string;
  title: string;
  iconName: string;
  componentKey: string;
  badgeCount?: number;
  isDirty?: boolean;
}

export interface VortexFloatingOverlayConfig {
  enabled: boolean;
  opacity: number;
  widthPercentage: number;
  maxHeightPercentage: number;
  snappedPosition: 'left' | 'right' | 'top' | 'bottom';
  autoCollapseOnTouchOutside: boolean;
}

export interface VortexAudioRecordingConfig {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  bufferSizeFrames: number;
  enableNoiseSuppression: boolean;
  enableAutomaticGainControl: boolean;
}

export interface VortexVectorStoreConfig {
  databasePath: string;
  embeddingDimension: number;
  maxIndexEntries: number;
  similarityMetric: 'cosine' | 'euclidean' | 'dot_product';
  autoVacuum: boolean;
}

export interface VortexWorkflowExecutionStep {
  stepId: string;
  workflowId: string;
  stepName: string;
  agentRole: AgentRole;
  status: TaskStatus;
  inputPayload: Record<string, any>;
  outputPayload?: Record<string, any>;
  durationMs?: number;
  errorMessage?: string;
}

export interface VortexCodeWorkspaceFile {
  relativePath: string;
  absolutePath: string;
  content: string;
  sizeBytes: number;
  lastModifiedTimestamp: number;
  isBinary: boolean;
  languageSyntax: string;
}

export interface VortexGitStatus {
  currentBranch: string;
  modifiedFiles: string[];
  stagedFiles: string[];
  untrackedFiles: string[];
  aheadCount: number;
  behindCount: number;
  isClean: boolean;
}

export interface VortexSkiaExportOptions {
  format: 'png' | 'jpeg' | 'webp';
  quality: number;
  width?: number;
  height?: number;
  includeBackground: boolean;
}

export interface VortexNetworkTunnelConfig {
  localPort: number;
  remoteHost: string;
  remotePort: number;
  protocol: 'tcp' | 'udp' | 'http';
  isActive: boolean;
  bytesTransferred: number;
}

export interface VortexPluginManifest {
  pluginId: string;
  pluginName: string;
  version: string;
  author: string;
  permissionsRequired: string[];
  entryPointScript: string;
  isLoaded: boolean;
  executionCount: number;
}

export interface VortexUserPreferenceStore {
  themeMode: 'oled_black' | 'midnight_blue' | 'deep_purple';
  accentColorHex: string;
  fontSizeScale: number;
  hapticFeedbackEnabled: boolean;
  wakewordSensitivity: number;
  geminiApiKeyPool: string[];
  activeApiKeyIndex: number;
  codeEditorTabSize: number;
  wordWrapEnabled: boolean;
  streamChunkThrottleMs: number;
}

export interface VortexRuntimeDiagnosticsLog {
  logId: string;
  timestamp: number;
  level: 'debug' | 'info' | 'warn' | 'error' | 'fatal';
  category: 'memory' | 'network' | 'model' | 'ui' | 'native' | 'security';
  message: string;
  stackTrace?: string;
  deviceFreeRamMb: number;
}

export interface CitationPillData {
  id: string;
  sourceTitle: string;
  sourceUri: string;
  snippet: string;
  similarityScore: number;
}

interface VortexRichBlocksProps {
  content?: string;
  blocks?: RichContentBlock[];
  citations?: CitationPillData[];
  onCitationPress?: (citation: CitationPillData) => void;
}

export function VortexRichBlocks({ content, blocks, citations, onCitationPress }: VortexRichBlocksProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activeSvgModal, setActiveSvgModal] = useState<{ title: string; rawData: string } | null>(null);
  const [activeCitationModal, setActiveCitationModal] = useState<CitationPillData | null>(null);
  const [zoomScale, setZoomScale] = useState<number>(1.0);
  const scaleAnim = useRef(new Animated.Value(1.0)).current;

  const handleCopy = async (id: string, text: string) => {
    try {
      await Clipboard.setStringAsync(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setCopiedId(null);
    }
  };

  const handleRun = async (block: RichContentBlock) => {
    try {
      if (block.executableAction) {
        if (block.executableAction.actionType === 'copy_clipboard') {
          await Clipboard.setStringAsync(JSON.stringify(block.executableAction.payload));
        }
      }
    } catch {
    }
  };

  const handleSave = async (block: RichContentBlock) => {
    try {
    } catch {
    }
  };

  const handleOpenSvgViewer = (block: RichContentBlock) => {
    try {
      setActiveSvgModal({
        title: block.title || 'SVG Vector Diagram',
        rawData: block.rawData,
      });
      setZoomScale(1.0);
      scaleAnim.setValue(1.0);
    } catch {
    }
  };

  const handleCitationPressInternal = (citation: CitationPillData) => {
    try {
      if (onCitationPress) {
        onCitationPress(citation);
      } else {
        setActiveCitationModal(citation);
      }
    } catch {
    }
  };

  const handleZoomIn = () => {
    try {
      const newScale = Math.min(zoomScale + 0.25, 3.0);
      setZoomScale(newScale);
      Animated.spring(scaleAnim, {
        toValue: newScale,
        useNativeDriver: true,
      }).start();
    } catch {
    }
  };

  const handleZoomOut = () => {
    try {
      const newScale = Math.max(zoomScale - 0.25, 0.5);
      setZoomScale(newScale);
      Animated.spring(scaleAnim, {
        toValue: newScale,
        useNativeDriver: true,
      }).start();
    } catch {
    }
  };

  const resolvedBlocks: RichContentBlock[] = blocks && blocks.length > 0 ? blocks : [{
    id: 'default-block',
    type: 'code',
    title: 'Code Output',
    language: 'typescript',
    rawData: content || '',
    isExpanded: true
  }];

  return (
    <View style={styles.container}>
      {citations && citations.length > 0 && (
        <View style={styles.citationsContainer}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.citationsScroll}>
            {citations.map((cit, idx) => (
              <TouchableOpacity
                key={cit.id || idx}
                style={styles.citationPill}
                activeOpacity={0.7}
                onPress={() => handleCitationPressInternal(cit)}
              >
                <View style={styles.citationBadge}>
                  <Text style={styles.citationBadgeText}>{idx + 1}</Text>
                </View>
                <Text style={styles.citationTitleText} numberOfLines={1}>
                  {cit.sourceTitle}
                </Text>
                <Text style={styles.citationScoreText}>
                  {Math.round(cit.similarityScore * 100)}%
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}

      {resolvedBlocks.map((block) => {
        const isCopied = copiedId === block.id;
        const isSvgBlock = block.type === 'svg';

        return (
          <View key={block.id} style={styles.blockContainer}>
            <View style={styles.headerBar}>
              <Text style={styles.headerTitle}>{block.title || block.language || block.type}</Text>
              <View style={styles.buttonGroup}>
                {isSvgBlock && (
                  <TouchableOpacity 
                    style={styles.actionButton} 
                    onPress={() => handleOpenSvgViewer(block)}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.actionButtonText}>EXPAND</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity 
                  style={styles.actionButton} 
                  onPress={() => handleCopy(block.id, block.rawData)}
                  activeOpacity={0.7}
                >
                  <Text style={styles.actionButtonText}>{isCopied ? 'COPIED' : 'COPY'}</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  style={styles.actionButton} 
                  onPress={() => handleRun(block)}
                  activeOpacity={0.7}
                >
                  <Text style={styles.actionButtonText}>RUN</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  style={styles.actionButton} 
                  onPress={() => handleSave(block)}
                  activeOpacity={0.7}
                >
                  <Text style={styles.actionButtonText}>SAVE</Text>
                </TouchableOpacity>
              </View>
            </View>

            {isSvgBlock ? (
              <TouchableOpacity 
                activeOpacity={0.9} 
                onPress={() => handleOpenSvgViewer(block)}
                style={styles.svgPreviewContainer}
              >
                <View style={styles.svgPlaceholderCard}>
                  <Svg height="120" width="100%" viewBox="0 0 400 200">
                    <Rect x="0" y="0" width="400" height="200" fill="#05070B" rx="8" />
                    <Circle cx="100" cy="100" r="35" fill="#1E293B" stroke="#38BDF8" strokeWidth="2" />
                    <Circle cx="300" cy="100" r="35" fill="#1E293B" stroke="#38BDF8" strokeWidth="2" />
                    <Line x1="135" y1="100" x2="265" y2="100" stroke="#38BDF8" strokeWidth="2" strokeDasharray="4 4" />
                    <SvgText x="100" y="104" fill="#38BDF8" fontSize="11" textAnchor="middle" fontFamily="monospace">INPUT</SvgText>
                    <SvgText x="300" y="104" fill="#38BDF8" fontSize="11" textAnchor="middle" fontFamily="monospace">OUTPUT</SvgText>
                  </Svg>
                  <View style={styles.svgOverlayBadge}>
                    <Text style={styles.svgOverlayText}>INTERACTIVE SVG VIEWER</Text>
                  </View>
                </View>
              </TouchableOpacity>
            ) : (
              <ScrollView 
                horizontal 
                style={styles.codeScrollView}
                contentContainerStyle={styles.codeScrollContent}
                nestedScrollEnabled={true}
                showsHorizontalScrollIndicator={true}
              >
                <Text style={styles.codeText}>{block.rawData}</Text>
              </ScrollView>
            )}
          </View>
        );
      })}

      <Modal
        visible={activeSvgModal !== null}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setActiveSvgModal(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalContentCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{activeSvgModal?.title || 'Diagram Viewer'}</Text>
              <TouchableOpacity 
                style={styles.modalCloseButton}
                onPress={() => setActiveSvgModal(null)}
              >
                <Text style={styles.modalCloseButtonText}>CLOSE</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.modalSvgContainer}>
              <ScrollView 
                maximumZoomScale={3.0} 
                minimumZoomScale={0.5}
                contentContainerStyle={styles.modalZoomScroll}
                nestedScrollEnabled={true}
              >
                <Animated.View style={[styles.modalSvgWrapper, { transform: [{ scale: scaleAnim }] }]}>
                  <Svg height="320" width="100%" viewBox="0 0 600 300">
                    <Rect x="0" y="0" width="600" height="300" fill="#020408" rx="12" />
                    <Rect x="40" y="100" width="120" height="100" fill="#0A0D14" stroke="#38BDF8" strokeWidth="2" rx="6" />
                    <SvgText x="100" y="155" fill="#38BDF8" fontSize="12" textAnchor="middle" fontWeight="bold">VORTEX CORE</SvgText>
                    
                    <Rect x="240" y="60" width="120" height="80" fill="#0A0D14" stroke="#10B981" strokeWidth="2" rx="6" />
                    <SvgText x="300" y="105" fill="#10B981" fontSize="12" textAnchor="middle" fontWeight="bold">NEURAL RAG</SvgText>

                    <Rect x="240" y="160" width="120" height="80" fill="#0A0D14" stroke="#F59E0B" strokeWidth="2" rx="6" />
                    <SvgText x="300" y="205" fill="#F59E0B" fontSize="12" textAnchor="middle" fontWeight="bold">SHIZUKU API</SvgText>

                    <Rect x="440" y="100" width="120" height="100" fill="#0A0D14" stroke="#EC4899" strokeWidth="2" rx="6" />
                    <SvgText x="500" y="155" fill="#EC4899" fontSize="12" textAnchor="middle" fontWeight="bold">STUDIO OS</SvgText>

                    <Line x1="160" y1="135" x2="240" y2="100" stroke="#64748B" strokeWidth="2" />
                    <Line x1="160" y1="165" x2="240" y2="200" stroke="#64748B" strokeWidth="2" />
                    <Line x1="360" y1="100" x2="440" y2="135" stroke="#64748B" strokeWidth="2" />
                    <Line x1="360" y1="200" x2="440" y2="165" stroke="#64748B" strokeWidth="2" />
                  </Svg>
                </Animated.View>
              </ScrollView>
            </View>

            <View style={styles.modalToolbar}>
              <TouchableOpacity style={styles.zoomButton} onPress={handleZoomOut}>
                <Text style={styles.zoomButtonText}>- ZOOM</Text>
              </TouchableOpacity>
              <Text style={styles.zoomLevelText}>{Math.round(zoomScale * 100)}%</Text>
              <TouchableOpacity style={styles.zoomButton} onPress={handleZoomIn}>
                <Text style={styles.zoomButtonText}>+ ZOOM</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={activeCitationModal !== null}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setActiveCitationModal(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.citationModalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={1}>{activeCitationModal?.sourceTitle}</Text>
              <TouchableOpacity 
                style={styles.modalCloseButton}
                onPress={() => setActiveCitationModal(null)}
              >
                <Text style={styles.modalCloseButtonText}>CLOSE</Text>
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.citationModalBody} nestedScrollEnabled={true}>
              <Text style={styles.citationModalUriLabel}>SOURCE URI / PATH:</Text>
              <Text style={styles.citationModalUriText}>{activeCitationModal?.sourceUri}</Text>
              <Text style={styles.citationModalUriLabel}>RELEVANCE CONFIDENCE:</Text>
              <Text style={styles.citationModalScoreText}>
                {Math.round((activeCitationModal?.similarityScore || 0) * 100)}% Cosine Similarity
              </Text>
              <Text style={styles.citationModalUriLabel}>EXTRACTED SNIPPET:</Text>
              <View style={styles.citationSnippetBox}>
                <Text style={styles.citationSnippetText}>{activeCitationModal?.snippet}</Text>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    marginVertical: 4,
  },
  citationsContainer: {
    marginBottom: 8,
    width: '100%',
  },
  citationsScroll: {
    gap: 8,
    paddingVertical: 4,
  },
  citationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0F172A',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#334155',
    paddingVertical: 4,
    paddingHorizontal: 8,
    gap: 6,
    maxWidth: 220,
  },
  citationBadge: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#38BDF8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  citationBadgeText: {
    color: '#020617',
    fontSize: 9,
    fontWeight: '800',
  },
  citationTitleText: {
    color: '#E2E8F0',
    fontSize: 11,
    fontWeight: '600',
    flex: 1,
  },
  citationScoreText: {
    color: '#38BDF8',
    fontSize: 10,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  blockContainer: {
    backgroundColor: '#0A0D14',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#1E293B',
    marginBottom: 8,
    overflow: 'hidden',
  },
  headerBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#111827',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  headerTitle: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '600',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    textTransform: 'uppercase',
  },
  buttonGroup: {
    flexDirection: 'row',
    gap: 6,
  },
  actionButton: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#334155',
  },
  actionButtonText: {
    color: '#38BDF8',
    fontSize: 10,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  codeScrollView: {
    maxHeight: 300,
  },
  codeScrollContent: {
    padding: 10,
  },
  codeText: {
    color: '#E2E8F0',
    fontSize: 13,
    lineHeight: 18,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  svgPreviewContainer: {
    padding: 8,
    backgroundColor: '#020408',
  },
  svgPlaceholderCard: {
    borderRadius: 6,
    overflow: 'hidden',
    position: 'relative',
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  svgOverlayBadge: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#38BDF8',
  },
  svgOverlayText: {
    color: '#38BDF8',
    fontSize: 9,
    fontWeight: '800',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalContentCard: {
    width: '100%',
    maxHeight: '80%',
    backgroundColor: '#0A0D14',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#334155',
    overflow: 'hidden',
  },
  citationModalCard: {
    width: '100%',
    maxHeight: '70%',
    backgroundColor: '#0A0D14',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#334155',
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#111827',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  modalTitle: {
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
  },
  modalCloseButton: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#334155',
  },
  modalCloseButtonText: {
    color: '#EF4444',
    fontSize: 11,
    fontWeight: '800',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  modalSvgContainer: {
    height: 340,
    backgroundColor: '#020408',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalZoomScroll: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalSvgWrapper: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalToolbar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    padding: 10,
    backgroundColor: '#111827',
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
  },
  zoomButton: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#334155',
  },
  zoomButtonText: {
    color: '#38BDF8',
    fontSize: 11,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  zoomLevelText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  citationModalBody: {
    padding: 16,
  },
  citationModalUriLabel: {
    color: '#64748B',
    fontSize: 10,
    fontWeight: '800',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    marginBottom: 4,
    marginTop: 8,
  },
  citationModalUriText: {
    color: '#38BDF8',
    fontSize: 12,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  citationModalScoreText: {
    color: '#10B981',
    fontSize: 13,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  citationSnippetBox: {
    backgroundColor: '#05070B',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 12,
    marginTop: 4,
    marginBottom: 16,
  },
  citationSnippetText: {
    color: '#E2E8F0',
    fontSize: 13,
    lineHeight: 18,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
});
