import { NativeModules, Platform } from 'react-native';

export interface WatcherConfig {
  clipboardRadarEnabled: boolean;
  webWatcherEnabled: boolean;
  notificationListenerEnabled: boolean;
  batteryGuardEnabled: boolean;
  ramGuardEnabled: boolean;
  macroSchedulerEnabled: boolean;
  shizukuBridgeEnabled: boolean;
  shizukuAutoGrant: boolean;
}

export interface MacroTriggerEvent {
  id: string;
  name: string;
  triggerTime: number;
  actionPayload: string;
}

export interface NotificationPayload {
  packageName: string;
  title: string;
  text: string;
  timestamp: number;
}

export interface ShizukuShellResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
}

class VortexAutomationWatchersEngine {
  private config: WatcherConfig = {
    clipboardRadarEnabled: true,
    webWatcherEnabled: true,
    notificationListenerEnabled: true,
    batteryGuardEnabled: true,
    ramGuardEnabled: true,
    macroSchedulerEnabled: true,
    shizukuBridgeEnabled: true,
    shizukuAutoGrant: false,
  };

  private intervalId: any = null;
  private backgroundServiceRegistered: boolean = false;
  private activeMacros: MacroTriggerEvent[] = [];
  private lastBatteryCheck: number = 100;
  private lastRamCheck: number = 0;
  private watcherErrorsLogged: string[] = [];
  private activeNotifications: NotificationPayload[] = [];
  private eventListeners: Array<(event: any) => void> = [];
  private lastClipboardHash: string = '';
  private lastWebStateHash: string = '';
  private shizukuSessionActive: boolean = false;
  private shizukuPermissionChecked: boolean = false;
  private shizukuVersionCode: number = -1;

  constructor() {
    this.initializeNativeHooks();
    this.verifyShizukuPrivilegeBridge();
  }

  private initializeNativeHooks(): void {
    if (Platform.OS === 'android') {
      try {
        if (NativeModules.VortexAutomationModule) {
          NativeModules.VortexAutomationModule.initializeEngine?.();
        }
      } catch (err) {
        this.logError('Failed to initialize native automation hooks');
      }
    }
  }

  public async verifyShizukuPrivilegeBridge(): Promise<boolean> {
    if (Platform.OS !== 'android') return false;
    try {
      if (!NativeModules.VortexShizukuModule) {
        this.shizukuSessionActive = false;
        return false;
      }
      const isAlive = await Promise.race([
        NativeModules.VortexShizukuModule.pingShizukuServer(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('SHIZUKU_PING_TIMEOUT')), 2000))
      ]) as boolean;

      if (!isAlive) {
        this.shizukuSessionActive = false;
        return false;
      }

