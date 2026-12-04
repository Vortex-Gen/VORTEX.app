import {
  DeviceEventEmitter,
  EmitterSubscription,
  NativeModules,
} from 'react-native';
import { storeCapturedNotification } from '../db/vortexSqliteRag';
import {
  useVortexStore,
} from '../store/useVortexStore';
import { vortexGhostAgent } from './vortexGhostAgent';
import { vortexVoiceWakeword } from './vortexVoiceWakeword';
import { vortexWebAndPcBridge } from './vortexWebAndPcBridge';
import { ChatMessage, ModelProvider } from '../types';

const { VortexBridge } = NativeModules;

export interface VortexMacroItem {
  id: string;
  name: string;
  trigger: string;
  hour: number;
  minute: number;
  daysMask: number;
  enabled: boolean;
  ringAlarm: boolean;
  command?: string;
}

export const DAY_BITS = {
  SUN: 1 << 0,
  MON: 1 << 1,
  TUE: 1 << 2,
  WED: 1 << 3,
  THU: 1 << 4,
  FRI: 1 << 5,
  SAT: 1 << 6,
  WEEKDAYS: (1 << 1) | (1 << 2) | (1 << 3) | (1 << 4) | (1 << 5),
  ALL_DAYS: 127,
};

export function formatDaysMaskLabel(daysMask: number): string {
  if (daysMask === 0) return 'Once';
  if (daysMask === DAY_BITS.ALL_DAYS) return 'Every Day';
  if (daysMask === DAY_BITS.WEEKDAYS) return 'Mon–Fri';

  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const active: string[] = [];
  for (let i = 0; i < 7; i += 1) {
    if ((daysMask & (1 << i)) !== 0) {
      active.push(names[i]);
    }
  }
  return active.join(', ') || 'Once';
}

