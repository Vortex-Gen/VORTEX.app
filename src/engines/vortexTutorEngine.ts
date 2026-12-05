import { generateVortexStream } from './vortexLlmRouter';
import { ConceptCard, getDueConceptCards, upsertConceptCard } from '../db/vortexSqliteRag';

export type AcademicStream =
  | 'CSE_CORE'
  | 'DATA_STRUCTURES'
  | 'DIGITAL_ELECTRONICS'
  | 'COMPUTER_NETWORKS'
  | 'OPERATING_SYSTEMS'
  | 'OOP_CPP_PYTHON'
  | 'ENGINEERING_MATH';

export type MindMapLayoutMode = 'HIERARCHY_TREE' | 'PIPELINE_FLOW' | 'CYCLE_LOOP' | 'COMPARE_MATRIX';

export interface TutorSolution {
  id: string;
  subject: string;
  problem: string;
  given: string;
  formulaOrLogic: string;
  stepByStep: string;
  finalAnswer: string;
  shortcut: string;
  offlineVerificationNote: string;
  rawMarkdown: string;
  createdAt: number;
}

export interface VivaTurnMessage {
  role: 'examiner' | 'student';
  text: string;
  scoreDelta?: number;
  hintUsed?: boolean;
  timestamp: number;
}

export interface VivaSessionState {
  id: string;
  stream: AcademicStream;
  topic: string;
  difficulty: 'BASIC' | 'INTERMEDIATE' | 'VIVA_HARD';
  turnCount: number;
  maxTurns: number;
  hintsGiven: number;
  runningScore: number;
  currentQuestion: string;
  history: VivaTurnMessage[];
  weakAreas: string[];
  strongAreas: string[];
  completed: boolean;
}

export interface StudyDeckSummary {
  dueNow: number;
  masteredCount: number;
  learningCount: number;
  averageEase: number;
}

export const STREAM_CURRICULUM_TOPICS: Record<AcademicStream, string[]> = {
  CSE_CORE: [
    'Von Neumann Architecture & Instruction Cycle',
    'Cache Mapping: Direct, Associative & Set-Associative',
    'Pipelining Hazards & Branch Prediction',
    'RISC vs CISC Processor Design',
  ],
  DATA_STRUCTURES: [
    'AVL Tree LL, RR, LR & RL Rotations',
    'Dijkstra Shortest Path & Min-Heap Complexity',
    'B-Trees & B+ Trees in Database Indexing',
    'Topological Sort & Strongly Connected Components',
  ],
  DIGITAL_ELECTRONICS: [
    'JK, D & T Flip-Flop Excitation Tables',
    'Synchronous vs Asynchronous Ripple Counters',
    '4-Variable Karnaugh Map Minimization',
    'Shift Registers: SISO, SIPO, PISO & PIPO',
  ],
  COMPUTER_NETWORKS: [
    'TCP 3-Way Handshake & Sliding Window Flow Control',
    'IPv4 Subnetting, CIDR & VLSM Calculation',
    'OSPF Link-State vs BGP Path-Vector Routing',
    'TLS 1.3 Handshake & Public Key Cryptography',
  ],
  OPERATING_SYSTEMS: [
    'Deadlock Prevention & Banker Safety Algorithm',
    'Page Replacement: FIFO, LRU & Optimal Comparison',
    'CPU Scheduling: SRTF, Round Robin & Multilevel Queue',
    'Semaphores, Mutex & Producer-Consumer Synchronization',
  ],
  OOP_CPP_PYTHON: [
    'Virtual Functions, VTable & Runtime Polymorphism',
    'Design Patterns: Singleton, Factory, Observer & Strategy',
    'Python Generators, Decorators & Memory Management',
    'RAII, Smart Pointers & Move Semantics in C++',
  ],
  ENGINEERING_MATH: [
    'Laplace & Inverse Laplace Transforms',
    'Eigenvalues, Eigenvectors & Cayley-Hamilton Theorem',
    'Fourier Series Expansion for Periodic Functions',
    'First-Order & Higher-Order Linear Differential Equations',
  ],
};