      const hasPermission = await Promise.race([
        NativeModules.VortexShizukuModule.hasShizukuPermission(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('SHIZUKU_PERM_TIMEOUT')), 2000))
      ]) as boolean;

      this.shizukuPermissionChecked = true;
      if (hasPermission) {
        const vCode = await NativeModules.VortexShizukuModule.getShizukuVersionCode();
        this.shizukuVersionCode = typeof vCode === 'number' ? vCode : 0;
        this.shizukuSessionActive = true;
        this.emitEvent('SHIZUKU_BRIDGE_CONNECTED', { versionCode: this.shizukuVersionCode });
        return true;
      } else {
        this.shizukuSessionActive = false;
        if (this.config.shizukuAutoGrant) {
          await this.requestShizukuPermission();
        }
        return false;
      }
    } catch (err) {
      this.shizukuSessionActive = false;
      this.logError('Failed to verify Shizuku privilege bridge');
      return false;
    }
  }

  public async requestShizukuPermission(): Promise<void> {
    if (Platform.OS !== 'android' || !NativeModules.VortexShizukuModule) return;
    try {
      await NativeModules.VortexShizukuModule.requestShizukuPermission();
    } catch (err) {
      this.logError('Failed to request Shizuku binder permission');
    }
  }

  public async executeShizukuCommand(shellCommand: string, timeoutMs: number = 5000): Promise<ShizukuShellResult> {
    const startTime = Date.now();
    if (!this.shizukuSessionActive) {
      const active = await this.verifyShizukuPrivilegeBridge();
      if (!active) {
        return {
          exitCode: -999,
          stdout: '',
          stderr: 'SHIZUKU_NOT_ACTIVE_OR_UNAUTHORIZED',
          durationMs: Date.now() - startTime
        };
      }
    }

    try {
      if (Platform.OS === 'android' && NativeModules.VortexShizukuModule) {
        const result = await Promise.race([
          NativeModules.VortexShizukuModule.executeShellCommand(shellCommand),
          new Promise((_, reject) => setTimeout(() => reject(new Error('SHIZUKU_CMD_TIMEOUT')), timeoutMs))
        ]) as { exitCode: number; stdout: string; stderr: string };

        return {
          exitCode: result.exitCode,
          stdout: result.stdout || '',
          stderr: result.stderr || '',
          durationMs: Date.now() - startTime
        };
      }
    } catch (err: any) {
      this.logError(`Shizuku shell command execution failed: ${err?.message || 'UNKNOWN'}`);
      return {
        exitCode: -1,
        stdout: '',
        stderr: err?.message || 'SHIZUKU_EXECUTION_EXCEPTION',
        durationMs: Date.now() - startTime
      };
    }

    return {
      exitCode: -1,
      stdout: '',
      stderr: 'PLATFORM_NOT_SUPPORTED',
      durationMs: Date.now() - startTime
    };
  }

  public registerEventListener(callback: (event: any) => void): () => void {
    this.eventListeners.push(callback);
    return () => {
      this.eventListeners = this.eventListeners.filter((cb) => cb !== callback);
    };
  }

  private emitEvent(eventType: string, payload: any): void {
    for (const listener of this.eventListeners) {
      try {
        listener({ type: eventType, payload, timestamp: Date.now() });
      } catch (err) {
        console.warn('Listener invocation error:', err);
      }
    }
  }

  public startWatchers(onClipboardErrorDetected: (errorText: string) => void): void {
    if (this.intervalId) return;

    this.backgroundServiceRegistered = true;
    this.intervalId = setInterval(async () => {
      try {
        await this.runClipboardRadarCycle(onClipboardErrorDetected);
      } catch (err) {
        this.logError('Clipboard radar cycle critical failure');
      }

      try {
        await this.runWebWatcherCycle();
      } catch (err) {
        this.logError('Web watcher cycle critical failure');
      }

      try {
        await this.runNotificationMonitorCycle();
      } catch (err) {
        this.logError('Notification monitor cycle critical failure');
      }

      try {
        await this.runSystemGuardsCycle();
      } catch (err) {
        this.logError('System guards cycle critical failure');
      }

      try {
        await this.runMacroSchedulerCycle();
      } catch (err) {
        this.logError('Macro scheduler cycle critical failure');
      }

      try {
        if (this.config.shizukuBridgeEnabled && !this.shizukuSessionActive) {
          await this.verifyShizukuPrivilegeBridge();
        }
      } catch (err) {
        this.logError('Shizuku background watchdog heartbeat failed');
      }
    }, 4000);
  }

  private async runClipboardRadarCycle(onClipboardErrorDetected: (errorText: string) => void): Promise<void> {
    if (!this.config.clipboardRadarEnabled) return;
    
    let clipText = '';
    try {
      if (Platform.OS === 'android' && NativeModules.VortexClipboardModule) {
        clipText = await Promise.race([
          NativeModules.VortexClipboardModule.getClipboardText(),
          new Promise((_, reject) => setTimeout(() => reject(new Error('CLIPBOARD_TIMEOUT')), 1500))
        ]) as string;
      }
    } catch (err) {
      this.logError('Clipboard radar native fetch failed or timed out');
      return;
    }

    if (!clipText || clipText === this.lastClipboardHash) return;
    this.lastClipboardHash = clipText;

    const errorPatterns = [
      'TypeError',
      'Exception',
      'Error:',
      'ReferenceError',
      'SyntaxError',
      'NullPointerException',
      'OutOfMemoryError',
      'SEGFAULT'
    ];

    const hasError = errorPatterns.some(pattern => clipText.includes(pattern));
    if (hasError) {
      try {
        onClipboardErrorDetected(clipText);
        this.emitEvent('CLIPBOARD_ERROR_RADAR_TRIGGERED', { text: clipText });
      } catch (err) {
        this.logError('Failed to dispatch clipboard error radar event');
      }
    }
  }

  private async runWebWatcherCycle(): Promise<void> {
    if (!this.config.webWatcherEnabled) return;

    let webActivity: any = null;
    try {
      if (Platform.OS === 'android' && NativeModules.VortexWebModule) {
        webActivity = await Promise.race([
          NativeModules.VortexWebModule.getActiveUrl?.(),
          new Promise((_, reject) => setTimeout(() => reject(new Error('WEB_WATCHER_TIMEOUT')), 2000))
        ]);
      }
    } catch (err) {
      this.logError('Web watcher module execution failure');
      return;
    }

    if (!webActivity) return;

    const currentStateHash = JSON.stringify(webActivity);
    if (currentStateHash === this.lastWebStateHash) return;
    this.lastWebStateHash = currentStateHash;

    try {
      this.emitEvent('WEB_PAGE_CHANGED', { activity: webActivity });
      if (Platform.OS === 'android' && NativeModules.VortexAccessibilityService) {
        NativeModules.VortexAccessibilityService.analyzeCurrentPageContent?.();
      }
    } catch (err) {
      this.logError('Failed to process background web page change');
    }
  }

  private async runNotificationMonitorCycle(): Promise<void> {
    if (!this.config.notificationListenerEnabled) return;
    try {
      if (Platform.OS === 'android' && NativeModules.VortexNotificationModule) {
        const incomingNotifs = await Promise.race([
          NativeModules.VortexNotificationModule.getUnreadNotifications?.(),
          new Promise((_, reject) => setTimeout(() => reject(new Error('NOTIF_TIMEOUT')), 1500))
        ]) as NotificationPayload[];

        if (Array.isArray(incomingNotifs) && incomingNotifs.length > 0) {
          for (const notif of incomingNotifs) {
            this.activeNotifications.push(notif);
            if (this.activeNotifications.length > 100) {
              this.activeNotifications.shift();
            }
            this.emitEvent('NOTIFICATION_RECEIVED', notif);
          }
        }
      }
    } catch (err) {
      this.logError('Notification monitor cycle error');
    }
  }

  private async runSystemGuardsCycle(): Promise<void> {
    if (this.config.batteryGuardEnabled) {
      try {
        if (Platform.OS === 'android' && NativeModules.VortexBatteryModule) {
          const batteryLevel = await Promise.race([
            NativeModules.VortexBatteryModule.getBatteryLevel?.(),
            new Promise((_, reject) => setTimeout(() => reject(new Error('BATTERY_TIMEOUT')), 1000))
          ]) as number;

          if (typeof batteryLevel === 'number') {
            this.lastBatteryCheck = batteryLevel;
            if (batteryLevel <= 15) {
              this.emitEvent('BATTERY_CRITICAL', { level: batteryLevel });
            }
          }
        }
      } catch (err) {
        this.logError('Battery guard check failed');
      }
    }

    if (this.config.ramGuardEnabled) {
      try {
        if (Platform.OS === 'android' && NativeModules.VortexMemoryModule) {
          const availableRam = await Promise.race([
            NativeModules.VortexMemoryModule.getAvailableRamMb?.(),
            new Promise((_, reject) => setTimeout(() => reject(new Error('RAM_TIMEOUT')), 1000))
          ]) as number;

          if (typeof availableRam === 'number') {
            this.lastRamCheck = availableRam;
            if (availableRam <= 400) {
              this.emitEvent('RAM_WARNING', { availableRam });
            }
          }
        }
      } catch (err) {
        this.logError('RAM guard check failed');
      }
    }
  }

  private async runMacroSchedulerCycle(): Promise<void> {
    if (!this.config.macroSchedulerEnabled) return;
    const now = Date.now();
    const triggered: MacroTriggerEvent[] = [];
    const remaining: MacroTriggerEvent[] = [];

    for (const macro of this.activeMacros) {
      if (macro.triggerTime <= now) {
        triggered.push(macro);
      } else {
        remaining.push(macro);
      }
    }

    this.activeMacros = remaining;

    for (const macro of triggered) {
      try {
        this.emitEvent('MACRO_TRIGGERED', macro);
        if (this.shizukuSessionActive) {
          const shizukuResult = await this.executeShizukuCommand(macro.actionPayload, 10000);
          this.emitEvent('MACRO_SHIZUKU_EXECUTED', { macroId: macro.id, result: shizukuResult });
        } else if (Platform.OS === 'android' && NativeModules.VortexAutomationModule) {
          NativeModules.VortexAutomationModule.executeMacro?.(macro.id, macro.actionPayload);
        }
      } catch (err) {
        this.logError(`Failed to execute macro: ${macro.id}`);
      }
    }
  }

  private logError(message: string): void {
    const entry = `[${new Date().toISOString()}] ${message}`;
    this.watcherErrorsLogged.push(entry);
    if (this.watcherErrorsLogged.length > 50) {
      this.watcherErrorsLogged.shift();
    }
  }

  public scheduleMacroEvent(macro: MacroTriggerEvent): void {
    try {
      this.activeMacros.push(macro);
    } catch (err) {
      this.logError('Failed to schedule macro event');
    }
  }

  public cancelMacroEvent(macroId: string): void {
    try {
      this.activeMacros = this.activeMacros.filter((m) => m.id !== macroId);
    } catch (err) {
      this.logError('Failed to cancel macro event');
    }
  }

  public getDiagnosticLogs(): string[] {
    return [...this.watcherErrorsLogged];
  }

  public getSystemMetrics(): { battery: number; ramMb: number; activeMacrosCount: number; notificationsCount: number; shizukuActive: boolean } {
    return {
      battery: this.lastBatteryCheck,
      ramMb: this.lastRamCheck,
      activeMacrosCount: this.activeMacros.length,
      notificationsCount: this.activeNotifications.length,
      shizukuActive: this.shizukuSessionActive,
    };
  }

  public stopWatchers(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.backgroundServiceRegistered = false;
    if (Platform.OS === 'android') {
      try {
        NativeModules.VortexAutomationModule?.terminateEngine?.();
      } catch (err) {
        this.logError('Failed to terminate native engine cleanly');
      }
    }
  }

  public updateConfig(newConfig: Partial<WatcherConfig>): void {
    try {
      this.config = { ...this.config, ...newConfig };
      this.emitEvent('CONFIG_UPDATED', this.config);
    } catch (err) {
      this.logError('Failed to update watcher configuration');
    }
  }

  public async forceTriggerHeadlessAction(actionName: string, payload: any): Promise<void> {
    this.emitEvent('HEADLESS_ACTION_FORCED', { actionName, payload });
    if (this.shizukuSessionActive) {
      try {
        const cmd = `am broadcast -a com.vortex.app.ACTION_HEADLESS --es action_name "${actionName}" --es payload '${JSON.stringify(payload)}'`;
        await this.executeShizukuCommand(cmd, 6000);
      } catch (err) {
        this.logError(`Shizuku headless dispatch failed for action: ${actionName}`);
      }
    }
    if (Platform.OS === 'android' && NativeModules.VortexHeadlessModule) {
      try {
        NativeModules.VortexHeadlessModule.executeAction?.(actionName, JSON.stringify(payload));
      } catch (err) {
        this.logError(`Headless execution failed for action: ${actionName}`);
      }
    }
  }

  public async grantAppOpsPermissionViaShizuku(packageName: string, permissionName: string, allow: boolean): Promise<boolean> {
    if (!this.shizukuSessionActive) {
      const active = await this.verifyShizukuPrivilegeBridge();
      if (!active) return false;
    }
    try {
      const modeStr = allow ? 'allow' : 'deny';
      const cmd = `appops set ${packageName} ${permissionName} ${modeStr}`;
      const res = await this.executeShizukuCommand(cmd, 5000);
      return res.exitCode === 0;
    } catch (err) {
      this.logError('Failed to grant AppOps permission via Shizuku bridge');
      return false;
    }
  }

  public async forceStopPackageViaShizuku(packageName: string): Promise<boolean> {
    if (!this.shizukuSessionActive) {
      const active = await this.verifyShizukuPrivilegeBridge();
      if (!active) return false;
    }
    try {
      const cmd = `am force-stop ${packageName}`;
      const res = await this.executeShizukuCommand(cmd, 5000);
      return res.exitCode === 0;
    } catch (err) {
      this.logError(`Failed to force-stop package ${packageName} via Shizuku`);
      return false;
    }
  }

  public async executeRootShellScript(scriptContent: string): Promise<ShizukuShellResult> {
    if (!this.shizukuSessionActive) {
      const active = await this.verifyShizukuPrivilegeBridge();
      if (!active) {
        return {
          exitCode: -999,
          stdout: '',
          stderr: 'SHIZUKU_UNAUTHORIZED_OR_DEAD',
          durationMs: 0
        };
      }
    }
    try {
      return await this.executeShizukuCommand(scriptContent, 15000);
    } catch (err: any) {
      this.logError('Failed to execute root shell script via Shizuku');
      return {
        exitCode: -1,
        stdout: '',
        stderr: err?.message || 'SHELL_SCRIPT_ERROR',
        durationMs: 0
      };
    }
  }
}

export const vortexAutomationWatchers = new VortexAutomationWatchersEngine();
