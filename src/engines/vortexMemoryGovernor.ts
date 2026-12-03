import { NativeModules, DeviceEventEmitter, NativeEventEmitter, Platform } from 'react-native';

const { VortexBridgeModule } = NativeModules;
const vortexEmitter = VortexBridgeModule ? new NativeEventEmitter(VortexBridgeModule) : null;

export interface MemoryPressureStatus {
  freeMemoryMB: number;
  totalMemoryMB: number;
  lowMemory: boolean;
  thermalStatus: number;
  jsHeapUsedMB?: number;
  jsHeapTotalMB?: number;
}

export type HeavyEngineType = 'llama_gguf' | 'onnx_runtime' | 'whisper_stt' | 'skia_render' | 'qwen_local_1.5b' | 'all_minilm_embeddings';

export interface ModelUnloadListener {
  (engine: HeavyEngineType, reason: string): void;
}

class VortexMemoryGovernor {
  private listener: any = null;
  private bridgeListener: any = null;
  private subscribers: ((status: MemoryPressureStatus) => void)[] = [];
  private unloadListeners: ModelUnloadListener[] = [];
  private activeHeavyEngine: HeavyEngineType | null = null;
  private registeredModels: Map<HeavyEngineType, () => Promise<void>> = new Map();
  private currentStatus: MemoryPressureStatus = {
    freeMemoryMB: 1024,
    totalMemoryMB: 4096,
    lowMemory: false,
    thermalStatus: 0,
    jsHeapUsedMB: 128,
    jsHeapTotalMB: 512,
  };
  private pollInterval: any = null;
  private isPurging: boolean = false;
  private lastAutoUnloadTimestamp: number = 0;
  private autoUnloadCooldownMs: number = 10000;

  constructor() {
    this.initListener();
    this.startPolling();
  }

  private initListener() {
    try {
      if (!this.listener) {
        this.listener = DeviceEventEmitter.addListener('onMemoryPressure', (data: MemoryPressureStatus) => {
          this.handleNewStatus(data);
        });
      }
      if (vortexEmitter && !this.bridgeListener) {
        this.bridgeListener = vortexEmitter.addListener('onMemoryPressure', (data: MemoryPressureStatus) => {
          this.handleNewStatus(data);
        });
      }
    } catch (err) {}
  }

  private handleNewStatus(data: MemoryPressureStatus) {
    try {
      const merged: MemoryPressureStatus = {
        freeMemoryMB: typeof data.freeMemoryMB === 'number' ? data.freeMemoryMB : this.currentStatus.freeMemoryMB,
        totalMemoryMB: typeof data.totalMemoryMB === 'number' ? data.totalMemoryMB : 4096,
        lowMemory: !!data.lowMemory,
        thermalStatus: typeof data.thermalStatus === 'number' ? data.thermalStatus : 0,
        jsHeapUsedMB: global.performance && (global.performance as any).memory ? Math.round((global.performance as any).memory.usedJSHeapSize / (1024 * 1024)) : 150,
        jsHeapTotalMB: global.performance && (global.performance as any).memory ? Math.round((global.performance as any).memory.totalJSHeapSize / (1024 * 1024)) : 512,
      };
      this.currentStatus = merged;
      for (const sub of this.subscribers) {
        try {
          sub(merged);
        } catch (err) {}
      }
      if (merged.freeMemoryMB < 700 || merged.lowMemory || merged.thermalStatus >= 2) {
        this.checkAndAutoUnloadHeavyModels(merged.freeMemoryMB);
        this.triggerEmergencyPurge();
      }
    } catch (err) {}
  }

  private startPolling() {
    if (this.pollInterval) {
      clearInterval(this.pollInterval);
    }
    this.pollInterval = setInterval(async () => {
      try {
        const stat = await this.getMemoryStatus();
        this.handleNewStatus(stat);
      } catch (err) {}
    }, 5000);
  }

  public subscribe(callback: (status: MemoryPressureStatus) => void): () => void {
    try {
      this.subscribers.push(callback);
      callback(this.currentStatus);
    } catch (err) {}
    return () => {
      try {
        this.subscribers = this.subscribers.filter((s) => s !== callback);
      } catch (err) {}
    };
  }

  public registerModelUnloader(engine: HeavyEngineType, unloaderFn: () => Promise<void>): () => void {
    try {
      this.registeredModels.set(engine, unloaderFn);
    } catch (err) {}
    return () => {
      try {
        this.registeredModels.delete(engine);
      } catch (err) {}
    };
  }

  public onModelUnload(listener: ModelUnloadListener): () => void {
    try {
      this.unloadListeners.push(listener);
    } catch (err) {}
    return () => {
      try {
        this.unloadListeners = this.unloadListeners.filter((l) => l !== listener);
      } catch (err) {}
    };
  }

