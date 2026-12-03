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

import * as SQLite from 'expo-sqlite';
import * as FileSystem from 'expo-file-system';
import { SqliteRagRecord as ContractSqliteRagRecord, ProjectMemory as ContractProjectMemory, VectorSearchResult as ContractVectorSearchResult } from './vortexSqliteRag';

let dbInstance: SQLite.SQLiteDatabase | null = null;
const MAX_RETRY_COUNT = 3;
const RETRY_DELAY_MS = 250;
const CONNECTION_TIMEOUT_MS = 5000;

async function executeWithRetry<T>(operation: () => Promise<T>, retries = MAX_RETRY_COUNT): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (retries <= 0) {
      throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    return executeWithRetry(operation, retries - 1);
  }
}

export async function getVortexDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (dbInstance) {
    try {
      await dbInstance.getFirstAsync('SELECT 1;');
      return dbInstance;
    } catch {
      dbInstance = null;
    }
  }

  return executeWithRetry(async () => {
    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error('SQLite connection timeout')), CONNECTION_TIMEOUT_MS);
    });

    const initPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('vortex_rag_v5.db', {
        useNewConnection: true,
      });
      
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        PRAGMA synchronous = NORMAL;
        PRAGMA temp_store = MEMORY;
        PRAGMA cache_size = -4000;
        PRAGMA mmap_size = 30000000;
        PRAGMA wal_autocheckpoint = 1000;

        CREATE TABLE IF NOT EXISTS project_memories (
          id TEXT PRIMARY KEY NOT NULL,
          projectName TEXT NOT NULL,
          rootPath TEXT NOT NULL,
          description TEXT,
          techStack TEXT NOT NULL,
          activeBranch TEXT NOT NULL,
          envVariables TEXT NOT NULL,
          customInstructions TEXT NOT NULL,
          lastActiveTimestamp INTEGER NOT NULL,
          totalFilesIndexed INTEGER NOT NULL,
          sqliteDbPath TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sqlite_rag_records (
          id TEXT PRIMARY KEY NOT NULL,
          projectId TEXT NOT NULL,
          chunkIndex INTEGER NOT NULL,
          sourceUri TEXT NOT NULL,
          sourceTitle TEXT NOT NULL,
          content TEXT NOT NULL,
          embeddingBlob BLOB,
          embeddingJson TEXT,
          tokenCount INTEGER NOT NULL,
          lastIndexedAt INTEGER NOT NULL,
          checksum TEXT NOT NULL,
          FOREIGN KEY (projectId) REFERENCES project_memories(id) ON DELETE CASCADE
        );

        CREATE VIRTUAL TABLE IF NOT EXISTS vortex_fts USING fts5(
          recordId UNINDEXED,
          projectId UNINDEXED,
          sourceTitle,
          content,
          tokenize = 'porter unicode61'
        );

        CREATE TABLE IF NOT EXISTS captured_notifications (
          id TEXT PRIMARY KEY NOT NULL,
          packageName TEXT NOT NULL,
          title TEXT NOT NULL,
          text TEXT NOT NULL,
          timestamp INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS pc_sync_queue (
          id TEXT PRIMARY KEY NOT NULL,
          action TEXT NOT NULL,
          payload TEXT NOT NULL,
          status TEXT NOT NULL,
          timestamp INTEGER NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_rag_project ON sqlite_rag_records(projectId);
        CREATE INDEX IF NOT EXISTS idx_rag_checksum ON sqlite_rag_records(checksum);
        CREATE INDEX IF NOT EXISTS idx_sync_status ON pc_sync_queue(status);
        CREATE INDEX IF NOT EXISTS idx_notif_timestamp ON captured_notifications(timestamp DESC);
      `);

      dbInstance = db;
      return db;
    })();

    return await Promise.race([initPromise, timeoutPromise]);
  });
}

function float32ArrayToBlob(arr: Float32Array): Uint8Array {
  return new Uint8Array(arr.buffer);
}

function blobToFloat32Array(blob: Uint8Array | null | ArrayBuffer): Float32Array {
  if (!blob) {
    return new Float32Array(0);
  }
  const buffer = blob instanceof Uint8Array ? blob.buffer : blob;
  return new Float32Array(buffer);
}

export async function upsertProjectMemory(project: ContractProjectMemory): Promise<void> {
  const db = await getVortexDatabase();
  await executeWithRetry(async () => {
    await db.runAsync(
      `INSERT OR REPLACE INTO project_memories 
       (id, projectName, rootPath, description, techStack, activeBranch, envVariables, customInstructions, lastActiveTimestamp, totalFilesIndexed, sqliteDbPath)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      project.id,
      project.projectName,
      project.rootPath,
      project.description,
      JSON.stringify(project.techStack),
      project.activeBranch,
      JSON.stringify(project.envVariables),
      project.customInstructions,
      project.lastActiveTimestamp,
      project.totalFilesIndexed,
      project.sqliteDbPath
    );
  });
}

