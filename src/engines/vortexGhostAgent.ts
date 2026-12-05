import { Dimensions, Linking, NativeModules, PermissionsAndroid, Platform } from 'react-native';
import { getRecentNotifications } from '../db/vortexSqliteRag';
import {
  useVortexStore,
} from '../store/useVortexStore';
import { generateVortexStream } from './vortexLlmRouter';

const { VortexBridge } = NativeModules;

export interface CapturedDomNode {
  tag: number;
  text: string;
  desc: string;
  viewId: string;
  className: string;
  clickable: boolean;
  editable: boolean;
  scrollable: boolean;
  focused: boolean;
  centerX: number;
  centerY: number;
  bounds: string;
}

export interface ScreenSnapshot {
  packageName: string;
  timestamp: number;
  domHash: string;
  screenshotBase64: string;
  nodes: CapturedDomNode[];
}

export interface AgentExecutionResult {
  handled: boolean;
  replyText: string;
  spokenText?: string;
  actionType:
    | 'os_fast'
    | 'screen_inject'
    | 'workflow_replay'
    | 'closed_loop'
    | 'chat_passthrough';
  stepsExecuted?: number;
}

interface PlannerStepDecision {
  thought: string;
  action: 'tap' | 'swipe' | 'inject_text' | 'launch_app' | 'back' | 'wait' | 'done' | 'fail';
  targetTag?: number;
  x?: number;
  y?: number;
  swipeDirection?: 'up' | 'down' | 'left' | 'right';
  text?: string;
  humanCadence?: boolean;
  appQuery?: string;
  requiresSafetyApproval?: boolean;
  safetyCategory?: 'send_message' | 'financial' | 'app_uninstall' | 'settings_toggle';
  safetyPreview?: string;
  finalSummary?: string;
}

interface CachedNotificationTarget {
  key: string;
  packageName: string;
  sender: string;
  body: string;
  otp: string;
  canDirectReply: boolean;
  timestamp: number;
}

function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractBalancedJson(raw: string): string {
  const startIdx = raw.indexOf('{');
  const endIdx = raw.lastIndexOf('}');
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    return raw.slice(startIdx, endIdx + 1);
  }
  return raw;
}

class VortexGhostAgent {
  private isRunning = false;
  private isPaused = false;
  private abortFlag = false;
  private safetyResolver: ((approved: boolean) => void) | null = null;
  private recentNotifications: CachedNotificationTarget[] = [];
  private latestOtp: { code: string; sender: string; timestamp: number } | null = null;

  public recordIncomingNotification(item: CachedNotificationTarget): void {
    this.recentNotifications = [
      item,
      ...this.recentNotifications.filter((n) => n.key !== item.key),
    ].slice(0, 25);

    if (item.otp && item.otp.length >= 4) {
      this.latestOtp = {
        code: item.otp,
        sender: item.sender,
        timestamp: item.timestamp,
      };
    }
  }

  public getLatestOtp(): { code: string; sender: string; timestamp: number } | null {
    return this.latestOtp;
  }

  public pauseLoop(): void {
    this.isPaused = true;
  }

  public resumeLoop(): void {
    this.isPaused = false;
  }

  public stopLoop(): void {
    this.abortFlag = true;
    this.isPaused = false;
    if (this.safetyResolver) {
      this.safetyResolver(false);
      this.safetyResolver = null;
    }
    const storeState = useVortexStore.getState() as any;
    if (typeof storeState.resolveSafetyAction === 'function') {
      storeState.resolveSafetyAction('halt');
    }
  }

  public submitSafetyDecision(approved: boolean): void {
    const storeState = useVortexStore.getState() as any;
    if (typeof storeState.resolveSafetyAction === 'function') {
      storeState.resolveSafetyAction(approved);
    }
    if (this.safetyResolver) {
      const resolve = this.safetyResolver;
      this.safetyResolver = null;
      resolve(approved);
    }
  }

