import { DeviceEventEmitter, NativeModules } from 'react-native';

export type HeavySlotOwner = 'NONE' | 'LLM_GGUF' | 'ONNX_EMBEDDINGS' | 'ONNX_MODNET';

type ReleaserFn = () => Promise<void>;

class VortexMemoryGovernor {
  private activeSlot: HeavySlotOwner = 'NONE';
  private releasers: Partial<Record<HeavySlotOwner, ReleaserFn>> = {};
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private initialized = false;

  public init(): void {
    if (this.initialized) return;
    this.initialized = true;
    DeviceEventEmitter.addListener('onMemoryPressure', async () => {
      await this.releaseAllHeavyModels();
    });
  }

  public registerReleaser(owner: Exclude<HeavySlotOwner, 'NONE'>, fn: ReleaserFn): void {
    this.releasers[owner] = fn;
  }

  public async acquireSlot(owner: Exclude<HeavySlotOwner, 'NONE'>): Promise<boolean> {
    this.init();
    this.clearIdleTimer();

    if (this.activeSlot !== 'NONE' && this.activeSlot !== owner) {
      const prev = this.activeSlot;
      const releaser = this.releasers[prev];
      if (releaser) {
        await releaser().catch(() => {});
      }
      this.activeSlot = 'NONE';
    }

    try {
      const stats = await NativeModules.VortexBridge?.getSystemTelemetry?.();
      const minRequiredMb = owner === 'LLM_GGUF' ? 1050 : 680;
      if (stats && typeof stats.availMemMb === 'number' && stats.availMemMb < minRequiredMb) {
        await this.releaseAllHeavyModels();
        return false;
      }
    } catch {}

    this.activeSlot = owner;
    this.armIdleTimer(owner);
    return true;
  }

  public touchSlot(owner: Exclude<HeavySlotOwner, 'NONE'>): void {
    if (this.activeSlot === owner) {
      this.armIdleTimer(owner);
    }
  }

  public async releaseSlot(owner: Exclude<HeavySlotOwner, 'NONE'>): Promise<void> {
    if (this.activeSlot === owner) {
      this.clearIdleTimer();
      const releaser = this.releasers[owner];
      if (releaser) {
        await releaser().catch(() => {});
      }
      this.activeSlot = 'NONE';
    }
  }

  public async releaseAllHeavyModels(): Promise<void> {
    this.clearIdleTimer();
    const owners: Array<Exclude<HeavySlotOwner, 'NONE'>> = ['LLM_GGUF', 'ONNX_EMBEDDINGS', 'ONNX_MODNET'];
    for (const o of owners) {
      const fn = this.releasers[o];
      if (fn) {
        await fn().catch(() => {});
      }
    }
    this.activeSlot = 'NONE';
  }

  private armIdleTimer(owner: Exclude<HeavySlotOwner, 'NONE'>): void {
    this.clearIdleTimer();
    this.idleTimer = setTimeout(() => {
      this.releaseSlot(owner).catch(() => {});
    }, 90000);
  }

  private clearIdleTimer(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }
}

export const memoryGovernor = new VortexMemoryGovernor();