export async function getProjectMemory(projectId: string): Promise<ContractProjectMemory | null> {
  const db = await getVortexDatabase();
  return executeWithRetry(async () => {
    const row = await db.getFirstAsync<any>(
      'SELECT * FROM project_memories WHERE id = ?;',
      projectId
    );
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      projectName: row.projectName,
      rootPath: row.rootPath,
      description: row.description,
      techStack: JSON.parse(row.techStack || '[]'),
      activeBranch: row.activeBranch,
      envVariables: JSON.parse(row.envVariables || '{}'),
      customInstructions: row.customInstructions,
      lastActiveTimestamp: row.lastActiveTimestamp,
      totalFilesIndexed: row.totalFilesIndexed,
      sqliteDbPath: row.sqliteDbPath,
    };
  });
}

export async function insertRagRecord(
  projectId: string,
  record: ContractSqliteRagRecord,
  embeddingVector?: Float32Array
): Promise<void> {
  const db = await getVortexDatabase();
  const blob = embeddingVector ? float32ArrayToBlob(embeddingVector) : null;

  await executeWithRetry(async () => {
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT OR REPLACE INTO sqlite_rag_records 
         (id, projectId, chunkIndex, sourceUri, sourceTitle, content, embeddingBlob, embeddingJson, tokenCount, lastIndexedAt, checksum)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        record.id,
        projectId,
        record.chunkIndex,
        record.sourceUri,
        record.sourceTitle,
        record.content,
        blob,
        record.embeddingJson,
        record.tokenCount,
        record.lastIndexedAt,
        record.checksum
      );

      await db.runAsync(
        'DELETE FROM vortex_fts WHERE recordId = ?;',
        record.id
      );

      await db.runAsync(
        'INSERT INTO vortex_fts (recordId, projectId, sourceTitle, content) VALUES (?, ?, ?, ?);',
        record.id,
        projectId,
        record.sourceTitle,
        record.content
      );
    });
  });
}

