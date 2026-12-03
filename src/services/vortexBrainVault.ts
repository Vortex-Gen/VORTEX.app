import { NativeModules } from 'react-native';
import * as FileSystem from 'expo-file-system';

export interface DevProject {
  id: string;
  name: string;
  stack: string;
  description: string;
  createdAt: number;
  updatedAt: number;
}

export interface ProjectMemoryEntry {
  id: string;
  projectId: string;
  role: 'user' | 'architect' | 'builder' | 'reviewer' | 'system';
  content: string;
  filesSnapshot?: string;
  createdAt: number;
}

export interface ScheduledMacro {
  id: string;
  title: string;
  prompt: string;
  triggerAtMs: number;
  repeatDaily: boolean;
  enabled: boolean;
}

interface VaultState {
  geminiKeys: string[];
  elevenLabsKeys: string[];
  elevenVoiceId: string;
  projects: DevProject[];
  projectMemories: Record<string, ProjectMemoryEntry[]>;
  macros: ScheduledMacro[];
}

const VAULT_FILE = `${FileSystem.documentDirectory}vortex_brain_vault_v5.json`;

let state: VaultState = {
  geminiKeys: [],
  elevenLabsKeys: [],
  elevenVoiceId: 'pNInz6obpgDQGcFmaJgB',
  projects: [],
  projectMemories: {},
  macros: [],
};

let geminiCursor = 0;
let elevenCursor = 0;
const cooldownMap: Record<string, number> = {};
let initialized = false;

async function persist(): Promise<void> {
  try {
    await FileSystem.writeAsStringAsync(VAULT_FILE, JSON.stringify(state));
  } catch {}
}

export const VortexVault = {
  async init(): Promise<void> {
    if (initialized) return;
    try {
      const info = await FileSystem.getInfoAsync(VAULT_FILE);
      if (info.exists) {
        const raw = await FileSystem.readAsStringAsync(VAULT_FILE);
        const parsed = JSON.parse(raw);
        state = { ...state, ...parsed };
      }
    } catch {}
    initialized = true;
  },

  getGeminiKeys(): string[] {
    return [...state.geminiKeys];
  },

  async saveGeminiKeys(keys: string[]): Promise<void> {
    state.geminiKeys = Array.from(new Set(keys.map((k) => k.trim()).filter(Boolean)));
    geminiCursor = 0;
    await persist();
  },

  getNextGeminiKey(): string | null {
    const keys = state.geminiKeys;
    if (!keys.length) return null;
    const now = Date.now();
    for (let i = 0; i < keys.length; i++) {
      const idx = (geminiCursor + i) % keys.length;
      const candidate = keys[idx];
      if (!cooldownMap[candidate] || cooldownMap[candidate] < now) {
        geminiCursor = (idx + 1) % keys.length;
        return candidate;
      }
    }
    const fallback = keys[geminiCursor % keys.length];
    geminiCursor = (geminiCursor + 1) % keys.length;
    return fallback;
  },

  reportGeminiKeyError(key: string): void {
    cooldownMap[key] = Date.now() + 65000;
  },

  getElevenLabsKeys(): string[] {
    return [...state.elevenLabsKeys];
  },

  async saveElevenLabsKeys(keys: string[]): Promise<void> {
    state.elevenLabsKeys = Array.from(new Set(keys.map((k) => k.trim()).filter(Boolean)));
    elevenCursor = 0;
    await persist();
  },

  getNextElevenLabsKey(): string | null {
    const keys = state.elevenLabsKeys;
    if (!keys.length) return null;
    const key = keys[elevenCursor % keys.length];
    elevenCursor = (elevenCursor + 1) % keys.length;
    return key;
  },

  getVoiceId(): string {
    return state.elevenVoiceId || 'pNInz6obpgDQGcFmaJgB';
  },

  async setVoiceId(id: string): Promise<void> {
    state.elevenVoiceId = id.trim() || 'pNInz6obpgDQGcFmaJgB';
    await persist();
  },

  listProjects(): DevProject[] {
    return [...state.projects].sort((a, b) => b.updatedAt - a.updatedAt);
  },

  async createProject(name: string, stack: string, description: string): Promise<DevProject> {
    const now = Date.now();
    const project: DevProject = {
      id: `proj_${now}_${Math.random().toString(36).slice(2, 7)}`,
      name: name.trim(),
      stack: stack.trim() || 'React Native / Python',
      description: description.trim(),
      createdAt: now,
      updatedAt: now,
    };
    state.projects.unshift(project);
    state.projectMemories[project.id] = [
      {
        id: `mem_${now}`,
        projectId: project.id,
        role: 'system',
        content: `Project initialized: ${project.name} | Stack: ${project.stack} | Goal: ${project.description}`,
        createdAt: now,
      },
    ];
    await persist();
    return project;
  },

  getProjectHistory(projectId: string): ProjectMemoryEntry[] {
    return state.projectMemories[projectId] || [];
  },

  async appendProjectMemory(
    projectId: string,
    role: ProjectMemoryEntry['role'],
    content: string,
    filesSnapshot?: string
  ): Promise<void> {
    if (!state.projectMemories[projectId]) state.projectMemories[projectId] = [];
    state.projectMemories[projectId].push({
      id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      projectId,
      role,
      content,
      filesSnapshot,
      createdAt: Date.now(),
    });
    const proj = state.projects.find((p) => p.id === projectId);
    if (proj) proj.updatedAt = Date.now();
    await persist();
  },

  listMacros(): ScheduledMacro[] {
    return [...state.macros];
  },

  async saveMacro(macro: ScheduledMacro): Promise<void> {
    const idx = state.macros.findIndex((m) => m.id === macro.id);
    if (idx >= 0) state.macros[idx] = macro;
    else state.macros.unshift(macro);
    await persist();
    if (macro.enabled && NativeModules.VortexBridge?.scheduleMacroAlarm) {
      NativeModules.VortexBridge.scheduleMacroAlarm(macro.id, macro.prompt, macro.triggerAtMs);
    }
  },

  async deleteMacro(id: string): Promise<void> {
    state.macros = state.macros.filter((m) => m.id !== id);
    await persist();
  },
};
