import * as FileSystem from 'expo-file-system';
import { getVortexDb } from '../db/vortexSqliteRag';

export async function addRagDocument(source: string, content: string): Promise<void> {
  const db = await getVortexDb();
  const id = 'rag_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
  await db.runAsync('INSERT INTO rag_chunks (id, source, content, embedding) VALUES (?, ?, ?, ?);', [
    id,
    source,
    content,
    null
  ]);
}

export async function searchRagChunks(query: string): Promise<string[]> {
  const db = await getVortexDb();
  const rows = await db.getAllAsync<{ content: string }>(
    'SELECT content FROM rag_chunks WHERE content LIKE ? LIMIT 5;',
    [`%${query}%`]
  );
  return rows.map((r) => r.content);
}
