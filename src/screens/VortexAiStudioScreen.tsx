import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

export function VortexAiStudioScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>AI Studio & Image Lab</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000', justifyContent: 'center', alignItems: 'center' },
  title: { color: '#00F0FF', fontSize: 20, fontWeight: 'bold' }
});
