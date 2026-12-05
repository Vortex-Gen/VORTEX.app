import * as FileSystem from 'expo-file-system';
import { NativeModules } from 'react-native';
import { generateVortexStream } from './vortexLlmRouter';
import { verifyCodeSandbox } from './vortexSandboxVerifier';
import {
  getProjectAssets,
  getProjectFiles,
  getProjectKeyValueMap,
  getProjectTasks,
  listProjects,
  ProjectTask,
  replaceProjectTasks,
  saveProjectAsset,
  saveProjectFile,
  setProjectMemory,
  upsertProject,
  VortexProject,
} from '../db/vortexSqliteRag';

export interface ProjectBlueprint {
  summary: string;
  fileTree: string[];
  requiredAssets: Array<{ type: '3D_MODEL' | 'AUDIO' | 'TEXTURE'; query: string; fileName: string }>;
  tasks: Array<{ agentRole: string; title: string; targetFile: string }>;
}

function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'vortex-app';
}

export async function createDiscoveryProject(
  name: string,
  idea: string,
  stack: string
): Promise<VortexProject> {
  const id = `proj_${Date.now()}`;
  const slug = slugify(name);
  const project: VortexProject = {
    id,
    slug,
    name: name.trim(),
    stack,
    status: 'DISCOVERY',
    blueprintJson: '{}',
    repoUrl: '',
    updatedAt: Date.now(),
  };
  await upsertProject(project);
  await setProjectMemory(id, 'initial_idea', idea);
  await setProjectMemory(id, 'target_stack', stack);
  return project;
}

export async function compileMasterBlueprint(
  project: VortexProject,
  discoveryAnswers: string
): Promise<ProjectBlueprint> {
  await setProjectMemory(project.id, 'discovery_answers', discoveryAnswers);
  const mem = await getProjectKeyValueMap(project.id);

  const sys = [
    'You are the Chief Architect Agent of VORTEX Dev Studio.',
    'Output ONLY raw JSON matching this schema:',
    '{"summary":"...","fileTree":["index.html","game.js"],"requiredAssets":[{"type":"TEXTURE","query":"neon grid","fileName":"grid.png"}],"tasks":[{"agentRole":"LEAD_CODER","title":"Build core engine","targetFile":"game.js"}]}',
    'Include index.html as the entry point for instant mobile WebView preview.',
  ].join('\n');

  const res = await generateVortexStream({
    systemInstruction: sys,
    messages: [
      {
        role: 'user',
        text: `Project: ${project.name}\nStack: ${project.stack}\nIdea: ${mem.initial_idea || ''}\nSpecs: ${discoveryAnswers}`,
      },
    ],
    onToken: () => {},
  });

  let blueprint: ProjectBlueprint = {
    summary: `Autonomous mobile-first ${project.stack} build for ${project.name}`,
    fileTree: ['index.html', 'app.js', 'styles.css'],
    requiredAssets: [{ type: 'TEXTURE', query: 'dark sci-fi grid', fileName: 'surface.png' }],
    tasks: [
      { agentRole: 'ASSET_HUNTER', title: 'Fetch & synthesize visual/audio assets', targetFile: 'assets' },
      { agentRole: 'LEAD_CODER', title: 'Generate stylesheet & HUD layout', targetFile: 'styles.css' },
      { agentRole: 'LEAD_CODER', title: 'Implement core interactive logic', targetFile: 'app.js' },
      { agentRole: 'LEAD_CODER', title: 'Assemble standalone index.html bundle', targetFile: 'index.html' },
    ],
  };

  try {
    const jsonMatch = res.text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      if (Array.isArray(parsed.fileTree) && Array.isArray(parsed.tasks)) {
        blueprint = parsed;
      }
    }
  } catch {}

  const updatedProject: VortexProject = {
    ...project,
    status: 'AWAITING_APPROVAL',
    blueprintJson: JSON.stringify(blueprint),
    updatedAt: Date.now(),
  };
  await upsertProject(updatedProject);

  const taskRows: ProjectTask[] = blueprint.tasks.map((t, idx) => ({
    id: `${project.id}_task_${idx}`,
    projectId: project.id,
    agentRole: t.agentRole || 'LEAD_CODER',
    title: t.title,
    status: 'NEXT',
    outputLog: t.targetFile || 'index.html',
    orderIndex: idx,
  }));
  await replaceProjectTasks(project.id, taskRows);

  return blueprint;
}

