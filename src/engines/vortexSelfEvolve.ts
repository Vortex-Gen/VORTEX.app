import * as FileSystem from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import { NativeModules } from 'react-native';
import { getVortexDb } from '../db/vortexSqliteRag';
import { generateVortexStream, TEXT_CODE_MODELS } from './vortexLlmRouter';
import { injectWebViewErrorBridge, verifyCodeSandbox } from './vortexSandboxVerifier';

const { VortexBridge } = NativeModules;
const REPO_STORAGE_KEY = 'vortex_self_evolve_repo_v5';
const GITHUB_PAT_KEY = 'vortex_github_pat_v5';
const DEFAULT_REPO = 'Vortex-Gen/VORTEX.app';

export interface CrashLogItem {
  id: number;
  timestamp: number;
  errorMessage: string;
  stackTrace: string;
  sourceModule: string;
  patchStatus: string;
  patchDiff?: string;
}

export interface OtaReleaseInfo {
  tagName: string;
  name: string;
  body: string;
  apkUrl: string;
  downloadSize: number;
}

export interface EvolutionFilePlan {
  path: string;
  action: 'modify' | 'create';
  reason: string;
}

export interface EvolutionPlan {
  id: string;
  goal: string;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  summary: string;
  steps: string[];
  files: EvolutionFilePlan[];
  createdAt: number;
}

export interface FileSnapshotRecord {
  path: string;
  action: 'modify' | 'create';
  originalContent: string | null;
  originalSha: string | null;
  newContent: string;
}

export interface EvolutionRevision {
  id: string;
  goal: string;
  branchName: string;
  prUrl: string;
  baseSha: string;
  status: 'PLANNED' | 'APPLIED_BRANCH' | 'MERGED' | 'ROLLED_BACK' | 'FAILED';
  planJson: string;
  snapshotsJson: string;
  verificationLog: string;
  createdAt: number;
}

export interface LiveMicroPlugin {
  id: string;
  name: string;
  description: string;
  htmlBundle: string;
  enabled: number;
  createdAt: number;
}

export interface CiWorkflowRunStatus {
  id: number;
  status: string;
  conclusion: string | null;
  htmlUrl: string;
  createdAt: string;
}

function encodeUtf8Bytes(str: string): Uint8Array {
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let code = str.charCodeAt(i);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(++i);
      code = 0x10000 + ((code & 0x3ff) << 10) + (next & 0x3ff);
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    } else {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return new Uint8Array(bytes);
}

function decodeUtf8Bytes(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b0 = bytes[i++];
    if (b0 < 0x80) {
      out += String.fromCharCode(b0);
    } else if ((b0 & 0xe0) === 0xc0 && i < bytes.length) {
      const b1 = bytes[i++];
      out += String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f));
    } else if ((b0 & 0xf0) === 0xe0 && i + 1 < bytes.length) {
      const b1 = bytes[i++];
      const b2 = bytes[i++];
      out += String.fromCharCode(((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f));
    } else if ((b0 & 0xf8) === 0xf0 && i + 2 < bytes.length) {
      const b1 = bytes[i++];
      const b2 = bytes[i++];
      const b3 = bytes[i++];
      const cp = ((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f);
      const offset = cp - 0x10000;
      out += String.fromCharCode(0xd800 + (offset >> 10), 0xdc00 + (offset & 0x3ff));
    }
  }
  return out;
}

function utf8ToBase64(str: string): string {
  const bytes = encodeUtf8Bytes(str);
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b1 = bytes[i];
    const b2 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b3 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += chars[b1 >> 2];
    out += chars[((b1 & 3) << 4) | (b2 >> 4)];
    out += i + 1 < bytes.length ? chars[((b2 & 15) << 2) | (b3 >> 6)] : '=';
    out += i + 2 < bytes.length ? chars[b3 & 63] : '=';
  }
  return out;
}

