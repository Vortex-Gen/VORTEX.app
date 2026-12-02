import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

export function VortexLearningStudioScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Learning Studio & Doubt Solver</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000', justifyContent: 'center', alignItems: 'center' },
  title: { color: '#00F0FF', fontSize: 20, fontWeight: 'bold' }
});
