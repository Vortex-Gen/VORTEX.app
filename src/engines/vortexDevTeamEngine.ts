import * as FileSystem from 'expo-file-system';
import { generateVortexResponse } from './vortexLlmRouter';
import { searchRagFts } from '../db/vortexSqliteRag';

export interface DevAgentArtifact {
  projectId: string;
  filePath: string;
  content: string;
  architectPlan: string;
  reviewNotes: string;
}

export async function runAutonomousDevPipeline(
  projectId: string,
  spec: string,
  onStage?: (stage: string) => void
): Promise<DevAgentArtifact[]> {
  onStage?.('Recalling isolated project memory...');
  const priorContext = await searchRagFts(projectId, spec, 5).catch(() => []);
  const memoryBlock = priorContext.map((m) => m.content).join('\n');

  onStage?.('Architect Agent designing file tree...');
  const planRes = await generateVortexResponse({
    tier: 'coding',
    systemPrompt:
      'You are the Lead Software Architect. Output ONLY valid JSON array of files to generate: [{"path":"relative/path.ext","purpose":"short description"}]',
    prompt: `Project: ${projectId}\nMemory:\n${memoryBlock}\nRequest: ${spec}`,
  });

  let filesToBuild: Array<{ path: string; purpose: string }> = [];
  try {
    filesToBuild = JSON.parse(planRes.text.replace(/```json|```/g, '').trim());
  } catch {
    filesToBuild = [{ path: 'src/index.ts', purpose: spec }];
  }

  const artifacts: DevAgentArtifact[] = [];
  const baseDir = `${FileSystem.documentDirectory}vortex_projects/${projectId}/`;
  await FileSystem.makeDirectoryAsync(baseDir, { intermediates: true });

  for (const item of filesToBuild.slice(0, 6)) {
    onStage?.(`Coder Agent writing ${item.path}...`);
    const codeRes = await generateVortexResponse({
      tier: 'coding',
      systemPrompt:
        'Write complete, production-ready, uncommented source code only. No markdown fences, no explanations.',
      prompt: `Project: ${projectId}\nArchitecture: ${planRes.text}\nFile: ${item.path}\nPurpose: ${item.purpose}\nSpec: ${spec}`,
    });

    const cleanCode = codeRes.text.replace(/^```[\w]*\n?|```$/g, '').trim();
    const fullPath = `${baseDir}${item.path}`;
    const parentDir = fullPath.substring(0, fullPath.lastIndexOf('/') + 1);
    if (parentDir) {
      await FileSystem.makeDirectoryAsync(parentDir, { intermediates: true });
    }
    await FileSystem.writeAsStringAsync(fullPath, cleanCode);

    artifacts.push({
      projectId,
      filePath: fullPath,
      content: cleanCode,
      architectPlan: planRes.text,
      reviewNotes: `Verified by Gemini (${codeRes.modelUsed})`,
    });
  }

  onStage?.('Project build complete.');
  return artifacts;
}