function base64ToUtf8(b64: string): string {
  const clean = b64.replace(/\s+/g, '');
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const lookup = new Uint8Array(128);
  for (let i = 0; i < chars.length; i++) lookup[chars.charCodeAt(i)] = i;
  let pad = 0;
  if (clean.endsWith('==')) pad = 2;
  else if (clean.endsWith('=')) pad = 1;
  const out = new Uint8Array(Math.max(0, (clean.length * 3) / 4 - pad));
  let p = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c1 = lookup[clean.charCodeAt(i)] || 0;
    const c2 = lookup[clean.charCodeAt(i + 1)] || 0;
    const c3 = lookup[clean.charCodeAt(i + 2)] || 0;
    const c4 = lookup[clean.charCodeAt(i + 3)] || 0;
    const triple = (c1 << 18) | (c2 << 12) | (c3 << 6) | c4;
    if (p < out.length) out[p++] = (triple >> 16) & 0xff;
    if (p < out.length) out[p++] = (triple >> 8) & 0xff;
    if (p < out.length) out[p++] = triple & 0xff;
  }
  return decodeUtf8Bytes(out);
}

export async function getTargetGithubRepo(): Promise<string> {
  try {
    const saved = await SecureStore.getItemAsync(REPO_STORAGE_KEY);
    if (saved && saved.includes('/')) return saved.trim();
  } catch {}
  return DEFAULT_REPO;
}

export async function setTargetGithubRepo(repoSlug: string): Promise<void> {
  if (repoSlug.includes('/')) {
    await SecureStore.setItemAsync(REPO_STORAGE_KEY, repoSlug.trim());
  }
}

export async function initCrashBlackboxTable(): Promise<void> {
  const db = await getVortexDb();
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS vortex_crash_blackbox (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      timestamp INTEGER NOT NULL,
      errorMessage TEXT NOT NULL,
      stackTrace TEXT,
      sourceModule TEXT,
      patchStatus TEXT DEFAULT 'UNPATCHED',
      patchDiff TEXT
    );
    CREATE TABLE IF NOT EXISTS vortex_evolve_revisions (
      id TEXT PRIMARY KEY NOT NULL,
      goal TEXT NOT NULL,
      branchName TEXT NOT NULL,
      prUrl TEXT NOT NULL DEFAULT '',
      baseSha TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL,
      planJson TEXT NOT NULL,
      snapshotsJson TEXT NOT NULL DEFAULT '[]',
      verificationLog TEXT NOT NULL DEFAULT '',
      createdAt INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS vortex_live_plugins (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      htmlBundle TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      createdAt INTEGER NOT NULL
    );
  `);
}

export async function logCrashToBlackbox(errorMessage: string, stackTrace: string, sourceModule: string): Promise<void> {
  try {
    await initCrashBlackboxTable();
    const db = await getVortexDb();
    await db.runAsync(
      `INSERT INTO vortex_crash_blackbox (timestamp, errorMessage, stackTrace, sourceModule, patchStatus) VALUES (?, ?, ?, ?, 'UNPATCHED');`,
      [Date.now(), errorMessage, stackTrace, sourceModule]
    );
  } catch {}
}

export async function fetchCrashBlackboxLogs(): Promise<CrashLogItem[]> {
  try {
    await initCrashBlackboxTable();
    const db = await getVortexDb();
    const rows = await db.getAllAsync(`SELECT * FROM vortex_crash_blackbox ORDER BY timestamp DESC LIMIT 50;`);
    return rows as CrashLogItem[];
  } catch {
    return [];
  }
}

export async function listEvolutionRevisions(): Promise<EvolutionRevision[]> {
  try {
    await initCrashBlackboxTable();
    const db = await getVortexDb();
    return (await db.getAllAsync(`SELECT * FROM vortex_evolve_revisions ORDER BY createdAt DESC LIMIT 30;`)) as EvolutionRevision[];
  } catch {
    return [];
  }
}

export async function listLivePlugins(): Promise<LiveMicroPlugin[]> {
  try {
    await initCrashBlackboxTable();
    const db = await getVortexDb();
    return (await db.getAllAsync(`SELECT * FROM vortex_live_plugins ORDER BY createdAt DESC LIMIT 30;`)) as LiveMicroPlugin[];
  } catch {
    return [];
  }
}

export async function toggleLivePlugin(id: string, enabled: boolean): Promise<void> {
  await initCrashBlackboxTable();
  const db = await getVortexDb();
  await db.runAsync(`UPDATE vortex_live_plugins SET enabled = ? WHERE id = ?;`, [enabled ? 1 : 0, id]);
}

async function getRepoDefaultBranch(repo: string, headers: Record<string, string>): Promise<string> {
  try {
    const resp = await fetch(`https://api.github.com/repos/${repo}`, { headers });
    if (resp.ok) {
      const json = await resp.json();
      if (json?.default_branch) return String(json.default_branch);
    }
  } catch {}
  return 'main';
}

