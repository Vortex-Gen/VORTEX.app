import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Modal, SafeAreaView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export type VortexScreenId = 'chat' | 'aiStudio' | 'learningStudio' | 'devStudio' | 'vault';

interface Props {
  activeScreen: VortexScreenId;
  onSelectScreen: (id: VortexScreenId) => void;
  providerLabel: string;
  ramLabel: string;
  fontFamily?: string;
  children: React.ReactNode;
}

const NAV_ITEMS: { id: VortexScreenId; label: string; icon: any }[] = [
  { id: 'chat', label: 'VORTEX Chat', icon: 'sparkles-outline' },
  { id: 'aiStudio', label: 'AI & Ghost Studio', icon: 'aperture-outline' },
  { id: 'learningStudio', label: 'Learning Studio', icon: 'school-outline' },
  { id: 'devStudio', label: 'Dev Team Studio', icon: 'code-slash-outline' },
  { id: 'vault', label: 'Brain Vault & Keys', icon: 'shield-checkmark-outline' },
];

export const VortexNavigationShell: React.FC<Props> = ({
  activeScreen,
  onSelectScreen,
  providerLabel,
  ramLabel,
  fontFamily,
  children,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => setDrawerOpen(true)} style={styles.iconBtn}>
          <Ionicons name="menu-outline" size={24} color="#E2E8F0" />
        </TouchableOpacity>
        <View style={styles.titleWrap}>
          <Text style={[styles.title, fontFamily ? { fontFamily } : null]}>VORTEX ß</Text>
          <Text style={styles.sub}>{providerLabel} • {ramLabel}</Text>
        </View>
        <TouchableOpacity onPress={() => onSelectScreen('vault')} style={styles.iconBtn}>
          <Ionicons name="key-outline" size={20} color="#38BDF8" />
        </TouchableOpacity>
      </View>

      <View style={styles.body}>{children}</View>

      <Modal visible={drawerOpen} transparent animationType="fade" onRequestClose={() => setDrawerOpen(false)}>
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={() => setDrawerOpen(false)}>
          <View style={styles.drawer}>
            <Text style={styles.drawerBrand}>VORTEX WORKSPACES</Text>
            {NAV_ITEMS.map((item) => {
              const active = activeScreen === item.id;
              return (
                <TouchableOpacity
                  key={item.id}
                  style={[styles.navRow, active && styles.navRowActive]}
                  onPress={() => {
                    onSelectScreen(item.id);
                    setDrawerOpen(false);
                  }}
                >
                  <Ionicons name={item.icon} size={20} color={active ? '#38BDF8' : '#94A3B8'} />
                  <Text style={[styles.navText, active && styles.navTextActive]}>{item.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#050507' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: 'rgba(15, 18, 28, 0.88)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(56, 189, 248, 0.16)',
  },
  iconBtn: { padding: 8, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.05)' },
  titleWrap: { alignItems: 'center' },
  title: { color: '#F8FAFC', fontSize: 16, fontWeight: '700', letterSpacing: 1 },
  sub: { color: '#38BDF8', fontSize: 11, marginTop: 2 },
  body: { flex: 1 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.72)', flexDirection: 'row' },
  drawer: {
    width: 265,
    backgroundColor: '#0A0D14',
    paddingTop: 48,
    paddingHorizontal: 16,
    borderRightWidth: 1,
    borderRightColor: 'rgba(56, 189, 248, 0.2)',
  },
  drawerBrand: { color: '#64748B', fontSize: 11, fontWeight: '700', letterSpacing: 1.5, marginBottom: 18 },
  navRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 13, paddingHorizontal: 12, borderRadius: 12, marginBottom: 6 },
  navRowActive: { backgroundColor: 'rgba(56, 189, 248, 0.14)' },
  navText: { color: '#CBD5E1', fontSize: 14, marginLeft: 12, fontWeight: '500' },
  navTextActive: { color: '#38BDF8', fontWeight: '700' },
});
