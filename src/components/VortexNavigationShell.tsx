import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useVortexStore } from '../store/useVortexStore';

export function VortexNavigationShell({ children }: { children: React.ReactNode }) {
  const currentScreen = useVortexStore((s) => s.currentScreen);
  const setScreen = useVortexStore((s) => s.setScreen);

  const workspaces = [
    { key: 'chat', label: 'Chat' },
    { key: 'ai_studio', label: 'AI Studio' },
    { key: 'learning', label: 'Learning' },
    { key: 'dev_studio', label: 'Dev Studio' },
    { key: 'settings', label: 'Vault' }
  ];

  return (
    <View style={styles.container}>
      <View style={styles.mainArea}>{children}</View>
      <View style={styles.drawer}>
        <Text style={styles.brand}>VORTEX ß</Text>
        {workspaces.map((w) => {
          const active = currentScreen === w.key;
          return (
            <TouchableOpacity
              key={w.key}
              style={[styles.item, active && styles.activeItem]}
              onPress={() => setScreen(w.key as any)}
            >
              <Text style={[styles.itemText, active && styles.activeText]}>{w.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: 'row', backgroundColor: '#000000' },
  mainArea: { flex: 1 },
  drawer: { width: 100, backgroundColor: '#0A0D14', borderRightWidth: 1, borderColor: '#1E293B', padding: 12, justifyContent: 'center' },
  brand: { color: '#00F0FF', fontSize: 16, fontWeight: 'bold', marginBottom: 24, textAlign: 'center' },
  item: { paddingVertical: 12, paddingHorizontal: 8, borderRadius: 8, marginBottom: 8 },
  activeItem: { backgroundColor: '#1E293B' },
  itemText: { color: '#94A3B8', fontSize: 12, textAlign: 'center' },
  activeText: { color: '#00F0FF', fontWeight: 'bold' }
});