  public async captureLiveScreen(): Promise<ScreenSnapshot | null> {
    try {
      if (!VortexBridge?.captureScreenAndDom) return null;
      const rawJson = await VortexBridge.captureScreenAndDom();
      if (!rawJson || typeof rawJson !== 'string') return null;
      const parsed = JSON.parse(rawJson);
      return {
        packageName: parsed.packageName || 'unknown',
        timestamp: parsed.timestamp || Date.now(),
        domHash: parsed.domHash || '',
        screenshotBase64: parsed.screenshotBase64 || '',
        nodes: Array.isArray(parsed.nodes) ? parsed.nodes : [],
      };
    } catch (_e) {
      return null;
    }
  }

  public async executeCommand(rawCommand: string): Promise<AgentExecutionResult> {
    const command = rawCommand.trim();
    if (!command) {
      return {
        handled: false,
        replyText: '',
        actionType: 'chat_passthrough',
      };
    }

    const fastResult = await this.tryDeterministicFastCommand(command);
    if (fastResult) {
      return fastResult;
    }

    const matchedWorkflow = this.findMatchingWorkflow(command);
    if (matchedWorkflow) {
      return this.replaySavedWorkflow(matchedWorkflow);
    }

    if (this.isScreenSolveOrInjectIntent(command)) {
      return this.scanAndInjectScreen(command);
    }

    if (this.isAutonomousUiGoal(command)) {
      return this.runClosedLoopGoal(command, 12);
    }

    return {
      handled: false,
      replyText: '',
      actionType: 'chat_passthrough',
    };
  }

  private findMatchingWorkflow(command: string): any | null {
    const store = useVortexStore.getState() as any;
    const workflows = store.workflows || [];
    const lower = command.toLowerCase();
    for (const wf of workflows) {
      if (wf.name && lower.includes(wf.name.toLowerCase())) {
        return wf;
      }
    }
    return null;
  }

  private async replaySavedWorkflow(workflow: any): Promise<AgentExecutionResult> {
    const steps = workflow.steps || workflow.tasks || [];
    let count = 0;
    for (const step of steps) {
      try {
        if (step.action === 'tap' && typeof (step as any).x === 'number' && typeof (step as any).y === 'number' && VortexBridge?.tapAtCoordinates) {
          await VortexBridge.tapAtCoordinates((step as any).x, (step as any).y);
        } else if (step.action === 'inject_text' && (step as any).text && VortexBridge?.injectText) {
          await VortexBridge.injectText((step as any).text);
        }
        count++;
        await delayMs(400);
      } catch (_e) {
      }
    }
    const msg = `Replayed workflow "${workflow.name}" (${count} steps).`;
    return {
      handled: true,
      replyText: msg,
      spokenText: msg,
      actionType: 'workflow_replay',
      stepsExecuted: count,
    };
  }

  private isScreenSolveOrInjectIntent(command: string): boolean {
    const lower = command.toLowerCase();
    return /\b(scan screen|what is on screen|solve this|inject|read screen|screen pe kya hai)\b/.test(lower);
  }

  private isAutonomousUiGoal(command: string): boolean {
    const lower = command.toLowerCase();
    return /\b(open app and|tap on|navigate to|fill form|send message on)\b/.test(lower);
  }

