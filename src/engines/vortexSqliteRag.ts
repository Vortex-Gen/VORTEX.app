import * as SQLite from 'expo-sqlite';

let dbInstance: SQLite.SQLiteDatabase | null = null;

export async function initSqliteDb(): Promise<void> {
  if (dbInstance) return;
  try {
    dbInstance = await SQLite.openDatabaseAsync('vortex_rag_store.db');
    await dbInstance.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS rag_memories (
        id TEXT PRIMARY KEY NOT NULL,
        content TEXT NOT NULL,
        metadata TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS notifications_log (
        id TEXT PRIMARY KEY NOT NULL,
        payload TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS pc_sync_queue (
        id TEXT PRIMARY KEY NOT NULL,
        delta TEXT NOT NULL,
        acknowledged INTEGER DEFAULT 0,
        created_at INTEGER NOT NULL
      );
    `);
  } catch (error) {
    console.error('Failed to initialize SQLite RAG database:', error);
    throw error;
  }
}

async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbInstance) {
    await initSqliteDb();
  }
  if (!dbInstance) {
    throw new Error('SQLite database instance is not initialized');
  }
  return dbInstance;
}

export async function ingestRagMemory(content: string, metadata?: any): Promise<void> {
  const db = await getDb();
  const id = 'mem_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9);
  const metadataStr = metadata ? JSON.stringify(metadata) : null;
  const createdAt = Date.now();

  try {
    const existing = await db.getAllAsync<{ id: string }>(
      'SELECT id FROM rag_memories WHERE content = ? LIMIT 1;',
      [content]
    );

    if (existing.length === 0) {
      await db.runAsync(
        'INSERT INTO rag_memories (id, content, metadata, created_at) VALUES (?, ?, ?, ?);',
        [id, content, metadataStr, createdAt]
      );
    }
  } catch (error) {
    console.error('Error ingesting RAG memory:', error);
    throw error;
  }
}

export async function getRecentNotifications(limit = 10): Promise<any[]> {
  const db = await getDb();
  try {
    const rows = await db.getAllAsync<{ id: string; payload: string; created_at: number }>(
      'SELECT id, payload, created_at FROM notifications_log ORDER BY created_at DESC LIMIT ?;',
      [limit]
    );
    return rows.map((r) => ({
      id: r.id,
      ...JSON.parse(r.payload),
      createdAt: r.created_at,
    }));
  } catch (error) {
    console.error('Error fetching recent notifications:', error);
    return [];
  }
}

export async function storeCapturedNotification(notification: any): Promise<void> {
  const db = await getDb();
  const id = 'notif_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9);
  const payloadStr = JSON.stringify(notification);
  const createdAt = Date.now();

  try {
    await db.runAsync(
      'INSERT INTO notifications_log (id, payload, created_at) VALUES (?, ?, ?);',
      [id, payloadStr, createdAt]
    );
  } catch (error) {
    console.error('Error storing captured notification:', error);
    throw error;
  }
}

export async function peekPcSyncBatch(limit = 50): Promise<any[]> {
  const db = await getDb();
  try {
    const rows = await db.getAllAsync<{ id: string; delta: string; acknowledged: number; created_at: number }>(
      'SELECT id, delta, acknowledged, created_at FROM pc_sync_queue WHERE acknowledged = 0 ORDER BY created_at ASC LIMIT ?;',
      [limit]
    );
    return rows.map((r) => ({
      id: r.id,
      ...JSON.parse(r.delta),
      createdAt: r.created_at,
    }));
  } catch (error) {
    console.error('Error peeking PC sync batch:', error);
    return [];
  }
}

export async function acknowledgePcSyncBatch(batchIds: string[]): Promise<void> {
  if (!batchIds || batchIds.length === 0) return;
  const db = await getDb();
  try {
    const placeholders = batchIds.map(() => '?').join(',');
    await db.runAsync(
      `UPDATE pc_sync_queue SET acknowledged = 1 WHERE id IN (${placeholders});`,
      batchIds
    );
  } catch (error) {
    console.error('Error acknowledging PC sync batch:', error);
    throw error;
  }
}

export async function enqueuePcSyncDelta(delta: any): Promise<void> {
  const db = await getDb();
  const id = 'delta_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9);
  const deltaStr = JSON.stringify(delta);
  const createdAt = Date.now();

  try {
    await db.runAsync(
      'INSERT INTO pc_sync_queue (id, delta, acknowledged, created_at) VALUES (?, ?, 0, ?);',
      [id, deltaStr, createdAt]
    );
  } catch (error) {
    console.error('Error enqueuing PC sync delta:', error);
    throw error;
  }
}

export async function getPendingPcSyncCount(): Promise<number> {
  const db = await getDb();
  try {
    const result = await db.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) as count FROM pc_sync_queue WHERE acknowledged = 0;'
    );
    return result ? result.count : 0;
  } catch (error) {
    console.error('Error getting pending PC sync count:', error);
    return 0;
  }
}

export async function hydrateContextForQuery(query: string, limit = 5): Promise<string[]> {
  const db = await getDb();
  try {
    const rows = await db.getAllAsync<{ content: string }>(
      'SELECT content FROM rag_memories ORDER BY created_at DESC LIMIT ?;',
      [limit]
    );
    return rows.map((r) => r.content);
  } catch (error) {
    console.error('Error hydrating context for query:', error);
    return [];
  }
}

export async function getRagMemoryStats(): Promise<{ totalMemories: number; totalQueue: number; totalNotifications: number }> {
  const db = await getDb();
  try {
    const memRes = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM rag_memories;');
    const queueRes = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM pc_sync_queue WHERE acknowledged = 0;');
    const notifRes = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM notifications_log;');

    return {
      totalMemories: memRes ? memRes.count : 0,
      totalQueue: queueRes ? queueRes.count : 0,
      totalNotifications: notifRes ? notifRes.count : 0,
    };
  } catch (error) {
    console.error('Error retrieving RAG stats:', error);
    return { totalMemories: 0, totalQueue: 0, totalNotifications: 0 };
  }
}
