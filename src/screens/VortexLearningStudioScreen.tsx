import * as ImagePicker from 'expo-image-picker';
import {
  BookOpen,
  Brain,
  Calculator,
  Camera,
  CheckCircle2,
  Eye,
  FileText,
  Layers,
  Mic,
  RotateCcw,
  Sparkles,
} from 'lucide-react-native';
import { generateVortexStream } from '../engines/vortexLlmRouter';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  NativeModules,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SvgXml } from 'react-native-svg';
import { VortexRichBlocks } from '../components/VortexRichBlocks';
import { ConceptCard, getDueConceptCards, upsertConceptCard } from '../db/vortexSqliteRag';
import {
  AcademicStream,
  advanceVivaTurn,
  analyzeMatrix3x3,
  BooleanEvaluationReport,
  computeNumericalIntegration,
  createInitialVivaSession,
  evaluateBooleanExpression,
  generateExamRevisionSheet,
  generateSvgMindMap,
  getStudyVaultSummary,
  MindMapLayoutMode,
  NumericalIntegrationResult,
  reviewConceptSm2,
  runOfflineEngineeringCheck,
  solveDoubtStructured,
  solveMasterTheorem,
  STREAM_CURRICULUM_TOPICS,
  StudyDeckSummary,
  VivaSessionState,
} from '../engines/vortexTutorEngine';

type LearningTab = 'DOUBT' | 'MINDMAP' | 'VIVA' | 'CALC_LAB' | 'VAULT';
type CalcMode = 'BOOLEAN' | 'INTEGRATION' | 'MATRIX_3X3' | 'MASTER_THEOREM';

const STREAMS: AcademicStream[] = [
  'CSE_CORE',
  'DATA_STRUCTURES',
  'DIGITAL_ELECTRONICS',
  'COMPUTER_NETWORKS',
  'OPERATING_SYSTEMS',
  'OOP_CPP_PYTHON',
  'ENGINEERING_MATH',
];

const DIAGRAM_MODES: MindMapLayoutMode[] = ['HIERARCHY_TREE', 'PIPELINE_FLOW', 'CYCLE_LOOP'];