export function runOfflineEngineeringCheck(problemText: string): string {
  const trimmed = problemText.trim();

  const baseMatch = trimmed.match(
    /(?:convert|base)\s+([0-9a-fA-F]+)\s*(?:\(?(?:base\s*)?(2|8|10|16)\)?)?\s+(?:to|into)\s+(?:base\s*)?(2|8|10|16|binary|octal|decimal|hex)/i
  );
  if (baseMatch) {
    const rawNum = baseMatch[1];
    const fromBase = Number(baseMatch[2] || 10);
    const toRaw = baseMatch[3].toLowerCase();
    const toBase =
      toRaw === 'binary'
        ? 2
        : toRaw === 'octal'
        ? 8
        : toRaw === 'decimal'
        ? 10
        : toRaw === 'hex'
        ? 16
        : Number(toRaw);

    const parsed = parseInt(rawNum, fromBase);
    if (!Number.isNaN(parsed) && [2, 8, 10, 16].includes(toBase)) {
      return `Verified Base-${fromBase} (${rawNum.toUpperCase()}) = Base-${toBase} (${parsed
        .toString(toBase)
        .toUpperCase()})`;
    }
  }

  const cidrMatch = trimmed.match(/(\d{1,3}(?:\.\d{1,3}){3})\/(\d{1,2})/);
  if (cidrMatch) {
    const octets = cidrMatch[1].split('.').map(Number);
    const prefix = Number(cidrMatch[2]);
    if (octets.every((o) => o >= 0 && o <= 255) && prefix >= 0 && prefix <= 32) {
      const ipInt =
        (((octets[0] << 24) | (octets[1] << 16) | (octets[2] << 8) | octets[3]) >>> 0);
      const maskInt = prefix === 0 ? 0 : ((0xffffffff << (32 - prefix)) >>> 0);
      const netInt = (ipInt & maskInt) >>> 0;
      const bcastInt = (netInt | (~maskInt >>> 0)) >>> 0;
      const toIp = (n: number) =>
        [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
      const usableHosts = prefix >= 31 ? (prefix === 32 ? 1 : 2) : Math.pow(2, 32 - prefix) - 2;
      return `Verified CIDR /${prefix}: Network=${toIp(netInt)}, Broadcast=${toIp(
        bcastInt
      )}, Mask=${toIp(maskInt)}, Usable Hosts=${usableHosts}`;
    }
  }

  const quadMatch = trimmed.match(
    /([+-]?\d*)\s*x\^2\s*([+-]\s*\d*)\s*x\s*([+-]\s*\d+)\s*=\s*0/i
  );
  if (quadMatch) {
    const parseCoeff = (s: string, fallback: number) => {
      const clean = s.replace(/\s+/g, '');
      if (clean === '' || clean === '+') return fallback;
      if (clean === '-') return -fallback;
      return Number(clean);
    };
    const a = parseCoeff(quadMatch[1], 1);
    const b = parseCoeff(quadMatch[2], 1);
    const c = parseCoeff(quadMatch[3], 0);
    if (a !== 0 && !Number.isNaN(a) && !Number.isNaN(b) && !Number.isNaN(c)) {
      const disc = b * b - 4 * a * c;
      if (disc >= 0) {
        const r1 = ((-b + Math.sqrt(disc)) / (2 * a)).toFixed(4);
        const r2 = ((-b - Math.sqrt(disc)) / (2 * a)).toFixed(4);
        return `Verified Quadratic Roots: D=${disc}, x1=${r1}, x2=${r2}`;
      } else {
        const real = (-b / (2 * a)).toFixed(4);
        const imag = (Math.sqrt(-disc) / (2 * a)).toFixed(4);
        return `Verified Complex Roots: D=${disc}, x=${real} +/- ${imag}i`;
      }
    }
  }

  const factCombMatch = trimmed.match(/(\d+)\s*([CP])\s*(\d+)/);
  if (factCombMatch) {
    const n = Number(factCombMatch[1]);
    const op = factCombMatch[2];
    const r = Number(factCombMatch[3]);
    if (n >= r && n <= 20 && r >= 0) {
      const fact = (k: number): number => (k <= 1 ? 1 : k * fact(k - 1));
      const perm = fact(n) / fact(n - r);
      const val = op === 'P' ? perm : perm / fact(r);
      return `Verified ${n}${op}${r} = ${val}`;
    }
  }

  return '';
}

function extractMarkdownSection(source: string, header: string, stopHeaders: string[]): string {
  const start = source.indexOf(header);
  if (start === -1) return '';
  const body = source.slice(start + header.length);
  let cut = body.length;
  for (const stop of stopHeaders) {
    const idx = body.indexOf(stop);
    if (idx !== -1 && idx < cut) {
      cut = idx;
    }
  }
  return body.slice(0, cut).trim();
}

export async function solveDoubtStructured(
  problemText: string,
  subject: string,
  onStream: (partial: string) => void
): Promise<TutorSolution> {
  const offlineCheck = runOfflineEngineeringCheck(problemText);

  const sys = [
    'You are VORTEX Engineering & Academic Tutor.',
    'Produce a clear, exam-ready step-by-step solution using these EXACT 5 bold headers:',
    '**Given:**',
    '**Formula/Logic:**',
    '**Step-by-Step:**',
    '**Final Answer:**',
    '**Shortcut:**',
    'Rules:',
    '- Be concise, accurate, and show intermediate arithmetic or state transitions.',
    '- Never include code comments (no // or /* */).',
    offlineCheck ? `- Cross-check your final result against this verified calculation: ${offlineCheck}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const res = await generateVortexStream({
    systemInstruction: sys,
    messages: [
      {
        role: 'user',
        text: `Subject: ${subject}\nQuestion:\n${problemText.trim()}`,
      },
    ],
    onToken: (acc) => onStream(acc),
  });

  const given = extractMarkdownSection(res.text, '**Given:**', ['**Formula/Logic:**']);
  const formulaOrLogic = extractMarkdownSection(res.text, '**Formula/Logic:**', ['**Step-by-Step:**']);
  const stepByStep = extractMarkdownSection(res.text, '**Step-by-Step:**', ['**Final Answer:**']);
  const finalAnswer = extractMarkdownSection(res.text, '**Final Answer:**', ['**Shortcut:**']);
  const shortcut = extractMarkdownSection(res.text, '**Shortcut:**', []);

  return {
    id: `sol_${Date.now()}`,
    subject,
    problem: problemText.trim(),
    given,
    formulaOrLogic,
    stepByStep,
    finalAnswer,
    shortcut,
    offlineVerificationNote: offlineCheck,
    rawMarkdown: res.text,
    createdAt: Date.now(),
  };
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildFallbackDiagramSvg(topic: string, layout: MindMapLayoutMode): string {
  const title = escapeXml(topic.slice(0, 34) || 'Engineering Concept');

  if (layout === 'PIPELINE_FLOW') {
    const stages = ['Input / Trigger', 'Core Processing', 'State Transition', 'Verified Output'];
    const boxes = stages
      .map((st, idx) => {
        const x = 35 + idx * 170;
        const arrow =
          idx < stages.length - 1
            ? `<line x1="${x + 145}" y1="210" x2="${x + 170}" y2="210" stroke="#38BDF8" stroke-width="2.5"/>`
            : '';
        return `
          <rect x="${x}" y="170" width="145" height="80" rx="14" fill="#0A0D14" stroke="#38BDF8" stroke-width="1.8"/>
          <text x="${x + 72}" y="205" fill="#38BDF8" font-size="11" font-weight="bold" text-anchor="middle">STAGE 0${idx + 1}</text>
          <text x="${x + 72}" y="226" fill="#F8FAFC" font-size="12" text-anchor="middle">${escapeXml(st)}</text>
          ${arrow}
        `;
      })
      .join('');

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 420">
      <rect width="720" height="420" rx="18" fill="#000000" stroke="#1E293B" stroke-width="2"/>
      <text x="360" y="54" fill="#F8FAFC" font-size="18" font-weight="bold" text-anchor="middle">${title}</text>
      <text x="360" y="78" fill="#64748B" font-size="12" text-anchor="middle">SEQUENTIAL EXECUTION PIPELINE</text>
      ${boxes}
    </svg>`;
  }

  if (layout === 'CYCLE_LOOP') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 420">
      <rect width="720" height="420" rx="18" fill="#000000" stroke="#1E293B" stroke-width="2"/>
      <circle cx="360" cy="220" r="120" fill="none" stroke="#1E293B" stroke-width="3" stroke-dasharray="8 6"/>
      <rect x="250" y="34" width="220" height="46" rx="12" fill="#0A0D14" stroke="#38BDF8" stroke-width="2"/>
      <text x="360" y="62" fill="#F8FAFC" font-size="14" font-weight="bold" text-anchor="middle">${title}</text>
      <rect x="275" y="105" width="170" height="44" rx="10" fill="#0F172A" stroke="#38BDF8"/>
      <text x="360" y="132" fill="#E2E8F0" font-size="12" text-anchor="middle">1. Initialize State</text>
      <rect x="465" y="200" width="170" height="44" rx="10" fill="#0F172A" stroke="#A78BFA"/>
      <text x="550" y="227" fill="#E2E8F0" font-size="12" text-anchor="middle">2. Evaluate Condition</text>
      <rect x="275" y="310" width="170" height="44" rx="10" fill="#0F172A" stroke="#34D399"/>
      <text x="360" y="337" fill="#E2E8F0" font-size="12" text-anchor="middle">3. Update &amp; Commit</text>
      <rect x="85" y="200" width="170" height="44" rx="10" fill="#0F172A" stroke="#FBBF24"/>
      <text x="170" y="227" fill="#E2E8F0" font-size="12" text-anchor="middle">4. Feedback Loop</text>
    </svg>`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 420">
    <rect width="720" height="420" rx="18" fill="#000000" stroke="#1E293B" stroke-width="2"/>
    <rect x="220" y="28" width="280" height="54" rx="14" fill="#0A0D14" stroke="#38BDF8" stroke-width="2"/>
    <text x="360" y="60" fill="#F8FAFC" font-size="15" font-weight="bold" text-anchor="middle">${title}</text>
    <line x1="360" y1="82" x2="140" y2="165" stroke="#38BDF8" stroke-width="2"/>
    <line x1="360" y1="82" x2="360" y2="165" stroke="#A78BFA" stroke-width="2"/>
    <line x1="360" y1="82" x2="580" y2="165" stroke="#34D399" stroke-width="2"/>
    <rect x="45" y="165" width="190" height="52" rx="12" fill="#0A0D14" stroke="#38BDF8"/>
    <text x="140" y="196" fill="#E2E8F0" font-size="12" text-anchor="middle">Architecture &amp; Rules</text>
    <rect x="265" y="165" width="190" height="52" rx="12" fill="#0A0D14" stroke="#A78BFA"/>
    <text x="360" y="196" fill="#E2E8F0" font-size="12" text-anchor="middle">Time / Space Complexity</text>
    <rect x="485" y="165" width="190" height="52" rx="12" fill="#0A0D14" stroke="#34D399"/>
    <text x="580" y="196" fill="#E2E8F0" font-size="12" text-anchor="middle">Edge Cases &amp; Applications</text>
    <rect x="120" y="285" width="480" height="64" rx="14" fill="#05070B" stroke="#1E293B"/>
    <text x="360" y="322" fill="#94A3B8" font-size="12" text-anchor="middle">Key Exam Takeaway: Verify invariants, boundary conditions &amp; complexity bounds</text>
  </svg>`;
}

export async function generateSvgMindMap(
  topic: string,
  layoutMode: MindMapLayoutMode = 'HIERARCHY_TREE'
): Promise<string> {
  const sys = [
    'You generate crisp, pure-OLED dark-mode SVG technical diagrams.',
    'Requirements:',
    '- Root tag MUST be <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 420">.',
    '- Background rect: fill="#000000" stroke="#1E293B".',
    '- Node boxes: fill="#0A0D14" with stroke="#38BDF8", "#A78BFA", or "#34D399" and rx="12".',
    '- Text: fill="#F8FAFC" or "#CBD5E1", clean font-size 11-15, never overflowing box width.',
    `- Layout style requested: ${layoutMode}.`,
    '- Output ONLY raw <svg>...</svg> XML without markdown fences or comments.',
  ].join('\n');

  try {
    const res = await generateVortexStream({
      systemInstruction: sys,
      messages: [{ role: 'user', text: `Create a detailed ${layoutMode} diagram for: ${topic}` }],
      onToken: () => {},
    });

    const match = res.text.match(/<svg[\s\S]*?<\/svg>/i);
    if (match && match[0].includes('<text')) {
      return match[0];
    }
  } catch {}

  return buildFallbackDiagramSvg(topic, layoutMode);
}

export function createInitialVivaSession(
  stream: AcademicStream,
  topic: string,
  difficulty: VivaSessionState['difficulty'] = 'INTERMEDIATE'
): VivaSessionState {
  return {
    id: `viva_${Date.now()}`,
    stream,
    topic: topic.trim(),
    difficulty,
    turnCount: 0,
    maxTurns: 5,
    hintsGiven: 0,
    runningScore: 0,
    currentQuestion: '',
    history: [],
    weakAreas: [],
    strongAreas: [],
    completed: false,
  };
}

export async function advanceVivaTurn(
  state: VivaSessionState,
  studentReply: string
): Promise<VivaSessionState> {
  const updatedHistory: VivaTurnMessage[] = [...state.history];
  const weakAreas = [...state.weakAreas];
  const strongAreas = [...state.strongAreas];
  let scoreDelta = 0;

  if (studentReply.trim().length > 0) {
    const cleanReply = studentReply.trim();
    updatedHistory.push({
      role: 'student',
      text: cleanReply,
      timestamp: Date.now(),
    });

    if (cleanReply.length >= 45) {
      scoreDelta = 2;
      strongAreas.push(`Turn ${state.turnCount}: Detailed technical reasoning`);
    } else if (cleanReply.length >= 18) {
      scoreDelta = 1;
    } else {
      weakAreas.push(`Turn ${state.turnCount}: Short or incomplete explanation`);
    }
  }

  const nextTurn = state.turnCount + 1;
  const sys = [
    'You are an Engineering Practical Lab & Oral Viva Examiner.',
    `Stream: ${state.stream} | Difficulty: ${state.difficulty}`,
    'Rules:',
    '1. Ask ONE focused, practical cross-question per turn.',
    '2. If the student answer was weak or hesitant, give a progressive conceptual HINT first, then ask a follow-up check.',
    '3. Keep responses crisp (under 90 words) with bold emphasis on key terms.',
    `4. On turn ${state.maxTurns}, provide a structured Weakness & Readiness Summary and end with [VIVA_DONE].`,
  ].join('\n');

  const transcript = updatedHistory
    .map((m) => `${m.role.toUpperCase()}: ${m.text}`)
    .join('\n');

  const prompt =
    transcript.length === 0
      ? `Begin Oral Viva on "${state.topic}" with Question 1 of ${state.maxTurns}.`
      : `Topic: ${state.topic}\nNext Turn: ${nextTurn}/${state.maxTurns}\nConversation:\n${transcript}`;

  const res = await generateVortexStream({
    systemInstruction: sys,
    messages: [{ role: 'user', text: prompt }],
    onToken: () => {},
  });

  const rawOut = res.text.trim();
  const isDone = rawOut.includes('[VIVA_DONE]') || nextTurn >= state.maxTurns;
  const cleanExaminerText = rawOut.replace(/\[VIVA_DONE\]/g, '').trim();
  const hintTriggered = /\bhint\b/i.test(cleanExaminerText);

  updatedHistory.push({
    role: 'examiner',
    text: cleanExaminerText,
    scoreDelta,
    hintUsed: hintTriggered,
    timestamp: Date.now(),
  });

  return {
    ...state,
    turnCount: nextTurn,
    hintsGiven: hintTriggered ? state.hintsGiven + 1 : state.hintsGiven,
    runningScore: Math.min(state.maxTurns * 2, state.runningScore + scoreDelta),
    currentQuestion: cleanExaminerText,
    history: updatedHistory,
    weakAreas,
    strongAreas,
    completed: isDone,
  };
}

export async function reviewConceptSm2(
  card: ConceptCard,
  quality: 0 | 3 | 4 | 5
): Promise<ConceptCard> {
  let repetitions = card.repetitions;
  let intervalDays = card.intervalDays;
  let easeFactor = card.easeFactor;

  if (quality < 3) {
    repetitions = 0;
    intervalDays = 1;
  } else {
    if (repetitions === 0) intervalDays = 1;
    else if (repetitions === 1) intervalDays = 6;
    else intervalDays = Math.round(intervalDays * easeFactor);
    repetitions += 1;
  }

  easeFactor = Math.max(
    1.3,
    easeFactor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02))
  );

  const updated: ConceptCard = {
    ...card,
    repetitions,
    intervalDays,
    easeFactor: Number(easeFactor.toFixed(2)),
    nextReviewAt: Date.now() + intervalDays * 24 * 60 * 60 * 1000,
  };
  await upsertConceptCard(updated);
  return updated;
}