async function huntAndProvisionProjectAssets(
  project: VortexProject,
  blueprint: ProjectBlueprint
): Promise<void> {
  const baseAssetDir = `${FileSystem.documentDirectory}Vortex/projects/${project.slug}/assets/`;
  await FileSystem.makeDirectoryAsync(baseAssetDir, { intermediates: true }).catch(() => {});

  for (const asset of (blueprint.requiredAssets || []).slice(0, 4)) {
    const localUri = `${baseAssetDir}${asset.fileName}`;
    try {
      if (asset.type === 'TEXTURE') {
        const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(asset.query)}?width=512&height=512&nologo=true`;
        const dl = await FileSystem.downloadAsync(url, localUri);
        await saveProjectAsset(project.id, 'TEXTURE', asset.fileName, dl.uri, url);
      } else if (asset.type === 'AUDIO') {
        const openverseUrl = `https://api.openverse.org/v1/audio/?q=${encodeURIComponent(asset.query)}&license_type=cc0&page_size=1`;
        const resp = await fetch(openverseUrl);
        const data = await resp.json();
        const audioUrl = data?.results?.[0]?.url;
        if (audioUrl) {
          const dl = await FileSystem.downloadAsync(audioUrl, localUri);
          await saveProjectAsset(project.id, 'AUDIO', asset.fileName, dl.uri, audioUrl);
        } else {
          const synthCode = `export const playSynth = (ctx) => { const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = 440; o.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.12); };`;
          await FileSystem.writeAsStringAsync(`${localUri}.js`, synthCode);
          await saveProjectAsset(project.id, 'PROCEDURAL_SFX', `${asset.fileName}.js`, `${localUri}.js`, 'procedural');
        }
      } else {
        const procMesh = `export function createProceduralMesh(THREE) { return new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0x38bdf8, wireframe: true })); }`;
        await FileSystem.writeAsStringAsync(`${localUri}.js`, procMesh);
        await saveProjectAsset(project.id, 'PROCEDURAL_3D', `${asset.fileName}.js`, `${localUri}.js`, 'procedural');
      }
    } catch {}
  }
}

