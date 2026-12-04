import * as FileSystem from 'expo-file-system';
import { NativeModules } from 'react-native';
import { getVortexDb } from '../db/vortexSqliteRag';

export async function exportEncryptedBrainBackup(passphrase: string): Promise<string> {
  const db = await getVortexDb();
  const threads = await db.getAllAsync('SELECT * FROM threads');
  const messages = await db.getAllAsync('SELECT * FROM messages');
  const projects = await db.getAllAsync('SELECT * FROM projects');
  const projectMemory = await db.getAllAsync('SELECT * FROM project_memory');
  const projectFiles = await db.getAllAsync('SELECT * FROM project_files');
  const concepts = await db.getAllAsync('SELECT * FROM concept_vault');

  const payload = JSON.stringify({
    version: '5.0',
    exportedAt: Date.now(),
    threads,
    messages,
    projects,
    projectMemory,
    projectFiles,
    concepts,
  });

  if (!NativeModules.VortexBridge?.encryptAesGcm) {
    throw new Error('NATIVE_AES_GCM_UNAVAILABLE');
  }
  const cipherB64: string = await NativeModules.VortexBridge.encryptAesGcm(payload, passphrase);
  const outUri = `${FileSystem.documentDirectory}vortex_brain_${Date.now()}.vortex`;
  await FileSystem.writeAsStringAsync(outUri, cipherB64, { encoding: FileSystem.EncodingType.UTF8 });
  return outUri;
}

export async function importEncryptedBrainBackup(
  fileUri: string,
  passphrase: string
): Promise<boolean> {
  const cipherB64 = await FileSystem.readAsStringAsync(fileUri, { encoding: FileSystem.EncodingType.UTF8 });
  if (!NativeModules.VortexBridge?.decryptAesGcm) {
    throw new Error('NATIVE_AES_GCM_UNAVAILABLE');
  }
  const plainJson: string = await NativeModules.VortexBridge.decryptAesGcm(cipherB64, passphrase);
  const parsed = JSON.parse(plainJson);
  if (!parsed || parsed.version !== '5.0') return false;

  const db = await getVortexDb();
  for (const t of parsed.threads || []) {
    const now = Date.now();
    await db.runAsync(
      'INSERT OR REPLACE INTO threads (id, title, pinned, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?)',
      [t.id, t.title, t.pinned || 0, t.createdAt || t.updatedAt || now, t.updatedAt || now]
    );
  }
  for (const m of parsed.messages || []) {
    const ts = m.timestamp || m.createdAt || Date.now();
    await db.runAsync(
      'INSERT OR REPLACE INTO messages (id, threadId, role, content, modelUsed, citationsJson, timestamp, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [m.id, m.threadId, m.role, m.content, m.modelUsed || '', m.citationsJson || '[]', ts, m.createdAt || ts]
    );
  }
  for (const p of parsed.projects || []) {
    await db.runAsync(
      'INSERT OR REPLACE INTO projects (id, slug, name, stack, status, blueprintJson, repoUrl, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [p.id, p.slug, p.name, p.stack, p.status, p.blueprintJson || '{}', p.repoUrl || '', p.updatedAt || Date.now()]
    );
  }
  for (const pm of parsed.projectMemory || []) {
    await db.runAsync(
      'INSERT OR REPLACE INTO project_memory (id, projectId, memoryKey, memoryValue, updatedAt) VALUES (?, ?, ?, ?, ?)',
      [pm.id, pm.projectId, pm.memoryKey, pm.memoryValue, pm.updatedAt || Date.now()]
    );
  }
  for (const pf of parsed.projectFiles || []) {
    await db.runAsync(
      'INSERT OR REPLACE INTO project_files (id, projectId, filePath, content, verified, updatedAt) VALUES (?, ?, ?, ?, ?, ?)',
      [pf.id, pf.projectId, pf.filePath, pf.content, pf.verified || 0, pf.updatedAt || Date.now()]
    );
  }
  for (const c of parsed.concepts || []) {
    await db.runAsync(
      'INSERT OR REPLACE INTO concept_vault (id, subject, topic, prompt, answer, easeFactor, intervalDays, repetitions, nextReviewAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [c.id, c.subject, c.topic, c.prompt, c.answer, c.easeFactor ?? 2.5, c.intervalDays ?? 1, c.repetitions ?? 0, c.nextReviewAt || Date.now()]
    );
  }
  return true;
}
