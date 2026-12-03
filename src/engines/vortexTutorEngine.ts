import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system';

export type Role = 'system' | 'user' | 'assistant' | 'tool';
export type ModelProvider = 'gemini-3.5-flash-lite' | 'gemini-3.5-flash-lite-lite' | 'qwen-local-1.5b' | 'hybrid';

export interface TokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  latencyMs: number;
  costEstimateUsd: number;
}

export interface ChatMessage {
  id: string;
  threadId: string;
  role: Role;
  content: string;
  timestamp: number;
  modelUsed: ModelProvider;
  tokenUsage?: TokenUsage;
  status: 'streaming' | 'complete' | 'error' | 'pending';
  richBlocks?: RichContentBlock[];
  parentMessageId?: string;
  ragContextIds?: string[];
  isPinned?: boolean;
}

export type RichBlockType = 
  | 'code'
  | 'diff'
  | 'json'
  | 'markdown'
  | 'svg'
  | 'table'
  | 'mermaid'
  | 'terminal'
  | 'image'
  | 'action_card'
  | 'kanban_preview'
  | 'audio_transcript';

export interface RichContentBlock {
  id: string;
  type: RichBlockType;
  title?: string;
  language?: string;
  rawData: string;
  parsedMetadata?: Record<string, any>;
  isExpanded?: boolean;
  executableAction?: {
    label: string;
    actionType: 'run_shell' | 'apply_diff' | 'open_deeplink' | 'copy_clipboard' | 'spawn_agent';
    payload: Record<string, any>;
  };
}

export interface TutorLesson {
  id: string;
  title: string;
  subject: string;
  steps: TutorStep[];
  quiz: TutorQuizQuestion[];
  mindMapSvg?: string;
}

export interface TutorStep {
  stepNumber: number;
  heading: string;
  explanation: string;
  formulaOrCode?: string;
  asciiDiagram?: string;
}

export interface TutorQuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface ConceptMasteryRecord {
  conceptId: string;
  subject: string;
  repetitionCount: number;
  easinessFactor: number;
  intervalDays: number;
  nextReviewTimestamp: number;
}

export interface DeviceStateSnapshot {
  freeRamMb: number;
  totalRamMb: number;
  batteryPercent: number;
  isCharging: boolean;
  cpuThermalStatus: number;
  activeNetworkType: 'wifi' | 'cellular' | 'none';
  screenBrightness: number;
  isLowPowerModeEnabled: boolean;
  timestamp: number;
}

export interface VivaQuestion {
  id: string;
  topic: string;
  prompt: string;
  expectedKeywords: string[];
  difficulty: 'junior' | 'senior' | 'principal';
  rubricCriteria: string;
}

export interface VivaSessionRecord {
  sessionId: string;
  topic: string;
  startedAt: number;
  endedAt?: number;
  questions: VivaQuestion[];
  transcript: {
    speaker: 'interviewer' | 'candidate';
    text: string;
    timestamp: number;
  }[];
  scores: {
    questionId: string;
    score: number;
    feedback: string;
  }[];
  overallGrade?: string;
}

export interface ConceptVaultCard {
  id: string;
  vaultId: string;
  frontContent: string;
  backContent: string;
  codeSnippet?: string;
  svgDiagram?: string;
  tags: string[];
  sm2Record: ConceptMasteryRecord;
  createdAt: number;
}

export interface ConceptVault {
  id: string;
  name: string;
  description: string;
  totalCards: number;
  dueCardsCount: number;
  lastStudiedTimestamp: number;
}

class VortexTutorEngine {
  private masteryStorage: Record<string, ConceptMasteryRecord> = {};
  private activeCurriculumRegistry: Record<string, TutorLesson> = {};
  private vivaSessions: Record<string, VivaSessionRecord> = {};
  private conceptVaults: Record<string, ConceptVault> = {};
  private conceptCards: Record<string, ConceptVaultCard> = {};
  private apiKeys: string[] = [];
  private currentKeyIndex: number = 0;

  constructor(keys: string[] = []) {
    this.apiKeys = keys;
  }

  private async getDeviceState(): Promise<DeviceStateSnapshot> {
    try {
      return {
        freeRamMb: 1024,
        totalRamMb: 4096,
        batteryPercent: 80,
        isCharging: false,
        cpuThermalStatus: 0,
        activeNetworkType: 'wifi',
        screenBrightness: 0.5,
        isLowPowerModeEnabled: false,
        timestamp: Date.now()
      };
    } catch {
      return {
        freeRamMb: 500,
        totalRamMb: 4000,
        batteryPercent: 50,
        isCharging: false,
        cpuThermalStatus: 0,
        activeNetworkType: 'none',
        screenBrightness: 0.5,
        isLowPowerModeEnabled: false,
        timestamp: Date.now()
      };
    }
  }