export function formatTime12Hour(hour: number, minute: number): string {
  const h = ((hour % 24) + 24) % 24;
  const m = ((minute % 60) + 60) % 60;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

class VortexMacroScheduler {
  private subscriptions: EmitterSubscription[] = [];
  private batteryMonitorTimer: ReturnType<typeof setInterval> | null = null;
  private lowBatteryNotified = false;
  private initialized = false;

  public start(): void {
    if (this.initialized) return;
    this.initialized = true;

    this.subscriptions.push(
      DeviceEventEmitter.addListener('VORTEX_MACRO_TRIGGERED', (event) => {
        void this.handleScheduledMacroFired(event);
      })
    );

    this.subscriptions.push(
      DeviceEventEmitter.addListener('VORTEX_ORB_ACTION', (event) => {
        void this.handleFloatingOrbAction(event);
      })
    );

    this.subscriptions.push(
      DeviceEventEmitter.addListener('VORTEX_CLIPBOARD_RADAR', (event) => {
        void this.handleClipboardRadarEvent(event);
      })
    );

    this.subscriptions.push(
      DeviceEventEmitter.addListener('VORTEX_NOTIFICATION_EVENT', (event) => {
        this.handleIncomingNotificationEvent(event);
      })
    );

    this.subscriptions.push(DeviceEventEmitter.addListener('VORTEX_USER_STEP_RECORDED', (event) => {
      const store = useVortexStore.getState() as any;
      if (!store.isRecordingWorkflow) return;
      let parsedStep: any = event || {};
      if (typeof event?.stepJson === 'string') {
        try {
          parsedStep = JSON.parse(event.stepJson);
        } catch {}
      }
      const rawAction = String(parsedStep?.action || '').toUpperCase();
      if (typeof store.addRecordedStep === 'function') {
        store.addRecordedStep({
          id: 'u_' + Date.now() + '_' + ((store.recordedDraftSteps || []).length + 1),
          action: rawAction === 'TYPE' || rawAction === 'INJECT_TEXT' ? 'inject_text' : 'tap',
          x: typeof parsedStep?.normX === 'number' ? parsedStep.normX : undefined,
          y: typeof parsedStep?.normY === 'number' ? parsedStep.normY : undefined,
          text: typeof parsedStep?.typedText === 'string' ? parsedStep.typedText : undefined,
        });
      }
    }));
    
    this.subscriptions.push(
      DeviceEventEmitter.addListener('VORTEX_SYSTEM_ASSIST_TRIGGERED', (event) => {
        void this.handleSystemAssistTrigger(event);
      })
    );

    this.batteryMonitorTimer = setInterval(() => {
      void this.evaluateConditionTriggers();
    }, 120_000);

    void this.syncAllEnabledAlarms();
  }

  public stop(): void {
    this.subscriptions.forEach((sub) => sub.remove());
    this.subscriptions = [];
    if (this.batteryMonitorTimer) {
      clearInterval(this.batteryMonitorTimer);
      this.batteryMonitorTimer = null;
    }
    this.initialized = false;
  }

  public async syncAllEnabledAlarms(): Promise<void> {
    const store = useVortexStore.getState() as any;
    const macros = store.macros || [];
    for (const macro of macros) {
      if (macro.enabled && VortexBridge?.scheduleMacroAlarm) {
        try {
          const payload = JSON.stringify({
            command: macro.command || '',
            label: macro.name || '',
            ringAlarm: false,
          });
          await VortexBridge.scheduleMacroAlarm(
            macro.id,
            macro.hour || 0,
            macro.minute || 0,
            macro.daysMask || 0,
            payload
          );
        } catch (_e) {
        }
      }
    }
  }

  public async createMacroFromNaturalPrompt(prompt: string): Promise<VortexMacroItem | null> {
    const lower = prompt.toLowerCase();
    const timeMatch = lower.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|baje)?\b/);
    if (!timeMatch) return null;

    let hour = parseInt(timeMatch[1], 10);
    const minute = timeMatch[2] ? parseInt(timeMatch[2], 10) : 0;
    const meridiem = timeMatch[3];

    if (meridiem === 'pm' && hour < 12) hour += 12;
    if (meridiem === 'am' && hour === 12) hour = 0;
    if (!meridiem && /\b(raat|night|evening|sham)\b/.test(lower) && hour < 12) {
      hour += 12;
    }

    let daysMask = 0;
    if (/\b(every day|daily|roz|har roz)\b/.test(lower)) {
      daysMask = DAY_BITS.ALL_DAYS;
    } else if (/\b(mon-fri|weekdays|college days)\b/.test(lower)) {
      daysMask = DAY_BITS.WEEKDAYS;
    } else {
      if (/\bsun/.test(lower)) daysMask |= DAY_BITS.SUN;
      if (/\bmon/.test(lower)) daysMask |= DAY_BITS.MON;
      if (/\btue/.test(lower)) daysMask |= DAY_BITS.TUE;
      if (/\bwed/.test(lower)) daysMask |= DAY_BITS.WED;
      if (/\bthu/.test(lower)) daysMask |= DAY_BITS.THU;
      if (/\bfri/.test(lower)) daysMask |= DAY_BITS.FRI;
      if (/\bsat/.test(lower)) daysMask |= DAY_BITS.SAT;
    }

    const actions: string[] = [];
    if (/\b(ram|sweep|clean|optimize)\b/.test(lower)) actions.push('TURBO_SWEEP');
    if (/\b(viva|study|revision|commute)\b/.test(lower)) actions.push('AUDIO_VIVA');
    if (/\b(orb|floating)\b/.test(lower)) actions.push('START_ORB');
    if (/\b(sync|pc)\b/.test(lower)) actions.push('PC_SYNC');

    const isAlarm = /\b(alarm|jagna|wake)\b/.test(lower);
    const commandStr =
      actions.length > 0 ? actions.join(' + ') : isAlarm ? 'ALARM_RING' : prompt.trim();

    const macro: VortexMacroItem = {
      id: `macro_${Date.now()}`,
      name: isAlarm
        ? `Alarm • ${formatTime12Hour(hour, minute)}`
        : `Routine • ${formatTime12Hour(hour, minute)}`,
      trigger: commandStr,
      hour: Math.min(23, Math.max(0, hour)),
      minute: Math.min(59, Math.max(0, minute)),
      daysMask,
      enabled: true,
      ringAlarm: isAlarm,
    };

    const store = useVortexStore.getState() as any;
    if (typeof store.upsertMacro === 'function') {
      await store.upsertMacro(macro);
    }
    return macro;
  }

  private async handleScheduledMacroFired(event: any): Promise<void> {
    const store = useVortexStore.getState() as any;
    const macroId = String(event?.macroId || '');
    const macros = store.macros || [];
    const macro = macros.find((m: any) => m.id === macroId);

    let commandText = '';
    let label = macro?.name || 'Scheduled VORTEX Routine';
    try {
      const parsed = JSON.parse(String(event?.actionPayload || event?.payload || '{}'));
      commandText = parsed.command || macro?.trigger || '';
      label = parsed.label || label;
    } catch (_e) {
      commandText = macro?.trigger || '';
    }

    if (macro && typeof store.upsertMacro === 'function') {
      await store.upsertMacro({
        ...macro,
        enabled: (macro.daysMask || 0) > 0 ? macro.enabled : false,
      });
    }

    const results: string[] = [];
    const upperCmd = commandText.toUpperCase();

    if (upperCmd.includes('TURBO_SWEEP') && VortexBridge?.runTurboSweep) {
      const sweep = await VortexBridge.runTurboSweep();
      results.push(`RAM optimized (${Math.round(sweep?.freedMb || 0)} MB freed)`);
    }

    if (upperCmd.includes('START_ORB')) {
      if (typeof store.updateOrbSettings === 'function') {
        store.updateOrbSettings(true, Boolean(store.orbStealthMode));
      }
      results.push('Floating Orb activated');
    }

    if (upperCmd.includes('PC_SYNC')) {
      const syncReport = await vortexWebAndPcBridge.syncOutboxToPc();
      results.push(syncReport.message);
    }

    if (upperCmd.includes('AUDIO_VIVA')) {
      store.setActiveScreen('study_notebooks');
      results.push('CSE Audio Viva briefing active');
    }

    const cleanedNatural = commandText
      .replace(/\b(TURBO_SWEEP|START_ORB|AUDIO_VIVA|ALARM_RING|PC_SYNC)\b/gi, '')
      .replace(/\+/g, '')
      .trim();

    if (cleanedNatural.length >= 3) {
      const exec = await vortexGhostAgent.executeCommand(cleanedNatural);
      if (exec.replyText) {
        results.push(exec.replyText);
      }
    }

    const summary =
      results.length > 0
        ? `[Macro Executed: ${label}] ${results.join(' • ')}`
        : `[Alarm Triggered: ${label}]`;

    this.postSystemBubbleToActiveChat(summary);
    if (typeof store.refreshDeviceMemoryState === 'function') {
      await store.refreshDeviceMemoryState();
    }

    if (store.wakewordEnabled && typeof vortexVoiceWakeword.initializeWakeword === 'function') {
      await vortexVoiceWakeword.initializeWakeword();
    }
  }

  private async handleFloatingOrbAction(event: any): Promise<void> {
    const action = String(event?.action || '');
    const store = useVortexStore.getState() as any;

    if (action === 'VOICE_CAPTURE') {
      store.setActiveScreen('voice_live');
      if (typeof vortexVoiceWakeword.initializeWakeword === 'function') {
        await vortexVoiceWakeword.initializeWakeword();
      }
      return;
    }

    if (action === 'QUICK_INJECT') {
      const res = await vortexGhostAgent.scanAndInjectScreen();
      this.postSystemBubbleToActiveChat(res.replyText);
      void VortexBridge?.showFloatingHudCard?.(`VORTEX Quick Inject\n${res.replyText.slice(0, 380)}`);
      if (res.spokenText && store.wakewordEnabled && typeof vortexVoiceWakeword.initializeWakeword === 'function') {
        await vortexVoiceWakeword.initializeWakeword();
      }
      return;
    }

    if (action === 'SILENT_SCAN') {
      const res = await vortexGhostAgent.scanAndInjectScreen(
        'Analyze what is currently visible on my screen and summarize or solve any visible error/question concisely.'
      );
      this.postSystemBubbleToActiveChat(res.replyText);
      void VortexBridge?.showFloatingHudCard?.(`VORTEX Screen Scan\n${res.replyText.slice(0, 380)}`);
      if (res.spokenText && store.wakewordEnabled && typeof vortexVoiceWakeword.initializeWakeword === 'function') {
        await vortexVoiceWakeword.initializeWakeword();
      }
    }
  }

  private async handleClipboardRadarEvent(event: any): Promise<void> {
    const copiedText = String(event?.text || '').trim();
    if (!copiedText) return;

    const preview = copiedText.slice(0, 260);
    this.postSystemBubbleToActiveChat(
      `Clipboard Error / Code Radar detected snippet:\n\n\`\`\`\n${preview}\n\`\`\`\nSay **"fix clipboard"** or tap **Inject** on the floating orb to solve and inject.`
    );
    const store = useVortexStore.getState() as any;
    if (store.orbEnabled) {
      void VortexBridge?.showFloatingHudCard?.(`Clipboard Error Radar\n${preview.slice(0, 220)}`);
    }
  }

  private handleIncomingNotificationEvent(event: any): void {
    const key = String(event?.key || '');
    const packageName = String(event?.packageName || '');
    const sender = String(event?.title || packageName);
    const body = String(event?.body || '');
    const otp = String(event?.otp || '');
    const canDirectReply = Boolean(event?.canDirectReply);
    const timestamp = Number(event?.timestamp || Date.now());

    vortexGhostAgent.recordIncomingNotification({
      key,
      packageName,
      sender,
      body,
      otp,
      canDirectReply,
      timestamp,
    });

    const store = useVortexStore.getState() as any;
    const timestampVal = timestamp;

    void (storeCapturedNotification as any)({ 
      id: key || ('notif_' + timestampVal), 
      chunkIndex: 0, 
      sourceUri: packageName, 
      sourceTitle: sender, 
      content: body, 
      embeddingJson: '', 
      tokenCount: body.length, 
      lastIndexedAt: timestampVal, 
      checksum: '' 
    });

    if (otp) {
      this.postSystemBubbleToActiveChat(`OTP Captured (${sender}): **${otp}**`);
      if (store.orbEnabled) {
        void VortexBridge?.showFloatingHudCard?.(`OTP: ${otp} (from ${sender})`);
      }
    }
  }

  private async handleSystemAssistTrigger(event: any): Promise<void> {
    const store = useVortexStore.getState() as any;
    store.setActiveScreen('voice_live');

    const pkg = String(event?.packageName || '');
    const nodesJson = String(event?.nodesJson || '[]');
    if (pkg && nodesJson !== '[]') {
      void (storeCapturedNotification as any)({ 
        id: 'assist_' + Date.now(), 
        chunkIndex: 0, 
        sourceUri: pkg, 
        sourceTitle: 'Assist Screen Context', 
        content: nodesJson.slice(0, 1800), 
        embeddingJson: '', 
        tokenCount: nodesJson.length, 
        lastIndexedAt: Date.now(), 
        checksum: '' 
      });
    }

    if (event?.autoListen !== false && typeof vortexVoiceWakeword.initializeWakeword === 'function') {
      await vortexVoiceWakeword.initializeWakeword();
    }
  }

  private async evaluateConditionTriggers(): Promise<void> {
    const store = useVortexStore.getState() as any;
    if (typeof store.refreshDeviceMemoryState === 'function') {
      await store.refreshDeviceMemoryState();
    }
    const tel = store.deviceSnapshot || {};

    if (tel.batteryPercent > 0 && tel.batteryPercent <= 18 && !tel.isCharging) {
      if (!this.lowBatteryNotified) {
        this.lowBatteryNotified = true;
        if (typeof store.updateOrbSettings === 'function') {
          store.updateOrbSettings(Boolean(store.orbEnabled), true);
        }
        this.postSystemBubbleToActiveChat(
          `Battery at ${tel.batteryPercent}%. Switched VORTEX Orb to low-power stealth mode.`
        );
      }
    } else if (tel.isCharging || tel.batteryPercent > 25) {
      this.lowBatteryNotified = false;
    }
  }

  private postSystemBubbleToActiveChat(content: string): void {
    const store = useVortexStore.getState() as any;
    const threadId = store.activeThreadId || 'default_thread';
    if (!threadId) return;

    const msg: ChatMessage = {
      id: `sys_${Date.now()}_${Math.floor(Math.random() * 999)}`,
      threadId,
      role: 'assistant',
      content,
      timestamp: Date.now(),
      modelUsed: 'gemini-3.5-flash-lite' as ModelProvider,
      status: 'complete',
    };
    if (typeof store.appendMessage === 'function') {
      store.appendMessage(threadId, msg);
    }
  }
}

export const vortexMacroScheduler = new VortexMacroScheduler();