  private async checkAndAutoUnloadHeavyModels(freeRam: number): Promise<void> {
    try {
      if (freeRam >= 700) {
        return;
      }
      const now = Date.now();
      if (now - this.lastAutoUnloadTimestamp < this.autoUnloadCooldownMs) {
        return;
      }
      this.lastAutoUnloadTimestamp = now;

      if (this.activeHeavyEngine) {
        const targetEngine = this.activeHeavyEngine;
        await this.releaseHeavyEngineLock(targetEngine);
        for (const listener of this.unloadListeners) {
          try {
            listener(targetEngine, `Free RAM dropped to ${freeRam}MB (< 700MB threshold)`);
          } catch (e) {}
        }
      }

      for (const [engine, unloader] of this.registeredModels.entries()) {
        try {
          await unloader();
          for (const listener of this.unloadListeners) {
            try {
              listener(engine, `Emergency auto-unload due to low RAM: ${freeRam}MB`);
            } catch (e) {}
          }
        } catch (e) {}
      }
    } catch (err) {}
  }

  public async acquireHeavyEngineLock(engine: HeavyEngineType): Promise<boolean> {
    try {
      const status = await this.getMemoryStatus();
      if (status.freeMemoryMB < 700 && this.activeHeavyEngine !== engine) {
        await this.checkAndAutoUnloadHeavyModels(status.freeMemoryMB);
        await this.triggerEmergencyPurge();
        const recheck = await this.getMemoryStatus();
        if (recheck.freeMemoryMB < 600) {
          return false;
        }
      }
      if (this.activeHeavyEngine && this.activeHeavyEngine !== engine) {
        await this.releaseHeavyEngineLock(this.activeHeavyEngine);
      }
      this.activeHeavyEngine = engine;
      return true;
    } catch (err) {
      return false;
    }
  }

  public async releaseHeavyEngineLock(engine: HeavyEngineType): Promise<void> {
    try {
      const unloader = this.registeredModels.get(engine);
      if (unloader) {
        try {
          await unloader();
        } catch (e) {}
      }
      if (this.activeHeavyEngine === engine) {
        this.activeHeavyEngine = null;
        if (VortexBridgeModule && typeof VortexBridgeModule.unloadModels === 'function') {
          await VortexBridgeModule.unloadModels();
        }
        if (global.gc && typeof global.gc === 'function') {
          global.gc();
        }
      }
      for (const listener of this.unloadListeners) {
        try {
          listener(engine, 'Manual release heavy engine lock');
        } catch (e) {}
      }
    } catch (err) {}
  }

  public async getMemoryStatus(): Promise<MemoryPressureStatus> {
    let nativeStat: Partial<MemoryPressureStatus> = {};
    try {
      if (VortexBridgeModule && typeof VortexBridgeModule.getMemoryStatus === 'function') {
        nativeStat = await VortexBridgeModule.getMemoryStatus();
      } else {
        nativeStat = { freeMemoryMB: 850, totalMemoryMB: 4096, lowMemory: false, thermalStatus: 0 };
      }
    } catch (e) {
      nativeStat = { freeMemoryMB: 800, totalMemoryMB: 4096, lowMemory: false, thermalStatus: 0 };
    }

    const jsUsed = global.performance && (global.performance as any).memory ? Math.round((global.performance as any).memory.usedJSHeapSize / (1024 * 1024)) : 180;
    const jsTotal = global.performance && (global.performance as any).memory ? Math.round((global.performance as any).memory.totalJSHeapSize / (1024 * 1024)) : 512;

    const resolved: MemoryPressureStatus = {
      freeMemoryMB: nativeStat.freeMemoryMB !== undefined ? nativeStat.freeMemoryMB : 800,
      totalMemoryMB: nativeStat.totalMemoryMB !== undefined ? nativeStat.totalMemoryMB : 4096,
      lowMemory: nativeStat.lowMemory !== undefined ? nativeStat.lowMemory : false,
      thermalStatus: nativeStat.thermalStatus !== undefined ? nativeStat.thermalStatus : 0,
      jsHeapUsedMB: jsUsed,
      jsHeapTotalMB: jsTotal,
    };
    this.currentStatus = resolved;
    if (resolved.freeMemoryMB < 700) {
      this.checkAndAutoUnloadHeavyModels(resolved.freeMemoryMB);
    }
    return resolved;
  }

  public async triggerEmergencyPurge(): Promise<void> {
    if (this.isPurging) return;
    this.isPurging = true;
    try {
      this.activeHeavyEngine = null;
      if (global.gc && typeof global.gc === 'function') {
        global.gc();
      }
      for (const [engine, unloader] of this.registeredModels.entries()) {
        try {
          await unloader();
        } catch (e) {}
      }
      if (VortexBridgeModule && typeof VortexBridgeModule.unloadModels === 'function') {
        await VortexBridgeModule.unloadModels();
      }
      if (VortexBridgeModule && typeof VortexBridgeModule.triggerEmergencyPurge === 'function') {
        await VortexBridgeModule.triggerEmergencyPurge();
      }
    } catch (e) {
    } finally {
      setTimeout(() => {
        this.isPurging = false;
      }, 4000);
    }
  }

  public destroy() {
    try {
      if (this.pollInterval) {
        clearInterval(this.pollInterval);
        this.pollInterval = null;
      }
      if (this.listener && typeof this.listener.remove === 'function') {
        this.listener.remove();
      }
      if (this.bridgeListener && typeof this.bridgeListener.remove === 'function') {
        this.bridgeListener.remove();
      }
      this.subscribers = [];
      this.unloadListeners = [];
      this.registeredModels.clear();
      this.activeHeavyEngine = null;
    } catch (err) {}
  }
}

export const memoryGovernor = new VortexMemoryGovernor();