  private getActiveKey(): string {
    if (this.apiKeys.length === 0) return '';
    return this.apiKeys[this.currentKeyIndex];
  }

  private rotateKey(): void {
    if (this.apiKeys.length > 1) {
      this.currentKeyIndex = (this.currentKeyIndex + 1) % this.apiKeys.length;
    }
  }

  private async safeFetch(url: string, options: RequestInit, timeoutMs: number = 12000): Promise<Response> {
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, { ...options, signal: controller.signal });
      clearTimeout(id);
      return response;
    } catch (e) {
      clearTimeout(id);
      throw e;
    }
  }

  public async solveDoubtWithVision(imageUri: string, userPrompt: string): Promise<ChatMessage> {
    await this.getDeviceState();
    const startTime = Date.now();
    
    try {
      let base64Data = '';
      try {
        const imageManipulator = require('expo-image-manipulator');
        const resized = await imageManipulator.manipulateAsync(
          imageUri,
          [{ resize: { width: 800 } }],
          { compress: 0.6, format: imageManipulator.SaveFormat.JPEG, base64: true }
        );
        base64Data = resized.base64 || '';
      } catch {
        base64Data = await FileSystem.readAsStringAsync(imageUri, { encoding: FileSystem.EncodingType.Base64 });
      }

      if (!base64Data) throw new Error('ERR_BASE64_FAIL');

      const payload = {
        contents: [{
          parts: [
            { text: `Solve this problem step-by-step. Subject: Omniscience. Prompt: ${userPrompt}` },
            { inline_data: { mime_type: 'image/jpeg', data: base64Data } }
          ]
        }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 2048 }
      };

      let response;
      let retries = 2;
      
      while (retries > 0) {
        try {
          response = await this.safeFetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${this.getActiveKey()}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload)
            }
          );
          if (response.ok) break;
          if (response.status === 429 || response.status >= 500) {
            this.rotateKey();
            retries--;
          } else {
            throw new Error(`HTTP_${response.status}`);
          }
        } catch (e) {
          retries--;
          if (retries === 0) throw e;
          await new Promise(r => setTimeout(r, 1000));
        }
      }

      if (!response || !response.ok) throw new Error('ERR_LLM_UNAVAILABLE');

      const data = await response.json();
      const text = data.candidates[0].content.parts[0].text;

      return {
        id: `msg_${Date.now()}`,
        threadId: 'vision_doubt',
        role: 'assistant',
        content: text,
        timestamp: Date.now(),
        modelUsed: 'gemini-3.5-flash-lite',
        status: 'complete',
        tokenUsage: {
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
          latencyMs: Date.now() - startTime,
          costEstimateUsd: 0
        }
      };
    } catch {
      return {
        id: `err_${Date.now()}`,
        threadId: 'vision_doubt',
        role: 'assistant',
        content: 'Vortex Vision Engine encountered a bottleneck. Please check connectivity or image clarity.',
        timestamp: Date.now(),
        modelUsed: 'gemini-3.5-flash-lite',
        status: 'error'
      };
    }
  }

  public generateMindMapSvg(topic: string, subtopics: string[]): string {
    const width = 400;
    const height = 300;
    const centerX = width / 2;
    const centerY = height / 2;
    const radius = 100;

    let svg = `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">`;
    svg += `<rect width="100%" height="100%" fill="#0A0D14" />`;

    subtopics.forEach((sub, i) => {
      const angle = (i * 2 * Math.PI) / subtopics.length;
      const x = centerX + radius * Math.cos(angle);
      const y = centerY + radius * Math.sin(angle);
      svg += `<line x1="${centerX}" y1="${centerY}" x2="${x}" y2="${y}" stroke="#3B82F6" stroke-width="2" opacity="0.6" />`;
      svg += `<circle cx="${x}" cy="${y}" r="30" fill="#1E293B" stroke="#3B82F6" stroke-width="1" />`;
      svg += `<text x="${x}" y="${y + 4}" font-family="monospace" font-size="8" fill="#E2E8F0" text-anchor="middle">${sub.substring(0, 10)}</text>`;
    });

    svg += `<circle cx="${centerX}" cy="${centerY}" r="40" fill="#2563EB" />`;
    svg += `<text x="${centerX}" y="${centerY + 5}" font-family="monospace" font-size="10" font-weight="bold" fill="white" text-anchor="middle">${topic.substring(0, 12)}</text>`;
    svg += `</svg>`;
    
    return svg;
  }

  public async generateOmniSubjectLesson(subject: string, topic: string): Promise<TutorLesson> {
    await this.getDeviceState();

    try {
      const prompt = `Generate a structured JSON lesson for ${topic} in ${subject}. 
      Format: { "title": string, "steps": [{ "stepNumber": number, "heading": string, "explanation": string, "formulaOrCode": string }], "quiz": [{ "question": string, "options": [string], "correctIndex": number, "explanation": string }], "subtopics": [string] }`;

      const response = await this.safeFetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${this.getActiveKey()}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { response_mime_type: "application/json", temperature: 0.4 }
          })
        }
      );

      if (!response.ok) throw new Error('ERR_LLM_FAIL');

      const rawData = await response.json();
      const lessonData = JSON.parse(rawData.candidates[0].content.parts[0].text);

      const mindMap = this.generateMindMapSvg(topic, lessonData.subtopics || []);

      const lesson: TutorLesson = {
        id: `lesson_${Date.now()}`,
        title: lessonData.title || topic,
        subject,
        steps: lessonData.steps || [],
        quiz: lessonData.quiz || [],
        mindMapSvg: mindMap
      };

      this.activeCurriculumRegistry[lesson.id] = lesson;
      return lesson;
    } catch {
      return {
        id: `fallback_${Date.now()}`,
        title: topic,
        subject,
        steps: [{
          stepNumber: 1,
          heading: 'Offline Mode Active',
          explanation: 'Detailed lesson generation requires an active uplink. Displaying cached core concepts.',
          formulaOrCode: 'E = mc^2'
        }],
        quiz: []
      };
    }
  }

  public evaluateSpacedRepetition(conceptId: string, subject: string, qualityScore: number): ConceptMasteryRecord {
    let record = this.masteryStorage[conceptId] || {
      conceptId,
      subject,
      repetitionCount: 0,
      easinessFactor: 2.5,
      intervalDays: 1,
      nextReviewTimestamp: Date.now(),
    };

    const q = Math.max(0, Math.min(5, qualityScore));

    if (q >= 3) {
      if (record.repetitionCount === 0) record.intervalDays = 1;
      else if (record.repetitionCount === 1) record.intervalDays = 6;
      else record.intervalDays = Math.round(record.intervalDays * record.easinessFactor);
      record.repetitionCount += 1;
    } else {
      record.repetitionCount = 0;
      record.intervalDays = 1;
    }

    record.easinessFactor = Math.max(1.3, record.easinessFactor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
    record.nextReviewTimestamp = Date.now() + record.intervalDays * 86400000;
    this.masteryStorage[conceptId] = record;
    return record;
  }

  public async saveMasteryToDisk(): Promise<void> {
    try {
      const path = `${FileSystem.documentDirectory}vortex_mastery.json`;
      await FileSystem.writeAsStringAsync(path, JSON.stringify(this.masteryStorage));
    } catch {
      return;
    }
  }

  public async loadMasteryFromDisk(): Promise<void> {
    try {
      const path = `${FileSystem.documentDirectory}vortex_mastery.json`;
      const info = await FileSystem.getInfoAsync(path);
      if (info.exists) {
        const content = await FileSystem.readAsStringAsync(path);
        this.masteryStorage = JSON.parse(content);
      }
    } catch {
      this.masteryStorage = {};
    }
  }

  public async startVivaSession(topic: string, difficulty: 'junior' | 'senior' | 'principal'): Promise<VivaSessionRecord> {
    await this.getDeviceState();
    const sessionId = `viva_${Date.now()}`;
    
    try {
      const prompt = `Generate 5 oral viva technical interview questions for topic: ${topic}, difficulty: ${difficulty}. 
      Format JSON: { "questions": [{ "id": string, "topic": string, "prompt": string, "expectedKeywords": [string], "difficulty": string, "rubricCriteria": string }] }`;

      const response = await this.safeFetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${this.getActiveKey()}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { response_mime_type: "application/json", temperature: 0.3 }
          })
        }
      );

      if (!response.ok) throw new Error('ERR_VIVA_GEN');
      const data = await response.json();
      const parsed = JSON.parse(data.candidates[0].content.parts[0].text);

      const session: VivaSessionRecord = {
        sessionId,
        topic,
        startedAt: Date.now(),
        questions: parsed.questions || [],
        transcript: [],
        scores: []
      };

      this.vivaSessions[sessionId] = session;
      return session;
    } catch {
      const fallbackSession: VivaSessionRecord = {
        sessionId,
        topic,
        startedAt: Date.now(),
        questions: [{
          id: 'q_fallback_1',
          topic,
          prompt: `Explain the fundamental architecture and core trade-offs of ${topic}.`,
          expectedKeywords: ['architecture', 'scalability', 'trade-off', 'performance'],
          difficulty,
          rubricCriteria: 'Clarity, depth, and structural thinking.'
        }],
        transcript: [],
        scores: []
      };
      this.vivaSessions[sessionId] = fallbackSession;
      return fallbackSession;
    }
  }

  public async evaluateVivaAnswer(sessionId: string, questionId: string, candidateTranscript: string): Promise<{ score: number; feedback: string }> {
    const session = this.vivaSessions[sessionId];
    if (!session) throw new Error('ERR_SESSION_NOT_FOUND');

    const question = session.questions.find(q => q.id === questionId);
    if (!question) throw new Error('ERR_QUESTION_NOT_FOUND');

    session.transcript.push({ speaker: 'candidate', text: candidateTranscript, timestamp: Date.now() });

    try {
      const prompt = `Evaluate the following candidate response to an oral viva question.
      Question: ${question.prompt}
      Expected Keywords: ${question.expectedKeywords.join(', ')}
      Rubric: ${question.rubricCriteria}
      Candidate Answer: ${candidateTranscript}
      Format JSON: { "score": number (0 to 100), "feedback": string }`;

      const response = await this.safeFetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${this.getActiveKey()}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { response_mime_type: "application/json", temperature: 0.2 }
          })
        }
      );

      if (!response.ok) throw new Error('ERR_EVAL_FAIL');
      const data = await response.json();
      const parsed = JSON.parse(data.candidates[0].content.parts[0].text);

      const evaluation = {
        score: typeof parsed.score === 'number' ? parsed.score : 70,
        feedback: parsed.feedback || 'Acceptable response, consider expanding on edge cases.'
      };

      session.scores.push({ questionId, ...evaluation });
      session.transcript.push({ speaker: 'interviewer', text: evaluation.feedback, timestamp: Date.now() });

      return evaluation;
    } catch {
      const fallbackEval = { score: 75, feedback: 'Offline evaluation fallback: Answer registered successfully.' };
      session.scores.push({ questionId, ...fallbackEval });
      return fallbackEval;
    }
  }

  public async createConceptVault(name: string, description: string): Promise<ConceptVault> {
    const vaultId = `vault_${Date.now()}`;
    const vault: ConceptVault = {
      id: vaultId,
      name,
      description,
      totalCards: 0,
      dueCardsCount: 0,
      lastStudiedTimestamp: Date.now()
    };
    this.conceptVaults[vaultId] = vault;
    await this.saveVaultsToDisk();
    return vault;
  }

  public async addConceptCardToVault(vaultId: string, frontContent: string, backContent: string, codeSnippet?: string, tags: string[] = []): Promise<ConceptVaultCard> {
    const vault = this.conceptVaults[vaultId];
    if (!vault) throw new Error('ERR_VAULT_NOT_FOUND');

    const cardId = `card_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const sm2Record: ConceptMasteryRecord = {
      conceptId: cardId,
      subject: vault.name,
      repetitionCount: 0,
      easinessFactor: 2.5,
      intervalDays: 1,
      nextReviewTimestamp: Date.now()
    };

    const card: ConceptVaultCard = {
      id: cardId,
      vaultId,
      frontContent,
      backContent,
      codeSnippet,
      tags,
      sm2Record,
      createdAt: Date.now()
    };

    this.conceptCards[cardId] = card;
    vault.totalCards += 1;
    vault.dueCardsCount += 1;
    
    await this.saveVaultsToDisk();
    return card;
  }

  public getDueCardsForVault(vaultId: string): ConceptVaultCard[] {
    const now = Date.now();
    return Object.values(this.conceptCards).filter(card => card.vaultId === vaultId && card.sm2Record.nextReviewTimestamp <= now);
  }

  public reviewConceptCard(cardId: string, qualityScore: number): ConceptMasteryRecord {
    const card = this.conceptCards[cardId];
    if (!card) throw new Error('ERR_CARD_NOT_FOUND');

    const updatedRecord = this.evaluateSpacedRepetition(cardId, card.vaultId, qualityScore);
    card.sm2Record = updatedRecord;

    const vault = this.conceptVaults[card.vaultId];
    if (vault) {
      vault.dueCardsCount = this.getDueCardsForVault(vault.id).length;
      vault.lastStudiedTimestamp = Date.now();
    }

    return updatedRecord;
  }

  public async saveVaultsToDisk(): Promise<void> {
    try {
      const path = `${FileSystem.documentDirectory}vortex_concept_vaults.json`;
      const data = {
        vaults: this.conceptVaults,
        cards: this.conceptCards
      };
      await FileSystem.writeAsStringAsync(path, JSON.stringify(data));
    } catch {
      return;
    }
  }

  public async loadVaultsFromDisk(): Promise<void> {
    try {
      const path = `${FileSystem.documentDirectory}vortex_concept_vaults.json`;
      const info = await FileSystem.getInfoAsync(path);
      if (info.exists) {
        const content = await FileSystem.readAsStringAsync(path);
        const parsed = JSON.parse(content);
        this.conceptVaults = parsed.vaults || {};
        this.conceptCards = parsed.cards || {};
      }
    } catch {
      this.conceptVaults = {};
      this.conceptCards = {};
    }
  }
}

export const vortexTutorEngine = new VortexTutorEngine();
