import { Platform } from 'react-native';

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
  createdAt?: number;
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
  timestamp?: number;
  model?: ModelProvider;
  systemPromptOverride?: string;
  isPinned: boolean;
  projectId?: string;
  tagList?: string[];
  messageCount?: number;
  totalTokensUsed?: number;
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
