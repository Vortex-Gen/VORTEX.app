import * as FileSystem from 'expo-file-system';
import { scanVortexAssets } from './vortexAssetProvisioner';
import { memoryGovernor } from './vortexMemoryGovernor';
import { getAllRagChunks, insertRagChunk, RagChunkRecord } from '../db/vortexSqliteRag';

export interface RagCitation {
  sourceName: string;
  locationTag: string;
  snippet: string;
  score: number;
}

let ortSession: any = null;
let vocabMap: Map<string, number> | null = null;

async function releaseEmbeddingsSession(): Promise<void> {
  if (ortSession) {
    try {
      await ortSession.release?.();
    } catch {}
    ortSession = null;
  }
}

memoryGovernor.registerReleaser('ONNX_EMBEDDINGS', releaseEmbeddingsSession);

async function ensureTokenizer(tokenizerPath: string): Promise<Map<string, number>> {
  if (vocabMap) return vocabMap;
  const raw = await FileSystem.readAsStringAsync(`file://${tokenizerPath}`);
  const parsed = JSON.parse(raw);
  const vocabObj = parsed?.model?.vocab || {};
  const map = new Map<string, number>();
  for (const [k, v] of Object.entries(vocabObj)) {
    map.set(k.toLowerCase(), Number(v));
  }
  vocabMap = map;
  return map;
}

function tokenizeForMiniLm(text: string, vocab: Map<string, number>, maxLen = 128): BigInt64Array {
  const clsId = BigInt(vocab.get('[cls]') ?? 101);
  const sepId = BigInt(vocab.get('[sep]') ?? 102);
  const unkId = BigInt(vocab.get('[unk]') ?? 100);
  const ids: bigint[] = [clsId];
  const words = text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);

  for (const w of words) {
    if (ids.length >= maxLen - 1) break;
    const direct = vocab.get(w);
    if (direct !== undefined) {
      ids.push(BigInt(direct));
      continue;
    }
    let start = 0;
    let isBad = false;
    const subIds: bigint[] = [];
    while (start < w.length) {
      let end = w.length;
      let curId: number | undefined;
      while (start < end) {
        const sub = (start > 0 ? '##' : '') + w.slice(start, end);
        const found = vocab.get(sub);
        if (found !== undefined) {
          curId = found;
          break;
        }
        end -= 1;
      }
      if (curId === undefined) {
        isBad = true;
        break;
      }
      subIds.push(BigInt(curId));
      start = end;
    }
    if (isBad || subIds.length === 0) {
      ids.push(unkId);
    } else {
      for (const sid of subIds) {
        if (ids.length >= maxLen - 1) break;
        ids.push(sid);
      }
    }
  }

  ids.push(sepId);
  const out = new BigInt64Array(maxLen);
  for (let i = 0; i < ids.length && i < maxLen; i++) {
    out[i] = ids[i];
  }
  return out;
}

