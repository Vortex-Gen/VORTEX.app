import { Platform } from 'react-native';

export interface PcSyncConfig {
  host: string;
  port: number;
  encryptionKey: string;
}

export interface SyncDeltaPayload {
  table: string;
  action: 'INSERT' | 'UPDATE' | 'DELETE';
  recordId: string;
  data: Record<string, any>;
  timestamp: number;
}

export interface PairHandshakeResponse {
  success: boolean;
  deviceId: string;
  serverVersion: string;
  token: string;
}

export type VortexContextProfile = 'gaming' | 'study' | 'ultra_light_4gb';

export interface ProfileConfiguration {
  profileId: VortexContextProfile;
  maxCpuThreads: number;
  gpuAccelerationEnabled: boolean;
  modelContextSize: number;
  batchSize: number;
  syncIntervalMs: number;
  maxQueueSize: number;
  aggressiveGcEnabled: boolean;
  networkTimeoutMs: number;
}

class VortexPcSyncEngine {
  private config: PcSyncConfig = {
    host: 'vortex.local',
    port: 8080,
    encryptionKey: 'vortex_default_secret',
  };

  private isConnected = false;
  private offlineQueue: SyncDeltaPayload[] = [];
  private syncTimer: any = null;
  private authToken: string | null = null;
  private maxQueueSize = 500;
  private activeProfile: VortexContextProfile = 'ultra_light_4gb';
  private profileConfig: ProfileConfiguration;

  constructor() {
    this.profileConfig = this.resolveProfileConfiguration(this.activeProfile);
    this.applyProfileLimits();
    this.startBackgroundSyncLoop();
  }

  public configure(config: Partial<PcSyncConfig>): void {
    try {
      this.config = { ...this.config, ...config };
    } catch (err) {
    }
  }

  public setContextProfile(profile: VortexContextProfile): void {
    try {
      this.activeProfile = profile;
      this.profileConfig = this.resolveProfileConfiguration(profile);
      this.applyProfileLimits();
    } catch (err) {
    }
  }

  public getContextProfile(): VortexContextProfile {
    try {
      return this.activeProfile;
    } catch (err) {
      return 'ultra_light_4gb';
    }
  }

  public getProfileConfiguration(): ProfileConfiguration {
    try {
      return { ...this.profileConfig };
    } catch (err) {
      return this.resolveProfileConfiguration('ultra_light_4gb');
    }
  }

  private resolveProfileConfiguration(profile: VortexContextProfile): ProfileConfiguration {
    switch (profile) {
      case 'gaming':
        return {
          profileId: 'gaming',
          maxCpuThreads: 4,
          gpuAccelerationEnabled: true,
          modelContextSize: 1024,
          batchSize: 128,
          syncIntervalMs: 30000,
          maxQueueSize: 200,
          aggressiveGcEnabled: true,
          networkTimeoutMs: 3000,
        };
      case 'study':
        return {
          profileId: 'study',
          maxCpuThreads: 6,
          gpuAccelerationEnabled: false,
          modelContextSize: 2048,
          batchSize: 256,
          syncIntervalMs: 15000,
          maxQueueSize: 600,
          aggressiveGcEnabled: false,
          networkTimeoutMs: 6000,
        };
      case 'ultra_light_4gb':
      default:
        return {
          profileId: 'ultra_light_4gb',
          maxCpuThreads: 2,
          gpuAccelerationEnabled: false,
          modelContextSize: 512,
          batchSize: 64,
          syncIntervalMs: 45000,
          maxQueueSize: 100,
          aggressiveGcEnabled: true,
          networkTimeoutMs: 2000,
        };
    }
  }

  private applyProfileLimits(): void {
    try {
      this.maxQueueSize = this.profileConfig.maxQueueSize;
      if (this.offlineQueue.length > this.maxQueueSize) {
        this.offlineQueue = this.offlineQueue.slice(this.offlineQueue.length - this.maxQueueSize);
      }
      this.startBackgroundSyncLoop();
    } catch (err) {
    }
  }

  public async probeConnection(): Promise<boolean> {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.profileConfig.networkTimeoutMs);

      const response = await fetch(`http://${this.config.host}:${this.config.port}/ping`, {
        method: 'GET',
        headers: {
          'X-Vortex-Key': this.config.encryptionKey,
          'X-Vortex-Profile': this.activeProfile,
        },
        signal: controller.signal,
      });

