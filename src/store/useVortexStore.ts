import { create } from 'zustand';

export type VortexWorkspace = 'chat' | 'ai_studio' | 'learning' | 'dev_studio' | 'settings';

interface VortexState {
  currentScreen: VortexWorkspace;
  setScreen: (screen: VortexWorkspace) => void;
  apiKey: string;
  setApiKey: (key: string) => void;
}

export const useVortexStore = create<VortexState>((set) => ({
  currentScreen: 'chat',
  setScreen: (currentScreen) => set({ currentScreen }),
  apiKey: '',
  setApiKey: (apiKey) => set({ apiKey })
}));
