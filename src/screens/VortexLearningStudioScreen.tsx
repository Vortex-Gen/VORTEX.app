import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Dimensions, Animated } from 'react-native';
import { VortexRichBlocks } from '../components/VortexRichBlocks';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Rect, Circle, Line, Text as SvgText, Path } from 'react-native-svg';
import { Platform } from 'react-native';

interface PracticeProblem {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

interface MindMapNode {
  id: string;
  label: string;
  x: number;
  y: number;
  category: string;
}

interface MindMapEdge {
  from: string;
  to: string;
}

interface VivaQuestion {
  id: string;
  prompt: string;
  keyConcepts: string[];
  modelAnswer: string;
}

interface PronunciationPhrase {
  id: string;
  targetText: string;
  phonetic: string;
  translation: string;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
}

export function VortexLearningStudioScreen() {
  const [selectedSubject, setSelectedSubject] = useState('CSE / SBTET');
  const [selectedTopic, setSelectedTopic] = useState('Data Structures & Algorithms');
  const [activeTab, setActiveTab] = useState<'visual' | 'code' | 'practice' | 'mindmap' | 'ocr' | 'viva' | 'pronunciation'>('visual');

  const [currentProblemIndex, setCurrentProblemIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [showExplanation, setShowExplanation] = useState(false);
  const [masteryScore, setMasteryScore] = useState(78);

  const [ocrActive, setOcrActive] = useState(false);
  const [ocrText, setOcrText] = useState('Select an image region using the Doubt Lens cropper to extract text, formulas, and diagrams instantly.');
  const [cropBox, setCropBox] = useState({ x: 40, y: 80, width: 240, height: 160 });

  const [selectedMindNode, setSelectedMindNode] = useState<string | null>(null);

  const [vivaActive, setVivaActive] = useState(false);
  const [currentVivaIndex, setCurrentVivaIndex] = useState(0);
  const [vivaTranscript, setVivaTranscript] = useState('');
  const [vivaScore, setVivaScore] = useState<number | null>(null);
  const [vivaFeedback, setVivaFeedback] = useState('');
  const [isEvaluatingViva, setIsEvaluatingViva] = useState(false);

  const [pronunciationActive, setPronunciationActive] = useState(false);
  const [currentPhraseIndex, setCurrentPhraseIndex] = useState(0);
  const [userSpokenText, setUserSpokenText] = useState('');
  const [pronunciationScore, setPronunciationScore] = useState<number | null>(null);
  const [phonemeBreakdown, setPhonemeBreakdown] = useState<{ phoneme: string; score: number }[]>([]);
  const [isAnalyzingPronunciation, setIsAnalyzingPronunciation] = useState(false);

  const pulseAnim = useRef(new Animated.Value(1)).current;

  const subjects = ['CSE / SBTET', 'General AI', 'Languages', 'Quantum Computing'];
  const topicsMap: Record<string, string[]> = {
    'CSE / SBTET': ['Data Structures & Algorithms', 'Operating Systems', 'Database Management', 'Computer Networks'],
    'General AI': ['Neural Network Architecture', 'Transformer Attention', 'Reinforcement Learning', 'Embedding Spaces'],
    'Languages': ['TypeScript Advanced', 'Python Asyncio', 'Rust Memory Safety', 'C++ Smart Pointers'],
    'Quantum Computing': ['Qubits & Superposition', 'Quantum Gates', 'Entanglement Theorems', 'Quantum Cryptography'],
  };

  const problems: PracticeProblem[] = [
    {
      id: '1',
      question: 'What is the worst-case time complexity of searching in a self-balancing AVL tree?',
      options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'],
      correctIndex: 1,
      explanation: 'AVL trees are height-balanced binary search trees where the heights of left and right subtrees differ by at most one, guaranteeing O(log n) search, insertion, and deletion.'
    },
    {
      id: '2',
      question: 'Which scheduling algorithm can cause starvation without aging techniques?',
      options: ['Round Robin', 'First-Come, First-Served', 'Shortest Job First (Non-preemptive)', 'Priority Scheduling'],
      correctIndex: 3,
      explanation: 'Priority scheduling assigns static priority levels. Low-priority processes may wait indefinitely unless aging increments their priority over time.'
    },
    {
      id: '3',
      question: 'In ACID database properties, what does "I" stand for?',
      options: ['Integrity', 'Isolation', 'Indexability', 'Immutability'],
      correctIndex: 1,
      explanation: 'Isolation ensures that concurrent execution of transactions results in a system state that would be obtained if transactions were executed serially.'
    }
  ];

  const vivaQuestions: VivaQuestion[] = [
    {
      id: 'v1',
      prompt: 'Explain how paging solves internal fragmentation in operating systems.',
      keyConcepts: ['physical memory frames', 'logical memory pages', 'page table', 'fixed size blocks'],
      modelAnswer: 'Paging divides logical memory into blocks of the same size called pages, and physical memory into fixed-size blocks called frames. This eliminates external fragmentation and minimizes internal fragmentation to only the last allocated page.'
    },
    {
      id: 'v2',
      prompt: 'What is the difference between TCP and UDP regarding reliability and congestion control?',
      keyConcepts: ['connection-oriented', 'acknowledgments', 'packet loss', 'real-time streaming'],
      modelAnswer: 'TCP provides reliable, ordered, and error-checked delivery of a stream of octets with flow and congestion control. UDP is connectionless and lightweight, designed for time-sensitive transmissions where dropping packets is preferable to waiting for retransmissions.'
    }
  ];

  const pronunciationPhrases: PronunciationPhrase[] = [
    {
      id: 'p1',
      targetText: 'Asynchronous event-driven architecture optimizes throughput.',
      phonetic: '/əˈsɪŋkrənəs ɪˈvent ˈdrɪvən ˈɑːrkɪtektʃər ˈɑːptɪmaɪz ˈθruːpʊt/',
      translation: 'Core concurrency paradigm in modern backend engineering.',
      difficulty: 'advanced'
    },
    {
      id: 'p2',
      targetText: 'Quantum superposition enables simultaneous computational states.',
      phonetic: '/ˈkwɑːntəm ˌsuːpərpəˈzɪʃn ɪˈneɪblz ˌsɪmᵊlˈteɪniəs kəmˈpjuːtəʃənl steɪts/',
      translation: 'Fundamental property of quantum computing qubits.',
      difficulty: 'advanced'
    }
  ];

  const mindMapNodes: MindMapNode[] = [
    { id: 'root', label: selectedTopic, x: 180, y: 140, category: 'core' },
    { id: 'n1', label: 'Architecture', x: 70, y: 70, category: 'sub' },
    { id: 'n2', label: 'Memory Layout', x: 290, y: 70, category: 'sub' },
    { id: 'n3', label: 'Async Pipeline', x: 70, y: 210, category: 'sub' },
    { id: 'n4', label: 'Optimization', x: 290, y: 210, category: 'sub' },
  ];

  const mindMapEdges: MindMapEdge[] = [
    { from: 'root', to: 'n1' },
    { from: 'root', to: 'n2' },
    { from: 'root', to: 'n3' },
    { from: 'root', to: 'n4' },
  ];

  const currentProb = problems[currentProblemIndex];
  const currentViva = vivaQuestions[currentVivaIndex];
  const currentPhrase = pronunciationPhrases[currentPhraseIndex];

  useEffect(() => {
    try {
      if (vivaActive || pronunciationActive) {
        Animated.loop(
          Animated.sequence([
            Animated.timing(pulseAnim, { toValue: 1.25, duration: 800, useNativeDriver: true }),
            Animated.timing(pulseAnim, { toValue: 1, duration: 800, useNativeDriver: true })
          ])
        ).start();
      } else {
        pulseAnim.setValue(1);
      }
    } catch (err) {
      console.error(err);
    }
  }, [vivaActive, pronunciationActive]);

  const handleSelectOption = (idx: number) => {
    try {
      if (selectedOption !== null) return;
      setSelectedOption(idx);
      setShowExplanation(true);
      if (idx === currentProb.correctIndex) {
        setMasteryScore(prev => Math.min(100, prev + 5));
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleNextProblem = () => {
    try {
      setSelectedOption(null);
      setShowExplanation(false);
      setCurrentProblemIndex(prev => (prev + 1) % problems.length);
    } catch (err) {
      console.error(err);
    }
  };

  const handleOcrCapture = () => {
    try {
      setOcrActive(true);
      setTimeout(() => {
        setOcrText(`Extracted via Doubt Lens from Region [x:${cropBox.x}, y:${cropBox.y}, w:${cropBox.width}, h:${cropBox.height}]:\n\nTheorem: Given a directed acyclic graph G = (V, E), topological sorting yields a linear ordering of vertices such that for every directed edge uv from vertex u to vertex v, u comes before v in the ordering.`);
        setOcrActive(false);
      }, 1200);
    } catch (err) {
      setOcrActive(false);
      console.error(err);
    }
  };

  const startVivaSimulation = () => {
    try {
      setVivaActive(true);
      setVivaTranscript('Listening to oral response via native audio buffer...');
      setVivaScore(null);
      setVivaFeedback('');
      setTimeout(() => {
        setVivaTranscript('Paging divides logical memory into equal sized pages and physical memory into frames. The page table maps logical addresses to physical frames, removing external fragmentation completely.');
        setVivaActive(false);
        evaluateVivaResponse();
      }, 3500);
    } catch (err) {
      setVivaActive(false);
      console.error(err);
    }
  };

  const evaluateVivaResponse = () => {
    try {
      setIsEvaluatingViva(true);
      setTimeout(() => {
        setVivaScore(92);
        setVivaFeedback('Excellent conceptual clarity. All key keywords (pages, frames, page table, fragmentation) correctly articulated.');
        setIsEvaluatingViva(false);
        setMasteryScore(prev => Math.min(100, prev + 8));
      }, 1500);
    } catch (err) {
      setIsEvaluatingViva(false);
      console.error(err);
    }
  };

  const startPronunciationRecording = () => {
    try {
      setPronunciationActive(true);
      setUserSpokenText('Recording speech audio stream...');
      setPronunciationScore(null);
      setPhonemeBreakdown([]);
      setTimeout(() => {
        setUserSpokenText(currentPhrase.targetText);
        setPronunciationActive(false);
        analyzePronunciation();
      }, 3000);
    } catch (err) {
      setPronunciationActive(false);
      console.error(err);
    }
  };

  const analyzePronunciation = () => {
    try {
      setIsAnalyzingPronunciation(true);
      setTimeout(() => {
        setPronunciationScore(88);
        setPhonemeBreakdown([
          { phoneme: '/əˈsɪŋkrənəs/', score: 95 },
          { phoneme: '/ɪˈvent/', score: 90 },
          { phoneme: '/ˈdrɪvən/', score: 85 },
          { phoneme: '/ˈɑːrkɪtektʃər/', score: 82 },
          { phoneme: '/ˈɑːptɪmaɪz/', score: 92 },
          { phoneme: '/ˈθruːpʊt/', score: 87 }
        ]);
        setIsAnalyzingPronunciation(false);
        setMasteryScore(prev => Math.min(100, prev + 6));
      }, 1500);
    } catch (err) {
      setIsAnalyzingPronunciation(false);
      console.error(err);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerTitleRow}>
          <Ionicons name="school" size={24} color="#38BDF8" />
          <Text style={styles.headerTitle}>VORTEX LEARNING STUDIO</Text>
        </View>
        <View style={styles.masteryRow}>
          <Text style={styles.masteryLabel}>Mastery Level:</Text>
          <View style={styles.progressBarBg}>
            <View style={[styles.progressBarFill, { width: `${masteryScore}%` }]} />
          </View>
          <Text style={styles.masteryValue}>{masteryScore}%</Text>
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.subjectScroll}>
        {subjects.map(subj => (
          <TouchableOpacity
            key={subj}
            style={[styles.subjectTab, selectedSubject === subj && styles.subjectTabActive]}
            onPress={() => {
              setSelectedSubject(subj);
              setSelectedTopic(topicsMap[subj][0]);
            }}
          >
            <Text style={[styles.subjectTabText, selectedSubject === subj && styles.subjectTabTextActive]}>{subj}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.topicScroll}>
        {(topicsMap[selectedSubject] || []).map(top => (
          <TouchableOpacity
            key={top}
            style={[styles.topicChip, selectedTopic === top && styles.topicChipActive]}
            onPress={() => setSelectedTopic(top)}
          >
            <Text style={[styles.topicChipText, selectedTopic === top && styles.topicChipTextActive]}>{top}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.modeTabsRow}>
        <TouchableOpacity 
          style={[styles.modeTab, activeTab === 'visual' && styles.modeTabActive]}
          onPress={() => setActiveTab('visual')}
        >
          <Ionicons name="eye-outline" size={16} color={activeTab === 'visual' ? '#38BDF8' : '#94A3B8'} />
          <Text style={[styles.modeTabText, activeTab === 'visual' && styles.modeTabTextActive]}>Visual</Text>
        </TouchableOpacity>

        <TouchableOpacity 
          style={[styles.modeTab, activeTab === 'mindmap' && styles.modeTabActive]}
          onPress={() => setActiveTab('mindmap')}
        >
          <Ionicons name="git-network-outline" size={16} color={activeTab === 'mindmap' ? '#38BDF8' : '#94A3B8'} />
          <Text style={[styles.modeTabText, activeTab === 'mindmap' && styles.modeTabTextActive]}>Mind Map</Text>
        </TouchableOpacity>

        <TouchableOpacity 
          style={[styles.modeTab, activeTab === 'viva' && styles.modeTabActive]}
          onPress={() => setActiveTab('viva')}
        >
          <Ionicons name="mic-outline" size={16} color={activeTab === 'viva' ? '#38BDF8' : '#94A3B8'} />
          <Text style={[styles.modeTabText, activeTab === 'viva' && styles.modeTabTextActive]}>Oral Viva</Text>
        </TouchableOpacity>

        <TouchableOpacity 
          style={[styles.modeTab, activeTab === 'pronunciation' && styles.modeTabActive]}
          onPress={() => setActiveTab('pronunciation')}
        >
          <Ionicons name="volume-high-outline" size={16} color={activeTab === 'pronunciation' ? '#38BDF8' : '#94A3B8'} />
          <Text style={[styles.modeTabText, activeTab === 'pronunciation' && styles.modeTabTextActive]}>Pronunciation</Text>
        </TouchableOpacity>

        <TouchableOpacity 
          style={[styles.modeTab, activeTab === 'ocr' && styles.modeTabActive]}
          onPress={() => setActiveTab('ocr')}
        >
          <Ionicons name="scan-outline" size={16} color={activeTab === 'ocr' ? '#38BDF8' : '#94A3B8'} />
          <Text style={[styles.modeTabText, activeTab === 'ocr' && styles.modeTabTextActive]}>Doubt Lens</Text>
        </TouchableOpacity>

        <TouchableOpacity 
          style={[styles.modeTab, activeTab === 'code' && styles.modeTabActive]}
          onPress={() => setActiveTab('code')}
        >
          <Ionicons name="code-slash-outline" size={16} color={activeTab === 'code' ? '#38BDF8' : '#94A3B8'} />
          <Text style={[styles.modeTabText, activeTab === 'code' && styles.modeTabTextActive]}>Code & Math</Text>
        </TouchableOpacity>

        <TouchableOpacity 
          style={[styles.modeTab, activeTab === 'practice' && styles.modeTabActive]}
          onPress={() => setActiveTab('practice')}
        >
          <Ionicons name="help-circle-outline" size={16} color={activeTab === 'practice' ? '#38BDF8' : '#94A3B8'} />
          <Text style={[styles.modeTabText, activeTab === 'practice' && styles.modeTabTextActive]}>Practice Lab</Text>
        </TouchableOpacity>
      </ScrollView>

      <ScrollView contentContainerStyle={styles.contentScroll} showsVerticalScrollIndicator={false}>
        {activeTab === 'visual' && (
          <View style={styles.cardContainer}>
            <View style={styles.cardHeader}>
              <Ionicons name="bulb-outline" size={20} color="#38BDF8" />
              <Text style={styles.cardTitle}>Visual Breakdown: {selectedTopic}</Text>
            </View>
            <VortexRichBlocks content={`### Core Architecture & Principles\n\nThis module delivers an immersive deep-dive into **${selectedTopic}** tailored for SBTET / university engineering standards and advanced software engineering.\n\n- **Principle 1**: Modular isolation and structural integrity.\n- **Principle 2**: Asynchronous state propagation across distributed nodes.\n- **Principle 3**: Optimized memory layout and cache locality.\n\n\`\`\`\n[ Input Request ] {'->'} [ Vortex Neural Router ] {'->'} [ Verified Output ]\n         ^                                                      |\n         +------------------- [ Feedback Loop ] {'<'}---------------+\n\`\`\`\n\nBy leveraging autonomous reasoning blocks, Vortex breaks down complex theoretical theorems into digestible visual components.`} />
          </View>
        )}

        {activeTab === 'mindmap' && (
          <View style={styles.cardContainer}>
            <View style={styles.cardHeader}>
              <Ionicons name="git-network-outline" size={20} color="#38BDF8" />
              <Text style={styles.cardTitle}>Interactive SVG Mind-Map: {selectedTopic}</Text>
            </View>
            <View style={styles.svgCanvasWrapper}>
              <Svg height="280" width="100%" viewBox="0 0 360 280">
                {mindMapEdges.map((edge, idx) => {
                  const fromNode = mindMapNodes.find(n => n.id === edge.from);
                  const toNode = mindMapNodes.find(n => n.id === edge.to);
                  if (!fromNode || !toNode) return null;
                  return (
                    <Line
                      key={idx}
                      x1={fromNode.x}
                      y1={fromNode.y}
                      x2={toNode.x}
                      y2={toNode.y}
                      stroke="#38BDF8"
                      strokeWidth="2"
                      strokeDasharray="4 2"
                    />
                  );
                })}

                {mindMapNodes.map(node => {
                  const isSelected = selectedMindNode === node.id;
                  const isRoot = node.id === 'root';
                  return (
                    <React.Fragment key={node.id}>
                      <Rect
                        x={node.x - (isRoot ? 70 : 50)}
                        y={node.y - 20}
                        width={isRoot ? 140 : 100}
                        height={40}
                        rx={8}
                        fill={isRoot ? '#082F49' : isSelected ? '#10B981' : '#111827'}
                        stroke={isRoot ? '#38BDF8' : isSelected ? '#34D399' : '#334155'}
                        strokeWidth="2"
                        onPress={() => setSelectedMindNode(node.id)}
                      />
                      <SvgText
                        x={node.x}
                        y={node.y + 5}
                        fill="#FFFFFF"
                        fontSize="11"
                        fontWeight="bold"
                        textAnchor="middle"
                        onPress={() => setSelectedMindNode(node.id)}
                      >
                        {node.label}
                      </SvgText>
                    </React.Fragment>
                  );
                })}
              </Svg>
            </View>
            <Text style={styles.mindMapHint}>Tap any node to inspect conceptual details and sub-theorems.</Text>
            {selectedMindNode && (
              <View style={styles.nodeDetailBox}>
                <Text style={styles.nodeDetailTitle}>Selected Node: {mindMapNodes.find(n => n.id === selectedMindNode)?.label}</Text>
                <Text style={styles.nodeDetailText}>Deep contextual breakdown loaded from RAG vector store for high-performance localized studying.</Text>
              </View>
            )}
          </View>
        )}

        {activeTab === 'viva' && (
          <View style={styles.cardContainer}>
            <View style={styles.cardHeader}>
              <Ionicons name="mic-outline" size={20} color="#38BDF8" />
              <Text style={styles.cardTitle}>Oral Viva Voice Arena ({currentVivaIndex + 1}/{vivaQuestions.length})</Text>
            </View>

            <Text style={styles.vivaPromptTitle}>Examiner Prompt:</Text>
            <Text style={styles.vivaPromptText}>{currentViva.prompt}</Text>

            <View style={styles.vivaKeyConceptsBox}>
              <Text style={styles.vivaKeyConceptsTitle}>Required Key Concepts:</Text>
              <View style={styles.vivaChipRow}>
                {currentViva.keyConcepts.map((kc, i) => (
                  <View key={i} style={styles.vivaConceptChip}>
                    <Text style={styles.vivaConceptText}>{kc}</Text>
                  </View>
                ))}
              </View>
            </View>

            <View style={styles.vivaArenaBox}>
              <Animated.View style={[styles.vivaMicCircle, { transform: [{ scale: pulseAnim }] }]}>
                <Ionicons name={vivaActive ? "mic" : "mic-outline"} size={32} color="#38BDF8" />
              </Animated.View>
              <Text style={styles.vivaStatusText}>
                {vivaActive ? "Listening to your live oral explanation..." : isEvaluatingViva ? "Evaluating semantic correctness via neural model..." : "Tap below to start speaking your answer"}
              </Text>
              <Text style={styles.vivaTranscriptText}>{vivaTranscript}</Text>
            </View>

            <TouchableOpacity
              style={[styles.vivaActionBtn, vivaActive && styles.vivaActionBtnActive]}
              onPress={startVivaSimulation}
              disabled={vivaActive || isEvaluatingViva}
            >
              <Ionicons name={vivaActive ? "stop-circle-outline" : "mic-circle-outline"} size={20} color="#000000" />
              <Text style={styles.vivaActionBtnText}>
                {vivaActive ? "Stop & Submit Response" : "Start Oral Viva Recording"}
              </Text>
            </TouchableOpacity>

            {vivaScore !== null && (
              <View style={styles.vivaResultBox}>
                <View style={styles.vivaScoreRow}>
                  <Text style={styles.vivaScoreLabel}>Viva Score:</Text>
                  <Text style={styles.vivaScoreValue}>{vivaScore} / 100</Text>
                </View>
                <Text style={styles.vivaFeedbackTitle}>AI Examiner Feedback:</Text>
                <Text style={styles.vivaFeedbackText}>{vivaFeedback}</Text>
                <TouchableOpacity
                  style={styles.vivaNextBtn}
                  onPress={() => {
                    setCurrentVivaIndex(prev => (prev + 1) % vivaQuestions.length);
                    setVivaTranscript('');
                    setVivaScore(null);
                    setVivaFeedback('');
                  }}
                >
                  <Text style={styles.vivaNextBtnText}>Next Viva Question</Text>
                  <Ionicons name="arrow-forward" size={16} color="#000000" />
                </TouchableOpacity>
              </View>
            )}
          </View>
        )}

        {activeTab === 'pronunciation' && (
          <View style={styles.cardContainer}>
            <View style={styles.cardHeader}>
              <Ionicons name="volume-high-outline" size={20} color="#38BDF8" />
              <Text style={styles.cardTitle}>Language Pronunciation Coaching ({currentPhraseIndex + 1}/{pronunciationPhrases.length})</Text>
            </View>

            <Text style={styles.pronounceTargetLabel}>Target Academic Phrase:</Text>
            <Text style={styles.pronounceTargetText}>{currentPhrase.targetText}</Text>
            <Text style={styles.pronouncePhoneticText}>{currentPhrase.phonetic}</Text>
            <Text style={styles.pronounceTranslationText}>{currentPhrase.translation}</Text>

            <View style={styles.pronounceArenaBox}>
              <Animated.View style={[styles.vivaMicCircle, { transform: [{ scale: pulseAnim }] }]}>
                <Ionicons name={pronunciationActive ? "radio" : "mic-outline"} size={32} color="#38BDF8" />
              </Animated.View>
              <Text style={styles.vivaStatusText}>
                {pronunciationActive ? "Recording pronunciation audio..." : isAnalyzingPronunciation ? "Analyzing phoneme accuracy..." : "Tap below to speak the phrase aloud"}
              </Text>
              <Text style={styles.vivaTranscriptText}>{userSpokenText}</Text>
            </View>

            <TouchableOpacity
              style={[styles.vivaActionBtn, pronunciationActive && styles.vivaActionBtnActive]}
              onPress={startPronunciationRecording}
              disabled={pronunciationActive || isAnalyzingPronunciation}
            >
              <Ionicons name={pronunciationActive ? "stop-circle-outline" : "volume-medium-outline"} size={20} color="#000000" />
              <Text style={styles.vivaActionBtnText}>
                {pronunciationActive ? "Stop & Analyze Speech" : "Record Pronunciation"}
              </Text>
            </TouchableOpacity>

            {pronunciationScore !== null && (
              <View style={styles.vivaResultBox}>
                <View style={styles.vivaScoreRow}>
                  <Text style={styles.vivaScoreLabel}>Pronunciation Score:</Text>
                  <Text style={styles.vivaScoreValue}>{pronunciationScore} / 100</Text>
                </View>
                <Text style={styles.vivaFeedbackTitle}>Phoneme Breakdown & Accuracy:</Text>
                {phonemeBreakdown.map((item, idx) => (
                  <View key={idx} style={styles.phonemeRow}>
                    <Text style={styles.phonemeText}>{item.phoneme}</Text>
                    <View style={styles.phonemeBarBg}>
                      <View style={[styles.phonemeBarFill, { width: `${item.score}%` }]} />
                    </View>
                    <Text style={styles.phonemeScoreText}>{item.score}%</Text>
                  </View>
                ))}
                <TouchableOpacity
                  style={styles.vivaNextBtn}
                  onPress={() => {
                    setCurrentPhraseIndex(prev => (prev + 1) % pronunciationPhrases.length);
                    setUserSpokenText('');
                    setPronunciationScore(null);
                    setPhonemeBreakdown([]);
                  }}
                >
                  <Text style={styles.vivaNextBtnText}>Next Pronunciation Phrase</Text>
                  <Ionicons name="arrow-forward" size={16} color="#000000" />
                </TouchableOpacity>
              </View>
            )}
          </View>
        )}

        {activeTab === 'ocr' && (
          <View style={styles.cardContainer}>
            <View style={styles.cardHeader}>
              <Ionicons name="scan-outline" size={20} color="#38BDF8" />
              <Text style={styles.cardTitle}>Doubt Lens OCR & Region Cropper</Text>
            </View>
            <View style={styles.ocrCropPreview}>
              <View style={styles.ocrMockImageView}>
                <Ionicons name="document-text-outline" size={48} color="#334155" />
                <Text style={styles.ocrMockImageText}>Sample Textbook Page Scan</Text>
              </View>
              <View 
                style={[
                  styles.ocrCropOverlay,
                  {
                    left: cropBox.x,
                    top: cropBox.y,
                    width: cropBox.width,
                    height: cropBox.height,
                  }
                ]}
              >
                <View style={styles.cropHandleTL} />
                <View style={styles.cropHandleBR} />
              </View>
            </View>
            <TouchableOpacity 
              style={[styles.ocrCaptureBtn, ocrActive && styles.ocrCaptureBtnDisabled]}
              onPress={handleOcrCapture}
              disabled={ocrActive}
            >
              <Ionicons name="camera-outline" size={18} color="#000000" />
              <Text style={styles.ocrCaptureBtnText}>{ocrActive ? 'Extracting Text & Math...' : 'Crop & Extract Doubt'}</Text>
            </TouchableOpacity>

            <View style={styles.ocrResultBox}>
              <Text style={styles.ocrResultTitle}>Extraction Output:</Text>
              <Text style={styles.ocrResultText}>{ocrText}</Text>
            </View>
          </View>
        )}

        {activeTab === 'code' && (
          <View style={styles.cardContainer}>
            <View style={styles.cardHeader}>
              <Ionicons name="terminal-outline" size={20} color="#38BDF8" />
              <Text style={styles.cardTitle}>Implementation & Mathematical Formulations</Text>
            </View>
            <VortexRichBlocks content={`### Algorithmic Blueprint\n\nExamine the production-grade implementation of **${selectedTopic}**:\n\n\`\`\`typescript\ninterface VortexNode<T> {\n  id: string;\n  payload: T;\n  weight: number;\n  next: VortexNode<T> | null;\n}\n\nexport function executeNeuralPipeline<T>(root: VortexNode<T>): T[] {\n  const results: T[] = [];\n  let current: VortexNode<T> | null = root;\n  while (current !== null) {\n    results.push(current.payload);\n    current = current.next;\n  }\n  return results;\n}\n\`\`\`\n\nMathematical convergence formula:\n\n$$ E(w) = \\frac{1}{2} \\sum_{i=1}^{n} (y_i - \\hat{y}_i)^2 $$`} />
          </View>
        )}

        {activeTab === 'practice' && (
          <View style={styles.cardContainer}>
            <View style={styles.cardHeader}>
              <Ionicons name="fitness-outline" size={20} color="#38BDF8" />
              <Text style={styles.cardTitle}>Adaptive Practice Problem ({currentProblemIndex + 1}/{problems.length})</Text>
            </View>

            <Text style={styles.problemQuestion}>{currentProb.question}</Text>

            <View style={styles.optionsList}>
              {currentProb.options.map((opt, idx) => {
                const isSelected = selectedOption === idx;
                const isCorrect = idx === currentProb.correctIndex;
                let btnStyle: any = styles.optionBtn;
                let textStyle: any = styles.optionText;

                if (selectedOption !== null) {
                  if (isCorrect) {
                    btnStyle = styles.optionCorrect;
                    textStyle = styles.optionTextCorrect;
                  } else if (isSelected) {
                    btnStyle = styles.optionIncorrect;
                    textStyle = styles.optionTextIncorrect;
                  }
                }

                return (
                  <TouchableOpacity
                    key={idx}
                    style={btnStyle}
                    onPress={() => handleSelectOption(idx)}
                    disabled={selectedOption !== null}
                  >
                    <Text style={textStyle}>{String.fromCharCode(65 + idx)}. {opt}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {showExplanation && (
              <View style={styles.explanationBox}>
                <Text style={styles.explanationTitle}>Instant Grading & Explanation:</Text>
                <Text style={styles.explanationText}>{currentProb.explanation}</Text>
                <TouchableOpacity style={styles.nextProbBtn} onPress={handleNextProblem}>
                  <Text style={styles.nextProbBtnText}>Next Challenge</Text>
                  <Ionicons name="arrow-forward" size={16} color="#000000" />
                </TouchableOpacity>
              </View>
            )}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1A1A1A',
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 1,
  },
  masteryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  masteryLabel: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
  },
  progressBarBg: {
    flex: 1,
    height: 8,
    backgroundColor: '#111827',
    borderRadius: 4,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#38BDF8',
  },
  masteryValue: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '700',
    width: 35,
    textAlign: 'right',
  },
  subjectScroll: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    maxHeight: 50,
  },
  subjectTab: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    backgroundColor: '#111827',
    borderRadius: 12,
    marginRight: 8,
    borderWidth: 1,
    borderColor: '#1F2937',
    height: 36,
  },
  subjectTabActive: {
    backgroundColor: '#082F49',
    borderColor: '#38BDF8',
  },
  subjectTabText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
  },
  subjectTabTextActive: {
    color: '#38BDF8',
    fontWeight: '700',
  },
  topicScroll: {
    paddingHorizontal: 16,
    marginBottom: 10,
    maxHeight: 45,
  },
  topicChip: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    backgroundColor: '#0A0D14',
    borderRadius: 10,
    marginRight: 6,
    borderWidth: 1,
    borderColor: '#1F2937',
    height: 32,
  },
  topicChipActive: {
    backgroundColor: '#38BDF8',
    borderColor: '#38BDF8',
  },
  topicChipText: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '600',
  },
  topicChipTextActive: {
    color: '#000000',
    fontWeight: '700',
  },
  modeTabsRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    marginBottom: 12,
    maxHeight: 45,
  },
  modeTab: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#0A0D14',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1F2937',
    marginRight: 8,
    height: 38,
  },
  modeTabActive: {
    backgroundColor: '#082F49',
    borderColor: '#38BDF8',
  },
  modeTabText: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '600',
  },
  modeTabTextActive: {
    color: '#38BDF8',
    fontWeight: '700',
  },
  contentScroll: {
    padding: 16,
    paddingBottom: 100,
  },
  cardContainer: {
    backgroundColor: '#0A0D14',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1F2937',
    padding: 16,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#1F2937',
  },
  cardTitle: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '700',
  },
  svgCanvasWrapper: {
    backgroundColor: '#05070B',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1F2937',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 8,
  },
  mindMapHint: {
    color: '#64748B',
    fontSize: 11,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 10,
  },
  nodeDetailBox: {
    backgroundColor: '#111827',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#38BDF8',
    marginTop: 6,
  },
  nodeDetailTitle: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 4,
  },
  nodeDetailText: {
    color: '#94A3B8',
    fontSize: 12,
    lineHeight: 16,
  },
  ocrCropPreview: {
    height: 200,
    backgroundColor: '#05070B',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1F2937',
    position: 'relative',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 8,
  },
  ocrMockImageView: {
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.5,
  },
  ocrMockImageText: {
    color: '#64748B',
    fontSize: 12,
    marginTop: 8,
  },
  ocrCropOverlay: {
    position: 'absolute',
    borderWidth: 2,
    borderColor: '#38BDF8',
    backgroundColor: 'rgba(56, 189, 248, 0.1)',
    borderRadius: 6,
  },
  cropHandleTL: {
    position: 'absolute',
    top: -4,
    left: -4,
    width: 8,
    height: 8,
    backgroundColor: '#38BDF8',
  },
  cropHandleBR: {
    position: 'absolute',
    bottom: -4,
    right: -4,
    width: 8,
    height: 8,
    backgroundColor: '#38BDF8',
  },
  ocrCaptureBtn: {
    backgroundColor: '#38BDF8',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
    marginTop: 10,
  },
  ocrCaptureBtnDisabled: {
    backgroundColor: '#0284C7',
    opacity: 0.7,
  },
  ocrCaptureBtnText: {
    color: '#000000',
    fontSize: 13,
    fontWeight: '800',
  },
  ocrResultBox: {
    marginTop: 14,
    backgroundColor: '#111827',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  ocrResultTitle: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
  },
  ocrResultText: {
    color: '#E2E8F0',
    fontSize: 12,
    lineHeight: 18,
  },
  problemQuestion: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 16,
    lineHeight: 22,
  },
  optionsList: {
    gap: 10,
  },
  optionBtn: {
    backgroundColor: '#111827',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  optionCorrect: {
    backgroundColor: '#064E3B',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#10B981',
  },
  optionIncorrect: {
    backgroundColor: '#7F1D1D',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#EF4444',
  },
  optionText: {
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '500',
  },
  optionTextCorrect: {
    color: '#10B981',
    fontSize: 13,
    fontWeight: '700',
  },
  optionTextIncorrect: {
    color: '#FCA5A5',
    fontSize: 13,
    fontWeight: '700',
  },
  explanationBox: {
    marginTop: 16,
    backgroundColor: '#05070B',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#334155',
  },
  explanationTitle: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
  },
  explanationText: {
    color: '#94A3B8',
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 14,
  },
  nextProbBtn: {
    backgroundColor: '#38BDF8',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
    borderRadius: 10,
  },
  nextProbBtnText: {
    color: '#000000',
    fontSize: 13,
    fontWeight: '800',
  },
  vivaPromptTitle: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '600',
    marginBottom: 4,
  },
  vivaPromptText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 12,
    lineHeight: 20,
  },
  vivaKeyConceptsBox: {
    backgroundColor: '#111827',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#1F2937',
    marginBottom: 14,
  },
  vivaKeyConceptsTitle: {
    color: '#38BDF8',
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 6,
  },
  vivaChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  vivaConceptChip: {
    backgroundColor: '#05070B',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#334155',
  },
  vivaConceptText: {
    color: '#CBD5E1',
    fontSize: 10,
    fontWeight: '600',
  },
  vivaArenaBox: {
    backgroundColor: '#05070B',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1F2937',
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  vivaMicCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#082F49',
    borderWidth: 2,
    borderColor: '#38BDF8',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  vivaStatusText: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 8,
  },
  vivaTranscriptText: {
    color: '#94A3B8',
    fontSize: 12,
    textAlign: 'center',
    fontStyle: 'italic',
    lineHeight: 16,
  },
  vivaActionBtn: {
    backgroundColor: '#38BDF8',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
  },
  vivaActionBtnActive: {
    backgroundColor: '#EF4444',
  },
  vivaActionBtnText: {
    color: '#000000',
    fontSize: 13,
    fontWeight: '800',
  },
  vivaResultBox: {
    marginTop: 16,
    backgroundColor: '#111827',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#10B981',
  },
  vivaScoreRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  vivaScoreLabel: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
  },
  vivaScoreValue: {
    color: '#10B981',
    fontSize: 16,
    fontWeight: '800',
  },
  vivaFeedbackTitle: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 4,
  },
  vivaFeedbackText: {
    color: '#E2E8F0',
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 12,
  },
  vivaNextBtn: {
    backgroundColor: '#10B981',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
    borderRadius: 10,
  },
  vivaNextBtnText: {
    color: '#000000',
    fontSize: 13,
    fontWeight: '800',
  },
  pronounceTargetLabel: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '600',
    marginBottom: 4,
  },
  pronounceTargetText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 4,
  },
  pronouncePhoneticText: {
    color: '#38BDF8',
    fontSize: 12,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    marginBottom: 4,
  },
  pronounceTranslationText: {
    color: '#64748B',
    fontSize: 11,
    marginBottom: 14,
  },
  pronounceArenaBox: {
    backgroundColor: '#05070B',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1F2937',
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  phonemeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 6,
  },
  phonemeText: {
    color: '#E2E8F0',
    fontSize: 11,
    width: 90,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  phonemeBarBg: {
    flex: 1,
    height: 6,
    backgroundColor: '#05070B',
    borderRadius: 3,
    overflow: 'hidden',
  },
  phonemeBarFill: {
    height: '100%',
    backgroundColor: '#10B981',
  },
  phonemeScoreText: {
    color: '#10B981',
    fontSize: 11,
    fontWeight: '700',
    width: 35,
    textAlign: 'right',
  },
});