export async function embedText384(text: string): Promise<Float32Array | null> {
  const assets = await scanVortexAssets();
  if (!assets.embeddingsFiles.ready || !assets.embeddingsFiles.model || !assets.embeddingsFiles.tokenizer) {
    return null;
  }
  const slotGranted = await memoryGovernor.acquireSlot('ONNX_EMBEDDINGS');
  if (!slotGranted) return null;

  try {
    const ort = require('onnxruntime-react-native');
    if (!ortSession) {
      ortSession = await ort.InferenceSession.create(assets.embeddingsFiles.model);
    }
    const vocab = await ensureTokenizer(assets.embeddingsFiles.tokenizer);
    const seqLen = 128;
    const inputIds = tokenizeForMiniLm(text, vocab, seqLen);
    const attentionMask = new BigInt64Array(seqLen);
    const tokenTypeIds = new BigInt64Array(seqLen);
    for (let i = 0; i < seqLen; i++) {
      attentionMask[i] = inputIds[i] !== 0n ? 1n : 0n;
      tokenTypeIds[i] = 0n;
    }
    const expectedInputs: string[] = Array.isArray(ortSession.inputNames)
      ? ortSession.inputNames
      : ['input_ids', 'attention_mask'];
    const feeds: Record<string, any> = {};
    if (expectedInputs.includes('input_ids')) {
      feeds.input_ids = new ort.Tensor('int64', inputIds, [1, seqLen]);
    }
    if (expectedInputs.includes('attention_mask')) {
      feeds.attention_mask = new ort.Tensor('int64', attentionMask, [1, seqLen]);
    }
    if (expectedInputs.includes('token_type_ids')) {
      feeds.token_type_ids = new ort.Tensor('int64', tokenTypeIds, [1, seqLen]);
    }
    const results = await ortSession.run(feeds);
    const firstKey = Object.keys(results)[0];
    const data: Float32Array = results[firstKey].data;
    const vec = new Float32Array(384);
    let actualTokens = 0;
    for (let i = 0; i < seqLen; i++) {
      if (attentionMask[i] === 1n) actualTokens++;
    }
    const tokensCount = Math.max(1, actualTokens);
    for (let t = 0; t < tokensCount; t++) {
      const offset = t * 384;
      if (offset + 384 <= data.length) {
        for (let d = 0; d < 384; d++) vec[d] += data[offset + d];
      }
    }
    let norm = 0;
    for (let d = 0; d < 384; d++) {
      vec[d] /= tokensCount;
      norm += vec[d] * vec[d];
    }
    norm = Math.sqrt(norm) || 1;
    for (let d = 0; d < 384; d++) vec[d] /= norm;
    memoryGovernor.touchSlot('ONNX_EMBEDDINGS');
    return vec;
  } catch {
    return null;
  }
}

export async function indexDocumentText(sourceName: string, rawText: string): Promise<number> {
  const lines = rawText.split(/\r?\n/);
  const chunkSizeLines = 24;
  let indexed = 0;
  for (let start = 0; start < lines.length; start += chunkSizeLines) {
    const end = Math.min(lines.length, start + chunkSizeLines);
    const slice = lines.slice(start, end).join('\n').trim();
    if (slice.length < 20) continue;
    const vec = await embedText384(slice);
    const blob = vec ? new Uint8Array(vec.buffer.slice(0)) : null;
    await insertRagChunk({
      id: `${sourceName}:${start + 1}-${end}`,
      sourceName,
      locationTag: `L${start + 1}-${end}`,
      chunkText: slice,
      embeddingBlob: blob,
      createdAt: Date.now(),
    });
    indexed++;
  }
  return indexed;
}

function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  for (let i = 0; i < len; i++) dot += a[i] * b[i];
  return dot;
}

function bm25KeywordScore(queryTokens: string[], docText: string): number {
  const lower = docText.toLowerCase();
  let hits = 0;
  for (const tok of queryTokens) {
    if (tok.length > 2 && lower.includes(tok)) hits++;
  }
  return queryTokens.length > 0 ? hits / queryTokens.length : 0;
}

export async function queryHybridRag(query: string, topK = 4): Promise<RagCitation[]> {
  const chunks: RagChunkRecord[] = await getAllRagChunks();
  if (chunks.length === 0) return [];

  const queryVec = await embedText384(query);
  const qTokens = query.toLowerCase().split(/\W+/).filter((t) => t.length > 2);

  const scored = chunks.map((c) => {
    let vecScore = 0;
    if (queryVec && c.embeddingBlob && c.embeddingBlob.byteLength >= 384 * 4) {
      const aligned =
        c.embeddingBlob.byteOffset % 4 === 0
          ? c.embeddingBlob
          : new Uint8Array(c.embeddingBlob);
      const restored = new Float32Array(aligned.buffer, aligned.byteOffset, 384);
      vecScore = cosineSimilarity(queryVec, restored);
    }
    const kwScore = bm25KeywordScore(qTokens, c.chunkText);
    const rrfScore = 0.65 * Math.max(0, vecScore) + 0.35 * kwScore;
    return { chunk: c, score: rrfScore };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored
    .filter((s) => s.score > 0.12)
    .slice(0, topK)
    .map((s) => ({
      sourceName: s.chunk.sourceName,
      locationTag: s.chunk.locationTag,
      snippet: s.chunk.chunkText.slice(0, 320),
      score: Number(s.score.toFixed(3)),
    }));
}
