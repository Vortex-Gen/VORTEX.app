import {
  BookOpen,
  Code2,
  Cpu,
  Image as ImageIcon,
  Menu,
  MessageSquare,
  Pin,
  Plus,
  Search,
  Shield,
  X,
} from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ContextProfileMode } from '../engines/vortexAutomationWatchers';
import { ChatThread } from '../db/vortexSqliteRag';

export type WorkspaceId = 'CHAT' | 'AI_STUDIO' | 'LEARNING_STUDIO' | 'DEV_STUDIO' | 'VAULT';

interface Props {
  activeWorkspace: WorkspaceId;
  onSelectWorkspace: (ws: WorkspaceId) => void;
  threads: ChatThread[];
  activeThreadId: string;
  onSelectThread: (id: string) => void;
  onCreateNewThread: () => void;
  freeRamMb: number;
  profileMode: ContextProfileMode;
  onCycleProfileMode: () => void;
  children: React.ReactNode;
}

const WORKSPACES: Array<{ id: WorkspaceId; label: string; subtitle: string; icon: any }> = [
  { id: 'CHAT', label: 'Chat & Co-Pilot', subtitle: 'Streaming AI + RAG + Live', icon: MessageSquare },
  { id: 'AI_STUDIO', label: 'AI Image Studio', subtitle: 'Skia GPU + MODNet + Gen', icon: ImageIcon },
  { id: 'LEARNING_STUDIO', label: 'Learning Studio', subtitle: 'Doubt Lens + Viva + SM-2', icon: BookOpen },
  { id: 'DEV_STUDIO', label: 'Dev Studio', subtitle: '6-Agent Autonomous Builder', icon: Code2 },
  { id: 'VAULT', label: 'Vault & OS Control', subtitle: 'Keys + Shizuku + MIUI', icon: Shield },
];