  public async scanAndInjectScreen(customPrompt?: string): Promise<AgentExecutionResult> {
    const snap = await this.captureLiveScreen();
    if (!snap || snap.nodes.length === 0) {
      return {
        handled: true,
        replyText: 'No active screen DOM or accessibility tree captured.',
        spokenText: 'Could not capture screen nodes.',
        actionType: 'screen_inject',
      };
    }

    const nodeSummary = snap.nodes
      .slice(0, 45)
      .map((n) => `[Tag ${n.tag}] "${n.text || n.desc}" (${n.className})`)
      .join('\n');

    const prompt = customPrompt || 'Analyze this screen nodes and give a concise solution or summary.';
    const promptPayload = `${prompt}\n\nVisible Screen Nodes (${snap.packageName}):\n${nodeSummary}`;

    try {
      const messages = [{ role: 'user' as const, text: promptPayload }];
      const res = await generateVortexStream({ messages, onToken: () => {} });
      const reply = res.text || promptPayload;
      return {
        handled: true,
        replyText: reply,
        spokenText: reply.slice(0, 160),
        actionType: 'screen_inject',
      };
    } catch (_e) {
      return {
        handled: true,
        replyText: 'Screen scanned successfully.',
        spokenText: 'Screen scanned.',
        actionType: 'screen_inject',
      };
    }
  }

  private async runClosedLoopGoal(goal: string, maxSteps: number): Promise<AgentExecutionResult> {
    let stepsCount = 0;
    while (stepsCount < maxSteps && !this.abortFlag) {
      stepsCount++;
      const snap = await this.captureLiveScreen();
      if (!snap) break;

      const nodeSummary = snap.nodes
        .slice(0, 40)
        .map((n) => `Tag:${n.tag} "${n.text || n.desc}" [clickable:${n.clickable}]`)
        .join('\n');

      const plannerPrompt = `Goal: ${goal}\nPackage: ${snap.packageName}\nNodes:\n${nodeSummary}\nDecide next step JSON { "thought": string, "action": "tap"|"inject_text"|"done", "targetTag": number, "text": string }`;
      try {
        const messages = [{ role: 'user' as const, text: plannerPrompt }];
        const res = await generateVortexStream({ messages, onToken: () => {} });
        const raw = res.text || '{}';
        const jsonStr = extractBalancedJson(raw);
        const decision: PlannerStepDecision = JSON.parse(jsonStr);

        if (decision.action === 'done') {
          return {
            handled: true,
            replyText: decision.finalSummary || 'Goal achieved successfully.',
            spokenText: 'Goal completed.',
            actionType: 'closed_loop',
            stepsExecuted: stepsCount,
          };
        }

        if (decision.action === 'tap' && typeof decision.targetTag === 'number') {
          const targetNode = snap.nodes.find((n) => n.tag === decision.targetTag);
          if (
            targetNode &&
            typeof targetNode.centerX === 'number' &&
            typeof targetNode.centerY === 'number' &&
            VortexBridge?.tapAtCoordinates
          ) {
            const screen = Dimensions.get('screen');
            const normX = targetNode.centerX / Math.max(1, screen.width);
            const normY = targetNode.centerY / Math.max(1, screen.height);
            await VortexBridge.tapAtCoordinates(normX, normY);
          } else if (targetNode && VortexBridge?.tapByTag) {
            const anchor = targetNode.viewId || targetNode.text || targetNode.desc || '';
            if (anchor) {
              await VortexBridge.tapByTag(anchor);
            }
          }
        } else if (decision.action === 'inject_text' && decision.text && VortexBridge?.injectText) {
          await VortexBridge.injectText(decision.text);
        } else if (decision.action === 'swipe' && VortexBridge?.performAccessibilityAction) {
          const dir = decision.swipeDirection || 'up';
          const coords =
            dir === 'down'
              ? { x1: 0.5, y1: 0.25, x2: 0.5, y2: 0.8 }
              : dir === 'left'
              ? { x1: 0.85, y1: 0.5, x2: 0.15, y2: 0.5 }
              : dir === 'right'
              ? { x1: 0.15, y1: 0.5, x2: 0.85, y2: 0.5 }
              : { x1: 0.5, y1: 0.8, x2: 0.5, y2: 0.2 };
          await VortexBridge.performAccessibilityAction(JSON.stringify({ type: 'SWIPE', ...coords }));
        } else if (decision.action === 'back' && VortexBridge?.performAccessibilityAction) {
          await VortexBridge.performAccessibilityAction(JSON.stringify({ type: 'BACK' }));
        }
        await delayMs(800);
      } catch (_e) {
        break;
      }
    }

    return {
      handled: true,
      replyText: 'Closed loop execution finished.',
      spokenText: 'Execution finished.',
      actionType: 'closed_loop',
      stepsExecuted: stepsCount,
    };
  }