export async function searchRagFts(projectId: string, query: string, limit = 10): Promise<ContractSqliteRagRecord[]> {
  const db = await getVortexDatabase();
  return executeWithRetry(async () => {
    const sanitizedQuery = query.replace(/['"\\()]/g, ' ').trim();
    if (!sanitizedQuery) {
      return [];
    }
    const rows = await db.getAllAsync<any>(
      `SELECT r.* FROM sqlite_rag_records r
       JOIN vortex_fts f ON f.recordId = r.id
       WHERE f.projectId = ? AND vortex_fts MATCH ?
       ORDER BY rank
       LIMIT ?;`,
      projectId,
      sanitizedQuery,
      limit
    );

    return rows.map((row) => ({
      id: row.id,
      chunkIndex: row.chunkIndex,
      sourceUri: row.sourceUri,
      sourceTitle: row.sourceTitle,
      content: row.content,
      embeddingJson: row.embeddingJson,
      tokenCount: row.tokenCount,
      lastIndexedAt: row.lastIndexedAt,
      checksum: row.checksum,
    }));
  });
}

function cosineSimilarity(vecA: Float32Array, vecB: Float32Array): number {
  if (vecA.length !== vecB.length || vecA.length === 0) {
    return 0;
  }
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  if (normA === 0 || normB === 0) {
    return 0;
  }
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

export async function searchRagVector(
  projectId: string,
  queryEmbedding: Float32Array,
  limit = 5
): Promise<ContractVectorSearchResult[]> {
  const db = await getVortexDatabase();
  return executeWithRetry(async () => {
    const rows = await db.getAllAsync<any>(
      'SELECT id, chunkIndex, sourceUri, sourceTitle, content, embeddingBlob, embeddingJson, tokenCount, lastIndexedAt, checksum FROM sqlite_rag_records WHERE projectId = ?;',
      projectId
    );

    const scoredResults: ContractVectorSearchResult[] = [];
    for (const row of rows) {
      let storedEmbedding: Float32Array;
      if (row.embeddingBlob) {
        storedEmbedding = blobToFloat32Array(row.embeddingBlob);
      } else if (row.embeddingJson) {
        try {
          storedEmbedding = new Float32Array(JSON.parse(row.embeddingJson));
        } catch {
          storedEmbedding = new Float32Array(0);
        }
      } else {
        continue;
      }

      const score = cosineSimilarity(queryEmbedding, storedEmbedding);
      scoredResults.push({
        record: {
          id: row.id,
          chunkIndex: row.chunkIndex,
          sourceUri: row.sourceUri,
          sourceTitle: row.sourceTitle,
          content: row.content,
          embeddingJson: row.embeddingJson,
          tokenCount: row.tokenCount,
          lastIndexedAt: row.lastIndexedAt,
          checksum: row.checksum,
        },
        similarityScore: score,
      });
    }

    scoredResults.sort((a, b) => b.similarityScore - a.similarityScore);
    return scoredResults.slice(0, limit);
  });
}

export async function getRecentNotifications(limit = 20): Promise<any[]> {
  const db = await getVortexDatabase();
  return executeWithRetry(async () => {
    return await db.getAllAsync<any>(
      'SELECT * FROM captured_notifications ORDER BY timestamp DESC LIMIT ?;',
      limit
    );
  });
}

export async function storeCapturedNotification(packageName: string, title: string, text: string): Promise<void> {
  const db = await getVortexDatabase();
  const id = 'notif_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
  await executeWithRetry(async () => {
    await db.runAsync(
      'INSERT INTO captured_notifications (id, packageName, title, text, timestamp) VALUES (?, ?, ?, ?, ?);',
      id,
      packageName,
      title,
      text,
      Date.now()
    );
  });
}

export async function peekPcSyncBatch(limit = 10): Promise<any[]> {
  const db = await getVortexDatabase();
  return executeWithRetry(async () => {
    return await db.getAllAsync<any>(
      'SELECT * FROM pc_sync_queue WHERE status = "pending" ORDER BY timestamp ASC LIMIT ?;',
      limit
    );
  });
}

export async function acknowledgePcSyncBatch(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await getVortexDatabase();
  const placeholders = ids.map(() => '?').join(',');
  await executeWithRetry(async () => {
    await db.runAsync(
      `UPDATE pc_sync_queue SET status = "synced" WHERE id IN (${placeholders});`,
      ...ids
    );
  });
}

export async function enqueuePcSyncDelta(action: string, payload: string): Promise<void> {
  const db = await getVortexDatabase();
  const id = 'sync_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
  await executeWithRetry(async () => {
    await db.runAsync(
      'INSERT INTO pc_sync_queue (id, action, payload, status, timestamp) VALUES (?, ?, ?, "pending", ?);',
      id,
      action,
      payload,
      Date.now()
    );
  });
}

export async function getPendingPcSyncCount(): Promise<number> {
  const db = await getVortexDatabase();
  return executeWithRetry(async () => {
    const row = await db.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) as count FROM pc_sync_queue WHERE status = "pending";'
    );
    return row?.count || 0;
  });
}

export async function clearStaleRagRecords(projectId: string, activeChecksums: string[]): Promise<void> {
  const db = await getVortexDatabase();
  await executeWithRetry(async () => {
    await db.withTransactionAsync(async () => {
      const existing = await db.getAllAsync<{ id: string; checksum: string }>(
        'SELECT id, checksum FROM sqlite_rag_records WHERE projectId = ?;',
        projectId
      );
      const toDelete = existing.filter((item) => !activeChecksums.includes(item.checksum));
      for (const item of toDelete) {
        await db.runAsync('DELETE FROM sqlite_rag_records WHERE id = ?;', item.id);
        await db.runAsync('DELETE FROM vortex_fts WHERE recordId = ?;', item.id);
      }
    });
  });
}

export async function vacuumDatabase(): Promise<void> {
  const db = await getVortexDatabase();
  await executeWithRetry(async () => {
    await db.execAsync('VACUUM;');
  });
}

export async function optimizeDatabaseIndexes(): Promise<void> {
  const db = await getVortexDatabase();
  await executeWithRetry(async () => {
    await db.execAsync('ANALYZE;');
  });
}

export async function getDatabaseStorageSize(): Promise<number> {
  try {
    const dbPath = `${FileSystem.documentDirectory}SQLite/vortex_rag_v5.db`;
    const info = await FileSystem.getInfoAsync(dbPath);
    if (info.exists && 'size' in info) {
      return info.size;
    }
    return 0;
  } catch {
    return 0;
  }
}

export async function pruneOldNotifications(maxAgeMs = 7 * 24 * 60 * 60 * 1000): Promise<void> {
  const db = await getVortexDatabase();
  const threshold = Date.now() - maxAgeMs;
  await executeWithRetry(async () => {
    await db.runAsync('DELETE FROM captured_notifications WHERE timestamp < ?;', threshold);
  });
}

export async function pruneSyncedPcQueue(maxAgeMs = 24 * 60 * 60 * 1000): Promise<void> {
  const db = await getVortexDatabase();
  const threshold = Date.now() - maxAgeMs;
  await executeWithRetry(async () => {
    await db.runAsync('DELETE FROM pc_sync_queue WHERE status = "synced" AND timestamp < ?;', threshold);
  });
}

export async function executeRawBatchTransaction(queries: { sql: string; args: any[] }[]): Promise<void> {
  const db = await getVortexDatabase();
  await executeWithRetry(async () => {
    await db.withTransactionAsync(async () => {
      for (const q of queries) {
        await db.runAsync(q.sql, ...q.args);
      }
    });
  });
}

export async function closeDatabaseConnection(): Promise<void> {
  if (dbInstance) {
    try {
      await dbInstance.closeAsync();
    } catch {}
    dbInstance = null;
  }
}