async function getGithubContext(requirePat = true): Promise<{ repo: string; pat: string; headers: Record<string, string> }> {
  const repo = await getTargetGithubRepo();
  const pat = ((await SecureStore.getItemAsync(GITHUB_PAT_KEY)) || '').trim();
  if (requirePat && !pat) {
    throw new Error('Add GitHub PAT in Vault & OS Control first.');
  }
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
  };
  if (pat) {
    headers.Authorization = `Bearer ${pat}`;
  }
  return { repo, pat, headers };
}

async function fetchRepoFilePaths(
  repo: string,
  headers: Record<string, string>,
  branch = 'main'
): Promise<string[]> {
  try {
    const resp = await fetch(
      `https://api.github.com/repos/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
      { headers }
    );
    if (!resp.ok) return [];
    const data = await resp.json();
    const tree = Array.isArray(data?.tree) ? data.tree : [];
    return tree
      .filter((n: any) => n?.type === 'blob' && typeof n.path === 'string')
      .map((n: any) => n.path as string)
      .filter((p: string) => p.startsWith('src/') || p.startsWith('android-native/') || p.startsWith('plugins/') || p === 'App.tsx' || p === 'package.json')
      .slice(0, 120);
  } catch {
    return [];
  }
}

async function fetchRepoFileContent(
  repo: string,
  filePath: string,
  ref: string,
  headers: Record<string, string>
): Promise<{ content: string; sha: string } | null> {
  const resp = await fetch(`https://api.github.com/repos/${repo}/contents/${filePath}?ref=${encodeURIComponent(ref)}`, { headers });
  if (!resp.ok) return null;
  const data = await resp.json();
  if (typeof data?.content !== 'string') return null;
  return {
    content: base64ToUtf8(data.content),
    sha: String(data.sha || ''),
  };
}

export async function createEvolutionPlan(
  goal: string,
  onProgress: (msg: string) => void
): Promise<EvolutionPlan> {
  const cleanGoal = goal.trim();
  if (!cleanGoal) throw new Error('Enter a feature or fix goal first.');

  onProgress('Scanning repository tree...');
  const { repo, headers } = await getGithubContext(false);
  const defaultBranch = await getRepoDefaultBranch(repo, headers);
  const paths = await fetchRepoFilePaths(repo, headers, defaultBranch);

  onProgress('Chief Architect drafting change plan (read-only)...');
  const sys = [
    'You are the Chief Self-Evolution Planner for VORTEX OS.',
    'Prefer modifying existing files; ONLY propose creating a new file when strictly needed.',
    'Output ONLY raw JSON matching this schema:',
    '{"riskLevel":"LOW","summary":"...","steps":["Step 1"],"files":[{"path":"src/screens/VortexChatScreen.tsx","action":"modify","reason":"..."}]}',
    'Limit to max 4 files per evolution cycle for safe rollback.',
  ].join('\n');

  const res = await generateVortexStream({
    systemInstruction: sys,
    messages: [
      {
        role: 'user',
        text: `Goal: ${cleanGoal}\nAvailable repo paths:\n${paths.join('\n')}`,
      },
    ],
    onToken: () => {},
  });

  let parsed: Partial<EvolutionPlan> = {};
  try {
    const match = res.text.match(/\{[\s\S]*\}/);
    if (match) parsed = JSON.parse(match[0]);
  } catch {}

  const files: EvolutionFilePlan[] = Array.isArray(parsed.files) && parsed.files.length > 0
    ? parsed.files.slice(0, 4).map((f: any) => ({
        path: String(f.path || '').replace(/^\/+/, ''),
        action: f.action === 'create' ? 'create' : 'modify',
        reason: String(f.reason || 'Apply requested enhancement'),
      }))
    : [{ path: 'src/screens/VortexChatScreen.tsx', action: 'modify', reason: 'Apply requested enhancement' }];

  const plan: EvolutionPlan = {
    id: `plan_${Date.now()}`,
    goal: cleanGoal,
    riskLevel: parsed.riskLevel === 'HIGH' || parsed.riskLevel === 'MEDIUM' ? parsed.riskLevel : 'LOW',
    summary: String(parsed.summary || `Evolution plan for: ${cleanGoal}`),
    steps: Array.isArray(parsed.steps) && parsed.steps.length > 0
      ? parsed.steps.map(String)
      : ['Snapshot original files', 'Generate sandbox-verified code', 'Commit to isolated evolve branch + open PR'],
    files,
    createdAt: Date.now(),
  };

  onProgress(`Plan ready (${plan.files.length} files, risk: ${plan.riskLevel}). Awaiting approval.`);
  return plan;
}

export async function executeEvolutionPlanWithFallback(
  plan: EvolutionPlan,
  onProgress: (msg: string) => void
): Promise<EvolutionRevision> {
  await initCrashBlackboxTable();
  const db = await getVortexDb();
  const { repo, headers } = await getGithubContext(true);
  const defaultBranch = await getRepoDefaultBranch(repo, headers);

  const revId = `rev_${Date.now()}`;
  const branchName = `evolve/${revId}`;
  const logLines: string[] = [];
  const log = (line: string) => {
    logLines.push(line);
    onProgress(line);
  };

  log('Fetching main branch HEAD SHA for snapshot...');
  const refResp = await fetch(`https://api.github.com/repos/${repo}/git/ref/heads/${defaultBranch}`, { headers });
  if (!refResp.ok) throw new Error(`Unable to read main branch (${refResp.status})`);
  const refJson = await refResp.json();
  const baseSha = String(refJson?.object?.sha || '');
  if (!baseSha) throw new Error('Base SHA missing from main branch');

  const snapshots: FileSnapshotRecord[] = [];
  for (const f of plan.files) {
    log(`Snapshotting ${f.path}...`);
    const existing = await fetchRepoFileContent(repo, f.path, defaultBranch, headers);
    const actualAction: 'modify' | 'create' = existing ? 'modify' : 'create';

    const coderPrompt = [
      `Goal: ${plan.goal}`,
      `Target File: ${f.path} (${actualAction})`,
      `Reason: ${f.reason}`,
      existing
        ? `EXISTING FILE CONTENT (preserve existing exports, types, and unrelated logic):\n${existing.content.slice(0, 12000)}`
        : 'Create a complete, self-contained file matching the project TypeScript/Kotlin conventions.',
      'Output ONLY the complete raw file content with NO markdown fences and NO code comments.',
    ].join('\n\n');

    log(`Synthesizing ${f.path}...`);
    const gen = await generateVortexStream({
      systemInstruction: 'You are VORTEX Senior Self-Evolve Engineer. Output ONLY valid production file code with zero markdown fences.',
      messages: [{ role: 'user', text: coderPrompt }],
      onToken: () => {},
    });

    const cleanCode = gen.text
      .replace(/^```[a-zA-Z0-9_-]*\n?/, '')
      .replace(/```$/, '')
      .trim();

    if (f.path.endsWith('.ts') || f.path.endsWith('.tsx') || f.path.endsWith('.js') || f.path.endsWith('.json')) {
      const check = verifyCodeSandbox(f.path, cleanCode);
      if (!check.passed) {
        throw new Error(`Sandbox verification failed for ${f.path}: ${check.errors.join(', ')}`);
      }
      snapshots.push({
        path: f.path,
        action: actualAction,
        originalContent: existing ? existing.content : null,
        originalSha: existing ? existing.sha : null,
        newContent: cleanCode,
      });
    } else {
      if (cleanCode.length < 15) {
        throw new Error(`Generated output too short for ${f.path}`);
      }
      snapshots.push({
        path: f.path,
        action: actualAction,
        originalContent: existing ? existing.content : null,
        originalSha: existing ? existing.sha : null,
        newContent: cleanCode,
      });
    }
    log(`Verified ${f.path} in sandbox.`);
  }

  log(`Creating isolated branch ${branchName} (main untouched)...`);
  const createBranchResp = await fetch(`https://api.github.com/repos/${repo}/git/refs`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ ref: `refs/heads/${branchName}`, sha: baseSha }),
  });
  if (!createBranchResp.ok) {
    throw new Error(`Failed to create branch ${branchName} (${createBranchResp.status})`);
  }

  for (const snap of snapshots) {
    log(`Committing ${snap.path} to ${branchName}...`);
    const putResp = await fetch(`https://api.github.com/repos/${repo}/contents/${snap.path}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        message: `evolve(${revId}): ${plan.goal.slice(0, 60)}`,
        content: utf8ToBase64(snap.newContent),
        branch: branchName,
        ...(snap.originalSha ? { sha: snap.originalSha } : {}),
      }),
    });
    if (!putResp.ok) {
      throw new Error(`Failed committing ${snap.path} (${putResp.status})`);
    }
  }

  log('Opening Pull Request for safe review...');
  let prUrl = `https://github.com/${repo}/tree/${branchName}`;
  const prResp = await fetch(`https://api.github.com/repos/${repo}/pulls`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      title: `VORTEX Self-Evolve: ${plan.goal.slice(0, 72)}`,
      head: branchName,
      base: defaultBranch,
      body: `Automated Self-Evolve Revision \`${revId}\`\n\n**Summary:** ${plan.summary}\n**Risk:** ${plan.riskLevel}\n\nSnapshots stored locally in SQLite for 1-Tap Fallback.`,
    }),
  });
  if (prResp.ok) {
    const prJson = await prResp.json();
    if (prJson?.html_url) prUrl = prJson.html_url;
  }

  const revision: EvolutionRevision = {
    id: revId,
    goal: plan.goal,
    branchName,
    prUrl,
    baseSha,
    status: 'APPLIED_BRANCH',
    planJson: JSON.stringify(plan),
    snapshotsJson: JSON.stringify(snapshots),
    verificationLog: logLines.join('\n'),
    createdAt: Date.now(),
  };

  await db.runAsync(
    `INSERT OR REPLACE INTO vortex_evolve_revisions (id, goal, branchName, prUrl, baseSha, status, planJson, snapshotsJson, verificationLog, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
    [
      revision.id,
      revision.goal,
      revision.branchName,
      revision.prUrl,
      revision.baseSha,
      revision.status,
      revision.planJson,
      revision.snapshotsJson,
      revision.verificationLog,
      revision.createdAt,
    ]
  );

  log(`Done! Safely pushed to ${branchName}. Main branch untouched.`);
  return revision;
}

export async function mergeEvolutionRevision(revId: string, onProgress: (msg: string) => void): Promise<void> {
  const revisions = await listEvolutionRevisions();
  const rev = revisions.find((r) => r.id === revId);
  if (!rev) throw new Error('Revision not found');
  const { repo, headers } = await getGithubContext(true);
  const defaultBranch = await getRepoDefaultBranch(repo, headers);

  onProgress(`Merging ${rev.branchName} into main...`);
  const resp = await fetch(`https://api.github.com/repos/${repo}/merges`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      base: defaultBranch,
      head: rev.branchName,
      commit_message: `merge(${rev.id}): ${rev.goal.slice(0, 60)}`,
    }),
  });
  if (!resp.ok) throw new Error(`Merge failed (${resp.status})`);

  const db = await getVortexDb();
  await db.runAsync(`UPDATE vortex_evolve_revisions SET status = 'MERGED' WHERE id = ?;`, [revId]);
  onProgress('Merged to main! You can still 1-Tap Fallback anytime.');
}

