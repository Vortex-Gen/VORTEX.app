import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  TouchableOpacity,
  Text,
  StyleSheet,
  Dimensions,
  Animated,
  ScrollView,
  StatusBar,
  BackHandler,
  Platform,
  TextInput,
  Modal,
  FlatList,
  Vibration
} from 'react-native';
import { useVortexStore } from '../store/useVortexStore';
import { ChatThread, ProjectMemory } from '../types';

let LucideMock: any = {};
try {
  LucideMock = require('./LucideMock');
} catch {
  const FallbackIcon = () => null;
  LucideMock = {
    MessageSquare: FallbackIcon,
    Cpu: FallbackIcon,
    BookOpen: FallbackIcon,
    Code: FallbackIcon,
    Shield: FallbackIcon,
    Search: FallbackIcon,
    Menu: FallbackIcon,
    X: FallbackIcon,
    Plus: FallbackIcon,
    Pin: FallbackIcon,
    Folder: FallbackIcon,
    ChevronRight: FallbackIcon,
    Settings: FallbackIcon,
    GitBranch: FallbackIcon,
    Layers: FallbackIcon,
    Sliders: FallbackIcon,
    Check: FallbackIcon,
    Trash2: FallbackIcon,
    ArrowUpRight: FallbackIcon,
  };
}

const {
  MessageSquare,
  Cpu,
  BookOpen,
  Code,
  Shield,
  Search,
  Menu,
  X,
  Plus,
  Pin,
  Folder,
  ChevronRight,
  GitBranch,
  Layers,
  Check,
  Trash2,
  ArrowUpRight
} = LucideMock;

const { width } = Dimensions.get('window');
const DRAWER_WIDTH = width * 0.85;

