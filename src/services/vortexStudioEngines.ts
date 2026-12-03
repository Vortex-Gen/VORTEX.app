import { NativeModules } from 'react-native';
import { DevProject, VortexVault } from './vortexBrainVault';
import { generateVortexResponse } from './vortexLlmRouter';
import { getOnnxSession } from './vortexOfflineModels';

export interface DevTeamOutput {
  architectPlan: string;
  generatedCode: string;
  reviewNotes: string;
  mediaAssets: { label: string; type: string; sourceUrl: string }[];
}

export async function runDevTeamWorkflow(
  project: DevProject,
  taskPrompt: string,
  onStage?: (stage: string) => void
): Promise<DevTeamOutput> {
  await VortexVault.appendProjectMemory(project.id, 'user', taskPrompt);
  const fullHistory = VortexVault.getProjectHistory(project.id)
    .map((m) => `[${m.role.toUpperCase()}]: ${m.content}`)
    .join('\n\n');

  if (onStage) onStage('Architect designing file tree & asset plan...');
  const archRes = await generateVortexResponse({
    systemPrompt:
      'You are the Lead Software Architect. Output a concise file structure, data flow, and list any 3D/GLB, texture, or audio assets needed.',
    prompt: `PROJECT MEMORY:\n${fullHistory}\n\nNEW TASK: ${taskPrompt}`,
  });
  await VortexVault.appendProjectMemory(project.id, 'architect', archRes.text);

  if (onStage) onStage('Builder writing clean uncommented code...');
  const buildRes = await generateVortexResponse({
    systemPrompt:
      'You are the Senior Principal Engineer. Write complete, production-ready, strictly UNCOMMENTED source code matching the project stack and architecture. Zero placeholder TODOs.',
    prompt: `PROJECT: ${project.name} (${project.stack})\nARCHITECTURE:\n${archRes.text}\n\nTASK: ${taskPrompt}`,
  });
  await VortexVault.appendProjectMemory(project.id, 'builder', buildRes.text, buildRes.text);

  if (onStage) onStage('Reviewer verifying bugs & edge cases...');
  const revRes = await generateVortexResponse({
    systemPrompt:
      'You are the QA & Security Reviewer. Audit the code for runtime crashes, memory leaks, or missing imports in 4 concise bullet points.',
    prompt: `CODE TO REVIEW:\n${buildRes.text.slice(0, 6000)}`,
  });
  await VortexVault.appendProjectMemory(project.id, 'reviewer', revRes.text);

  const q = encodeURIComponent(`${project.name} ${taskPrompt.split(' ').slice(0, 3).join(' ')}`);
  const mediaAssets = [
    { label: '3D Models (Poly Haven CC0)', type: '3D / GLTF', sourceUrl: `https://polyhaven.com/models?s=${q}` },
    { label: 'PBR Textures & HDRIs', type: 'Texture', sourceUrl: `https://polyhaven.com/textures?s=${q}` },
    { label: 'Royalty-Free SFX & Audio', type: 'Audio', sourceUrl: `https://freesound.org/search/?q=${q}` },
  ];

  return {
    architectPlan: archRes.text,
    generatedCode: buildRes.text,
    reviewNotes: revRes.text,
    mediaAssets,
  };
}

export async function runBroadTutor(
  subject: string,
  topic: string,
  mode: 'explain' | 'solve' | 'quiz',
  userQuery: string
): Promise<string> {
  const modeRule =
    mode === 'solve'
      ? 'Solve step-by-step with clear formulas and final verification.'
      : mode === 'quiz'
      ? 'Give 5 conceptual problems with hidden step-by-step solutions at the bottom. Never generate flashcards.'
      : 'Explain deeply using real-world intuition, core equations, and structured headings. Never generate flashcards.';

  const res = await generateVortexResponse({
    systemPrompt: `You are an expert universal tutor across Physics, Mathematics, Economics, Law, Medicine, History, and Computer Science. ${modeRule}`,
    prompt: `Subject: ${subject}\nTopic: ${topic}\nQuery: ${userQuery}`,
  });
  return res.text;
}

export async function runImageStudioPipeline(
  mode: 'generate' | 'bg_remove' | 'enhance',
  promptOrUri: string
): Promise<{ status: string; outputUri?: string; promptEnhanced?: string }> {
  if (mode === 'bg_remove') {
    const session = await getOnnxSession('vision');
    if (!session) {
      return { status: 'Vision ONNX model missing in /Vortex/model/vision/' };
    }
    return {
      status: 'Local Vision ONNX session active & ready for tensor inference',
      outputUri: promptOrUri,
    };
  }

  const res = await generateVortexResponse({
    systemPrompt:
      'Convert the user request into a detailed photorealistic image generation prompt with lighting, lens, and composition specs.',
    prompt: promptOrUri,
  });
  const encoded = encodeURIComponent(res.text.slice(0, 320));
  return {
    status: 'Generated via Vortex Diffusion Pipeline',
    promptEnhanced: res.text,
    outputUri: `https://image.pollinations.ai/prompt/${encoded}?width=1024&height=1024&nologo=true`,
  };
}

export async function runGhostAgentGoal(goal: string): Promise<{ success: boolean; log: string }> {
  const bridge = NativeModules.VortexBridge;
  if (!bridge) return { success: false, log: 'VortexBridge unavailable' };

  const enabled: boolean = await bridge.isAccessibilityEnabled();
  if (!enabled) {
    bridge.openAccessibilitySettings();
    return { success: false, log: 'Enable VORTEX Accessibility Service in Android Settings first.' };
  }

  const domRaw: string = await bridge.captureScreenAndDom();
  const plan = await generateVortexResponse({
    systemPrompt:
      'You control an Android screen via JSON DOM. Reply ONLY with a JSON object: {"action":"CLICK_TEXT"|"INPUT_TEXT"|"SWIPE_UP"|"BACK"|"HOME","target":"string"}',
    prompt: `GOAL: ${goal}\nSCREEN DOM:\n${domRaw.slice(0, 4500)}`,
  });

  try {
    const jsonMatch = plan.text.match(/\{[\s\S]*\}/);
    const cmd = JSON.parse(jsonMatch ? jsonMatch[0] : plan.text);
    if (cmd.action === 'CLICK_TEXT' && cmd.target) {
      const ok = await bridge.clickNodeByText(cmd.target);
      return { success: ok, log: `Clicked "${cmd.target}": ${ok}` };
    }
    if (cmd.action === 'INPUT_TEXT' && cmd.target) {
      const ok = await bridge.inputText(cmd.target);
      return { success: ok, log: `Typed "${cmd.target}": ${ok}` };
    }
    if (cmd.action === 'SWIPE_UP') {
      const ok = await bridge.performBezierSwipe(540, 1750, 540, 520);
      return { success: ok, log: `Bezier swipe up: ${ok}` };
    }
    const ok = await bridge.performSystemAction(cmd.action || 'HOME');
    return { success: ok, log: `System action ${cmd.action}: ${ok}` };
  } catch (e: any) {
    return { success: false, log: `Parse/Action error: ${e?.message || 'unknown'}` };
  }
}