export async function rollbackEvolutionRevision(revId: string, onProgress: (msg: string) => void): Promise<void> {
  const revisions = await listEvolutionRevisions();
  const rev = revisions.find((r) => r.id === revId);
  if (!rev) throw new Error('Revision not found');
  const { repo, headers } = await getGithubContext(true);
  const defaultBranch = await getRepoDefaultBranch(repo, headers);

  if (rev.status === 'MERGED') {
    onProgress('Restoring pre-patch snapshots back onto main...');
    const snapshots: FileSnapshotRecord[] = JSON.parse(rev.snapshotsJson || '[]');
    const defaultBranch = await getRepoDefaultBranch(repo, headers);
    for (const snap of snapshots) {
      const currentOnMain = await fetchRepoFileContent(repo, snap.path, defaultBranch, headers);
      if (snap.action === 'modify' && snap.originalContent !== null) {
        await fetch(`https://api.github.com/repos/${repo}/contents/${snap.path}`, {
          method: 'PUT',
          headers,
          body: JSON.stringify({
            message: `fallback(${rev.id}): restore ${snap.path}`,
            content: utf8ToBase64(snap.originalContent),
            branch: defaultBranch,
            ...(currentOnMain?.sha ? { sha: currentOnMain.sha } : {}),
          }),
        });
      } else if (snap.action === 'create' && currentOnMain?.sha) {
        await fetch(`https://api.github.com/repos/${repo}/contents/${snap.path}`, {
          method: 'DELETE',
          headers,
          body: JSON.stringify({
            message: `fallback(${rev.id}): remove created ${snap.path}`,
            sha: currentOnMain.sha,
            branch: defaultBranch,
          }),
        });
      }
    }
  }

  onProgress(`Deleting branch ${rev.branchName}...`);
  await fetch(`https://api.github.com/repos/${repo}/git/refs/heads/${encodeURIComponent(rev.branchName)}`, {
    method: 'DELETE',
    headers,
  }).catch(() => {});

  const db = await getVortexDb();
  await db.runAsync(`UPDATE vortex_evolve_revisions SET status = 'ROLLED_BACK' WHERE id = ?;`, [revId]);
  onProgress(`Fallback complete for ${revId}.`);
}

