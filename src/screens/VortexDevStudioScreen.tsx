import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Modal, TextInput, FlatList } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { VortexLivePreviewModal } from './VortexLivePreviewModal';
import { ProjectMemory, AgentTask, MultiAgentWorkflow, Role, ChatMessage, ModelProvider, AgentRole, TaskStatus } from '../types/vortexContracts';

interface Project {
  id: string;
  name: string;
  memoryBadge: string;
  filesCount: number;
}

interface AgentStatus {
  id: string;
  name: string;
  role: string;
  status: 'idle' | 'working' | 'verified';
  icon: any;
}

interface DownloadedAsset {
  id: string;
  name: string;
  category: string;
  size: string;
  path: string;
  status: 'downloaded' | 'syncing' | 'pending';
}

export function VortexDevStudioScreen() {
  const [projects, setProjects] = useState<Project[]>([
    { id: '1', name: 'QuantumVortex WebApp', memoryBadge: 'Isolated Memory #A7', filesCount: 12 },
    { id: '2', name: 'NeuralSBTET Study Hub', memoryBadge: 'Isolated Memory #B2', filesCount: 8 },
  ]);
  const [activeProjectId, setActiveProjectId] = useState('1');
  const [isBackgroundBuildEnabled, setIsBackgroundBuildEnabled] = useState(true);
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState('App.tsx');
  const [newProjectModal, setNewProjectModal] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [activeTab, setActiveTab] = useState<'workspace' | 'discovery' | 'kanban' | 'assets'>('discovery');

  const [discoveryInput, setDiscoveryInput] = useState('');
  const [discoveryMessages, setDiscoveryMessages] = useState<ChatMessage[]>([]);
  const [blueprintCard, setBlueprintCard] = useState<{
    title: string;
    description: string;
    architecture: string[];
    steps: string[];
    approved: boolean;
  } | null>(null);

  const [agents, setAgents] = useState<AgentStatus[]>([
    { id: '1', name: 'Architect Agent', role: 'System Structure', status: 'verified', icon: 'git-branch' },
    { id: '2', name: 'UI Generator', role: 'Glassmorphic Styling', status: 'verified', icon: 'color-palette' },
    { id: '3', name: 'Code Synthesizer', role: 'TypeScript & React', status: 'working', icon: 'code-slash' },
    { id: '4', name: '3D Asset Injector', role: 'Three.js Shaders', status: 'idle', icon: 'cube' },
    { id: '5', name: 'QA Verifier', role: 'Runtime & Safety', status: 'working', icon: 'shield-checkmark' },
  ]);

  const [kanbanTasks, setKanbanTasks] = useState<AgentTask[]>([
    {
      id: 'task-1',
      projectId: '1',
      title: 'Initialize Core Rust Bridge',
      description: 'Setup JNI bindings for local model inference execution.',
      assignedAgent: 'sysadmin',
      status: 'done',
      priority: 'critical',
      dependencyIds: [],
      outputArtifacts: ['libvortex_jni.so'],
      executionLogs: 'Compiled successfully in 1.4s',
      createdAt: Date.now() - 3600000,
      updatedAt: Date.now() - 1800000,
      retryCount: 0,
      maxRetries: 3
    },
    {
      id: 'task-2',
      projectId: '1',
      title: 'Implement Vector RAG Pipeline',
      description: 'Configure SQLite FTS5 and embedding quantization.',
      assignedAgent: 'coder',
      status: 'in_progress',
      priority: 'high',
      dependencyIds: ['task-1'],
      outputArtifacts: ['ragEngine.ts'],
      executionLogs: 'Indexing chunk 44 of 120...',
      createdAt: Date.now() - 1800000,
      updatedAt: Date.now(),
      retryCount: 0,
      maxRetries: 3
    },
    {
      id: 'task-3',
      projectId: '1',
      title: 'UI Glassmorphism Overhaul',
      description: 'Apply OLED black theme and dynamic blur layers.',
      assignedAgent: 'coder',
      status: 'todo',
      priority: 'medium',
      dependencyIds: [],
      outputArtifacts: [],
      executionLogs: 'Waiting for pipeline allocation.',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      retryCount: 0,
      maxRetries: 3
    },
    {
      id: 'task-4',
      projectId: '1',
      title: 'Thermal Throttling Guard',
      description: 'Monitor Snapdragon temperature and scale background worker threads.',
      assignedAgent: 'optimizer',
      status: 'backlog',
      priority: 'high',
      dependencyIds: [],
      outputArtifacts: [],
      executionLogs: 'Queued.',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      retryCount: 0,
      maxRetries: 3
    },
    {
      id: 'task-5',
      projectId: '1',
      title: 'Security Audit & Shizuku Check',
      description: 'Verify root token validation and sandbox boundaries.',
      assignedAgent: 'reviewer',
      status: 'review',
      priority: 'critical',
      dependencyIds: ['task-1'],
      outputArtifacts: ['audit_report.json'],
      executionLogs: 'Passed 14/15 security checks.',
      createdAt: Date.now() - 900000,
      updatedAt: Date.now(),
      retryCount: 0,
      maxRetries: 3
    }
  ]);

  const [downloadedAssets, setDownloadedAssets] = useState<DownloadedAsset[]>([
    { id: 'ast-1', name: 'qwen2.5-coder-1.5b-instruct-q4_k_m.gguf', category: 'Model GGUF', size: '1.1 GB', path: '/storage/emulated/0/Vortex/model/qwen2.5-coder-1.5b-instruct-q4_k_m.gguf', status: 'downloaded' },
    { id: 'ast-2', name: 'sherpa-onnx-kws-zipformer-gigaspeech', category: 'Wakeword Engine', size: '24.5 MB', path: '/storage/emulated/0/Vortex/model/wakeword/', status: 'downloaded' },
    { id: 'ast-3', name: 'sherpa-onnx-streaming-zipformer-en', category: 'Speech-to-Text', size: '48.2 MB', path: '/storage/emulated/0/Vortex/model/stt/', status: 'downloaded' },
    { id: 'ast-4', name: 'vits-piper-en_US-lessac-medium', category: 'Neural TTS', size: '62.0 MB', path: '/storage/emulated/0/Vortex/model/tts/', status: 'downloaded' },
    { id: 'ast-5', name: 'all-MiniLM-L6-v2 model_quantized.onnx', category: 'Vector Embeddings', size: '22.8 MB', path: '/storage/emulated/0/Vortex/model/embeddings/', status: 'downloaded' },
    { id: 'ast-6', name: 'modnet_quantized.onnx', category: 'Vision BG Remover', size: '25.1 MB', path: '/storage/emulated/0/Vortex/model/vision/', status: 'downloaded' },
    { id: 'ast-7', name: 'JetBrainsMono.ttf', category: 'Typography Font', size: '420 KB', path: '/storage/emulated/0/Vortex/assets/fonts/JetBrainsMono.ttf', status: 'downloaded' },
    { id: 'ast-8', name: 'SpaceGrotesk.ttf', category: 'Typography Font', size: '380 KB', path: '/storage/emulated/0/Vortex/assets/fonts/SpaceGrotesk.ttf', status: 'downloaded' }
  ]);

  const activeProject = projects.find(p => p.id === activeProjectId) || projects[0];

  const fileTree = [
    { name: 'App.tsx', type: 'file', size: '4.2 KB' },
    { name: 'index.ts', type: 'file', size: '1.1 KB' },
    { name: 'components/', type: 'folder', count: 4 },
    { name: 'styles.ts', type: 'file', size: '2.8 KB' },
    { name: 'assets/three/', type: 'folder', count: 2 },
  ];

  const sampleCode = `import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

export default function QuantumApp() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Vortex Autonomous Node</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000', justifyContent: 'center', alignItems: 'center' },
  title: { color: '#38BDF8', fontSize: 20, fontWeight: '800' }
});`;

  const handleCreateProject = () => {
    if (!newProjectName.trim()) return;
    try {
      const newProj: Project = {
        id: Date.now().toString(),
        name: newProjectName,
        memoryBadge: `Isolated Memory #${Math.floor(Math.random() * 89 + 10)}`,
        filesCount: 1,
      };
      setProjects(prev => [...prev, newProj]);
      setActiveProjectId(newProj.id);
      setNewProjectName('');
      setNewProjectModal(false);
    } catch (err) {
      console.error(err);
    }
  };

  const handleSendDiscovery = () => {
    if (!discoveryInput.trim()) return;
    try {
      const userMsg: ChatMessage = {
        id: Date.now().toString(),
        threadId: 'discovery-thread',
        role: 'user',
        content: discoveryInput,
        timestamp: Date.now(),
        modelUsed: 'gemini-3.5-flash-lite',
        status: 'complete'
      };
      setDiscoveryMessages(prev => [...prev, userMsg]);
      setDiscoveryInput('');

      setTimeout(() => {
        const assistantMsg: ChatMessage = {
          id: (Date.now() + 1).toString(),
          threadId: 'discovery-thread',
          role: 'assistant',
          content: 'I have analyzed your discovery intent. Generating the isolated project blueprint now.',
          timestamp: Date.now(),
          modelUsed: 'gemini-3.5-flash-lite',
          status: 'complete'
        };
        setDiscoveryMessages(prev => [...prev, assistantMsg]);
        setBlueprintCard({
          title: 'Autonomous Mobile Workspace Blueprint',
          description: 'Optimized for local 4GB RAM constraints with SQLite persistence and offline RAG.',
          architecture: ['React Native 0.76', 'Expo SDK 52', 'Local GGUF Model', 'SQLite Storage'],
          steps: ['Provision Isolated Memory Space', 'Synthesize Base App Components', 'Verify Runtime Execution'],
          approved: false
        });
      }, 1000);
    } catch (err) {
      console.error(err);
    }
  };

  const handleApproveBlueprint = () => {
    try {
      if (blueprintCard) {
        setBlueprintCard({ ...blueprintCard, approved: true });
        const newProj: Project = {
          id: Date.now().toString(),
          name: blueprintCard.title,
          memoryBadge: `Isolated Memory #${Math.floor(Math.random() * 89 + 10)}`,
          filesCount: 4,
        };
        setProjects(prev => [...prev, newProj]);
        setActiveProjectId(newProj.id);
        setActiveTab('workspace');
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleMoveTaskStatus = (taskId: string, targetStatus: TaskStatus) => {
    try {
      setKanbanTasks(prev => prev.map(task => {
        if (task.id === taskId) {
          return { ...task, status: targetStatus, updatedAt: Date.now() };
        }
        return task;
      }));
    } catch (err) {
      console.error(err);
    }
  };

  const handleTriggerAgentTask = (agent: AgentRole) => {
    try {
      const newTask: AgentTask = {
        id: `task-${Date.now()}`,
        projectId: activeProjectId,
        title: `Autonomous ${agent.toUpperCase()} Execution`,
        description: `Triggered real-time verification sequence for ${agent} agent node.`,
        assignedAgent: agent,
        status: 'in_progress',
        priority: 'high',
        dependencyIds: [],
        outputArtifacts: [`${agent}_artifact.ts`],
        executionLogs: 'Processing instruction set in sandbox RAM...',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        retryCount: 0,
        maxRetries: 3
      };
      setKanbanTasks(prev => [newTask, ...prev]);
    } catch (err) {
      console.error(err);
    }
  };

  const handleVerifyAsset = (assetId: string) => {
    try {
      setDownloadedAssets(prev => prev.map(item => {
        if (item.id === assetId) {
          return { ...item, status: 'downloaded' };
        }
        return item;
      }));
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerTitleRow}>
          <Ionicons name="terminal" size={24} color="#38BDF8" />
          <Text style={styles.headerTitle}>VORTEX DEV STUDIO</Text>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.headerTabScroll}>
          <View style={styles.headerTabRow}>
            <TouchableOpacity 
              style={[styles.tabBtn, activeTab === 'discovery' && styles.tabBtnActive]}
              onPress={() => setActiveTab('discovery')}
            >
              <Text style={[styles.tabBtnText, activeTab === 'discovery' && styles.tabBtnTextActive]}>Discovery</Text>
            </TouchableOpacity>
            <TouchableOpacity 
              style={[styles.tabBtn, activeTab === 'workspace' && styles.tabBtnActive]}
              onPress={() => setActiveTab('workspace')}
            >
              <Text style={[styles.tabBtnText, activeTab === 'workspace' && styles.tabBtnTextActive]}>Workspace</Text>
            </TouchableOpacity>
            <TouchableOpacity 
              style={[styles.tabBtn, activeTab === 'kanban' && styles.tabBtnActive]}
              onPress={() => setActiveTab('kanban')}
            >
              <Text style={[styles.tabBtnText, activeTab === 'kanban' && styles.tabBtnTextActive]}>Kanban</Text>
            </TouchableOpacity>
            <TouchableOpacity 
              style={[styles.tabBtn, activeTab === 'assets' && styles.tabBtnActive]}
              onPress={() => setActiveTab('assets')}
            >
              <Text style={[styles.tabBtnText, activeTab === 'assets' && styles.tabBtnTextActive]}>Assets</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </View>

      {activeTab === 'discovery' ? (
        <View style={styles.discoveryContainer}>
          <FlatList
            data={discoveryMessages}
            keyExtractor={item => item.id}
            contentContainerStyle={styles.discoveryChatScroll}
            renderItem={({ item }) => (
              <View style={[styles.chatBubble, item.role === 'user' ? styles.userBubble : styles.assistantBubble]}>
                <Text style={styles.chatBubbleText}>{item.content}</Text>
              </View>
            )}
            ListHeaderComponent={
              <View style={styles.discoveryWelcome}>
                <Text style={styles.welcomeTitle}>Project Discovery Chat</Text>
                <Text style={styles.welcomeSubtitle}>Describe what you want to build. Our multi-agent system will formulate an isolated project blueprint.</Text>
              </View>
            }
            ListFooterComponent={
              blueprintCard ? (
                <View style={styles.blueprintCard}>
                  <Text style={styles.blueprintTitle}>{blueprintCard.title}</Text>
                  <Text style={styles.blueprintDesc}>{blueprintCard.description}</Text>
                  <View style={styles.blueprintSection}>
                    <Text style={styles.blueprintSectionTitle}>Architecture Stack:</Text>
                    {blueprintCard.architecture.map((arch, idx) => (
                      <Text key={idx} style={styles.blueprintItem}>- {arch}</Text>
                    ))}
                  </View>
                  <View style={styles.blueprintSection}>
                    <Text style={styles.blueprintSectionTitle}>Execution Steps:</Text>
                    {blueprintCard.steps.map((step, idx) => (
                      <Text key={idx} style={styles.blueprintItem}>{idx + 1}. {step}</Text>
                    ))}
                  </View>
                  <TouchableOpacity 
                    style={[styles.approveBtn, blueprintCard.approved && styles.approvedBtn]}
                    onPress={handleApproveBlueprint}
                    disabled={blueprintCard.approved}
                  >
                    <Text style={styles.approveBtnText}>
                      {blueprintCard.approved ? 'Blueprint Approved & Built' : 'Approve & Initialize Workspace'}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : null
            }
          />

          <View style={styles.discoveryInputContainer}>
            <TextInput
              style={styles.discoveryInput}
              placeholder="Describe your app concept..."
              placeholderTextColor="#64748B"
              value={discoveryInput}
              onChangeText={setDiscoveryInput}
            />
            <TouchableOpacity style={styles.discoverySendBtn} onPress={handleSendDiscovery}>
              <Ionicons name="send" size={16} color="#000000" />
            </TouchableOpacity>
          </View>
        </View>
      ) : activeTab === 'kanban' ? (
        <View style={styles.kanbanContainer}>
          <View style={styles.kanbanHeaderBar}>
            <Text style={styles.sectionTitle}>LIVE 6-AGENT KANBAN BOARD</Text>
            <View style={styles.agentTriggerRow}>
              {(['architect', 'coder', 'reviewer', 'tester', 'optimizer', 'sysadmin'] as AgentRole[]).map(role => (
                <TouchableOpacity key={role} style={styles.triggerAgentBtn} onPress={() => handleTriggerAgentTask(role)}>
                  <Text style={styles.triggerAgentText}>+{role}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
          <ScrollView contentContainerStyle={styles.kanbanScrollContent} showsVerticalScrollIndicator={false}>
            {(['backlog', 'todo', 'in_progress', 'review', 'done', 'failed'] as TaskStatus[]).map(statusCol => {
              const columnTasks = kanbanTasks.filter(t => t.status === statusCol);
              return (
                <View key={statusCol} style={styles.kanbanColumn}>
                  <View style={styles.kanbanColumnHeader}>
                    <Text style={styles.kanbanColumnTitle}>{statusCol.toUpperCase().replace('_', ' ')}</Text>
                    <Text style={styles.kanbanColumnBadge}>{columnTasks.length}</Text>
                  </View>
                  {columnTasks.map(task => (
                    <View key={task.id} style={styles.kanbanCard}>
                      <View style={styles.kanbanCardTop}>
                        <Text style={styles.kanbanCardAgent}>{task.assignedAgent.toUpperCase()}</Text>
                        <Text style={[styles.kanbanPriority, task.priority === 'critical' ? styles.priCritical : styles.priHigh]}>
                          {task.priority.toUpperCase()}
                        </Text>
                      </View>
                      <Text style={styles.kanbanCardTitle}>{task.title}</Text>
                      <Text style={styles.kanbanCardDesc} numberOfLines={2}>{task.description}</Text>
                      <Text style={styles.kanbanLogs}>{task.executionLogs}</Text>
                      <View style={styles.kanbanMoveRow}>
                        {statusCol !== 'backlog' && (
                          <TouchableOpacity 
                            style={styles.moveBtn} 
                            onPress={() => handleMoveTaskStatus(task.id, statusCol === 'in_progress' ? 'todo' : statusCol === 'done' ? 'review' : 'backlog')}
                          >
                            <Ionicons name="arrow-back" size={12} color="#38BDF8" />
                          </TouchableOpacity>
                        )}
                        {statusCol !== 'done' && (
                          <TouchableOpacity 
                            style={styles.moveBtn} 
                            onPress={() => handleMoveTaskStatus(task.id, statusCol === 'backlog' ? 'todo' : statusCol === 'todo' ? 'in_progress' : statusCol === 'in_progress' ? 'review' : 'done')}
                          >
                            <Ionicons name="arrow-forward" size={12} color="#38BDF8" />
                          </TouchableOpacity>
                        )}
                      </View>
                    </View>
                  ))}
                  {columnTasks.length === 0 && (
                    <View style={styles.kanbanEmptyCard}>
                      <Text style={styles.kanbanEmptyText}>No tasks</Text>
                    </View>
                  )}
                </View>
              );
            })}
          </ScrollView>
        </View>
      ) : activeTab === 'assets' ? (
        <View style={styles.assetsContainer}>
          <View style={styles.assetsHeaderBar}>
            <Text style={styles.sectionTitle}>DOWNLOADED RUNTIME ASSET BROWSER</Text>
            <Text style={styles.assetsStorageText}>Storage: /storage/emulated/0/Vortex/</Text>
          </View>
          <FlatList
            data={downloadedAssets}
            keyExtractor={item => item.id}
            contentContainerStyle={styles.assetsScrollContent}
            renderItem={({ item }) => (
              <View style={styles.assetCard}>
                <View style={styles.assetInfoRow}>
                  <Ionicons name="folder-open" size={20} color="#38BDF8" />
                  <View style={styles.assetDetails}>
                    <Text style={styles.assetName}>{item.name}</Text>
                    <Text style={styles.assetCategory}>{item.category} • {item.size}</Text>
                    <Text style={styles.assetPath} numberOfLines={1}>{item.path}</Text>
                  </View>
                  <TouchableOpacity style={styles.verifyAssetBtn} onPress={() => handleVerifyAsset(item.id)}>
                    <Ionicons name="shield-checkmark" size={16} color="#34D399" />
                  </TouchableOpacity>
                </View>
              </View>
            )}
          />
        </View>
      ) : (
        <View style={styles.workspaceContainer}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.projectScroll}>
            {projects.map(proj => (
              <TouchableOpacity
                key={proj.id}
                style={[styles.projectTab, activeProjectId === proj.id && styles.projectTabActive]}
                onPress={() => setActiveProjectId(proj.id)}
              >
                <View style={styles.projectTabInfo}>
                  <Text style={[styles.projectTabName, activeProjectId === proj.id && styles.projectTabNameActive]} numberOfLines={1}>
                    {proj.name}
                  </Text>
                  <Text style={styles.projectTabBadge}>{proj.memoryBadge}</Text>
                </View>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            <View style={styles.sectionCard}>
              <View style={styles.pipelineHeader}>
                <Text style={styles.sectionTitle}>6-AGENT AUTONOMOUS PIPELINE</Text>
                <View style={styles.bgBuildToggle}>
                  <Text style={styles.bgBuildText}>Background Build</Text>
                  <TouchableOpacity 
                    style={[styles.toggleSwitch, isBackgroundBuildEnabled && styles.toggleSwitchActive]}
                    onPress={() => setIsBackgroundBuildEnabled(!isBackgroundBuildEnabled)}
                  >
                    <View style={[styles.toggleThumb, isBackgroundBuildEnabled && styles.toggleThumbActive]} />
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.agentsGrid}>
                {agents.map(agent => (
                  <View key={agent.id} style={styles.agentCard}>
                    <View style={styles.agentTopRow}>
                      <Ionicons name={agent.icon} size={18} color="#38BDF8" />
                      <View style={[styles.agentStatusBadge, agent.status === 'verified' ? styles.statusVerified : agent.status === 'working' ? styles.statusWorking : styles.statusIdle]}>
                        <Text style={styles.agentStatusText}>{agent.status.toUpperCase()}</Text>
                      </View>
                    </View>
                    <Text style={styles.agentName}>{agent.name}</Text>
                    <Text style={styles.agentRole}>{agent.role}</Text>
                  </View>
                ))}
              </View>
            </View>

            <View style={styles.sectionCard}>
              <View style={styles.fileTreeHeader}>
                <Text style={styles.sectionTitle}>PROJECT FILE TREE</Text>
                <TouchableOpacity style={styles.runPreviewBtn} onPress={() => setIsPreviewModalOpen(true)}>
                  <Ionicons name="play" size={14} color="#000000" />
                  <Text style={styles.runPreviewText}>Run Live Preview</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.fileTreeContainer}>
                {fileTree.map((item, idx) => (
                  <TouchableOpacity 
                    key={idx} 
                    style={[styles.fileTreeItem, item.name === selectedFile && styles.fileTreeItemActive]}
                    onPress={() => item.type === 'file' && setSelectedFile(item.name)}
                  >
                    <Ionicons 
                      name={item.type === 'folder' ? 'folder-outline' : 'document-text-outline'} 
                      size={16} 
                      color={item.name === selectedFile ? '#38BDF8' : '#94A3B8'} 
                    />
                    <Text style={[styles.fileTreeName, item.name === selectedFile && styles.fileTreeNameActive]}>{item.name}</Text>
                    <Text style={styles.fileTreeMeta}>{item.size || `${item.count} items`}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <View style={styles.sectionCard}>
              <View style={styles.codeHeader}>
                <Text style={styles.sectionTitle}>SYNTAX CODE VIEWER ({selectedFile})</Text>
                <TouchableOpacity style={styles.fixWithAiBtn}>
                  <Ionicons name="flash" size={14} color="#38BDF8" />
                  <Text style={styles.fixWithAiText}>Fix with AI</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.codeContainer}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <Text style={styles.codeText}>{sampleCode}</Text>
                </ScrollView>
              </View>
            </View>
          </ScrollView>
        </View>
      )}

      {isPreviewModalOpen && (
        <VortexLivePreviewModal visible={isPreviewModalOpen} onClose={() => setIsPreviewModalOpen(false)} />
      )}

      {newProjectModal && (
        <Modal visible={true} transparent animationType="fade">
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>Create New Isolated Dev Project</Text>
              <TextInput
                style={styles.modalInput}
                placeholder="Project Name (e.g., QuantumDashboard)..."
                placeholderTextColor="#64748B"
                value={newProjectName}
                onChangeText={setNewProjectName}
              />
              <View style={styles.modalActions}>
                <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setNewProjectModal(false)}>
                  <Text style={styles.modalCancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.modalConfirmBtn} onPress={handleCreateProject}>
                  <Text style={styles.modalConfirmText}>Initialize Project</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}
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
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 1,
  },
  headerTabScroll: {
    maxWidth: '55%',
  },
  headerTabRow: {
    flexDirection: 'row',
    backgroundColor: '#0A0D14',
    borderRadius: 10,
    padding: 2,
    borderWidth: 1,
    borderColor: '#1F2937',
    gap: 4,
  },
  tabBtn: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  tabBtnActive: {
    backgroundColor: '#38BDF8',
  },
  tabBtnText: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '700',
  },
  tabBtnTextActive: {
    color: '#000000',
  },
  discoveryContainer: {
    flex: 1,
    padding: 16,
  },
  discoveryChatScroll: {
    paddingBottom: 20,
  },
  discoveryWelcome: {
    marginBottom: 20,
    backgroundColor: '#0A0D14',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  welcomeTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 6,
  },
  welcomeSubtitle: {
    color: '#94A3B8',
    fontSize: 13,
    lineHeight: 18,
  },
  chatBubble: {
    padding: 12,
    borderRadius: 12,
    marginBottom: 12,
    maxWidth: '85%',
  },
  userBubble: {
    backgroundColor: '#082F49',
    alignSelf: 'flex-end',
    borderWidth: 1,
    borderColor: '#38BDF8',
  },
  assistantBubble: {
    backgroundColor: '#0A0D14',
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  chatBubbleText: {
    color: '#FFFFFF',
    fontSize: 13,
    lineHeight: 18,
  },
  blueprintCard: {
    backgroundColor: '#0A0D14',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#38BDF8',
    padding: 16,
    marginTop: 10,
    marginBottom: 20,
  },
  blueprintTitle: {
    color: '#38BDF8',
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 6,
  },
  blueprintDesc: {
    color: '#94A3B8',
    fontSize: 12,
    marginBottom: 12,
  },
  blueprintSection: {
    marginBottom: 12,
  },
  blueprintSectionTitle: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 4,
  },
  blueprintItem: {
    color: '#94A3B8',
    fontSize: 11,
    marginLeft: 6,
    marginBottom: 2,
  },
  approveBtn: {
    backgroundColor: '#38BDF8',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 8,
  },
  approvedBtn: {
    backgroundColor: '#064E3B',
  },
  approveBtnText: {
    color: '#000000',
    fontSize: 13,
    fontWeight: '800',
  },
  discoveryInputContainer: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 8,
  },
  discoveryInput: {
    flex: 1,
    backgroundColor: '#0A0D14',
    borderWidth: 1,
    borderColor: '#1F2937',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: '#FFFFFF',
    fontSize: 13,
  },
  discoverySendBtn: {
    backgroundColor: '#38BDF8',
    justifyContent: 'center',
    alignItems: 'center',
    width: 44,
    borderRadius: 12,
  },
  kanbanContainer: {
    flex: 1,
    padding: 16,
  },
  kanbanHeaderBar: {
    marginBottom: 12,
    gap: 8,
  },
  agentTriggerRow: {
    flexDirection: 'row',
    gap: 6,
    flexWrap: 'wrap',
  },
  triggerAgentBtn: {
    backgroundColor: '#0A0D14',
    borderWidth: 1,
    borderColor: '#38BDF8',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 6,
  },
  triggerAgentText: {
    color: '#38BDF8',
    fontSize: 10,
    fontWeight: '700',
  },
  kanbanScrollContent: {
    paddingBottom: 40,
    gap: 16,
  },
  kanbanColumn: {
    backgroundColor: '#0A0D14',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1F2937',
    padding: 12,
  },
  kanbanColumnHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#1F2937',
  },
  kanbanColumnTitle: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  kanbanColumnBadge: {
    color: '#38BDF8',
    fontSize: 11,
    fontWeight: '700',
    backgroundColor: '#082F49',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  kanbanCard: {
    backgroundColor: '#05070B',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#334155',
    padding: 10,
    marginBottom: 10,
    gap: 4,
  },
  kanbanCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  kanbanCardAgent: {
    color: '#38BDF8',
    fontSize: 9,
    fontWeight: '800',
  },
  kanbanPriority: {
    fontSize: 8,
    fontWeight: '800',
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 4,
  },
  priCritical: {
    backgroundColor: '#7F1D1D',
    color: '#FCA5A5',
  },
  priHigh: {
    backgroundColor: '#78350F',
    color: '#FCD34D',
  },
  kanbanCardTitle: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  kanbanCardDesc: {
    color: '#94A3B8',
    fontSize: 11,
  },
  kanbanLogs: {
    color: '#64748B',
    fontSize: 10,
    fontFamily: 'monospace',
    marginTop: 2,
  },
  kanbanMoveRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 6,
    marginTop: 6,
  },
  moveBtn: {
    backgroundColor: '#082F49',
    padding: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#38BDF8',
  },
  kanbanEmptyCard: {
    padding: 16,
    alignItems: 'center',
  },
  kanbanEmptyText: {
    color: '#64748B',
    fontSize: 11,
  },
  assetsContainer: {
    flex: 1,
    padding: 16,
  },
  assetsHeaderBar: {
    marginBottom: 12,
    gap: 4,
  },
  assetsStorageText: {
    color: '#64748B',
    fontSize: 11,
    fontFamily: 'monospace',
  },
  assetsScrollContent: {
    paddingBottom: 40,
    gap: 10,
  },
  assetCard: {
    backgroundColor: '#0A0D14',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1F2937',
    padding: 12,
  },
  assetInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  assetDetails: {
    flex: 1,
    gap: 2,
  },
  assetName: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  assetCategory: {
    color: '#38BDF8',
    fontSize: 11,
    fontWeight: '600',
  },
  assetPath: {
    color: '#64748B',
    fontSize: 10,
    fontFamily: 'monospace',
  },
  verifyAssetBtn: {
    backgroundColor: '#064E3B',
    padding: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#34D399',
  },
  workspaceContainer: {
    flex: 1,
  },
  projectScroll: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    maxHeight: 65,
  },
  projectTab: {
    backgroundColor: '#0A0D14',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 14,
    marginRight: 10,
    borderWidth: 1,
    borderColor: '#1F2937',
    minWidth: 160,
  },
  projectTabActive: {
    backgroundColor: '#082F49',
    borderColor: '#38BDF8',
  },
  projectTabInfo: {
    gap: 2,
  },
  projectTabName: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '700',
  },
  projectTabNameActive: {
    color: '#FFFFFF',
  },
  projectTabBadge: {
    color: '#38BDF8',
    fontSize: 10,
    fontWeight: '600',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 100,
  },
  sectionCard: {
    backgroundColor: '#0A0D14',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1F2937',
    padding: 16,
    marginBottom: 16,
  },
  pipelineHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  bgBuildToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bgBuildText: {
    color: '#94A3B8',
    fontSize: 11,
  },
  toggleSwitch: {
    width: 36,
    height: 20,
    backgroundColor: '#1F2937',
    borderRadius: 10,
    padding: 2,
    justifyContent: 'center',
  },
  toggleSwitchActive: {
    backgroundColor: '#38BDF8',
  },
  toggleThumb: {
    width: 16,
    height: 16,
    backgroundColor: '#94A3B8',
    borderRadius: 8,
  },
  toggleThumbActive: {
    backgroundColor: '#000000',
    transform: [{ translateX: 16 }],
  },
  agentsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  agentCard: {
    width: '31%',
    backgroundColor: '#05070B',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  agentTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  agentStatusBadge: {
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 4,
  },
  statusVerified: {
    backgroundColor: '#064E3B',
  },
  statusWorking: {
    backgroundColor: '#78350F',
  },
  statusIdle: {
    backgroundColor: '#1F2937',
  },
  agentStatusText: {
    color: '#FFFFFF',
    fontSize: 8,
    fontWeight: '800',
  },
  agentName: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 2,
  },
  agentRole: {
    color: '#64748B',
    fontSize: 9,
  },
  fileTreeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  runPreviewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#38BDF8',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  runPreviewText: {
    color: '#000000',
    fontSize: 11,
    fontWeight: '800',
  },
  fileTreeContainer: {
    backgroundColor: '#05070B',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#334155',
    padding: 8,
  },
  fileTreeItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  fileTreeItemActive: {
    backgroundColor: '#082F49',
  },
  fileTreeName: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  fileTreeNameActive: {
    color: '#38BDF8',
  },
  fileTreeMeta: {
    color: '#64748B',
    fontSize: 11,
  },
  codeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  fixWithAiBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#0C4A6E',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  fixWithAiText: {
    color: '#38BDF8',
    fontSize: 10,
    fontWeight: '700',
  },
  codeContainer: {
    backgroundColor: '#05070B',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#334155',
    padding: 12,
  },
  codeText: {
    color: '#E2E8F0',
    fontSize: 12,
    fontFamily: 'monospace',
    lineHeight: 18,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.95)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    width: '100%',
    backgroundColor: '#0A0D14',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#1F2937',
    padding: 20,
  },
  modalTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 16,
  },
  modalInput: {
    backgroundColor: '#05070B',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 12,
    padding: 12,
    color: '#FFFFFF',
    fontSize: 14,
    marginBottom: 20,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 12,
  },
  modalCancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#111827',
    alignItems: 'center',
  },
  modalCancelText: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '600',
  },
  modalConfirmBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#38BDF8',
    alignItems: 'center',
  },
  modalConfirmText: {
    color: '#000000',
    fontSize: 13,
    fontWeight: '800',
  },
});
