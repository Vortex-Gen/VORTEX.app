import { NativeModules, DeviceEventEmitter } from 'react-native';

const { VortexMemoryArbiter } = NativeModules;

export interface SystemMemoryInfo {
  availMemMb: number;
  totalMemMb: number;
  lowMemory: boolean;
  thermalStatus: number;
}

export async function getSystemMemoryStatus(): Promise<SystemMemoryInfo> {
  try {
    if (VortexMemoryArbiter && VortexMemoryArbiter.getSystemMemoryInfo) {
      return await VortexMemoryArbiter.getSystemMemoryInfo();
    }
  } catch (e) {
  }
  return { availMemMb: 2048, totalMemMb: 4096, lowMemory: false, thermalStatus: 0 };
}

export class VortexMemoryGovernor {
  private static activeHeavyModel: string | null = null;

  public static async requestModelLock(modelName: string): Promise<boolean> {
    const mem = await getSystemMemoryStatus();
    if (mem.availMemMb < 700) {
      return false;
    }
    VortexMemoryGovernor.activeHeavyModel = modelName;
    return true;
  }

  public static releaseModelLock(modelName: string): void {
    if (VortexMemoryGovernor.activeHeavyModel === modelName) {
      VortexMemoryGovernor.activeHeavyModel = null;
    }
  }
}