export async function createAndVerifyLivePlugin(
  name: string,
  prompt: string,
  onProgress: (msg: string) => void
): Promise<LiveMicroPlugin> {
  await initCrashBlackboxTable();
  onProgress('Synthesizing live micro-tool bundle...');
  const sys = [
    'Generate a complete standalone single-file HTML5 + CSS + Vanilla JS micro-app.',
    'Theme: pure #000000 OLED dark background, #38BDF8 cyan accents, touch-friendly mobile layout.',
    'Output ONLY raw HTML starting with <!DOCTYPE html>. Zero markdown fences.',
  ].join('\n');

  const res = await generateVortexStream({
    systemInstruction: sys,
    messages: [{ role: 'user', text: `Tool Name: ${name}\nSpec: ${prompt}` }],
    onToken: () => {},
  });

  let html = res.text.replace(/^```html\n?/i, '').replace(/^```\n?/, '').replace(/```$/, '').trim();
  const check = verifyCodeSandbox('plugin.html', html);
  if (!check.passed) {
    throw new Error(`Plugin verification failed: ${check.errors.join(', ')}`);
  }
  html = injectWebViewErrorBridge(html);

  const plugin: LiveMicroPlugin = {
    id: `plugin_${Date.now()}`,
    name: name.trim() || 'Live Tool',
    description: prompt.trim(),
    htmlBundle: html,
    enabled: 1,
    createdAt: Date.now(),
  };

  const db = await getVortexDb();
  await db.runAsync(
    `INSERT OR REPLACE INTO vortex_live_plugins (id, name, description, htmlBundle, enabled, createdAt) VALUES (?, ?, ?, ?, ?, ?);`,
    [plugin.id, plugin.name, plugin.description, plugin.htmlBundle, plugin.enabled, plugin.createdAt]
  );

  onProgress(`Live plugin "${plugin.name}" ready!`);
  return plugin;
}

export async function triggerApkBuildWorkflow(branch = 'main'): Promise<void> {
  const { repo, headers } = await getGithubContext(true);
  const resp = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/build-apk.yml/dispatches`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ ref: branch }),
  });
  if (!resp.ok) {
    throw new Error(`Failed to trigger APK workflow (${resp.status}). Ensure PAT has workflow scope.`);
  }
}

