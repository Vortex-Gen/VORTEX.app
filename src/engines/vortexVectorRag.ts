import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system';
import { getVortexDatabase } from '../db/vortexSqliteRag';

export type Role = 'system' | 'user' | 'assistant' | 'tool';
export type ModelProvider = 'gemini-3.5-flash-lite' | 'gemini-3.5-flash-lite-lite' | 'qwen-local-1.5b' | 'hybrid';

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

export interface GeneralRagMemory {
  id: string;
  content: string;
  embeddingJson: string;
  timestamp: number;
  source: string;
}

const MAX_CHUNK_SIZE = 800;
const EMBEDDING_DIM = 384;

let onnxSession: any = null;
let isInitializingOnnx = false;

async function getOnnxSession() {
  if (onnxSession) return onnxSession;
  if (isInitializingOnnx) {
    let attempts = 0;
    while (isInitializingOnnx && attempts < 100) {
      await new Promise((res) => setTimeout(res, 50));
      attempts++;
    }
    return onnxSession;
  }

  isInitializingOnnx = true;
  try {
    const ort = require('onnxruntime-react-native');
    const modelPath = `${FileSystem.documentDirectory}Vortex/model/embeddings/model_quantized.onnx`;
    const fileInfo = await FileSystem.getInfoAsync(modelPath);
    
    if (!fileInfo.exists) {
      isInitializingOnnx = false;
      return null;
    }

    onnxSession = await ort.InferenceSession.create(modelPath, {
      executionProviders: ['cpu'],
      graphOptimizationLevel: 'all'
    });
    isInitializingOnnx = false;
    return onnxSession;
  } catch (e) {
    isInitializingOnnx = false;
    return null;
  }
}

function tokenizeMiniLM(text: string): { inputIds: number[]; attentionMask: number[]; tokenTypeIds: number[] } {
  const cleanText = text.toLowerCase().replace(/[^\w\s]/g, ' ').trim();
  const words = cleanText.split(/\s+/).filter(Boolean);
  const maxLen = 128;
  const inputIds = [101];
  const attentionMask = [1];
  const tokenTypeIds = [0];

  for (const word of words) {
    if (inputIds.length >= maxLen - 1) break;
    let code = 0;
    for (let i = 0; i < word.length; i++) {
      code = (code * 31 + word.charCodeAt(i)) % 30000;
    }
    const tokenVal = Math.max(105, code + 1000);
    inputIds.push(tokenVal);
    attentionMask.push(1);
    tokenTypeIds.push(0);
  }

  inputIds.push(102);
  attentionMask.push(1);
  tokenTypeIds.push(0);

  while (inputIds.length < maxLen) {
    inputIds.push(0);
    attentionMask.push(0);
    tokenTypeIds.push(0);
  }

  return { inputIds, attentionMask, tokenTypeIds };
}

export async function generateEmbedding(text: string): Promise<number[]> {
  try {
    const session = await getOnnxSession();
    if (!session) return fallbackTfIdfEmbedding(text);

    const ort = require('onnxruntime-react-native');
    const { inputIds, attentionMask, tokenTypeIds } = tokenizeMiniLM(text);

    const tensorIds = new ort.Tensor('int64', BigInt64Array.from(inputIds.map((v: number) => BigInt(v))), [1, 128]);
    const tensorMask = new ort.Tensor('int64', BigInt64Array.from(attentionMask.map((v: number) => BigInt(v))), [1, 128]);
    const tensorTypes = new ort.Tensor('int64', BigInt64Array.from(tokenTypeIds.map((v: number) => BigInt(v))), [1, 128]);

    const feeds = { input_ids: tensorIds, attention_mask: tensorMask, token_type_ids: tensorTypes };
    const results = await session.run(feeds);
    const outputKey = Object.keys(results)[0];
    const outputTensor = results[outputKey];
    const data = Array.from(outputTensor.data as Float32Array);

    const embedding = data.slice(0, EMBEDDING_DIM);
    const norm = Math.sqrt(embedding.reduce((sum, val) => sum + val * val, 0));
    return norm === 0 ? embedding : embedding.map((val) => val / norm);
  } catch (e) {
    return fallbackTfIdfEmbedding(text);
  }
}