export const VortexNavigationShell: React.FC<Props> = ({
  activeWorkspace,
  onSelectWorkspace,
  threads,
  activeThreadId,
  onSelectThread,
  onCreateNewThread,
  freeRamMb,
  profileMode,
  onCycleProfileMode,
  children,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const filteredThreads = threads.filter((t) =>
    t.title.toLowerCase().includes(searchQuery.trim().toLowerCase())
  );

  const currentWsObj = WORKSPACES.find((w) => w.id === activeWorkspace) || WORKSPACES[0];

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <Pressable onPress={() => setDrawerOpen(true)} style={styles.menuBtn}>
          <Menu size={22} color="#F8FAFC" />
        </Pressable>

        <View style={styles.titleCluster}>
          <Text style={styles.brandTitle}>VORTEX</Text>
          <Text style={styles.wsTag}>{currentWsObj.label}</Text>
        </View>

        <View style={styles.telemetryCluster}>
          <Pressable onPress={onCycleProfileMode} style={styles.modePill}>
            <Text style={styles.modePillText}>{profileMode.replace('_4GB', '')}</Text>
          </Pressable>
          <View style={styles.ramPill}>
            <Cpu size={12} color={freeRamMb < 750 ? '#F87171' : '#38BDF8'} />
            <Text style={[styles.ramText, freeRamMb < 750 && { color: '#F87171' }]}>
              {Math.round(freeRamMb)}M
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.contentArea}>{children}</View>

      <Modal visible={drawerOpen} transparent animationType="fade" onRequestClose={() => setDrawerOpen(false)}>
        <View style={styles.drawerOverlay}>
          <View style={styles.drawerPanel}>
            <View style={styles.drawerHeader}>
              <Text style={styles.drawerBrand}>VORTEX OS v5.0</Text>
              <Pressable onPress={() => setDrawerOpen(false)} style={styles.closeIcon}>
                <X size={20} color="#94A3B8" />
              </Pressable>
            </View>

            <Pressable
              onPress={() => {
                onCreateNewThread();
                onSelectWorkspace('CHAT');
                setDrawerOpen(false);
              }}
              style={styles.newChatBtn}
            >
              <Plus size={18} color="#000000" />
              <Text style={styles.newChatText}>New Conversation</Text>
            </Pressable>

            <View style={styles.searchBox}>
              <Search size={15} color="#64748B" />
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search threads..."
                placeholderTextColor="#64748B"
                style={styles.searchInput}
              />
            </View>

            <Text style={styles.sectionLabel}>WORKSPACES</Text>
            <View style={styles.wsList}>
              {WORKSPACES.map((ws) => {
                const IconComp = ws.icon;
                const active = ws.id === activeWorkspace;
                return (
                  <Pressable
                    key={ws.id}
                    onPress={() => {
                      onSelectWorkspace(ws.id);
                      setDrawerOpen(false);
                    }}
                    style={[styles.wsItem, active && styles.wsItemActive]}
                  >
                    <IconComp size={18} color={active ? '#38BDF8' : '#94A3B8'} />
                    <View style={styles.wsTextWrap}>
                      <Text style={[styles.wsItemTitle, active && { color: '#F8FAFC' }]}>{ws.label}</Text>
                      <Text style={styles.wsItemSub}>{ws.subtitle}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.sectionLabel}>RECENT THREADS</Text>
            <ScrollView style={styles.threadScroll} showsVerticalScrollIndicator={false}>
              {filteredThreads.map((th) => {
                const isSelected = th.id === activeThreadId && activeWorkspace === 'CHAT';
                return (
                  <Pressable
                    key={th.id}
                    onPress={() => {
                      onSelectThread(th.id);
                      onSelectWorkspace('CHAT');
                      setDrawerOpen(false);
                    }}
                    style={[styles.threadRow, isSelected && styles.threadRowActive]}
                  >
                    {th.pinned ? <Pin size={12} color="#38BDF8" /> : null}
                    <Text numberOfLines={1} style={styles.threadTitle}>
                      {th.title}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
          <Pressable style={styles.backdropTouch} onPress={() => setDrawerOpen(false)} />
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#000000' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#000000',
    borderBottomWidth: 1,
    borderBottomColor: '#111827',
  },
  menuBtn: { padding: 6 },
  titleCluster: { flex: 1, marginLeft: 8 },
  brandTitle: { color: '#F8FAFC', fontSize: 15, fontWeight: '800', letterSpacing: 1.5 },
  wsTag: { color: '#64748B', fontSize: 11 },
  telemetryCluster: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  modePill: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  modePillText: { color: '#A78BFA', fontSize: 10, fontWeight: '700' },
  ramPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#0A0D14',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  ramText: { color: '#38BDF8', fontSize: 10, fontWeight: '700' },
  contentArea: { flex: 1, backgroundColor: '#000000' },
  drawerOverlay: { flex: 1, flexDirection: 'row', backgroundColor: 'rgba(0,0,0,0.78)' },
  drawerPanel: {
    width: '82%',
    maxWidth: 330,
    backgroundColor: '#000000',
    borderRightWidth: 1,
    borderRightColor: '#1E293B',
    padding: 16,
  },
  backdropTouch: { flex: 1 },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  drawerBrand: { color: '#38BDF8', fontSize: 14, fontWeight: '800', letterSpacing: 1.4 },
  closeIcon: { padding: 4 },
  newChatBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#38BDF8',
    paddingVertical: 11,
    borderRadius: 14,
    marginBottom: 12,
  },
  newChatText: { color: '#000000', fontSize: 13, fontWeight: '800' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#0A0D14',
    borderRadius: 12,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: '#1E293B',
    marginBottom: 14,
  },
  searchInput: { flex: 1, color: '#F8FAFC', fontSize: 13, paddingVertical: 8 },
  sectionLabel: {
    color: '#475569',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 8,
  },
  wsList: { gap: 6, marginBottom: 16 },
  wsItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 12,
    backgroundColor: '#05070B',
  },
  wsItemActive: {
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#38BDF8',
  },
  wsTextWrap: { flex: 1 },
  wsItemTitle: { color: '#CBD5E1', fontSize: 13, fontWeight: '700' },
  wsItemSub: { color: '#64748B', fontSize: 11 },
  threadScroll: { flex: 1 },
  threadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 10,
    marginBottom: 4,
  },
  threadRowActive: { backgroundColor: '#0F172A' },
  threadTitle: { color: '#CBD5E1', fontSize: 13, flex: 1 },
});