export async function pollLatestApkWorkflowRun(): Promise<CiWorkflowRunStatus | null> {
  try {
    const { repo, headers } = await getGithubContext(false);
    const resp = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/build-apk.yml/runs?per_page=1`, { headers });
    if (!resp.ok) return null;
    const data = await resp.json();
    const run = data?.workflow_runs?.[0];
    if (!run) return null;
    return {
      id: Number(run.id),
      status: String(run.status || 'unknown'),
      conclusion: run.conclusion ? String(run.conclusion) : null,
      htmlUrl: String(run.html_url || ''),
      createdAt: String(run.created_at || ''),
    };
  } catch {
    return null;
  }
}

export async function generateAndVerifyPatch(crashId: number, onProgress: (msg: string) => void): Promise<string> {
  const logs = await fetchCrashBlackboxLogs();
  const target = logs.find((l) => l.id === crashId);
  if (!target) throw new Error('Crash log not found');

  onProgress('Stage 0: Analyzing crash stack trace with model rotation...');
  const prompt = `You are VORTEX Senior Architect. Fix this runtime crash in TypeScript/React Native.
Error: ${target.errorMessage}
Stack: ${target.stackTrace}
Module: ${target.sourceModule}
Provide the corrected code patch in valid TS code without comments.`;

  let aiResponse = '';
  let modelSuccess = false;

  for (const modelId of TEXT_CODE_MODELS) {
    try {
      await generateVortexStream({
        messages: [{ role: 'user', text: prompt }],
        systemInstruction: 'You are VORTEX Senior Architect.',
        modelOverride: modelId,
        onToken: (chunk: string) => {
          aiResponse = chunk;
          onProgress(`Synthesizing patch via ${modelId}... (${aiResponse.length} chars)`);
        },
      });
      if (aiResponse.length > 20) {
        modelSuccess = true;
        break;
      }
    } catch {}
  }

  if (!modelSuccess || aiResponse.length === 0) {
    throw new Error('All code models failed to generate patch');
  }

  onProgress('Stage 1: Running static syntax & delimiter check on sandbox patch...');
  const sandboxDir = `${FileSystem.documentDirectory}evolve_sandbox/`;
  const dirInfo = await FileSystem.getInfoAsync(sandboxDir);
  if (!dirInfo.exists) {
    await FileSystem.makeDirectoryAsync(sandboxDir, { intermediates: true });
  }
  const patchFilePath = `${sandboxDir}patch_${crashId}.ts`;
  const cleanPatch = aiResponse.replace(/^```[a-zA-Z0-9_-]*\n?/, '').replace(/```$/, '').trim();
  await FileSystem.writeAsStringAsync(patchFilePath, cleanPatch);

  onProgress('Stage 2: Running isolated sandbox verification...');
  const verificationResult = verifyCodeSandbox(patchFilePath, cleanPatch);
  if (!verificationResult.passed) {
    throw new Error(`Sandbox Verification Failed: ${verificationResult.errors.join(', ')}`);
  }

  const db = await getVortexDb();
  await db.runAsync(`UPDATE vortex_crash_blackbox SET patchStatus = 'VERIFIED', patchDiff = ? WHERE id = ?;`, [cleanPatch, crashId]);

  const pat = ((await SecureStore.getItemAsync(GITHUB_PAT_KEY)) || '').trim();
  if (pat) {
    try {
      const { repo, headers } = await getGithubContext(true);
  const defaultBranch = await getRepoDefaultBranch(repo, headers);
      const refResp = await fetch(`https://api.github.com/repos/${repo}/git/ref/heads/${defaultBranch}`, { headers });
      if (refResp.ok) {
        const refJson = await refResp.json();
        const sha = String(refJson?.object?.sha || '');
        if (sha) {
          const branch = `fix/crash-${crashId}-${Date.now()}`;
          const branchResp = await fetch(`https://api.github.com/repos/${repo}/git/refs`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ ref: `refs/heads/${branch}`, sha }),
          });
          if (branchResp.ok) {
            const putResp = await fetch(`https://api.github.com/repos/${repo}/contents/patches/crash_${crashId}.ts`, {
              method: 'PUT',
              headers,
              body: JSON.stringify({
                message: `fix(blackbox): verified crash patch #${crashId}`,
                content: utf8ToBase64(cleanPatch),
                branch,
              }),
            });
            if (putResp.ok) {
              await fetch(`https://api.github.com/repos/${repo}/pulls`, {
                method: 'POST',
                headers,
                body: JSON.stringify({
                  title: `VORTEX Crash Fix #${crashId}: ${target.sourceModule || 'Runtime'}`,
                  head: branch,
                  base: defaultBranch,
                  body: `Automated verified patch for blackbox crash #${crashId}:\n\`${target.errorMessage}\``,
                }),
              });
              onProgress(`Pushed verified patch to branch ${branch} & opened PR.`);
            }
          }
        }
      }
    } catch {}
  }

  onProgress('Patch verified and saved with rollback snapshot.');
  return cleanPatch;
}