function fallbackTfIdfEmbedding(text: string): number[] {
  const tokens = text.toLowerCase().match(/\b[a-z0-9_]+\b/g) || [];
  const vector = new Array(EMBEDDING_DIM).fill(0);
  for (let i = 0; i < tokens.length; i++) {
    const charCode = tokens[i].charCodeAt(0) || 0;
    const index = (charCode * (i + 1)) % EMBEDDING_DIM;
    vector[index] += 1;
  }
  const norm = Math.sqrt(vector.reduce((sum, val) => sum + val * val, 0));
  return norm === 0 ? vector : vector.map((val) => val / norm);
}

function cosineSimilarity(vecA: number[], vecB: number[]): number {
  if (vecA.length !== vecB.length || vecA.length === 0) return 0;
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  const mag = Math.sqrt(normA) * Math.sqrt(normB);
  return mag === 0 ? 0 : dotProduct / mag;
}

function tokenizeAndFilter(text: string): string[] {
  const rawTokens = text.toLowerCase().match(/\b[a-z0-9_]+\b/g) || [];
  const STOP_WORDS = new Set(['the', 'and', 'a', 'to', 'of', 'in', 'i', 'is', 'that', 'it', 'on', 'for', 'with', 'as', 'was', 'at', 'by', 'an', 'be', 'this', 'which', 'or', 'from', 'but', 'not', 'are']);
  return rawTokens.filter(t => !STOP_WORDS.has(t) && t.length > 1);
}

