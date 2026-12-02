import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, FlatList, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { routeLlmStream } from '../engines/vortexLlmRouter';
import { VortexRichBlocks } from '../components/VortexRichBlocks';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

export function VortexChatScreen() {
  const [messages, setMessages] = useState<Message[]>([
    { id: '1', role: 'assistant', content: 'VORTEX ß v5.0 Autonomous Assistant online. How can I assist you today?' }
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const sendMessage = async () => {
    if (!input.trim() || loading) return;
    const userMsg: Message = { id: Date.now().toString(), role: 'user', content: input };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    const assistantId = (Date.now() + 1).toString();
    setMessages((prev) => [...prev, { id: assistantId, role: 'assistant', content: '' }]);

    await routeLlmStream(input, (token) => {
      setMessages((prev) =>
        prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + token } : m))
      );
    });
    setLoading(false);
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.container}>
      <FlatList
        data={messages}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={[styles.bubble, item.role === 'user' ? styles.userBubble : styles.assistantBubble]}>
            <Text style={styles.bubbleText}>{item.content}</Text>
          </View>
        )}
        contentContainerStyle={styles.listContainer}
        maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
      />
      <View style={styles.inputBar}>
        <TextInput
          style={styles.input}
          placeholder="Ask VORTEX anything..."
          placeholderTextColor="#64748B"
          value={input}
          onChangeText={setInput}
        />
        <TouchableOpacity style={styles.sendButton} onPress={sendMessage}>
          <Text style={styles.sendText}>Send</Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  listContainer: { padding: 16, paddingBottom: 24 },
  bubble: { padding: 12, borderRadius: 12, marginVertical: 6, maxWidth: '85%' },
  userBubble: { backgroundColor: '#1E293B', alignSelf: 'flex-end' },
  assistantBubble: { backgroundColor: '#0A0D14', borderWidth: 1, borderColor: '#1E293B', alignSelf: 'flex-start' },
  bubbleText: { color: '#F8FAFC', fontSize: 14 },
  inputBar: { flexDirection: 'row', padding: 12, backgroundColor: '#0A0D14', borderTopWidth: 1, borderColor: '#1E293B' },
  input: { flex: 1, backgroundColor: '#000000', borderWidth: 1, borderColor: '#1E293B', borderRadius: 8, paddingHorizontal: 12, color: '#F8FAFC', height: 44 },
  sendButton: { justifyContent: 'center', alignItems: 'center', backgroundColor: '#00F0FF', paddingHorizontal: 16, borderRadius: 8, marginLeft: 8 },
  sendText: { color: '#000000', fontWeight: 'bold' }
});