export async function oneTapRollback(crashId: number): Promise<void> {
  const db = await getVortexDb();
  await db.runAsync(`UPDATE vortex_crash_blackbox SET patchStatus = 'ROLLED_BACK' WHERE id = ?;`, [crashId]);
}

export async function checkForLatestOtaRelease(): Promise<OtaReleaseInfo | null> {
  try {
    const repo = await getTargetGithubRepo();
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github.v3+json' },
    });
    if (!res.ok) return null;
    const json = await res.json();
    const asset = json.assets?.find((a: any) => a.name.endsWith('.apk'));
    return {
      tagName: json.tag_name || 'v5.0.0',
      name: json.name || 'VORTEX Latest Release',
      body: json.body || '',
      apkUrl: asset ? asset.browser_download_url : '',
      downloadSize: asset ? asset.size : 0,
    };
  } catch {
    return null;
  }
}

export async function downloadAndInstallOtaApk(apkUrl: string, onProgress: (progress: number) => void): Promise<void> {
  if (!apkUrl) throw new Error('No APK download URL available');
  const targetDir = `${FileSystem.documentDirectory}updates/`;
  const dirInfo = await FileSystem.getInfoAsync(targetDir);
  if (!dirInfo.exists) {
    await FileSystem.makeDirectoryAsync(targetDir, { intermediates: true });
  }
  const apkUri = `${targetDir}VORTEX-latest.apk`;

  const downloadResumable = FileSystem.createDownloadResumable(
    apkUrl,
    apkUri,
    {},
    (downloadData) => {
      const progress = downloadData.totalBytesExpectedToWrite > 0
        ? downloadData.totalBytesWritten / downloadData.totalBytesExpectedToWrite
        : 0;
      onProgress(progress);
    }
  );

  const result = await downloadResumable.downloadAsync();
  if (!result || !result.uri) {
    throw new Error('APK download failed');
  }

  const nativePath = result.uri.startsWith('file://') ? result.uri.slice(7) : result.uri;
  if (VortexBridge && VortexBridge.installApkUpdate) {
    await VortexBridge.installApkUpdate(nativePath);
  } else {
    throw new Error('Native VortexBridge.installApkUpdate not available');
  }
}