export const VortexLearningStudioScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState<LearningTab>('DOUBT');
  const [selectedStream, setSelectedStream] = useState<AcademicStream>('DATA_STRUCTURES');
  const [problemInput, setProblemInput] = useState('');
  const [solutionMarkdown, setSolutionMarkdown] = useState('');
  const [offlineCheckNote, setOfflineCheckNote] = useState('');
  const [revisionSheetMd, setRevisionSheetMd] = useState('');

  const [diagramMode, setDiagramMode] = useState<MindMapLayoutMode>('HIERARCHY_TREE');
  const [diagramTopic, setDiagramTopic] = useState('AVL Tree LL, RR, LR & RL Rotations');
  const [svgDiagram, setSvgDiagram] = useState<string | null>(null);

  const [vivaDifficulty, setVivaDifficulty] = useState<VivaSessionState['difficulty']>('INTERMEDIATE');
  const [vivaTopic, setVivaTopic] = useState('AVL Tree LL, RR, LR & RL Rotations');
  const [vivaSession, setVivaSession] = useState<VivaSessionState | null>(null);
  const [vivaStudentAnswer, setVivaStudentAnswer] = useState('');

  const [calcMode, setCalcMode] = useState<CalcMode>('BOOLEAN');
  const [boolExpr, setBoolExpr] = useState("(A && B) || (!C && A)");
  const [boolReport, setBoolReport] = useState<BooleanEvaluationReport | null>(null);

  const [intExpr, setIntExpr] = useState('x^2 + 2*x + 1');
  const [intLower, setIntLower] = useState('0');
  const [intUpper, setIntUpper] = useState('2');
  const [intSubdivisions, setIntSubdivisions] = useState('4');
  const [intMethod, setIntMethod] = useState<NumericalIntegrationResult['method']>('SIMPSON_1_3');
  const [intResult, setIntResult] = useState<NumericalIntegrationResult | null>(null);

  const [matrixCells, setMatrixCells] = useState<string[]>([
    '2', '1', '1',
    '1', '3', '2',
    '1', '0', '0',
  ]);
  const [matrixSummary, setMatrixSummary] = useState<string>('');

  const [masterA, setMasterA] = useState('2');
  const [masterB, setMasterB] = useState('2');
  const [masterK, setMasterK] = useState('1');
  const [masterOutput, setMasterOutput] = useState<string>('');

  const [dueCards, setDueCards] = useState<ConceptCard[]>([]);
  const [deckSummary, setDeckSummary] = useState<StudyDeckSummary | null>(null);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string>('');

  const refreshStudyVault = useCallback(async () => {
    const [cards, summary] = await Promise.all([
      getDueConceptCards(Date.now()),
      getStudyVaultSummary(),
    ]);
    setDueCards(cards);
    setDeckSummary(summary);
  }, []);

  useEffect(() => {
    refreshStudyVault();
  }, [refreshStudyVault]);

  const handleSelectTopicPreset = (topic: string) => {
    setDiagramTopic(topic);
    setVivaTopic(topic);
    if (!problemInput.trim()) {
      setProblemInput(`Explain ${topic} with key rules, complexity, and an exam example.`);
    }
  };

  const handlePhotoDoubt = async (fromCamera = false) => {
    if (fromCamera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return;
    }
    const res = fromCamera
      ? await ImagePicker.launchCameraAsync({ base64: true, quality: 0.8 })
      : await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ImagePicker.MediaTypeOptions.Images,
          base64: true,
          quality: 0.8,
        });
    if (res.canceled || !res.assets?.[0]?.base64) return;
    setBusyLabel('Reading & solving question photo via Gemini Vision...');
    setRevisionSheetMd('');
    try {
      const out = await generateVortexStream({
        messages: [
          {
            role: 'user',
            text: `Subject: ${selectedStream}\nSolve the problem shown in this image step-by-step using **Given:**, **Formula/Logic:**, **Step-by-Step:**, **Final Answer:**, **Shortcut:**.`,
          },
        ],
        inlineImages: [{ base64: res.assets[0].base64, mimeType: 'image/jpeg' }],
        onToken: (acc) => setSolutionMarkdown(acc),
      });
      setSolutionMarkdown(out.text);
      await upsertConceptCard({
        id: `concept_${Date.now()}`,
        subject: selectedStream,
        topic: 'Photo Doubt Lens',
        prompt: `Visual problem (${selectedStream})`,
        answer: out.text.slice(0, 360),
        easeFactor: 2.5,
        intervalDays: 1,
        repetitions: 0,
        nextReviewAt: Date.now(),
      });
      await refreshStudyVault();
      setStatusBanner('Photo doubt solved & saved to Recall Vault');
    } catch (e: any) {
      setStatusBanner(`Photo solver error: ${e?.message}`);
    } finally {
      setBusyLabel(null);
    }
  };

  const handleReadScreenContext = async () => {
    setBusyLabel('Capturing screen text via Accessibility...');
    try {
      const rawJson = await NativeModules.VortexBridge?.dumpScreenTree?.();
      if (rawJson) {
        const parsed = JSON.parse(rawJson);
        const lines: string[] = (parsed.nodes || [])
          .map((n: any) => {
            const val = typeof n.text === 'string' ? n.text : typeof n.txt === 'string' ? n.txt : '';
            return val.trim();
          })
          .filter(Boolean);
        const joined = Array.from(new Set(lines)).join(' ').slice(0, 1400);
        if (joined.length > 0) {
          setProblemInput(joined);
          setStatusBanner(`Captured ${joined.length} chars from active screen`);
        } else {
          setStatusBanner('No text nodes captured from screen');
        }
      } else {
        setStatusBanner('Enable Vortex Accessibility Service for screen capture');
      }
    } catch (e: any) {
      setStatusBanner(`Screen capture error: ${e?.message}`);
    } finally {
      setBusyLabel(null);
    }
  };

  const handleSolveDoubt = async () => {
    if (!problemInput.trim()) return;
    setBusyLabel('Solving doubt step-by-step...');
    setRevisionSheetMd('');
    const localChk = runOfflineEngineeringCheck(problemInput);
    setOfflineCheckNote(localChk);
    try {
      const solved = await solveDoubtStructured(
        problemInput,
        selectedStream,
        (streamedText) => {
          setSolutionMarkdown(streamedText);
        }
      );
      setSolutionMarkdown(solved.rawMarkdown);
      await upsertConceptCard({
        id: `concept_${Date.now()}`,
        subject: selectedStream,
        topic: problemInput.trim().slice(0, 44),
        prompt: problemInput.trim().slice(0, 220),
        answer: (solved.finalAnswer || solved.stepByStep || solved.rawMarkdown).slice(0, 360),
        easeFactor: 2.5,
        intervalDays: 1,
        repetitions: 0,
        nextReviewAt: Date.now(),
      });
      await refreshStudyVault();
      setStatusBanner('Solved & saved to Spaced Recall Vault');
    } catch (e: any) {
      setStatusBanner(`Solver error: ${e?.message}`);
    } finally {
      setBusyLabel(null);
    }
  };

  const handleBuildRevisionSheet = async () => {
    const target = problemInput.trim() || diagramTopic;
    if (!target) return;
    setBusyLabel('Compiling exam revision sheet...');
    try {
      const sheet = await generateExamRevisionSheet(selectedStream, target);
      setRevisionSheetMd(sheet);
      setStatusBanner('Exam revision sheet compiled');
    } finally {
      setBusyLabel(null);
    }
  };

  const handleGenerateDiagram = async () => {
    const queryTopic = diagramTopic.trim() || problemInput.trim();
    if (!queryTopic) return;
    setBusyLabel(`Building ${diagramMode} SVG...`);
    try {
      const xml = await generateSvgMindMap(queryTopic, diagramMode);
      setSvgDiagram(xml);
      setStatusBanner(`Rendered ${diagramMode} diagram`);
    } finally {
      setBusyLabel(null);
    }
  };

  const handleVivaSubmit = async () => {
    if (!vivaTopic.trim()) return;
    setBusyLabel('Examiner evaluating...');
    try {
      const currentSession: VivaSessionState =
        !vivaSession || vivaSession.completed
          ? createInitialVivaSession(selectedStream, vivaTopic, vivaDifficulty)
          : vivaSession;

      const replyToSend = !vivaSession || vivaSession.completed ? '' : vivaStudentAnswer;
      const nextSession = await advanceVivaTurn(currentSession, replyToSend);
      setVivaSession(nextSession);
      setVivaStudentAnswer('');
      setStatusBanner(
        nextSession.completed
          ? `Viva finished — Score ${nextSession.runningScore}/${nextSession.maxTurns * 2}`
          : `Turn ${nextSession.turnCount}/${nextSession.maxTurns} active`
      );
    } finally {
      setBusyLabel(null);
    }
  };

  const handleEvalBoolean = () => {
    const report = evaluateBooleanExpression(boolExpr);
    setBoolReport(report);
    setStatusBanner(
      report
        ? `Truth table generated (${report.rows.length} rows, ${report.minterms.length} minterms)`
        : 'Use variables A-D with &&, ||, !, +, *'
    );
  };

  const handleEvalIntegration = () => {
    const a = parseFloat(intLower);
    const b = parseFloat(intUpper);
    const n = parseInt(intSubdivisions, 10) || 4;
    const res = computeNumericalIntegration(intExpr, a, b, n, intMethod);
    setIntResult(res);
    setStatusBanner(
      res ? `${res.method} Integral = ${res.integralValue}` : 'Check expression f(x) and limits a, b'
    );
  };

  const handleEvalMatrix = () => {
    const nums = matrixCells.map((v) => parseFloat(v) || 0);
    const grid = [
      [nums[0], nums[1], nums[2]],
      [nums[3], nums[4], nums[5]],
      [nums[6], nums[7], nums[8]],
    ];
    const analysis = analyzeMatrix3x3(grid);
    if (!analysis) return;
    const invText = analysis.inverse
      ? analysis.inverse.map((r) => `[${r.join(', ')}]`).join('\n')
      : 'Singular matrix (no inverse)';
    setMatrixSummary(
      `Det(A) = ${analysis.determinant} | Trace(A) = ${analysis.trace}\nInverse:\n${invText}`
    );
  };

  const handleEvalMaster = () => {
    const a = parseInt(masterA, 10) || 2;
    const b = parseInt(masterB, 10) || 2;
    const k = parseFloat(masterK) || 1;
    setMasterOutput(solveMasterTheorem(a, b, k));
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.scrollContent}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.streamStrip}>
        {STREAMS.map((st) => {
          const active = selectedStream === st;
          return (
            <Pressable
              key={st}
              onPress={() => setSelectedStream(st)}
              style={[styles.streamChip, active && styles.streamChipActive]}
            >
              <Text style={[styles.streamChipText, active && { color: '#000000' }]}>
                {st.replace(/_/g, ' ')}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.topicStrip}>
        {(STREAM_CURRICULUM_TOPICS[selectedStream] || []).map((tp) => (
          <Pressable
            key={tp}
            onPress={() => handleSelectTopicPreset(tp)}
            style={styles.topicPill}
          >
            <Text numberOfLines={1} style={styles.topicPillText}>
              {tp}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      <View style={styles.tabBar}>
        {(
          [
            { id: 'DOUBT', label: 'Doubt', icon: BookOpen },
            { id: 'MINDMAP', label: 'Flowchart', icon: Brain },
            { id: 'VIVA', label: 'Viva', icon: Mic },
            { id: 'CALC_LAB', label: 'Lab Calc', icon: Calculator },
            { id: 'VAULT', label: 'Recall', icon: Layers },
          ] as Array<{ id: LearningTab; label: string; icon: any }>
        ).map((tb) => {
          const IconComp = tb.icon;
          const active = activeTab === tb.id;
          return (
            <Pressable
              key={tb.id}
              onPress={() => setActiveTab(tb.id)}
              style={[styles.tabItem, active && styles.tabItemActive]}
            >
              <IconComp size={13} color={active ? '#000000' : '#94A3B8'} />
              <Text style={[styles.tabLabel, active && { color: '#000000' }]}>{tb.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {busyLabel ? (
        <View style={styles.busyCard}>
          <ActivityIndicator color="#38BDF8" size="small" />
          <Text style={styles.busyLabel}>{busyLabel}</Text>
        </View>
      ) : null}

      {statusBanner ? (
        <View style={styles.bannerCard}>
          <Text style={styles.bannerText}>{statusBanner}</Text>
        </View>
      ) : null}

      {activeTab === 'DOUBT' ? (
        <View style={styles.panelCard}>
          <View style={styles.rowBetween}>
            <Text style={styles.panelHeading}>DOUBT LENS & STEP SOLVER</Text>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <Pressable onPress={() => handlePhotoDoubt(true)} style={styles.miniActionBtn}>
                <Camera size={13} color="#34D399" />
                <Text style={[styles.miniActionText, { color: '#34D399' }]}>Cam</Text>
              </Pressable>
              <Pressable onPress={() => handlePhotoDoubt(false)} style={styles.miniActionBtn}>
                <Text style={[styles.miniActionText, { color: '#A78BFA' }]}>Gallery</Text>
              </Pressable>
              <Pressable onPress={handleReadScreenContext} style={styles.miniActionBtn}>
                <Eye size={13} color="#38BDF8" />
                <Text style={styles.miniActionText}>Screen OCR</Text>
              </Pressable>
            </View>
          </View>

          <TextInput
            value={problemInput}
            onChangeText={setProblemInput}
            placeholder="Enter engineering question, equation, CIDR, base conversion, or code concept..."
            placeholderTextColor="#64748B"
            multiline
            style={[styles.inputBox, { minHeight: 92 }]}
          />

          <View style={styles.rowGap}>
            <Pressable onPress={handleSolveDoubt} style={styles.primaryBtn}>
              <Sparkles size={15} color="#000000" />
              <Text style={styles.primaryBtnText}>Solve Step-by-Step</Text>
            </Pressable>

            <Pressable onPress={handleBuildRevisionSheet} style={styles.secondaryBtn}>
              <FileText size={15} color="#38BDF8" />
              <Text style={styles.secondaryBtnText}>Cheat Sheet</Text>
            </Pressable>
          </View>

          {offlineCheckNote ? (
            <View style={styles.verifiedBox}>
              <Text style={styles.verifiedText}>{offlineCheckNote}</Text>
            </View>
          ) : null}

          {solutionMarkdown ? (
            <View style={styles.outputSurface}>
              <VortexRichBlocks markdown={solutionMarkdown} />
            </View>
          ) : null}

          {revisionSheetMd ? (
            <View style={styles.outputSurface}>
              <Text style={styles.panelHeading}>RAPID EXAM REVISION SHEET</Text>
              <VortexRichBlocks markdown={revisionSheetMd} />
            </View>
          ) : null}
        </View>
      ) : null}

      {activeTab === 'MINDMAP' ? (
        <View style={styles.panelCard}>
          <Text style={styles.panelHeading}>SVG ARCHITECTURE & FLOWCHART STUDIO</Text>
          <View style={styles.rowGap}>
            {DIAGRAM_MODES.map((dm) => {
              const active = diagramMode === dm;
              return (
                <Pressable
                  key={dm}
                  onPress={() => setDiagramMode(dm)}
                  style={[styles.modePill, active && styles.modePillActive]}
                >
                  <Text style={[styles.modePillText, active && { color: '#000000' }]}>
                    {dm.replace(/_/g, ' ')}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <TextInput
            value={diagramTopic}
            onChangeText={setDiagramTopic}
            placeholder="Topic for SVG flowchart or mind map..."
            placeholderTextColor="#64748B"
            style={styles.inputBox}
          />

          <Pressable onPress={handleGenerateDiagram} style={styles.primaryBtn}>
            <Brain size={15} color="#000000" />
            <Text style={styles.primaryBtnText}>Render Vector Flowchart</Text>
          </Pressable>

          {svgDiagram ? (
            <View style={styles.svgFrame}>
              <SvgXml xml={svgDiagram} width="100%" height={240} />
            </View>
          ) : null}
        </View>
      ) : null}

      {activeTab === 'VIVA' ? (
        <View style={styles.panelCard}>
          <View style={styles.rowBetween}>
            <Text style={styles.panelHeading}>ORAL VIVA & LAB EXAMINER</Text>
            {vivaSession ? (
              <Text style={styles.scoreBadge}>
                SCORE {vivaSession.runningScore}/{vivaSession.maxTurns * 2} | HINTS{' '}
                {vivaSession.hintsGiven}
              </Text>
            ) : null}
          </View>

          <View style={styles.rowGap}>
            {(['BASIC', 'INTERMEDIATE', 'VIVA_HARD'] as const).map((diff) => (
              <Pressable
                key={diff}
                onPress={() => setVivaDifficulty(diff)}
                style={[styles.modePill, vivaDifficulty === diff && styles.modePillActive]}
              >
                <Text style={[styles.modePillText, vivaDifficulty === diff && { color: '#000000' }]}>
                  {diff}
                </Text>
              </Pressable>
            ))}
          </View>

          <TextInput
            value={vivaTopic}
            onChangeText={setVivaTopic}
            placeholder="Enter viva exam topic..."
            placeholderTextColor="#64748B"
            style={styles.inputBox}
          />

          {vivaSession?.currentQuestion ? (
            <View style={styles.examinerBubble}>
              <Text style={styles.examinerTag}>
                EXAMINER (TURN {vivaSession.turnCount}/{vivaSession.maxTurns})
              </Text>
              <Text style={styles.examinerBody}>{vivaSession.currentQuestion}</Text>
            </View>
          ) : null}

          {vivaSession && !vivaSession.completed ? (
            <TextInput
              value={vivaStudentAnswer}
              onChangeText={setVivaStudentAnswer}
              placeholder="Write your technical answer..."
              placeholderTextColor="#64748B"
              multiline
              style={[styles.inputBox, { minHeight: 74 }]}
            />
          ) : null}

          <View style={styles.rowGap}>
            <Pressable onPress={handleVivaSubmit} style={styles.primaryBtn}>
              <Mic size={15} color="#000000" />
              <Text style={styles.primaryBtnText}>
                {!vivaSession
                  ? 'Begin 5-Turn Viva'
                  : vivaSession.completed
                  ? 'Start New Session'
                  : 'Submit Answer'}
              </Text>
            </Pressable>

            {vivaSession ? (
              <Pressable
                onPress={() => {
                  setVivaSession(null);
                  setVivaStudentAnswer('');
                }}
                style={styles.secondaryBtn}
              >
                <RotateCcw size={15} color="#38BDF8" />
                <Text style={styles.secondaryBtnText}>Reset</Text>
              </Pressable>
            ) : null}
          </View>

          {vivaSession && vivaSession.weakAreas.length > 0 ? (
            <View style={styles.weaknessBox}>
              <Text style={styles.weaknessTitle}>WEAKNESS DIAGNOSTICS</Text>
              {vivaSession.weakAreas.map((w, i) => (
                <Text key={i} style={styles.weaknessItem}>
                  {w}
                </Text>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      {activeTab === 'CALC_LAB' ? (
        <View style={styles.panelCard}>
          <Text style={styles.panelHeading}>OFFLINE ENGINEERING LAB CALCULATORS</Text>
          <View style={styles.rowGap}>
            {(
              [
                { id: 'BOOLEAN', label: 'Boolean' },
                { id: 'INTEGRATION', label: 'Integral' },
                { id: 'MATRIX_3X3', label: '3x3 Matrix' },
                { id: 'MASTER_THEOREM', label: 'Big-O Master' },
              ] as Array<{ id: CalcMode; label: string }>
            ).map((cm) => (
              <Pressable
                key={cm.id}
                onPress={() => setCalcMode(cm.id)}
                style={[styles.modePill, calcMode === cm.id && styles.modePillActive]}
              >
                <Text style={[styles.modePillText, calcMode === cm.id && { color: '#000000' }]}>
                  {cm.label}
                </Text>
              </Pressable>
            ))}
          </View>

          {calcMode === 'BOOLEAN' ? (
            <>
              <TextInput
                value={boolExpr}
                onChangeText={setBoolExpr}
                placeholder="e.g. (A && B) || (!C && A)"
                placeholderTextColor="#64748B"
                style={styles.inputBox}
              />
              <Pressable onPress={handleEvalBoolean} style={styles.primaryBtn}>
                <Text style={styles.primaryBtnText}>Generate Truth Table & SOP/POS</Text>
              </Pressable>
              {boolReport ? (
                <View style={styles.outputSurface}>
                  <Text style={styles.calcMeta}>
                    SOP: {boolReport.canonicalSop} | Minterms: [{boolReport.minterms.join(', ')}]
                  </Text>
                  <Text style={styles.calcMeta}>
                    POS: {boolReport.canonicalPos} | Maxterms: [{boolReport.maxterms.join(', ')}]
                  </Text>
                  {boolReport.rows.map((r, idx) => (
                    <Text key={idx} style={styles.tableRowText}>
                      {boolReport.variables.map((v) => `${v}=${r.inputs[v]}`).join('  ')}  -&gt;  Y={r.output}
                    </Text>
                  ))}
                </View>
              ) : null}
            </>
          ) : null}

          {calcMode === 'INTEGRATION' ? (
            <>
              <TextInput
                value={intExpr}
                onChangeText={setIntExpr}
                placeholder="f(x), e.g. x^2 + 2*x + 1"
                placeholderTextColor="#64748B"
                style={styles.inputBox}
              />
              <View style={styles.rowGap}>
                <TextInput
                  value={intLower}
                  onChangeText={setIntLower}
                  placeholder="Lower a"
                  placeholderTextColor="#64748B"
                  keyboardType="numeric"
                  style={[styles.inputBox, { flex: 1 }]}
                />
                <TextInput
                  value={intUpper}
                  onChangeText={setIntUpper}
                  placeholder="Upper b"
                  placeholderTextColor="#64748B"
                  keyboardType="numeric"
                  style={[styles.inputBox, { flex: 1 }]}
                />
                <TextInput
                  value={intSubdivisions}
                  onChangeText={setIntSubdivisions}
                  placeholder="n"
                  placeholderTextColor="#64748B"
                  keyboardType="numeric"
                  style={[styles.inputBox, { width: 70 }]}
                />
              </View>
              <View style={styles.rowGap}>
                {(['TRAPEZOIDAL', 'SIMPSON_1_3', 'SIMPSON_3_8'] as const).map((m) => (
                  <Pressable
                    key={m}
                    onPress={() => setIntMethod(m)}
                    style={[styles.modePill, intMethod === m && styles.modePillActive]}
                  >
                    <Text style={[styles.modePillText, intMethod === m && { color: '#000000' }]}>
                      {m}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Pressable onPress={handleEvalIntegration} style={styles.primaryBtn}>
                <Text style={styles.primaryBtnText}>Compute Numerical Table</Text>
              </Pressable>
              {intResult ? (
                <View style={styles.outputSurface}>
                  <Text style={styles.calcHighlight}>
                    Result = {intResult.integralValue} (h = {intResult.h}, n = {intResult.n})
                  </Text>
                  {intResult.table.map((row) => (
                    <Text key={row.index} style={styles.tableRowText}>
                      i={row.index} | x={row.x} | f(x)={row.fx} | w={row.weight} | w*f={row.weightedFx}
                    </Text>
                  ))}
                </View>
              ) : null}
            </>
          ) : null}

          {calcMode === 'MATRIX_3X3' ? (
            <>
              <View style={styles.matrixGrid}>
                {matrixCells.map((val, idx) => (
                  <TextInput
                    key={idx}
                    value={val}
                    onChangeText={(txt) =>
                      setMatrixCells((prev) => prev.map((c, i) => (i === idx ? txt : c)))
                    }
                    keyboardType="numeric"
                    style={styles.matrixCellInput}
                  />
                ))}
              </View>
              <Pressable onPress={handleEvalMatrix} style={styles.primaryBtn}>
                <Text style={styles.primaryBtnText}>Compute Det, Trace & Inverse</Text>
              </Pressable>
              {matrixSummary ? (
                <View style={styles.outputSurface}>
                  <Text style={styles.calcMeta}>{matrixSummary}</Text>
                </View>
              ) : null}
            </>
          ) : null}

          {calcMode === 'MASTER_THEOREM' ? (
            <>
              <View style={styles.rowGap}>
                <TextInput
                  value={masterA}
                  onChangeText={setMasterA}
                  placeholder="a (subproblems)"
                  placeholderTextColor="#64748B"
                  keyboardType="numeric"
                  style={[styles.inputBox, { flex: 1 }]}
                />
                <TextInput
                  value={masterB}
                  onChangeText={setMasterB}
                  placeholder="b (factor)"
                  placeholderTextColor="#64748B"
                  keyboardType="numeric"
                  style={[styles.inputBox, { flex: 1 }]}
                />
                <TextInput
                  value={masterK}
                  onChangeText={setMasterK}
                  placeholder="k (n^k)"
                  placeholderTextColor="#64748B"
                  keyboardType="numeric"
                  style={[styles.inputBox, { flex: 1 }]}
                />
              </View>
              <Pressable onPress={handleEvalMaster} style={styles.primaryBtn}>
                <Text style={styles.primaryBtnText}>Solve Recurrence T(n) = aT(n/b) + f(n)</Text>
              </Pressable>
              {masterOutput ? (
                <View style={styles.outputSurface}>
                  <Text style={styles.calcHighlight}>{masterOutput}</Text>
                </View>
              ) : null}
            </>
          ) : null}
        </View>
      ) : null}

      {activeTab === 'VAULT' ? (
        <View style={styles.panelCard}>
          <Text style={styles.panelHeading}>SM-2 SPACED RECALL QUEUE ({dueCards.length} DUE)</Text>
          {deckSummary ? (
            <Text style={styles.calcMeta}>
              Mastered: {deckSummary.masteredCount} | Learning: {deckSummary.learningCount} | Avg Ease:{' '}
              {deckSummary.averageEase}
            </Text>
          ) : null}
          {dueCards.length === 0 ? (
            <Text style={styles.emptyVaultText}>
              No concept recall items due right now. Solve a doubt to queue items.
            </Text>
          ) : (
            dueCards.map((card) => (
              <View key={card.id} style={styles.recallItemCard}>
                <Text style={styles.recallSubject}>{card.subject}</Text>
                <Text style={styles.recallPrompt}>{card.prompt}</Text>
                <Text style={styles.recallAnswer}>{card.answer}</Text>
                <View style={styles.rowGap}>
                  {(
                    [
                      { label: 'Again', q: 0 as const },
                      { label: 'Hard', q: 3 as const },
                      { label: 'Good', q: 4 as const },
                      { label: 'Easy', q: 5 as const },
                    ]
                  ).map((btn) => (
                    <Pressable
                      key={btn.label}
                      onPress={async () => {
                        await reviewConceptSm2(card, btn.q);
                        await refreshStudyVault();
                      }}
                      style={styles.rateChip}
                    >
                      <CheckCircle2 size={12} color="#34D399" />
                      <Text style={styles.rateChipText}>{btn.label}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ))
          )}
        </View>
      ) : null}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  scrollContent: { padding: 14, gap: 10, paddingBottom: 36 },
  streamStrip: { flexDirection: 'row' },
  streamChip: {
    backgroundColor: '#0A0D14',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#1E293B',
    marginRight: 7,
  },
  streamChipActive: { backgroundColor: '#38BDF8', borderColor: '#38BDF8' },
  streamChipText: { color: '#CBD5E1', fontSize: 11, fontWeight: '800' },
  topicStrip: { flexDirection: 'row' },
  topicPill: {
    backgroundColor: '#05070B',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#111827',
    marginRight: 7,
    maxWidth: 230,
  },
  topicPillText: { color: '#94A3B8', fontSize: 11 },
  tabBar: { flexDirection: 'row', gap: 5 },
  tabItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 9,
    borderRadius: 11,
    backgroundColor: '#0A0D14',
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  tabItemActive: { backgroundColor: '#38BDF8', borderColor: '#38BDF8' },
  tabLabel: { color: '#94A3B8', fontSize: 10, fontWeight: '800' },
  busyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#070B12',
    padding: 10,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  busyLabel: { color: '#38BDF8', fontSize: 12, fontWeight: '700' },
  bannerCard: {
    backgroundColor: '#05090F',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  bannerText: { color: '#34D399', fontSize: 11, fontWeight: '700' },
  panelCard: {
    backgroundColor: '#05070B',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
    gap: 10,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowGap: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  panelHeading: { color: '#38BDF8', fontSize: 10, fontWeight: '800', letterSpacing: 1.1 },
  miniActionBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  miniActionText: { color: '#38BDF8', fontSize: 11, fontWeight: '700' },
  inputBox: {
    backgroundColor: '#0A0D14',
    color: '#F8FAFC',
    borderRadius: 12,
    padding: 11,
    borderWidth: 1,
    borderColor: '#1E293B',
    fontSize: 13,
  },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: '#38BDF8',
    paddingVertical: 12,
    borderRadius: 13,
  },
  primaryBtnText: { color: '#000000', fontSize: 12, fontWeight: '800' },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#0A0D14',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  secondaryBtnText: { color: '#38BDF8', fontSize: 12, fontWeight: '700' },
  verifiedBox: {
    backgroundColor: '#071410',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#10B981',
  },
  verifiedText: { color: '#34D399', fontSize: 12, fontWeight: '700' },
  outputSurface: {
    backgroundColor: '#030508',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#111827',
    gap: 8,
  },
  modePill: {
    backgroundColor: '#0A0D14',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  modePillActive: { backgroundColor: '#38BDF8', borderColor: '#38BDF8' },
  modePillText: { color: '#CBD5E1', fontSize: 10, fontWeight: '800' },
  svgFrame: {
    backgroundColor: '#000000',
    borderRadius: 12,
    padding: 8,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  scoreBadge: { color: '#A78BFA', fontSize: 10, fontWeight: '800' },
  examinerBubble: {
    backgroundColor: '#0A0E17',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#38BDF8',
    gap: 5,
  },
  examinerTag: { color: '#38BDF8', fontSize: 10, fontWeight: '800' },
  examinerBody: { color: '#F8FAFC', fontSize: 14, lineHeight: 20 },
  weaknessBox: {
    backgroundColor: '#120709',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: '#7F1D1D',
    gap: 4,
  },
  weaknessTitle: { color: '#F87171', fontSize: 10, fontWeight: '800' },
  weaknessItem: { color: '#FCA5A5', fontSize: 12 },
  calcMeta: { color: '#CBD5E1', fontSize: 12, lineHeight: 18 },
  calcHighlight: { color: '#34D399', fontSize: 13, fontWeight: '800' },
  tableRowText: { color: '#E2E8F0', fontSize: 11 },
  matrixGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  matrixCellInput: {
    width: '30%',
    backgroundColor: '#0A0D14',
    color: '#F8FAFC',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#1E293B',
    textAlign: 'center',
    fontSize: 13,
  },
  emptyVaultText: { color: '#64748B', fontSize: 13 },
  recallItemCard: {
    backgroundColor: '#0A0D14',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#1E293B',
    gap: 6,
  },
  recallSubject: { color: '#A78BFA', fontSize: 10, fontWeight: '800' },
  recallPrompt: { color: '#F8FAFC', fontSize: 13, fontWeight: '700' },
  recallAnswer: { color: '#94A3B8', fontSize: 12, lineHeight: 18 },
  rateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#0F172A',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  rateChipText: { color: '#34D399', fontSize: 11, fontWeight: '700' },
});
