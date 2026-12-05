import { getVortexDb } from '../db/vortexSqliteRag';

export async function syncWithPcCompanion(
  pcHost = ''
): Promise<{ ok: boolean; syncedItems: number }> {
  if (!pcHost.trim()) return { ok: false, syncedItems: 0 };
  const db = await getVortexDb();
  const recentMessages = await db.getAllAsync('SELECT * FROM messages ORDER BY createdAt DESC LIMIT 40');
  const projects = await db.getAllAsync('SELECT * FROM projects ORDER BY updatedAt DESC LIMIT 10');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);

  try {
    const resp = await fetch(`${pcHost.replace(/\/$/, '')}/api/vortex/delta-sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        device: 'Redmi-Note-9-Pro',
        timestamp: Date.now(),
        messages: recentMessages,
        projects,
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!resp.ok) return { ok: false, syncedItems: 0 };
    return { ok: true, syncedItems: recentMessages.length + projects.length };
  } catch {
    clearTimeout(timeout);
    return { ok: false, syncedItems: 0 };
  }
}
