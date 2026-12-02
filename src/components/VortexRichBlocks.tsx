import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';

export function VortexRichBlocks({ code }: { code: string }) {
  return (
    <View style={styles.box}>
      <Text style={styles.codeText}>{code}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: '#0A0D14', borderWidth: 1, borderColor: '#1E293B', borderRadius: 8, padding: 12, marginVertical: 8 },
  codeText: { color: '#00F0FF', fontFamily: 'monospace', fontSize: 13 }
});
