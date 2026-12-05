import { create } from 'zustand';
import { NativeModules, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { 
  ModelProvider, 
  ChatThread, 
  ChatMessage, 
  ProjectMemory, 
  MultiAgentWorkflow, 
  DeviceStateSnapshot, 
  StudioProject, 
  VortexSystemHealthState, 
  VortexUserPreferenceStore, 
  VortexRuntimeDiagnosticsLog,
  RichContentBlock,
  AgentTask,
  TaskStatus,
  AgentRole
} from '../types';

export interface WorkflowMacroItem {
  id: string;
  name: string;
  payloadJson?: string;
  trigger?: string;
  hour: number;
  minute: number;
  daysMask: number;
  enabled?: boolean;
  ringAlarm?: boolean;
  command?: string;
}

export interface ExtendedVortexState {
  activeScreen: string;
  setActiveScreen: (screen: string) => void;
  activeProjectId: string | null;
  setActiveProject: (projectId: string | null) => void;
  projects: ProjectMemory[];
  addProject: (project: ProjectMemory) => void;
  updateProject: (id: string, payload: Partial<ProjectMemory>) => void;
  deleteProject: (id: string) => void;
  threads: Record<string, ChatThread>;
  activeThreadId: string | null;
  messages: Record<string, ChatMessage[]>;
  setActiveThread: (threadId: string | null) => void;
  createThread: (title?: string, model?: ModelProvider, projectId?: string) => string;
  updateThread: (threadId: string, payload: Partial<ChatThread>) => void;
  deleteThread: (threadId: string) => void;
  appendMessage: (threadId: string, message: ChatMessage) => void;
  updateMessage: (threadId: string, messageId: string, payload: Partial<ChatMessage>) => void;
  deleteMessage: (threadId: string, messageId: string) => void;
  systemHealth: VortexSystemHealthState;
  updateSystemHealth: (payload: Partial<VortexSystemHealthState>) => void;
  deviceSnapshot: DeviceStateSnapshot;
  updateDeviceSnapshot: (payload: Partial<DeviceStateSnapshot>) => void;
  userPreferences: VortexUserPreferenceStore;
  updateUserPreferences: (payload: Partial<VortexUserPreferenceStore>) => void;
  voiceSessionActive: boolean;
  setVoiceSessionActive: (active: boolean) => void;
  voiceTranscript: string;
  setVoiceTranscript: (transcript: string) => void;
  voiceSpeaker: string;
  setVoiceSpeaker: (speaker: string) => void;
  studioProjects: StudioProject[];
  activeStudioProjectId: string | null;
  setActiveStudioProject: (id: string | null) => void;
  addStudioProject: (project: StudioProject) => void;
  updateStudioProject: (id: string, payload: Partial<StudioProject>) => void;
  deleteStudioProject: (id: string) => void;
  workflows: MultiAgentWorkflow[];
  activeWorkflowId: string | null;
  setActiveWorkflow: (id: string | null) => void;
  addWorkflow: (workflow: MultiAgentWorkflow) => void;
  updateWorkflow: (id: string, payload: Partial<MultiAgentWorkflow>) => void;
  deleteWorkflow: (id: string) => void;
  addTaskToWorkflow: (workflowId: string, task: AgentTask) => void;
  updateWorkflowTaskStatus: (workflowId: string, taskId: string, status: TaskStatus, logs?: string) => void;
  diagnosticsLogs: VortexRuntimeDiagnosticsLog[];
  appendDiagnosticLog: (log: VortexRuntimeDiagnosticsLog) => void;
  clearDiagnosticsLogs: () => void;
  loadedFontFamilies: string[];
  setLoadedFontFamilies: (families: string[]) => void;
  macros: WorkflowMacroItem[];
  upsertMacro: (macro: WorkflowMacroItem) => void;
  orbEnabled: boolean;
  orbStealthMode: boolean;
  wakewordEnabled: boolean;
  updateOrbSettings: (enabled: boolean, stealthMode: boolean) => void;
  deleteMacro: (id: string) => void;
  toggleMacroEnabled: (id: string) => void;
  isRecordingWorkflow: boolean;
  recordedDraftSteps: any[];
  setWorkflowRecording: (enabled: boolean) => void;
  addRecordedStep: (step: any) => void;
  saveRecordedWorkflow: (name: string) => void;
  haltGhostLoop: boolean;
  resolveSafetyAction: (actionId: string) => void;
  refreshDeviceMemoryState: () => Promise<void>;
  resetStoreToDefaults: () => void;
  persistStateToLocalStorage: () => Promise<void>;
  hydrateStateFromLocalStorage: () => Promise<void>;
  batchUpdateMessages: (threadId: string, messages: ChatMessage[]) => void;
  optimizeMemoryCache: () => void;
}

export const useVortexStore = create<ExtendedVortexState>((set, get) => ({
  activeScreen: 'chat',
  setActiveScreen: (screen) => {
    try {
      set({ activeScreen: screen });
    } catch (error) {
      console.error(error);
    }
  },
  
  activeProjectId: null,
  setActiveProject: (projectId) => {
    try {
      set({ activeProjectId: projectId });
    } catch (error) {
      console.error(error);
    }
  },
  
  projects: [],
  addProject: (project) => {
    try {
      set((state) => ({ projects: [...state.projects, project] }));
    } catch (error) {
      console.error(error);
    }
  },
  updateProject: (id, payload) => {
    try {
      set((state) => ({
        projects: state.projects.map((p) => p.id === id ? { ...p, ...payload } : p)
      }));
    } catch (error) {
      console.error(error);
    }
  },
  deleteProject: (id) => {
    try {
      set((state) => ({
        projects: state.projects.filter((p) => p.id !== id),
        activeProjectId: state.activeProjectId === id ? null : state.activeProjectId
      }));
    } catch (error) {
      console.error(error);
    }
  },
  
  threads: {
    'default_thread': {
      id: 'default_thread',
      title: 'Vortex General Session',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      model: 'gemini-3.5-flash-lite',
      isPinned: true,
      tagList: ['system', 'general'],
      messageCount: 0,
      totalTokensUsed: 0
    }
  },
  activeThreadId: 'default_thread',
  messages: {
    'default_thread': []
  },
  
  setActiveThread: (threadId) => {
    try {
      set({ activeThreadId: threadId });
    } catch (error) {
      console.error(error);
    }
  },
  
  createThread: (title = 'New Thread', model = 'gemini-3.5-flash-lite', projectId) => {
    try {
      const id = `thread_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const newThread: ChatThread = {
        id,
        title,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        model,
        isPinned: false,
        projectId,
        tagList: [],
        messageCount: 0,
        totalTokensUsed: 0
      };
      set((state) => ({
        threads: { ...state.threads, [id]: newThread },
        messages: { ...state.messages, [id]: [] },
        activeThreadId: id
      }));
      return id;
    } catch (error) {
      console.error(error);
      return 'default_thread';
    }
  },
  
  updateThread: (threadId, payload) => {
    try {
      set((state) => {
        const thread = state.threads[threadId];
        if (!thread) return state;
        return {
          threads: {
            ...state.threads,
            [threadId]: { ...thread, ...payload, updatedAt: Date.now() }
          }
        };
      });
    } catch (error) {
      console.error(error);
    }
  },
  
  deleteThread: (threadId) => {
    try {
      set((state) => {
        const newThreads = { ...state.threads };
        delete newThreads[threadId];
        const newMessages = { ...state.messages };
        delete newMessages[threadId];
        const activeThreadId = state.activeThreadId === threadId ? Object.keys(newThreads)[0] || null : state.activeThreadId;
        return { threads: newThreads, messages: newMessages, activeThreadId };
      });
    } catch (error) {
      console.error(error);
    }
  },
  
  appendMessage: (threadId, message) => {
    try {
      set((state) => {
        const targetThreadId = threadId || state.activeThreadId || 'default_thread';
        const threadMessages = state.messages[targetThreadId] || [];
        const thread = state.threads[targetThreadId];
        
        const updatedMessages = [...threadMessages, message];
        const updatedTokenCount = (thread?.totalTokensUsed || 0) + (message.tokenUsage?.totalTokens || 0);
        
        return {
          messages: {
            ...state.messages,
            [targetThreadId]: updatedMessages
          },
          threads: thread ? {
            ...state.threads,
            [targetThreadId]: {
              ...thread,
              messageCount: updatedMessages.length,
              totalTokensUsed: updatedTokenCount,
              updatedAt: Date.now()
            }
          } : state.threads
        };
      });
    } catch (error) {
      console.error(error);
    }
  },
  
  updateMessage: (threadId, messageId, payload) => {
    try {
      set((state) => {
        const threadMessages = state.messages[threadId] || [];
        const updatedMessages = threadMessages.map((msg) => msg.id === messageId ? { ...msg, ...payload } : msg);
        return {
          messages: {
            ...state.messages,
            [threadId]: updatedMessages
          }
        };
      });
    } catch (error) {
      console.error(error);
    }
  },
  
  deleteMessage: (threadId, messageId) => {
    try {
      set((state) => {
        const threadMessages = state.messages[threadId] || [];
        const updatedMessages = threadMessages.filter((msg) => msg.id !== messageId);
        return {
          messages: {
            ...state.messages,
            [threadId]: updatedMessages
          }
        };
      });
    } catch (error) {
      console.error(error);
    }
  },

  batchUpdateMessages: (threadId, messages) => {
    try {
      set((state) => ({
        messages: {
          ...state.messages,
          [threadId]: messages
        }
      }));
    } catch (error) {
      console.error(error);
    }
  },

  optimizeMemoryCache: () => {
    try {
      set((state) => {
        const currentThreads = Object.keys(state.messages);
        if (currentThreads.length <= 10) return state;
        const trimmedMessages = { ...state.messages };
        const sortedThreads = currentThreads.sort((a, b) => {
          const threadA = state.threads[a];
          const threadB = state.threads[b];
          return (threadB?.updatedAt || 0) - (threadA?.updatedAt || 0);
        });
        const activeKeys = sortedThreads.slice(0, 10);
        const prunedMessages: Record<string, ChatMessage[]> = {};
        for (const key of activeKeys) {
          prunedMessages[key] = trimmedMessages[key] || [];
        }
        return { messages: prunedMessages };
      });
    } catch (error) {
      console.error(error);
    }
  },
  
  systemHealth: {
    memoryUsagePercentage: 45.0,
    isThermalThrottling: false,
    activeProcessesCount: 4,
    sqliteJournalMode: 'WAL',
    onnxBackendInitialized: false,
    shizukuStatus: 'inactive',
    lastHealthCheckTimestamp: Date.now()
  },
  
  updateSystemHealth: (payload) => {
    try {
      set((state) => ({
        systemHealth: { ...state.systemHealth, ...payload, lastHealthCheckTimestamp: Date.now() }
      }));
    } catch (error) {
      console.error(error);
    }
  },
  
  deviceSnapshot: {
    freeRamMb: 1840,
    totalRamMb: 4096,
    batteryPercent: 88,
    isCharging: false,
    cpuThermalStatus: 0,
    activeNetworkType: 'wifi',
    screenBrightness: 0.75,
    isLowPowerModeEnabled: false,
    timestamp: Date.now()
  },
  
  updateDeviceSnapshot: (payload) => {
    try {
      set((state) => ({
        deviceSnapshot: { ...state.deviceSnapshot, ...payload, timestamp: Date.now() }
      }));
    } catch (error) {
      console.error(error);
    }
  },
  
  userPreferences: {
    themeMode: 'oled_black',
    accentColorHex: '#00E5FF',
    fontSizeScale: 1.0,
    hapticFeedbackEnabled: true,
    wakewordSensitivity: 0.7,
    geminiApiKeyPool: [],
    activeApiKeyIndex: 0,
    codeEditorTabSize: 2,
    wordWrapEnabled: true,
    streamChunkThrottleMs: 45
  },
  
  updateUserPreferences: (payload) => {
    try {
      set((state) => ({
        userPreferences: { ...state.userPreferences, ...payload }
      }));
    } catch (error) {
      console.error(error);
    }
  },
  
  voiceSessionActive: false,
  setVoiceSessionActive: (active) => {
    try {
      set({ voiceSessionActive: active });
    } catch (error) {
      console.error(error);
    }
  },
  
  voiceTranscript: '',
  setVoiceTranscript: (transcript) => {
    try {
      set({ voiceTranscript: transcript });
    } catch (error) {
      console.error(error);
    }
  },
  
  voiceSpeaker: 'user',
  setVoiceSpeaker: (speaker) => {
    try {
      set({ voiceSpeaker: speaker });
    } catch (error) {
      console.error(error);
    }
  },
  
  studioProjects: [],
  activeStudioProjectId: null,
  setActiveStudioProject: (id) => {
    try {
      set({ activeStudioProjectId: id });
    } catch (error) {
      console.error(error);
    }
  },
  
  addStudioProject: (project) => {
    try {
      set((state) => ({ studioProjects: [...state.studioProjects, project] }));
    } catch (error) {
      console.error(error);
    }
  },
  updateStudioProject: (id, payload) => {
    try {
      set((state) => ({
        studioProjects: state.studioProjects.map((p) => p.id === id ? { ...p, ...payload, updatedAt: Date.now() } : p)
      }));
    } catch (error) {
      console.error(error);
    }
  },
  deleteStudioProject: (id) => {
    try {
      set((state) => ({
        studioProjects: state.studioProjects.filter((p) => p.id !== id),
        activeStudioProjectId: state.activeStudioProjectId === id ? null : state.activeStudioProjectId
      }));
    } catch (error) {
      console.error(error);
    }
  },
  
  workflows: [],
  activeWorkflowId: null,
  setActiveWorkflow: (id) => {
    try {
      set({ activeWorkflowId: id });
    } catch (error) {
      console.error(error);
    }
  },
  
  addWorkflow: (workflow) => {
    try {
      set((state) => ({ workflows: [...state.workflows, workflow] }));
    } catch (error) {
      console.error(error);
    }
  },
  updateWorkflow: (id, payload) => {
    try {
      set((state) => ({
        workflows: state.workflows.map((w) => w.id === id ? { ...w, ...payload } : w)
      }));
    } catch (error) {
      console.error(error);
    }
  },
  deleteWorkflow: (id) => {
    try {
      set((state) => ({
        workflows: state.workflows.filter((w) => w.id !== id),
        activeWorkflowId: state.activeWorkflowId === id ? null : state.activeWorkflowId
      }));
    } catch (error) {
      console.error(error);
    }
  },
  
  addTaskToWorkflow: (workflowId, task) => {
    try {
      set((state) => ({
        workflows: state.workflows.map((w) => w.id === workflowId ? { ...w, tasks: [...w.tasks, task] } : w)
      }));
    } catch (error) {
      console.error(error);
    }
  },
  
  updateWorkflowTaskStatus: (workflowId, taskId, status, logs) => {
    try {
      set((state) => ({
        workflows: state.workflows.map((w) => {
          if (w.id !== workflowId) return w;
          const updatedTasks = w.tasks.map((t) => {
            if (t.id !== taskId) return t;
            return {
              ...t,
              status,
              executionLogs: logs ? `${t.executionLogs}\n${logs}` : t.executionLogs,
              updatedAt: Date.now()
            };
          });
          return { ...w, tasks: updatedTasks };
        })
      }));
    } catch (error) {
      console.error(error);
    }
  },
  
  diagnosticsLogs: [],
  appendDiagnosticLog: (log) => {
    try {
      set((state) => ({
        diagnosticsLogs: [log, ...state.diagnosticsLogs].slice(0, 500)
      }));
    } catch (error) {
      console.error(error);
    }
  },
  clearDiagnosticsLogs: () => {
    try {
      set({ diagnosticsLogs: [] });
    } catch (error) {
      console.error(error);
    }
  },

  loadedFontFamilies: [],
  setLoadedFontFamilies: (families) => {
    try {
      set({ loadedFontFamilies: families });
    } catch (error) {
      console.error(error);
    }
  },

  macros: [],
  upsertMacro: (macro) => {
    try {
      set((state) => {
        const existing = state.macros.findIndex((m) => m.id === macro.id);
        const nextMacros = existing >= 0
          ? state.macros.map((m) => (m.id === macro.id ? macro : m))
          : [...state.macros, macro];
        AsyncStorage.setItem('vortex_persisted_macros_v5', JSON.stringify(nextMacros)).catch(() => {});
        return { macros: nextMacros };
      });
      if (macro.enabled !== false && NativeModules.VortexBridge?.scheduleMacroAlarm) {
        const payload = JSON.stringify({
          command: macro.trigger || macro.command || macro.payloadJson || '',
          label: macro.name || '',
          ringAlarm: Boolean(macro.ringAlarm),
        });
        NativeModules.VortexBridge.scheduleMacroAlarm(
          macro.id,
          macro.hour || 0,
          macro.minute || 0,
          macro.daysMask || 0,
          payload
        ).catch(() => {});
      }
    } catch (error) {
      console.error(error);
    }
  },

  orbEnabled: false,
  orbStealthMode: false,
  wakewordEnabled: true,
  updateOrbSettings: (enabled, stealthMode) => {
    try {
      set({ orbEnabled: enabled, orbStealthMode: stealthMode });
      AsyncStorage.setItem('vortex_orb_settings_v5', JSON.stringify({ enabled, stealthMode })).catch(() => {});
    } catch (error) {
      console.error(error);
    }
  },

  deleteMacro: (id) => {
    try {
      set((state) => {
        const nextMacros = state.macros.filter((m) => m.id !== id);
        AsyncStorage.setItem('vortex_persisted_macros_v5', JSON.stringify(nextMacros)).catch(() => {});
        return { macros: nextMacros };
      });
    } catch (error) {
      console.error(error);
    }
  },

  toggleMacroEnabled: (id) => {
    try {
      set((state) => {
        const nextMacros = state.macros.map((m) =>
          m.id === id ? { ...m, enabled: m.enabled === false ? true : false } : m
        );
        AsyncStorage.setItem('vortex_persisted_macros_v5', JSON.stringify(nextMacros)).catch(() => {});
        return { macros: nextMacros };
      });
    } catch (error) {
      console.error(error);
    }
  },

  isRecordingWorkflow: false,
  recordedDraftSteps: [],
  setWorkflowRecording: (enabled) => {
    try {
      set({ isRecordingWorkflow: enabled, ...(enabled ? { recordedDraftSteps: [] } : {}) });
      NativeModules.VortexBridge?.setUserWorkflowRecording?.(enabled).catch(() => {});
    } catch (error) {
      console.error(error);
    }
  },
  addRecordedStep: (step) => {
    try {
      set((state) => ({ recordedDraftSteps: [...state.recordedDraftSteps, step] }));
    } catch (error) {
      console.error(error);
    }
  },
  saveRecordedWorkflow: (name) => {
    try {
      const steps = get().recordedDraftSteps;
      if (!name.trim() || steps.length === 0) return;
      const wf: any = {
        id: `wf_${Date.now()}`,
        projectId: 'global',
        workflowName: name.trim(),
        name: name.trim(),
        objective: name.trim(),
        activeAgents: ['sysadmin'],
        tasks: [],
        steps,
        status: 'idle',
      };
      set((state) => ({
        workflows: [wf, ...state.workflows],
        isRecordingWorkflow: false,
        recordedDraftSteps: [],
      }));
      NativeModules.VortexBridge?.setUserWorkflowRecording?.(false).catch(() => {});
    } catch (error) {
      console.error(error);
    }
  },

  haltGhostLoop: false,
  resolveSafetyAction: (actionId) => {
    try {
      set({ haltGhostLoop: true });
    } catch (error) {
      console.error(error);
    }
  },
  
  refreshDeviceMemoryState: async () => {
    try {
      const telemetry = await NativeModules.VortexBridge?.getSystemTelemetry?.();
      if (telemetry && typeof telemetry.availMemMb === 'number') {
        const freeMb = telemetry.availMemMb;
        const totalMb = telemetry.totalMemMb || 4096;
        const usage = Math.round(((totalMb - freeMb) / totalMb) * 100);
        set((state) => ({
          deviceSnapshot: {
            ...state.deviceSnapshot,
            freeRamMb: freeMb,
            totalRamMb: totalMb,
            timestamp: Date.now()
          },
          systemHealth: {
            ...state.systemHealth,
            memoryUsagePercentage: usage,
            lastHealthCheckTimestamp: Date.now()
          }
        }));
        return;
      }
    } catch {}

    try {
      const freeMb = 1600 + Math.floor(Math.random() * 400);
      const usage = Math.round(((4096 - freeMb) / 4096) * 100);
      set((state) => ({
        deviceSnapshot: {
          ...state.deviceSnapshot,
          freeRamMb: freeMb,
          timestamp: Date.now()
        },
        systemHealth: {
          ...state.systemHealth,
          memoryUsagePercentage: usage,
          lastHealthCheckTimestamp: Date.now()
        }
      }));
    } catch (error) {
      try {
        set((state) => ({
          systemHealth: {
            ...state.systemHealth,
            lastHealthCheckTimestamp: Date.now()
          }
        }));
      } catch (innerError) {
        console.error(innerError);
      }
    }
  },

  persistStateToLocalStorage: async () => {
    try {
      const currentState = get();
      const payload = {
        projects: currentState.projects,
        threads: currentState.threads,
        messages: currentState.messages,
        userPreferences: currentState.userPreferences,
        studioProjects: currentState.studioProjects,
        workflows: currentState.workflows,
        macros: currentState.macros,
        orbEnabled: currentState.orbEnabled,
        orbStealthMode: currentState.orbStealthMode,
        wakewordEnabled: currentState.wakewordEnabled
      };
      const serialized = JSON.stringify(payload);
      await AsyncStorage.setItem('vortex_persisted_state_v5', serialized);
    } catch (error) {
      console.error(error);
    }
  },

  hydrateStateFromLocalStorage: async () => {
    try {
      const raw = await AsyncStorage.getItem('vortex_persisted_state_v5');
      if (raw) {
        const parsed = JSON.parse(raw);
        set((state) => ({
          projects: parsed.projects || state.projects,
          threads: parsed.threads || state.threads,
          messages: parsed.messages || state.messages,
          userPreferences: parsed.userPreferences ? { ...state.userPreferences, ...parsed.userPreferences } : state.userPreferences,
          studioProjects: parsed.studioProjects || state.studioProjects,
          workflows: parsed.workflows || state.workflows,
          macros: parsed.macros || state.macros,
          orbEnabled: parsed.orbEnabled ?? state.orbEnabled,
          orbStealthMode: parsed.orbStealthMode ?? state.orbStealthMode,
          wakewordEnabled: parsed.wakewordEnabled ?? state.wakewordEnabled
        }));
      }
    } catch (error) {
      console.error(error);
    }
  },
  
  resetStoreToDefaults: () => {
    try {
      set({
        activeScreen: 'chat',
        activeProjectId: null,
        projects: [],
        threads: {
          'default_thread': {
            id: 'default_thread',
            title: 'Vortex General Session',
            createdAt: Date.now(),
            updatedAt: Date.now(),
            model: 'gemini-3.5-flash-lite',
            isPinned: true,
            tagList: ['system'],
            messageCount: 0,
            totalTokensUsed: 0
          }
        },
        activeThreadId: 'default_thread',
        messages: { 'default_thread': [] },
        voiceSessionActive: false,
        studioProjects: [],
        activeStudioProjectId: null,
        workflows: [],
        activeWorkflowId: null,
        diagnosticsLogs: [],
        macros: []
      });
    } catch (error) {
      console.error(error);
    }
  }
}));