export async function getStudyVaultSummary(): Promise<StudyDeckSummary> {
  const due = await getDueConceptCards(Date.now());
  const futureWindow = await getDueConceptCards(Date.now() + 3650 * 24 * 60 * 60 * 1000);
  const masteredCount = futureWindow.filter((c) => c.repetitions >= 3).length;
  const learningCount = Math.max(0, futureWindow.length - masteredCount);
  const avgEase =
    futureWindow.length > 0
      ? futureWindow.reduce((acc, c) => acc + c.easeFactor, 0) / futureWindow.length
      : 2.5;

  return {
    dueNow: due.length,
    masteredCount,
    learningCount,
    averageEase: Number(avgEase.toFixed(2)),
  };
}

export async function generateExamRevisionSheet(
  stream: AcademicStream,
  topic: string
): Promise<string> {
  const sys = [
    'You are VORTEX Exam Rapid-Revision Compiler.',
    'Create a high-density last-minute exam cheat sheet with:',
    '1. **Core Definitions & Invariants**',
    '2. **Key Formulas / Time-Space Complexities**',
    '3. **Top 3 Viva Questions & Crisp Answers**',
    '4. **Common Exam Traps to Avoid**',
    'Zero code comments. Use clean Markdown bolding and tables/lists.',
  ].join('\n');

  const res = await generateVortexStream({
    systemInstruction: sys,
    messages: [{ role: 'user', text: `Stream: ${stream}\nTopic: ${topic}` }],
    onToken: () => {},
  });

  return res.text.trim();
}