  private async tryDeterministicFastCommand(
    command: string
  ): Promise<AgentExecutionResult | null> {
    const lower = command.toLowerCase();

    if (
      /\b(torch|flashlight|flash light)\b/.test(lower) &&
      /\b(on|off|chalu|band|jalao|bujhao|enable|disable|toggle)\b/.test(lower)
    ) {
      const turnOn = /\b(on|chalu|jalao|enable)\b/.test(lower);
      try {
        if (VortexBridge?.toggleTorch) {
          const state = await VortexBridge.toggleTorch(turnOn);
          const msg = state ? 'Flashlight turned ON.' : 'Flashlight turned OFF.';
          return { handled: true, replyText: msg, spokenText: msg, actionType: 'os_fast' };
        }
      } catch (_e) {
      }
    }

    if (
      /\b(turbo sweep|clean ram|ram clean|clear cache|boost phone|optimize phone|ram sweep|memory clean)\b/.test(
        lower
      )
    ) {
      try {
        if (VortexBridge?.runTurboSweep) {
          const res = await VortexBridge.runTurboSweep();
          const storeState = useVortexStore.getState();
          await storeState.refreshDeviceMemoryState();
          const freed = Math.round(res?.freedMb || 0);
          const avail = Math.round(res?.freeRamMb || 0);
          const msg = `Turbo Sweep complete. Freed ${freed} MB RAM (${avail} MB available now).`;
          return { handled: true, replyText: msg, spokenText: msg, actionType: 'os_fast' };
        }
      } catch (_e) {
      }
    }

    if (
      /\b(battery|ram status|storage status|system status|device stats|free space|kitni battery|kitna ram)\b/.test(
        lower
      ) &&
      !/\b(settings|open|khol)\b/.test(lower)
    ) {
      try {
        if (VortexBridge?.getSystemTelemetry) {
          const tel = await VortexBridge.getSystemTelemetry();
          const availMb = Number(tel.freeRamMb ?? tel.availMemMb ?? 0);
          const totalMb = Number(tel.totalRamMb ?? 4096);
          const battPct = Number(tel.batteryPercent ?? tel.batteryPct ?? 0);
          const freeRam = (availMb / 1024).toFixed(1);
          const totalRam = (totalMb / 1024).toFixed(1);
          const charging = tel.isCharging ? 'Charging' : 'On Battery';
          const msg = `Battery: ${battPct}% (${charging}) | RAM: ${freeRam}/${totalRam} GB free.`;
          return { handled: true, replyText: msg, spokenText: msg, actionType: 'os_fast' };
        }
      } catch (_e) {
      }
    }

    if (/\b(unread messages|notification summary|aaj ke messages|recent notifications|messages batao)\b/.test(lower)) {
      const notifs = await getRecentNotifications();
      if (notifs.length === 0) return { handled: true, replyText: 'No captured notifications in the last 24 hours.', spokenText: 'No unread notifications captured yet.', actionType: 'os_fast' };
      const rawFeed = notifs.map((n: any) => `[${n.title || n.packageName || 'App'}]: ${n.text || ''}`).join('\n');
      try {
        const messages = [{ role: 'user' as const, text: 'Summarize these recent phone notifications concisely:\n' + rawFeed }];
        const res = await generateVortexStream({ messages, onToken: () => {} });
        const sumRes = res.text || rawFeed;
        return { handled: true, replyText: sumRes, spokenText: sumRes, actionType: 'os_fast' };
      } catch (_e) {
        return { handled: true, replyText: rawFeed, spokenText: 'You have ' + notifs.length + ' recent notifications.', actionType: 'os_fast' };
      }
    }
    const waMatch = command.match(/^whatsapp\s+(?:message|msg|chat)\s+(?:to\s+)?([+0-9]{10,15})(?:\s*(?::|saying|-)\s*(.+))?$/i);
    if (waMatch) {
      const digits = waMatch[1].replace(/[^0-9]/g, '');
      const msgText = waMatch[2]?.trim() || '';
      await Linking.openURL('https://wa.me/' + digits + (msgText ? '?text=' + encodeURIComponent(msgText) : ''));
      return { handled: true, replyText: 'Opened WhatsApp chat for +' + digits, spokenText: 'Opening WhatsApp chat.', actionType: 'os_fast' };
    }
    const sysSetMatch = command.match(/^(?:open|kholo)\s+(wifi|bluetooth|display|sound|location)\s+settings$/i);
    if (sysSetMatch && VortexBridge?.openDeviceSettingsCategory) {
      const cat = sysSetMatch[1].toLowerCase();
      await VortexBridge.openDeviceSettingsCategory(cat);
      return { handled: true, replyText: 'Opened ' + cat.toUpperCase() + ' settings.', spokenText: 'Opening ' + cat + ' settings', actionType: 'os_fast' };
    }
    if (/\b(last otp|latest otp|otp kya|verification code)\b/.test(lower)) {
      if (this.latestOtp) {
        const msg = `Latest OTP from ${this.latestOtp.sender}: ${this.latestOtp.code}`;
        return { handled: true, replyText: msg, spokenText: msg, actionType: 'os_fast' };
      }
      return { handled: true, replyText: 'No recent OTP captured.', spokenText: 'No recent OTP.', actionType: 'os_fast' };
    }

    const callMatch = command.match(/^call\s+([+0-9]{7,15})$/i);
    if (callMatch && VortexBridge?.makeDirectCall) {
      if (Platform.OS === 'android') {
        const res = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CALL_PHONE);
        if (res !== PermissionsAndroid.RESULTS.GRANTED) {
          return {
            handled: true,
            replyText: 'CALL_PHONE permission denied.',
            spokenText: 'Call permission denied.',
            actionType: 'os_fast',
          };
        }
      }
      await VortexBridge.makeDirectCall(callMatch[1]);
      return { handled: true, replyText: `Dialing ${callMatch[1]}...`, spokenText: `Calling ${callMatch[1]}`, actionType: 'os_fast' };
    }