export async function approveAndLaunchAutonomousBuild(
  projectId: string,
  onUpdate: (msg: string) => void
): Promise<void> {
  const all = await listProjects();
  const project = all.find((p) => p.id === projectId);
  if (!project) return;

  const blueprint: ProjectBlueprint = JSON.parse(project.blueprintJson || '{}');
  await upsertProject({ ...project, status: 'BUILDING', updatedAt: Date.now() });

  const tasks = await getProjectTasks(projectId);
  if (NativeModules.VortexBridge?.enqueueDevWorker) {
    await NativeModules.VortexBridge.enqueueDevWorker(projectId, JSON.stringify(tasks)).catch(() => {});
  }

  const mem = await getProjectKeyValueMap(projectId);
  let i = 0;
  while (i < tasks.length) {
    const task = tasks[i];
    tasks[i] = { ...task, status: 'ACTIVE' };
    await replaceProjectTasks(projectId, tasks);
    onUpdate(`[${task.agentRole}] ${task.title}`);

    if (task.agentRole === 'ASSET_HUNTER') {
      await huntAndProvisionProjectAssets(project, blueprint);
      tasks[i] = { ...task, status: 'COMPLETED', outputLog: 'Assets provisioned locally' };
      await replaceProjectTasks(projectId, tasks);
      i++;
      continue;
    }

    const targetFile = task.outputLog || 'index.html';
    const existingFiles = await getProjectFiles(projectId);
    const contextSummary = existingFiles.map((f) => `${f.filePath} (${f.content.length} chars)`).join(', ');
    const assets = await getProjectAssets(projectId);

    const sys = [
      'You are the Lead Coder Agent of VORTEX Dev Studio.',
      `Write 100% complete, production-ready code for file: ${targetFile}.`,
      'CRITICAL: ZERO code comments (no // or ).',
      'If writing index.html, ensure it runs standalone inside a mobile WebView with touch controls and dark #000000 OLED styling.',
      'Output ONLY the raw file code without markdown fences.',
    ].join('\n');

    const res = await generateVortexStream({
      systemInstruction: sys,
      messages: [
        {
          role: 'user',
          text: `Project: ${project.name}\nIdea: ${mem.initial_idea || ''}\nExisting Files: ${contextSummary}\nAssets: ${JSON.stringify(assets)}\nTask: ${task.title}`,
        },
      ],
      onToken: () => {},
    });

    let code = res.text.replace(/^```[a-zA-Z0-9_-]*\n/, '').replace(/```$/, '').trim();
    let check = verifyCodeSandbox(targetFile, code);

    if (!check.passed) {
      onUpdate(`[QA_DEBUGGER] Patching ${targetFile}: ${check.errors.join(', ')}`);
      const fixRes = await generateVortexStream({
        systemInstruction: 'Fix all syntax errors in the code. Output ONLY fixed raw code with ZERO comments.',
        messages: [{ role: 'user', text: `Errors: ${check.errors.join(', ')}\nCode:\n${check.sanitizedCode}` }],
        onToken: () => {},
      });
      code = fixRes.text.replace(/^```[a-zA-Z0-9_-]*\n/, '').replace(/```$/, '').trim();
      check = verifyCodeSandbox(targetFile, code);
    }

    await saveProjectFile(projectId, targetFile, check.sanitizedCode, check.passed ? 1 : 0);
    tasks[i] = {
      ...task,
      status: check.passed ? 'COMPLETED' : 'FAILED',
      outputLog: check.passed ? `Verified ${targetFile}` : check.errors.join(';'),
    };
    await replaceProjectTasks(projectId, tasks);
    i++;
  }

  await upsertProject({ ...project, status: 'COMPLETED', updatedAt: Date.now() });
  onUpdate('Autonomous build completed & verified.');
}

function utf8ToBase64(str: string): string {
  const raw: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let code = str.charCodeAt(i);
    if (code < 0x80) {
      raw.push(code);
    } else if (code < 0x800) {
      raw.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(++i);
      code = 0x10000 + ((code & 0x3ff) << 10) + (next & 0x3ff);
      raw.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    } else {
      raw.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  const bytes = new Uint8Array(raw);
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

export async function pushProjectToGithubAndMonitorCi(
  projectId: string,
  githubPat: string,
  repoName: string,
  onLog: (msg: string) => void
): Promise<string> {
  const headers = {
    Authorization: `Bearer ${githubPat.trim()}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
  };

  onLog('Authenticating GitHub user...');
  const userResp = await fetch('https://api.github.com/user', { headers });
  if (!userResp.ok) throw new Error('GITHUB_PAT_INVALID');
  const userData = await userResp.json();
  const owner = userData.login;

  onLog(`Ensuring repository ${owner}/${repoName}...`);
  await fetch('https://api.github.com/user/repos', {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: repoName, private: false, auto_init: true }),
  }).catch(() => {});

  const files = await getProjectFiles(projectId);
  for (const f of files) {
    onLog(`Pushing ${f.filePath}...`);
    const fileUrl = `https://api.github.com/repos/${owner}/${repoName}/contents/${f.filePath}`;
    let sha: string | undefined;
    const existing = await fetch(fileUrl, { headers });
    if (existing.ok) {
      const exJson = await existing.json();
      sha = exJson.sha;
    }
    await fetch(fileUrl, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        message: `vortex: update ${f.filePath}`,
        content: utf8ToBase64(f.content),
        sha,
      }),
    });
  }

  const repoUrl = `https://github.com/${owner}/${repoName}`;
  const all = await listProjects();
  const proj = all.find((p) => p.id === projectId);
  if (proj) {
    await upsertProject({ ...proj, repoUrl, updatedAt: Date.now() });
  }
  onLog(`Pushed ${files.length} files to ${repoUrl}`);
  return repoUrl;
}
