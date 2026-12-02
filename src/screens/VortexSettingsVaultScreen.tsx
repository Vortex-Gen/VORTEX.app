import React from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { useVortexStore } from '../store/useVortexStore';

export function VortexSettingsVaultScreen() {
  const apiKey = useVortexStore((s) => s.apiKey);
  const setApiKey = useVortexStore((s) => s.setApiKey);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Settings & Vault</Text>
      <Text style={styles.label}>Gemini API Key</Text>
      <TextInput
        style={styles.input}
        secureTextEntry
        value={apiKey}
        onChangeText={setApiKey}
        placeholder="Enter Gemini API Key"
        placeholderTextColor="#64748B"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000', padding: 24, justifyContent: 'center' },
  title: { color: '#00F0FF', fontSize: 24, fontWeight: 'bold', marginBottom: 24 },
  label: { color: '#94A3B8', fontSize: 14, marginBottom: 8 },
  input: { backgroundColor: '#0A0D14', borderWidth: 1, borderColor: '#1E293B', borderRadius: 8, padding: 12, color: '#F8FAFC', marginBottom: 16 }
});