export interface TruthTableRow {
  inputs: Record<string, number>;
  output: number;
}

export interface BooleanEvaluationReport {
  variables: string[];
  rows: TruthTableRow[];
  minterms: number[];
  maxterms: number[];
  canonicalSop: string;
  canonicalPos: string;
}

export function evaluateBooleanExpression(rawExpr: string): BooleanEvaluationReport | null {
  const cleaned = rawExpr
    .replace(/\bAND\b/gi, '&&')
    .replace(/\bOR\b/gi, '||')
    .replace(/\bNOT\s*\(/gi, '!(')
    .replace(/\bNOT\s+([A-Da-d])/gi, (_, v) => `!${v.toUpperCase()}`)
    .replace(/\b([a-d])\b/g, (m) => m.toUpperCase())
    .replace(/([A-D])'/g, '!$1')
    .replace(/\./g, '&&')
    .replace(/\+/g, '||')
    .replace(/\*/g, '&&')
    .replace(/([A-D\)])\s*(?=[A-D!\(])/g, '$1 && ')
    .trim();

  const varSet = new Set<string>();
  for (const ch of cleaned) {
    if (['A', 'B', 'C', 'D'].includes(ch)) {
      varSet.add(ch);
    }
  }
  const variables = Array.from(varSet).sort();
  if (variables.length === 0 || variables.length > 4) {
    return null;
  }

  const totalRows = 1 << variables.length;
  const rows: TruthTableRow[] = [];
  const minterms: number[] = [];
  const maxterms: number[] = [];

  for (let mask = 0; mask < totalRows; mask++) {
    const inputs: Record<string, number> = {};
    let evalExpr = cleaned;

    variables.forEach((v, idx) => {
      const bitPos = variables.length - 1 - idx;
      const bitVal = (mask >> bitPos) & 1;
      inputs[v] = bitVal;
      evalExpr = evalExpr.replace(new RegExp(`\\b${v}\\b`, 'g'), bitVal === 1 ? 'true' : 'false');
    });

    evalExpr = evalExpr.replace(/true\s*false/g, 'true && false').replace(/false\s*true/g, 'false && true');

    let outBit = 0;
    try {
      const res = Boolean(new Function(`return (${evalExpr});`)());
      outBit = res ? 1 : 0;
    } catch {
      return null;
    }

    rows.push({ inputs, output: outBit });
    if (outBit === 1) minterms.push(mask);
    else maxterms.push(mask);
  }

  const sopTerms = minterms.map((m) =>
    variables
      .map((v, idx) => {
        const bit = (m >> (variables.length - 1 - idx)) & 1;
        return bit === 1 ? v : `${v}'`;
      })
      .join('')
  );

  const posTerms = maxterms.map(
    (m) =>
      `(${variables
        .map((v, idx) => {
          const bit = (m >> (variables.length - 1 - idx)) & 1;
          return bit === 0 ? v : `${v}'`;
        })
        .join('+')})`
  );

  return {
    variables,
    rows,
    minterms,
    maxterms,
    canonicalSop: sopTerms.length > 0 ? sopTerms.join(' + ') : '0',
    canonicalPos: posTerms.length > 0 ? posTerms.join(' . ') : '1',
  };
}

export interface NumericalIntegrationResult {
  method: 'TRAPEZOIDAL' | 'SIMPSON_1_3' | 'SIMPSON_3_8';
  a: number;
  b: number;
  n: number;
  h: number;
  table: Array<{ index: number; x: number; fx: number; weight: number; weightedFx: number }>;
  integralValue: number;
}

export function computeNumericalIntegration(
  exprFx: string,
  a: number,
  b: number,
  n: number,
  method: NumericalIntegrationResult['method']
): NumericalIntegrationResult | null {
  if (n <= 0 || !Number.isFinite(a) || !Number.isFinite(b) || a === b) return null;
  const safeN =
    method === 'SIMPSON_1_3' && n % 2 !== 0
      ? n + 1
      : method === 'SIMPSON_3_8' && n % 3 !== 0
      ? n + (3 - (n % 3))
      : n;

  const jsMathExpr = exprFx
    .replace(/\^/g, '**')
    .replace(/\bsin\b/g, 'Math.sin')
    .replace(/\bcos\b/g, 'Math.cos')
    .replace(/\btan\b/g, 'Math.tan')
    .replace(/\blog\b/g, 'Math.log')
    .replace(/\bexp\b/g, 'Math.exp')
    .replace(/\bsqrt\b/g, 'Math.sqrt');

  let fn: (x: number) => number;
  try {
    fn = new Function('x', `return Number(${jsMathExpr});`) as (x: number) => number;
    const probe = fn(a);
    if (!Number.isFinite(probe)) return null;
  } catch {
    return null;
  }

  const h = (b - a) / safeN;
  const table: NumericalIntegrationResult['table'] = [];
  let weightedSum = 0;

  for (let i = 0; i <= safeN; i++) {
    const x = Number((a + i * h).toFixed(6));
    const fx = Number(fn(x).toFixed(6));
    let weight = 1;

    if (i === 0 || i === safeN) {
      weight = 1;
    } else if (method === 'TRAPEZOIDAL') {
      weight = 2;
    } else if (method === 'SIMPSON_1_3') {
      weight = i % 2 === 1 ? 4 : 2;
    } else {
      weight = i % 3 === 0 ? 2 : 3;
    }

    const weightedFx = Number((weight * fx).toFixed(6));
    weightedSum += weightedFx;
    table.push({ index: i, x, fx, weight, weightedFx });
  }

  const factor =
    method === 'TRAPEZOIDAL' ? h / 2 : method === 'SIMPSON_1_3' ? h / 3 : (3 * h) / 8;

  return {
    method,
    a,
    b,
    n: safeN,
    h: Number(h.toFixed(6)),
    table,
    integralValue: Number((factor * weightedSum).toFixed(6)),
  };
}

export interface Matrix3x3Analysis {
  determinant: number;
  trace: number;
  isInvertible: boolean;
  transpose: number[][];
  inverse: number[][] | null;
}

export function analyzeMatrix3x3(m: number[][]): Matrix3x3Analysis | null {
  if (m.length !== 3 || m.some((r) => r.length !== 3)) return null;

  const [a, b, c] = m[0];
  const [d, e, f] = m[1];
  const [g, h, i] = m[2];

  const c00 = e * i - f * h;
  const c01 = -(d * i - f * g);
  const c02 = d * h - e * g;

  const c10 = -(b * i - c * h);
  const c11 = a * i - c * g;
  const c12 = -(a * h - b * g);

  const c20 = b * f - c * e;
  const c21 = -(a * f - c * d);
  const c22 = a * e - b * d;

  const det = a * c00 + b * c01 + c * c02;
  const trace = a + e + i;
  const transpose = [
    [a, d, g],
    [b, e, h],
    [c, f, i],
  ];

  if (Math.abs(det) < 1e-9) {
    return {
      determinant: 0,
      trace: Number(trace.toFixed(4)),
      isInvertible: false,
      transpose,
      inverse: null,
    };
  }

  const adjugate = [
    [c00, c10, c20],
    [c01, c11, c21],
    [c02, c12, c22],
  ];

  const inverse = adjugate.map((row) =>
    row.map((val) => Number((val / det).toFixed(4)))
  );

  return {
    determinant: Number(det.toFixed(4)),
    trace: Number(trace.toFixed(4)),
    isInvertible: true,
    transpose,
    inverse,
  };
}

export function solveMasterTheorem(a: number, b: number, k: number): string {
  if (a < 1 || b <= 1 || k < 0) {
    return 'Invalid Master Theorem parameters: requires a >= 1, b > 1, k >= 0.';
  }
  const critExp = Math.log(a) / Math.log(b);
  const eps = 1e-4;
  if (critExp - k > eps) {
    return `Case 1 (Leaf-Heavy): log_${b}(${a}) = ${critExp.toFixed(3)} > ${k} => Theta(n^${critExp.toFixed(3)})`;
  }
  if (Math.abs(critExp - k) <= eps) {
    return `Case 2 (Balanced Tree): log_${b}(${a}) = ${k} => Theta(n^${k} log n)`;
  }
  return `Case 3 (Root-Heavy): log_${b}(${a}) = ${critExp.toFixed(3)} < ${k} => Theta(n^${k})`;
}
