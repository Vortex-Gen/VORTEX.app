import * as Clipboard from 'expo-clipboard';
import * as FileSystem from 'expo-file-system';
import { Check, Copy, Download, Maximize2, X } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SvgXml } from 'react-native-svg';

interface ParsedSegment {
  type: 'text' | 'code' | 'svg';
  content: string;
  lang?: string;
}

interface Props {
  markdown: string;
  fontFamily?: string;
  monoFamily?: string;
}

const KEYWORDS = new Set([
  'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while',
  'class', 'interface', 'type', 'import', 'export', 'from', 'async', 'await',
  'try', 'catch', 'throw', 'new', 'val', 'fun', 'object', 'override', 'public',
  'private', 'int', 'void', 'struct', 'include', 'def', 'self', 'true', 'false', 'null',
]);

function highlightCodeLine(line: string, monoFamily?: string) {
  const tokens = line.split(/(\s+|[(){}[\].,:;=<>\+\-\*\/]+)/);
  return tokens.map((tok, idx) => {
    if (!tok) return null;
    let color = '#E2E8F0';
    if (KEYWORDS.has(tok)) color = '#38BDF8';
    else if (/^["'`].*["'`]$/.test(tok)) color = '#34D399';
    else if (/^\d+(\.\d+)?$/.test(tok)) color = '#FBBF24';
    else if (/^[A-Z][A-Za-z0-9_]*$/.test(tok)) color = '#A78BFA';
    return (
      <Text key={idx} style={{ color, fontFamily: monoFamily }}>
        {tok}
      </Text>
    );
  });
}

function parseRichSegments(raw: string): ParsedSegment[] {
  const segments: ParsedSegment[] = [];
  const regex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```|(<svg[\s\S]*?<\/svg>)/gi;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(raw)) !== null) {
    if (match.index > lastIdx) {
      const textPart = raw.slice(lastIdx, match.index).trim();
      if (textPart) segments.push({ type: 'text', content: textPart });
    }
    if (match[3]) {
      segments.push({ type: 'svg', content: match[3] });
    } else {
      segments.push({
        type: 'code',
        lang: (match[1] || 'code').toUpperCase(),
        content: (match[2] || '').trim(),
      });
    }
    lastIdx = regex.lastIndex;
  }

  if (lastIdx < raw.length) {
    const tail = raw.slice(lastIdx).trim();
    if (tail) segments.push({ type: 'text', content: tail });
  }
  return segments;
}

function renderFormattedText(text: string, fontFamily?: string, monoFamily?: string) {
  const lines = text.split('\n');
  return lines.map((line, lIdx) => {
    const isHeader = /^#{1,3}\s+/.test(line);
    const cleanLine = line.replace(/^#{1,3}\s+/, '');
    const parts = cleanLine.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return (
      <Text
        key={lIdx}
        style={[
          styles.bodyText,
          { fontFamily },
          isHeader && styles.headingText,
        ]}
      >
        {parts.map((part, pIdx) => {
          if (part.startsWith('**') && part.endsWith('**')) {
            return (
              <Text key={pIdx} style={[styles.boldAccent, { fontFamily }]}>
                {part.slice(2, -2)}
              </Text>
            );
          }
          if (part.startsWith('`') && part.endsWith('`')) {
            return (
              <Text key={pIdx} style={[styles.inlineCode, { fontFamily: monoFamily }]}>
                {part.slice(1, -1)}
              </Text>
            );
          }
          return part;
        })}
      </Text>
    );
  });
}

export const VortexRichBlocks: React.FC<Props> = React.memo(({ markdown, fontFamily, monoFamily }) => {
  const segments = useMemo(() => parseRichSegments(markdown), [markdown]);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [savedIdx, setSavedIdx] = useState<number | null>(null);
  const [fullscreenSvg, setFullscreenSvg] = useState<string | null>(null);

  const handleCopy = async (code: string, idx: number) => {
    await Clipboard.setStringAsync(code);
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 1600);
  };

  const handleSaveCode = async (code: string, lang: string, idx: number) => {
    try {
      const dir = `${FileSystem.documentDirectory}Vortex/exports/`;
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
      const ext = lang.toLowerCase() === 'python' ? 'py' : lang.toLowerCase() === 'kotlin' ? 'kt' : 'txt';
      await FileSystem.writeAsStringAsync(`${dir}snippet_${Date.now()}.${ext}`, code);
      setSavedIdx(idx);
      setTimeout(() => setSavedIdx(null), 1600);
    } catch {}
  };

  return (
    <View style={styles.container}>
      {segments.map((seg, idx) => {
        if (seg.type === 'code') {
          const codeLines = seg.content.split('\n');
          return (
            <View key={idx} style={styles.codeCard}>
              <View style={styles.codeHeader}>
                <Text style={[styles.codeLang, { fontFamily: monoFamily }]}>{seg.lang}</Text>
                <View style={styles.codeActions}>
                  <Pressable onPress={() => handleCopy(seg.content, idx)} style={styles.iconBtn}>
                    {copiedIdx === idx ? (
                      <Check size={14} color="#34D399" />
                    ) : (
                      <Copy size={14} color="#94A3B8" />
                    )}
                    <Text style={styles.actionLabel}>{copiedIdx === idx ? 'COPIED' : 'COPY'}</Text>
                  </Pressable>
                  <Pressable onPress={() => handleSaveCode(seg.content, seg.lang || 'txt', idx)} style={styles.iconBtn}>
                    <Download size={14} color={savedIdx === idx ? '#34D399' : '#94A3B8'} />
                    <Text style={styles.actionLabel}>{savedIdx === idx ? 'SAVED' : 'SAVE'}</Text>
                  </Pressable>
                </View>
              </View>
              <ScrollView horizontal nestedScrollEnabled={true} showsHorizontalScrollIndicator={false}>
                <View style={styles.codeBody}>
                  {codeLines.map((ln, lineNo) => (
                    <View key={lineNo} style={styles.codeLineRow}>
                      <Text style={[styles.lineNum, { fontFamily: monoFamily }]}>{lineNo + 1}</Text>
                      <Text style={[styles.codeText, { fontFamily: monoFamily }]}>
                        {highlightCodeLine(ln, monoFamily)}
                      </Text>
                    </View>
                  ))}
                </View>
              </ScrollView>
            </View>
          );
        }

        if (seg.type === 'svg') {
          return (
            <View key={idx} style={styles.svgCard}>
              <View style={styles.codeHeader}>
                <Text style={[styles.codeLang, { fontFamily: monoFamily }]}>INTERACTIVE DIAGRAM</Text>
                <Pressable onPress={() => setFullscreenSvg(seg.content)} style={styles.iconBtn}>
                  <Maximize2 size={14} color="#38BDF8" />
                  <Text style={styles.actionLabel}>EXPAND</Text>
                </Pressable>
              </View>
              <View style={styles.svgCanvasWrap}>
                <SvgXml xml={seg.content} width="100%" height={210} />
              </View>
            </View>
          );
        }

        return (
          <View key={idx} style={styles.textBlock}>
            {renderFormattedText(seg.content, fontFamily, monoFamily)}
          </View>
        );
      })}

      <Modal visible={fullscreenSvg !== null} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Pressable onPress={() => setFullscreenSvg(null)} style={styles.modalCloseBtn}>
              <X size={20} color="#F8FAFC" />
            </Pressable>
            {fullscreenSvg ? <SvgXml xml={fullscreenSvg} width="100%" height={360} /> : null}
          </View>
        </View>
      </Modal>
    </View>
  );
});

const styles = StyleSheet.create({
  container: { gap: 10 },
  textBlock: { gap: 4 },
  bodyText: { color: '#E2E8F0', fontSize: 15, lineHeight: 22 },
  headingText: { color: '#F8FAFC', fontSize: 17, fontWeight: '700', marginTop: 4 },
  boldAccent: { color: '#38BDF8', fontWeight: '700' },
  inlineCode: {
    color: '#A78BFA',
    backgroundColor: '#111827',
    paddingHorizontal: 5,
    borderRadius: 4,
    fontSize: 13,
  },
  codeCard: {
    backgroundColor: '#070A10',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
    overflow: 'hidden',
  },
  codeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#0F172A',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  codeLang: { color: '#38BDF8', fontSize: 11, fontWeight: '700', letterSpacing: 1 },
  codeActions: { flexDirection: 'row', gap: 12 },
  iconBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  actionLabel: { color: '#94A3B8', fontSize: 10, fontWeight: '700' },
  codeBody: { padding: 12 },
  codeLineRow: { flexDirection: 'row', alignItems: 'flex-start', minHeight: 19 },
  lineNum: { color: '#475569', fontSize: 12, width: 28, textAlign: 'right', marginRight: 10 },
  codeText: { color: '#E2E8F0', fontSize: 12.5, lineHeight: 19 },
  svgCard: {
    backgroundColor: '#070A10',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
    overflow: 'hidden',
  },
  svgCanvasWrap: { padding: 10, alignItems: 'center', justifyContent: 'center' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    backgroundColor: '#0A0D14',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#38BDF8',
    padding: 16,
  },
  modalCloseBtn: { alignSelf: 'flex-end', padding: 6 },
});