      clearTimeout(timeoutId);
      this.isConnected = response.ok;
      return this.isConnected;
    } catch (err) {
      this.isConnected = false;
      return false;
    }
  }

  public async pairWithPc(pin: string): Promise<PairHandshakeResponse> {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.profileConfig.networkTimeoutMs * 2);

      const response = await fetch(`http://${this.config.host}:${this.config.port}/pair`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Vortex-Key': this.config.encryptionKey,
          'X-Vortex-Profile': this.activeProfile,
        },
        body: JSON.stringify({ pin, clientType: 'react_native', os: Platform.OS, profile: this.activeProfile }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error('Pairing handshake failed');
      }

      const json = await response.json() as PairHandshakeResponse;
      if (json.success && json.token) {
        this.authToken = json.token;
      }
      return json;
    } catch (err) {
      return {
        success: false,
        deviceId: '',
        serverVersion: '0.0.0',
        token: '',
      };
    }
  }

  public async syncDelta(payload: SyncDeltaPayload): Promise<boolean> {
    try {
      const connected = await this.probeConnection();
      if (!connected) {
        this.enqueuePayload(payload);
        return false;
      }

      const encryptedPayload = await this.encryptPayload(payload);
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.profileConfig.networkTimeoutMs + 2000);

      const response = await fetch(`http://${this.config.host}:${this.config.port}/sync`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Vortex-Key': this.config.encryptionKey,
          'X-Vortex-Profile': this.activeProfile,
          ...(this.authToken ? { 'Authorization': `Bearer ${this.authToken}` } : {}),
        },
        body: JSON.stringify({ encryptedData: encryptedPayload, profile: this.activeProfile }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        this.enqueuePayload(payload);
        return false;
      }

      await this.flushQueue();
      return true;
    } catch (err) {
      this.enqueuePayload(payload);
      return false;
    }
  }

  public getQueueLength(): number {
    try {
      return this.offlineQueue.length;
    } catch (err) {
      return 0;
    }
  }

  public getSyncStatus(): boolean {
    return this.isConnected;
  }

  private enqueuePayload(payload: SyncDeltaPayload): void {
    try {
      if (this.offlineQueue.length >= this.maxQueueSize) {
        this.offlineQueue.shift();
      }
      this.offlineQueue.push(payload);
    } catch (err) {
    }
  }

  private async encryptPayload(payload: SyncDeltaPayload): Promise<string> {
    try {
      const rawString = JSON.stringify(payload);
      let cipherText = '';
      const key = this.config.encryptionKey;
      for (let i = 0; i < rawString.length; i++) {
        const charCode = rawString.charCodeAt(i);
        const keyChar = key.charCodeAt(i % key.length);
        cipherText += String.fromCharCode(charCode ^ keyChar);
      }
      return btoa(cipherText);
    } catch (err) {
      return '';
    }
  }

  private async flushQueue(): Promise<void> {
    try {
      if (this.offlineQueue.length === 0 || !this.isConnected) return;

      const batchSizeLimit = this.profileConfig.batchSize > 50 ? 50 : this.profileConfig.batchSize;
      const batch = [...this.offlineQueue.slice(0, batchSizeLimit)];
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.profileConfig.networkTimeoutMs * 3);

      const response = await fetch(`http://${this.config.host}:${this.config.port}/sync/batch`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Vortex-Key': this.config.encryptionKey,
          'X-Vortex-Profile': this.activeProfile,
          ...(this.authToken ? { 'Authorization': `Bearer ${this.authToken}` } : {}),
        },
        body: JSON.stringify({ batch, profile: this.activeProfile }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (response.ok) {
        this.offlineQueue = this.offlineQueue.slice(batch.length);
      }
    } catch (err) {
    }
  }

  private startBackgroundSyncLoop(): void {
    try {
      if (this.syncTimer) {
        clearInterval(this.syncTimer);
      }
      this.syncTimer = setInterval(async () => {
        try {
          const alive = await this.probeConnection();
          if (alive && this.offlineQueue.length > 0) {
            await this.flushQueue();
          }
        } catch (err) {
        }
      }, this.profileConfig.syncIntervalMs);
    } catch (err) {
    }
  }

  public dispose(): void {
    try {
      if (this.syncTimer) {
        clearInterval(this.syncTimer);
        this.syncTimer = null;
      }
      this.isConnected = false;
      this.offlineQueue = [];
    } catch (err) {
    }
  }
}

export const vortexPcSync = new VortexPcSyncEngine();