    const smsMatch = command.match(/^sms\s+([+0-9]{7,15})\s*(?::|-|saying)\s*(.+)$/i);
    if (smsMatch && VortexBridge?.sendDirectSms) {
      if (Platform.OS === 'android') {

        const res = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.SEND_SMS);

        if (res !== PermissionsAndroid.RESULTS.GRANTED) {

          return {

            handled: true,

            replyText: 'SEND_SMS permission denied.',

            spokenText: 'SMS permission denied.',

            actionType: 'os_fast',

          };

        }

      }

      await VortexBridge.sendDirectSms(smsMatch[1], smsMatch[2].trim());
      return { handled: true, replyText: `SMS sent to ${smsMatch[1]}.`, spokenText: 'SMS sent.', actionType: 'os_fast' };
    }

    if (/\b(set alarm|schedule|alarm at|routine at|roz|daily at)\b/i.test(lower)) {
      const { vortexMacroScheduler } = require('./vortexMacroScheduler');
      const macro = await vortexMacroScheduler.createMacroFromNaturalPrompt(command);
      if (macro) {
        const msg = `Scheduled "${macro.name}" (${macro.trigger})`;
        return { handled: true, replyText: msg, spokenText: msg, actionType: 'os_fast' };
      }
    }

    return null;

  }
}

export const vortexGhostAgent = new VortexGhostAgent();