export function VortexNavigationShell({ children }: { children: React.ReactNode }) {
  const activeScreen = useVortexStore((state: any) => state.activeScreen);
  const setActiveScreen = useVortexStore((state: any) => state.setActiveScreen);
  const threads = useVortexStore((state: any) => state.threads || []);
  const activeThreadId = useVortexStore((state: any) => state.activeThreadId);
  const setActiveThreadId = useVortexStore((state: any) => state.setActiveThread);
  const createNewThread = useVortexStore((state: any) => state.createThread);
  const projects = useVortexStore((state: any) => state.projects || []);
  const activeProjectId = useVortexStore((state: any) => state.activeProjectId);
  const setActiveProjectId = useVortexStore((state: any) => state.setActiveProject);
  const deleteThread = useVortexStore((state: any) => state.deleteThread);
  const togglePinThread = useVortexStore((state: any) => state.togglePinThread || (() => {}));

  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isProjectModalVisible, setIsProjectModalVisible] = useState(false);
  const [isThreadManagerVisible, setIsThreadManagerVisible] = useState(false);
  const [activeTabFilter, setActiveTabFilter] = useState<'all' | 'chats' | 'projects'>('all');
  
  const drawerAnim = useRef(new Animated.Value(-DRAWER_WIDTH)).current;
  const backdropAnim = useRef(new Animated.Value(0)).current;

  const workspaces = [
    { key: 'chat', label: 'Chat Assistant', icon: MessageSquare, badge: Array.isArray(threads) ? threads.length : 0 },
    { key: 'aiStudio', label: 'AI Studio', icon: Cpu, badge: null },
    { key: 'learningStudio', label: 'Learning Studio', icon: BookOpen, badge: null },
    { key: 'devStudio', label: 'Dev Studio', icon: Code, badge: Array.isArray(projects) ? projects.length : 0 },
    { key: 'settings', label: 'System Vault', icon: Shield, badge: null },
  ];

  const activeProject = (Array.isArray(projects) ? projects.find((p: ProjectMemory) => p.id === activeProjectId) : null) || {
    id: 'default',
    projectName: 'Vortex Core OS',
    rootPath: '/storage/emulated/0/Vortex',
    description: 'Active root workspace profile',
    techStack: ['React Native', 'TypeScript', 'Kotlin', 'ONNX'],
    activeBranch: 'main',
    envVariables: {},
    customInstructions: '',
    lastActiveTimestamp: Date.now(),
    totalFilesIndexed: 142,
    sqliteDbPath: '/storage/emulated/0/Vortex/vortex.db'
  } as ProjectMemory;

  useEffect(() => {
    try {
      if (isDrawerOpen) {
        Animated.parallel([
          Animated.timing(drawerAnim, {
            toValue: 0,
            duration: 220,
            useNativeDriver: true,
          }),
          Animated.timing(backdropAnim, {
            toValue: 1,
            duration: 220,
            useNativeDriver: true,
          }),
        ]).start();
      } else {
        Animated.parallel([
          Animated.timing(drawerAnim, {
            toValue: -DRAWER_WIDTH,
            duration: 180,
            useNativeDriver: true,
          }),
          Animated.timing(backdropAnim, {
            toValue: 0,
            duration: 180,
            useNativeDriver: true,
          }),
        ]).start();
      }
    } catch (err) {
      console.error(err);
    }
  }, [isDrawerOpen]);

  useEffect(() => {
    const backAction = () => {
      try {
        if (isDrawerOpen) {
          setIsDrawerOpen(false);
          return true;
        }
        if (isProjectModalVisible) {
          setIsProjectModalVisible(false);
          return true;
        }
        if (isThreadManagerVisible) {
          setIsThreadManagerVisible(false);
          return true;
        }
        return false;
      } catch (err) {
        return false;
      }
    };
    const backHandler = BackHandler.addEventListener('hardwareBackPress', backAction);
    return () => backHandler.remove();
  }, [isDrawerOpen, isProjectModalVisible, isThreadManagerVisible]);

  const toggleDrawer = () => {
    try {
      Vibration.vibrate(10);
      setIsDrawerOpen(!isDrawerOpen);
    } catch (err) {
      setIsDrawerOpen(!isDrawerOpen);
    }
  };

  const handleSelectWorkspace = (key: string) => {
    try {
      Vibration.vibrate(5);
      setActiveScreen(key);
      setIsDrawerOpen(false);
    } catch (err) {
      console.error(err);
    }
  };

  const handleSelectThread = (threadId: string) => {
    try {
      Vibration.vibrate(5);
      setActiveThreadId(threadId);
      setActiveScreen('chat');
      setIsDrawerOpen(false);
    } catch (err) {
      console.error(err);
    }
  };

  const handleNewChat = () => {
    try {
      Vibration.vibrate(10);
      if (createNewThread) {
        createNewThread();
      }
      setActiveScreen('chat');
      setIsDrawerOpen(false);
    } catch (err) {
      console.error(err);
    }
  };

  const handleSelectProject = (projectId: string) => {
    try {
      Vibration.vibrate(15);
      if (setActiveProjectId) {
        setActiveProjectId(projectId);
      }
      setIsProjectModalVisible(false);
    } catch (err) {
      console.error(err);
    }
  };

  const threadsArray = Array.isArray(threads) ? threads : Object.values(threads || {});
  const filteredThreads = threadsArray.filter((t: any) => 
    (t.title || '').toLowerCase().includes((searchQuery || '').toLowerCase()) ||
    (t.tagList || []).some((tag: string) => tag.toLowerCase().includes((searchQuery || '').toLowerCase()))
  );

  const pinnedThreads = filteredThreads.filter((t: any) => t.isPinned);
  const recentThreads = filteredThreads.filter((t: any) => !t.isPinned);

  const renderThreadRow = ({ item }: { item: ChatThread }) => {
    const isSelected = activeThreadId === item.id && activeScreen === 'chat';
    return (
      <View style={[styles.threadRowContainer, isSelected && styles.threadRowActive]}>
        <TouchableOpacity
          style={styles.threadRowMain}
          onPress={() => handleSelectThread(item.id)}
          activeOpacity={0.7}
        >
          <MessageSquare size={14} color={isSelected ? '#38BDF8' : '#6B7280'} style={styles.threadRowIcon} />
          <Text style={[styles.threadRowTitle, isSelected && styles.threadRowTitleActive]} numberOfLines={1}>
            {item.title}
          </Text>
          <Text style={styles.threadRowMeta}>{item.messageCount || 0} msgs</Text>
        </TouchableOpacity>
        
        <TouchableOpacity 
          style={styles.threadActionBtn} 
          onPress={() => togglePinThread && togglePinThread(item.id)}
          activeOpacity={0.7}
        >
          <Pin size={12} color={item.isPinned ? '#38BDF8' : '#4B5563'} fill={item.isPinned ? '#38BDF8' : 'transparent'} />
        </TouchableOpacity>

        <TouchableOpacity 
          style={styles.threadActionBtn} 
          onPress={() => deleteThread && deleteThread(item.id)}
          activeOpacity={0.7}
        >
          <Trash2 size={12} color="#EF4444" />
        </TouchableOpacity>
      </View>
    );
  };

  const renderProjectRow = ({ item }: { item: ProjectMemory }) => {
    const isSelected = activeProjectId === item.id;
    return (
      <TouchableOpacity
        style={[styles.projectModalCard, isSelected && styles.projectModalCardActive]}
        onPress={() => handleSelectProject(item.id)}
        activeOpacity={0.8}
      >
        <View style={styles.projectCardHeader}>
          <Layers size={18} color={isSelected ? '#38BDF8' : '#9CA3AF'} />
          <Text style={[styles.projectCardTitle, isSelected && styles.projectCardTitleActive]} numberOfLines={1}>
            {item.projectName}
          </Text>
          {isSelected && (
            <View style={styles.selectedBadge}>
              <Check size={12} color="#000000" />
            </View>
          )}
        </View>
        <Text style={styles.projectCardDesc} numberOfLines={2}>
          {item.description || item.rootPath}
        </Text>
        <View style={styles.projectCardFooter}>
          <View style={styles.branchTag}>
            <GitBranch size={10} color="#38BDF8" />
            <Text style={styles.branchTagText}>{item.activeBranch || 'main'}</Text>
          </View>
          <Text style={styles.filesIndexedText}>{item.totalFilesIndexed || 0} files indexed</Text>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#000000" />
      
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.menuButton} onPress={toggleDrawer} activeOpacity={0.7}>
          <Menu size={24} color="#FFFFFF" />
        </TouchableOpacity>

        <TouchableOpacity 
          style={styles.contextPillButton} 
          onPress={() => setIsProjectModalVisible(true)} 
          activeOpacity={0.8}
        >
          <View style={styles.contextPillIndicator} />
          <Text style={styles.contextPillTitle} numberOfLines={1}>
            {activeProject.projectName}
          </Text>
          <ChevronRight size={14} color="#9CA3AF" style={{ marginLeft: 4 }} />
        </TouchableOpacity>

        <TouchableOpacity style={styles.menuButton} onPress={handleNewChat} activeOpacity={0.7}>
          <Plus size={24} color="#38BDF8" />
        </TouchableOpacity>
      </View>

      <View style={styles.contentContainer}>
        {children}
      </View>

      {isDrawerOpen && (
        <Animated.View style={[styles.backdrop, { opacity: backdropAnim }]}>
          <TouchableOpacity style={styles.backdropTouch} activeOpacity={1} onPress={toggleDrawer} />
        </Animated.View>
      )}

      <Animated.View style={[styles.drawer, { transform: [{ translateX: drawerAnim }] }]}>
        <View style={styles.drawerHeader}>
          <View>
            <Text style={styles.drawerTitle}>VORTEX v5.0</Text>
            <Text style={styles.drawerSubtitle}>Autonomous Multi-Studio OS</Text>
          </View>
          <TouchableOpacity onPress={toggleDrawer} style={styles.closeButton}>
            <X size={22} color="#9CA3AF" />
          </TouchableOpacity>
        </View>

        <TouchableOpacity style={styles.newChatButton} onPress={handleNewChat} activeOpacity={0.8}>
          <Plus size={18} color="#000000" />
          <Text style={styles.newChatText}>New Execution Thread</Text>
        </TouchableOpacity>

        <View style={styles.searchContainer}>
          <Search size={16} color="#6B7280" style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search threads, tags & memory..."
            placeholderTextColor="#6B7280"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <X size={14} color="#6B7280" />
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.drawerTabRow}>
          <TouchableOpacity 
            style={[styles.drawerTab, activeTabFilter === 'all' && styles.drawerTabActive]} 
            onPress={() => setActiveTabFilter('all')}
          >
            <Text style={[styles.drawerTabText, activeTabFilter === 'all' && styles.drawerTabEditTextActive]}>All</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.drawerTab, activeTabFilter === 'chats' && styles.drawerTabActive]} 
            onPress={() => setActiveTabFilter('chats')}
          >
            <Text style={[styles.drawerTabText, activeTabFilter === 'chats' && styles.drawerTabEditTextActive]}>Chats</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.drawerTab, activeTabFilter === 'projects' && styles.drawerTabActive]} 
            onPress={() => setActiveTabFilter('projects')}
          >
            <Text style={[styles.drawerTabText, activeTabFilter === 'projects' && styles.drawerTabEditTextActive]}>Contexts</Text>
          </TouchableOpacity>
        </View>

        <ScrollView style={styles.drawerScroll} showsVerticalScrollIndicator={false} nestedScrollEnabled={true}>
          {(activeTabFilter === 'all' || activeTabFilter === 'chats') && (
            <>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>WORKSPACES</Text>
              </View>

              {workspaces.map((ws) => {
                const IconComponent = ws.icon;
                const isActive = activeScreen === ws.key;
                return (
                  <TouchableOpacity
                    key={ws.key}
                    style={[styles.workspaceItem, isActive && styles.workspaceItemActive]}
                    onPress={() => handleSelectWorkspace(ws.key)}
                    activeOpacity={0.7}
                  >
                    <IconComponent size={20} color={isActive ? '#38BDF8' : '#9CA3AF'} />
                    <Text style={[styles.workspaceLabel, isActive && styles.workspaceLabelActive]}>
                      {ws.label}
                    </Text>
                    {ws.badge !== null && ws.badge > 0 && (
                      <View style={styles.workspaceBadge}>
                        <Text style={styles.workspaceBadgeText}>{ws.badge}</Text>
                      </View>
                    )}
                    {isActive && <View style={styles.activeIndicator} />}
                  </TouchableOpacity>
                );
              })}

              {pinnedThreads.length > 0 && (
                <>
                  <View style={[styles.sectionHeader, { marginTop: 20 }]}>
                    <Pin size={14} color="#6B7280" />
                    <Text style={[styles.sectionTitle, { marginLeft: 6 }]}>PINNED THREADS</Text>
                  </View>
                  {pinnedThreads.map((thread: ChatThread) => {
                    const isSelected = activeThreadId === thread.id && activeScreen === 'chat';
                    return (
                      <TouchableOpacity
                        key={thread.id}
                        style={[styles.threadItem, isSelected && styles.threadItemActive]}
                        onPress={() => handleSelectThread(thread.id)}
                        activeOpacity={0.7}
                      >
                        <Pin size={12} color="#38BDF8" style={{ marginRight: 8 }} />
                        <Text style={[styles.threadTitle, isSelected && styles.threadTitleActive]} numberOfLines={1}>
                          {thread.title}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </>
              )}

              <View style={[styles.sectionHeader, { marginTop: 20 }]}>
                <Folder size={14} color="#6B7280" />
                <Text style={[styles.sectionTitle, { marginLeft: 6 }]}>RECENT THREADS</Text>
              </View>

              {recentThreads.map((thread: ChatThread) => {
                const isSelected = activeThreadId === thread.id && activeScreen === 'chat';
                return (
                  <TouchableOpacity
                    key={thread.id}
                    style={[styles.threadItem, isSelected && styles.threadItemActive]}
                    onPress={() => handleSelectThread(thread.id)}
                    activeOpacity={0.7}
                  >
                    <MessageSquare size={12} color="#6B7280" style={{ marginRight: 8 }} />
                    <Text style={[styles.threadTitle, isSelected && styles.threadTitleActive]} numberOfLines={1}>
                      {thread.title}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </>
          )}

          {(activeTabFilter === 'all' || activeTabFilter === 'projects') && (
            <>
              <View style={[styles.sectionHeader, { marginTop: 24 }]}>
                <Layers size={14} color="#6B7280" />
                <Text style={[styles.sectionTitle, { marginLeft: 6 }]}>ACTIVE CONTEXT PROFILES</Text>
              </View>

              {(Array.isArray(projects) ? projects : []).map((proj: ProjectMemory) => {
                const isCurrent = activeProjectId === proj.id;
                return (
                  <TouchableOpacity
                    key={proj.id}
                    style={[styles.projectContextRow, isCurrent && styles.projectContextRowActive]}
                    onPress={() => handleSelectProject(proj.id)}
                    activeOpacity={0.7}
                  >
                    <View style={styles.projectContextRowLeft}>
                      <View style={[styles.projectStatusDot, isCurrent && styles.projectStatusDotActive]} />
                      <View>
                        <Text style={[styles.projectContextName, isCurrent && styles.projectContextNameActive]} numberOfLines={1}>
                          {proj.projectName}
                        </Text>
                        <Text style={styles.projectContextBranch}>{proj.activeBranch || 'main'} • {proj.totalFilesIndexed} files</Text>
                      </View>
                    </View>
                    {isCurrent && <Check size={16} color="#38BDF8" />}
                  </TouchableOpacity>
                );
              })}

              <TouchableOpacity
                style={styles.manageProjectsBtn}
                onPress={() => {
                  setIsDrawerOpen(false);
                  setIsProjectModalVisible(true);
                }}
                activeOpacity={0.8}
              >
                <Text style={styles.manageProjectsText}>Switch & Manage Contexts...</Text>
                <ArrowUpRight size={14} color="#38BDF8" />
              </TouchableOpacity>
            </>
          )}

          <View style={styles.drawerFooterSpace} />
        </ScrollView>
      </Animated.View>

      <Modal
        visible={isProjectModalVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setIsProjectModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContentContainer}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>Project Context Switcher</Text>
                <Text style={styles.modalSubtitle}>Select workspace database & memory profile</Text>
              </View>
              <TouchableOpacity onPress={() => setIsProjectModalVisible(false)} style={styles.closeButton}>
                <X size={22} color="#9CA3AF" />
              </TouchableOpacity>
            </View>

            <FlatList
              data={projects}
              keyExtractor={(item) => item.id}
              renderItem={renderProjectRow}
              contentContainerStyle={styles.modalListContainer}
              showsVerticalScrollIndicator={false}
            />

            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={styles.modalCreateBtn}
                onPress={() => {
                  try {
                    Vibration.vibrate(10);
                    setIsProjectModalVisible(false);
                  } catch (err) {
                    setIsProjectModalVisible(false);
                  }
                }}
                activeOpacity={0.8}
              >
                <Plus size={16} color="#000000" />
                <Text style={styles.modalCreateBtnText}>Create New Context Profile</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={isThreadManagerVisible}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setIsThreadManagerVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContentContainer}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>Thread Manager</Text>
                <Text style={styles.modalSubtitle}>Manage active chat sessions & RAG indices</Text>
              </View>
              <TouchableOpacity onPress={() => setIsThreadManagerVisible(false)} style={styles.closeButton}>
                <X size={22} color="#9CA3AF" />
              </TouchableOpacity>
            </View>

            <FlatList
              data={threadsArray}
              keyExtractor={(item: any) => item.id}
              renderItem={renderThreadRow}
              contentContainerStyle={styles.modalListContainer}
              showsVerticalScrollIndicator={false}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  topBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#000000',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#121212',
    ...Platform.select({
      android: {
        elevation: 0,
      },
    }),
  },
  menuButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
  },
  contextPillButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0A0F1D',
    borderWidth: 1,
    borderColor: '#1E293B',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    maxWidth: width * 0.55,
  },
  contextPillIndicator: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#38BDF8',
    marginRight: 6,
  },
  contextPillTitle: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  contentContainer: {
    flex: 1,
    backgroundColor: '#000000',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    zIndex: 100,
  },
  backdropTouch: {
    flex: 1,
  },
  drawer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: DRAWER_WIDTH,
    backgroundColor: '#000000',
    borderRightWidth: 1,
    borderRightColor: '#1F2937',
    zIndex: 101,
    paddingTop: Platform.OS === 'ios' ? 48 : StatusBar.currentHeight || 24,
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#111827',
  },
  drawerTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 1,
  },
  drawerSubtitle: {
    color: '#6B7280',
    fontSize: 10,
    fontWeight: '600',
    marginTop: 2,
  },
  closeButton: {
    padding: 6,
  },
  newChatButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#38BDF8',
    marginHorizontal: 14,
    marginVertical: 12,
    paddingVertical: 10,
    borderRadius: 10,
  },
  newChatText: {
    color: '#000000',
    fontSize: 13,
    fontWeight: '700',
    marginLeft: 6,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0B0F19',
    marginHorizontal: 14,
    marginBottom: 10,
    paddingHorizontal: 10,
    height: 38,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 12,
    padding: 0,
  },
  drawerTabRow: {
    flexDirection: 'row',
    paddingHorizontal: 14,
    marginBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#111827',
    paddingBottom: 8,
  },
  drawerTab: {
    paddingVertical: 4,
    paddingHorizontal: 12,
    borderRadius: 6,
    marginRight: 6,
    backgroundColor: '#0F172A',
  },
  drawerTabActive: {
    backgroundColor: '#1E3A8A',
  },
  drawerTabText: {
    color: '#9CA3AF',
    fontSize: 11,
    fontWeight: '600',
  },
  drawerTabEditTextActive: {
    color: '#38BDF8',
    fontWeight: '700',
  },
  drawerScroll: {
    flex: 1,
    paddingHorizontal: 14,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  sectionTitle: {
    color: '#6B7280',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
  },
  workspaceItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 8,
    marginVertical: 1,
  },
  workspaceItemActive: {
    backgroundColor: '#0A0F1D',
  },
  workspaceLabel: {
    color: '#9CA3AF',
    fontSize: 13,
    fontWeight: '600',
    marginLeft: 10,
    flex: 1,
  },
  workspaceLabelActive: {
    color: '#38BDF8',
    fontWeight: '700',
  },
  workspaceBadge: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 10,
    marginRight: 8,
  },
  workspaceBadgeText: {
    color: '#38BDF8',
    fontSize: 10,
    fontWeight: '700',
  },
  activeIndicator: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#38BDF8',
  },
  threadItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 6,
    marginVertical: 1,
  },
  threadItemActive: {
    backgroundColor: '#111827',
  },
  threadTitle: {
    color: '#9CA3AF',
    fontSize: 12,
    fontWeight: '500',
    flex: 1,
  },
  threadTitleActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  projectContextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 8,
    marginVertical: 2,
    backgroundColor: '#0B0F19',
  },
  projectContextRowActive: {
    backgroundColor: '#0A192F',
    borderWidth: 1,
    borderColor: '#1E3A8A',
  },
  projectContextRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  projectStatusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#4B5563',
    marginRight: 10,
  },
  projectStatusDotActive: {
    backgroundColor: '#38BDF8',
  },
  projectContextName: {
    color: '#9CA3AF',
    fontSize: 12,
    fontWeight: '600',
  },
  projectContextNameActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  projectContextBranch: {
    color: '#6B7280',
    fontSize: 10,
    marginTop: 1,
  },
  manageProjectsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    marginTop: 10,
    backgroundColor: '#0F172A',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  manageProjectsText: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '600',
    marginRight: 6,
  },
  drawerFooterSpace: {
    height: 40,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContentContainer: {
    width: '100%',
    maxHeight: '80%',
    backgroundColor: '#0A0F1D',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1E293B',
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  modalTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  modalSubtitle: {
    color: '#6B7280',
    fontSize: 11,
    marginTop: 2,
  },
  modalListContainer: {
    padding: 16,
  },
  projectModalCard: {
    backgroundColor: '#0F172A',
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  projectModalCardActive: {
    backgroundColor: '#0A192F',
    borderColor: '#38BDF8',
  },
  projectCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  projectCardTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    marginLeft: 8,
    flex: 1,
  },
  projectCardTitleActive: {
    color: '#38BDF8',
  },
  selectedBadge: {
    backgroundColor: '#38BDF8',
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  projectCardDesc: {
    color: '#9CA3AF',
    fontSize: 12,
    lineHeight: 16,
    marginBottom: 10,
  },
  projectCardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
    paddingTop: 8,
  },
  branchTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0B0F19',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  branchTagText: {
    color: '#38BDF8',
    fontSize: 10,
    fontWeight: '600',
    marginLeft: 4,
  },
  filesIndexedText: {
    color: '#6B7280',
    fontSize: 10,
  },
  modalFooter: {
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
  },
  modalCreateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#38BDF8',
    paddingVertical: 12,
    borderRadius: 10,
  },
  modalCreateBtnText: {
    color: '#000000',
    fontSize: 13,
    fontWeight: '700',
    marginLeft: 6,
  },
  threadRowContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0F172A',
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  threadRowActive: {
    backgroundColor: '#0A192F',
    borderColor: '#38BDF8',
  },
  threadRowMain: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  threadRowIcon: {
    marginRight: 8,
  },
  threadRowTitle: {
    color: '#9CA3AF',
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  threadRowTitleActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  threadRowMeta: {
    color: '#6B7280',
    fontSize: 10,
    marginHorizontal: 8,
  },
  threadActionBtn: {
    padding: 6,
    marginLeft: 4,
  },
});