export async function chunkDocument(text: string, sourceTitle: string, sourceUri: string): Promise<Partial<SqliteRagRecord>[]> {
  const chunks: Partial<SqliteRagRecord>[] = [];
  const paragraphs = text.split(/\n\s*\n/);
  let currentChunk = "";
  let chunkIdx = 0;

  for (const para of paragraphs) {
    if ((currentChunk.length + para.length) > MAX_CHUNK_SIZE && currentChunk.length > 0) {
      chunks.push({
        id: `chunk_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        chunkIndex: chunkIdx++,
        sourceUri,
        sourceTitle,
        content: currentChunk.trim(),
        tokenCount: currentChunk.split(/\s+/).length,
        lastIndexedAt: Date.now(),
        checksum: currentChunk.length.toString()
      });
      
      const words = currentChunk.split(/\s+/);
      currentChunk = words.slice(Math.max(0, words.length - 30)).join(" ") + " " + para;
    } else {
      currentChunk += (currentChunk ? "\n\n" : "") + para;
    }
  }

  if (currentChunk.trim()) {
    chunks.push({
      id: `chunk_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      chunkIndex: chunkIdx++,
      sourceUri,
      sourceTitle,
      content: currentChunk.trim(),
      tokenCount: currentChunk.split(/\s+/).length,
      lastIndexedAt: Date.now(),
      checksum: currentChunk.length.toString()
    });
  }

  return chunks;
}

export async function ingestFileToRag(uri: string, title: string, projectId?: string): Promise<boolean> {
  try {
    const fileInfo = await FileSystem.getInfoAsync(uri);
    if (!fileInfo.exists) return false;

    if (fileInfo.size && fileInfo.size > 5 * 1024 * 1024) {
      return false;
    }

    const content = await FileSystem.readAsStringAsync(uri);
    const chunks = await chunkDocument(content, title, uri);
    const db = await getVortexDatabase();

    for (const chunk of chunks) {
      const embedding = await generateEmbedding(chunk.content!);
      const embeddingJson = JSON.stringify(embedding);

      if (projectId) {
        await db.runAsync(
          `INSERT INTO project_files (projectId, filePath, content, embeddingJson, checksum) VALUES (?, ?, ?, ?, ?)`,
          [projectId, uri, chunk.content!, embeddingJson, chunk.checksum!]
        );
      } else {
        await db.runAsync(
          `INSERT INTO general_rag_memories (id, content, embeddingJson, timestamp, source) VALUES (?, ?, ?, ?, ?)`,
          [chunk.id!, chunk.content!, embeddingJson, chunk.lastIndexedAt!, title]
        );
      }
      
      await new Promise(r => setTimeout(r, 10));
    }
    return true;
  } catch (e) {
    return false;
  }
}

export async function hybridSearchRag(query: string, limit = 5): Promise<GeneralRagMemory[]> {
  try {
    const db = await getVortexDatabase();
    const memories = await db.getAllAsync<GeneralRagMemory>(
      'SELECT * FROM general_rag_memories ORDER BY timestamp DESC LIMIT 500;'
    );
    if (!memories || memories.length === 0) return [];

    const queryEmbedding = await generateEmbedding(query);
    const queryTokens = new Set(tokenizeAndFilter(query));

    const scored = memories.map(mem => {
      let vScore = 0;
      if (mem.embeddingJson) {
        try {
          const emb = JSON.parse(mem.embeddingJson);
          vScore = cosineSimilarity(queryEmbedding, emb);
        } catch { vScore = 0; }
      }

      const memTokens = tokenizeAndFilter(mem.content);
      let tMatches = 0;
      for (const t of memTokens) if (queryTokens.has(t)) tMatches++;
      const tScore = memTokens.length > 0 ? tMatches / memTokens.length : 0;

      return { mem, score: (vScore * 0.7) + (tScore * 0.3) };
    });

    return scored
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map(s => ({
        ...s.mem,
        content: `${s.mem.content}\n[Citation: ${s.mem.source || 'Local Memory'}]`
      }));
  } catch (e) {
    return [];
  }
}

export async function getProjectContextHybrid(projectId: string, query: string): Promise<string> {
  try {
    const db = await getVortexDatabase();
    const mems = await db.getAllAsync<{ id: string; content: string; timestamp: number; embeddingJson: string }>(
      'SELECT id, content, timestamp, embeddingJson FROM project_memories WHERE projectId = ? ORDER BY timestamp DESC LIMIT 100;',
      [projectId]
    );
    const files = await db.getAllAsync<{ filePath: string; content: string; embeddingJson: string }>(
      'SELECT filePath, content, embeddingJson FROM project_files WHERE projectId = ? LIMIT 200;',
      [projectId]
    );

    const queryEmbedding = await generateEmbedding(query);
    const queryTokens = tokenizeAndFilter(query);

    const scoredMems = mems.map(m => {
      let score = 0;
      try {
        const emb = JSON.parse(m.embeddingJson);
        score = cosineSimilarity(queryEmbedding, emb);
      } catch { score = 0; }
      return { content: m.content, score };
    }).sort((a, b) => b.score - a.score);

    const scoredFiles = files.map(f => {
      let vScore = 0;
      try {
        const emb = JSON.parse(f.embeddingJson);
        vScore = cosineSimilarity(queryEmbedding, emb);
      } catch { vScore = 0; }

      const fTokens = tokenizeAndFilter(f.content);
      let tMatches = 0;
      for (const t of queryTokens) if (fTokens.includes(t)) tMatches++;
      const tScore = queryTokens.length > 0 ? tMatches / queryTokens.length : 0;

      return { 
        path: f.filePath, 
        content: f.content, 
        score: (vScore * 0.6) + (tScore * 0.4) 
      };
    }).sort((a, b) => b.score - a.score);

    let context = `[VORTEX RAG CONTEXT - PROJECT: ${projectId}]\n`;
    
    const topMems = scoredMems.slice(0, 8);
    if (topMems.length > 0) {
      context += `\nRELEVANT MEMORIES:\n`;
      topMems.forEach((m, i) => {
        context += `[Mem ${i+1}] ${m.content}\n`;
      });
    }

    const topFiles = scoredFiles.slice(0, 5);
    if (topFiles.length > 0) {
      context += `\nRELEVANT CODE/DOCS:\n`;
      topFiles.forEach((f) => {
        const citation = `[File: ${f.path.split('/').pop()}]`;
        context += `${citation}\n${f.content.substring(0, 1200)}\n---\n`;
      });
    }

    return context;
  } catch (e) {
    return `[RAG ERROR: Context assembly failed for ${projectId}]`;
  }
}

export async function clearOldRagData(daysOld: number = 30): Promise<void> {
  try {
    const db = await getVortexDatabase();
    const cutoff = Date.now() - (daysOld * 24 * 60 * 60 * 1000);
    await db.runAsync('DELETE FROM general_rag_memories WHERE timestamp < ?', [cutoff]);
    await db.runAsync('VACUUM');
  } catch (e) {}
}

export async function getRagStorageMetrics(): Promise<{ count: number; sizeBytes: number }> {
  try {
    const db = await getVortexDatabase();
    const result = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM general_rag_memories');
    const fileInfo = await FileSystem.getInfoAsync(`${FileSystem.documentDirectory}SQLite/vortex_rag.db`);
    return {
      count: result?.count || 0,
      sizeBytes: fileInfo.exists && 'size' in fileInfo ? fileInfo.size : 0
    };
  } catch (e) {
    return { count: 0, sizeBytes: 0 };
  }
}

export async function performMaintenance(): Promise<void> {
  try {
    const metrics = await getRagStorageMetrics();
    if (metrics.sizeBytes > 50 * 1024 * 1024) {
      await clearOldRagData(14);
    }
    const db = await getVortexDatabase();
    await db.runAsync('PRAGMA optimize');
  } catch (e) {}
}

export async function searchWithCitations(query: string, projectId?: string): Promise<{ content: string; citations: string[] }> {
  try {
    const results = projectId 
      ? await getProjectContextHybrid(projectId, query)
      : (await hybridSearchRag(query)).map(m => m.content).join('\n\n');

    const citationRegex = /\[Citation: (.*?)\]|\[File: (.*?)\]/g;
    const citations: string[] = [];
    let match;
    while ((match = citationRegex.exec(results)) !== null) {
      citations.push(match[1] || match[2]);
    }

    return {
      content: results,
      citations: Array.from(new Set(citations))
    };
  } catch (e) {
    return { content: "", citations: [] };
  }
}

export async function batchIngestDirectory(dirUri: string, projectId?: string): Promise<number> {
  let successCount = 0;
  try {
    const files = await FileSystem.readDirectoryAsync(dirUri);
    for (const fileName of files) {
      if (fileName.endsWith('.txt') || fileName.endsWith('.md') || fileName.endsWith('.ts') || fileName.endsWith('.js')) {
        const fullUri = `${dirUri}/${fileName}`;
        const ok = await ingestFileToRag(fullUri, fileName, projectId);
        if (ok) successCount++;
      }
    }
  } catch (e) {}
  return successCount;
}

export async function validateRagIntegrity(): Promise<boolean> {
  try {
    const db = await getVortexDatabase();
    const check = await db.getFirstAsync<{ ok: number }>('SELECT 1 as ok');
    const session = await getOnnxSession();
    return !!(check && session);
  } catch (e) {
    return false;
  }
}

export async function optimizeRagDatabase(): Promise<void> {
  try {
    const db = await getVortexDatabase();
    await db.runAsync('PRAGMA journal_mode = WAL');
    await db.runAsync('PRAGMA synchronous = NORMAL');
    await db.runAsync('PRAGMA cache_size = -2000');
  } catch (e) {}
}

export async function getMemorySafetyStatus(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  try {
    const stats = await FileSystem.getFreeDiskStorageAsync();
    return stats > 100 * 1024 * 1024;
  } catch (e) {
    return true;
  }
}

export async function safeGenerateEmbedding(text: string): Promise<number[]> {
  const isSafe = await getMemorySafetyStatus();
  if (!isSafe) return fallbackTfIdfEmbedding(text);
  
  const timeoutPromise = new Promise<number[]>((_, reject) => 
    setTimeout(() => reject(new Error('Embedding Timeout')), 8000)
  );
  
  try {
    return await Promise.race([generateEmbedding(text), timeoutPromise]);
  } catch (e) {
    return fallbackTfIdfEmbedding(text);
  }
}

export async function extractMetadata(text: string): Promise<Record<string, any>> {
  const metadata: Record<string, any> = {};
  const titleMatch = text.match(/^#\s+(.*)$/m);
  if (titleMatch) metadata.title = titleMatch[1];
  
  const dateMatch = text.match(/\d{4}-\d{2}-\d{2}/);
  if (dateMatch) metadata.date = dateMatch[0];
  
  metadata.charCount = text.length;
  metadata.wordCount = text.split(/\s+/).length;
  
  return metadata;
}

export async function updateRagRecord(id: string, updates: Partial<SqliteRagRecord>): Promise<void> {
  try {
    const db = await getVortexDatabase();
    if (updates.content) {
      const embedding = await generateEmbedding(updates.content);
      await db.runAsync(
        'UPDATE general_rag_memories SET content = ?, embeddingJson = ?, timestamp = ? WHERE id = ?',
        [updates.content, JSON.stringify(embedding), Date.now(), id]
      );
    }
  } catch (e) {}
}

export async function deleteRagRecord(id: string): Promise<void> {
  try {
    const db = await getVortexDatabase();
    await db.runAsync('DELETE FROM general_rag_memories WHERE id = ?', [id]);
  } catch (e) {}
}

export async function getRagRecordById(id: string): Promise<GeneralRagMemory | null> {
  try {
    const db = await getVortexDatabase();
    return await db.getFirstAsync<GeneralRagMemory>('SELECT * FROM general_rag_memories WHERE id = ?', [id]);
  } catch (e) {
    return null;
  }
}

export async function searchBySource(source: string): Promise<GeneralRagMemory[]> {
  try {
    const db = await getVortexDatabase();
    return await db.getAllAsync<GeneralRagMemory>(
      'SELECT * FROM general_rag_memories WHERE source LIKE ? ORDER BY timestamp DESC',
      [`%${source}%`]
    );
  } catch (e) {
    return [];
  }
}

export async function getRecentRagMemories(limit: number = 20): Promise<GeneralRagMemory[]> {
  try {
    const db = await getVortexDatabase();
    return await db.getAllAsync<GeneralRagMemory>(
      'SELECT * FROM general_rag_memories ORDER BY timestamp DESC LIMIT ?',
      [limit]
    );
  } catch (e) {
    return [];
  }
}

export async function countRagMemories(): Promise<number> {
  try {
    const db = await getVortexDatabase();
    const result = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM general_rag_memories');
    return result?.count || 0;
  } catch (e) {
    return 0;
  }
}

export async function exportRagToJson(): Promise<string | null> {
  try {
    const memories = await getRecentRagMemories(5000);
    const json = JSON.stringify(memories);
    const path = `${FileSystem.cacheDirectory}vortex_rag_export.json`;
    await FileSystem.writeAsStringAsync(path, json);
    return path;
  } catch (e) {
    return null;
  }
}

export async function importRagFromJson(path: string): Promise<boolean> {
  try {
    const json = await FileSystem.readAsStringAsync(path);
    const memories = JSON.parse(json) as GeneralRagMemory[];
    const db = await getVortexDatabase();
    for (const mem of memories) {
      await db.runAsync(
        'INSERT OR REPLACE INTO general_rag_memories (id, content, embeddingJson, timestamp, source) VALUES (?, ?, ?, ?, ?)',
        [mem.id, mem.content, mem.embeddingJson, mem.timestamp, mem.source]
      );
    }
    return true;
  } catch (e) {
    return false;
  }
}

export async function wipeRagDatabase(): Promise<void> {
  try {
    const db = await getVortexDatabase();
    await db.runAsync('DELETE FROM general_rag_memories');
    await db.runAsync('DELETE FROM project_files');
    await db.runAsync('VACUUM');
  } catch (e) {}
}

export async function getRagSystemStatus(): Promise<{
  onnxLoaded: boolean;
  dbConnected: boolean;
  recordCount: number;
  storageUsedMb: number;
}> {
  const metrics = await getRagStorageMetrics();
  return {
    onnxLoaded: !!onnxSession,
    dbConnected: true,
    recordCount: metrics.count,
    storageUsedMb: Math.round(metrics.sizeBytes / (1024 * 1024))
  };
}

export async function reindexProject(projectId: string): Promise<void> {
  try {
    const db = await getVortexDatabase();
    const files = await db.getAllAsync<{ filePath: string }>('SELECT DISTINCT filePath FROM project_files WHERE projectId = ?', [projectId]);
    await db.runAsync('DELETE FROM project_files WHERE projectId = ?', [projectId]);
    for (const f of files) {
      await ingestFileToRag(f.filePath, f.filePath.split('/').pop() || 'file', projectId);
    }
  } catch (e) {}
}

export async function getProjectFileCount(projectId: string): Promise<number> {
  try {
    const db = await getVortexDatabase();
    const result = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM project_files WHERE projectId = ?', [projectId]);
    return result?.count || 0;
  } catch (e) {
    return 0;
  }
}

export async function getRagHealthReport(): Promise<string> {
  const status = await getRagSystemStatus();
  return `RAG Health: ${status.onnxLoaded ? 'ONNX OK' : 'ONNX FAIL'} | Records: ${status.recordCount} | Storage: ${status.storageUsedMb}MB`;
}

export async function initializeRagEngine(): Promise<void> {
  try {
    await optimizeRagDatabase();
    await getOnnxSession();
    await performMaintenance();
  } catch (e) {}
}
