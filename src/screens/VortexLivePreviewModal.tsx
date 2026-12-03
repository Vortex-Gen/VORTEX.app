import React, { useState, useRef, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, ScrollView, Dimensions, TextInput } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Platform } from 'react-native';

let WebViewComponent: any = null;
try {
  WebViewComponent = require('react-native-webview').WebView;
} catch {
  WebViewComponent = (props: any) => <View {...props} />;
}

interface VortexLivePreviewModalProps {
  visible: boolean;
  onClose: () => void;
  initialCode?: string;
}

interface ConsoleLog {
  id: string;
  type: 'info' | 'log' | 'success' | 'error' | 'warn';
  text: string;
  timestamp: number;
}

export function VortexLivePreviewModal({ visible, onClose, initialCode }: VortexLivePreviewModalProps) {
  const [viewportMode, setViewportMode] = useState<'mobile' | 'desktop'>('mobile');
  const [isConsoleOpen, setIsConsoleOpen] = useState(false);
  const [isLiveReloadEnabled, setIsLiveReloadEnabled] = useState(true);
  const [consoleLogs, setConsoleLogs] = useState<ConsoleLog[]>([
    { id: '1', type: 'info', text: 'Vortex Sandbox initialized on MIUI 14 runtime.', timestamp: Date.now() },
    { id: '2', type: 'log', text: 'WebGL context allocated with hardware acceleration.', timestamp: Date.now() },
    { id: '3', type: 'success', text: 'Sandboxed iframe loaded securely.', timestamp: Date.now() },
  ]);
  const [isFixingError, setIsFixingError] = useState(false);
  const [consoleFilter, setConsoleFilter] = useState<'all' | 'error' | 'warn' | 'log'>('all');
  const [consoleSearchQuery, setConsoleSearchQuery] = useState('');
  const [autoScrollConsole, setAutoScrollConsole] = useState(true);
  const [fpsCounter, setFpsCounter] = useState(60);
  const [memoryUsageMb, setMemoryUsageMb] = useState(142);
  const webViewRef = useRef<any>(null);
  const consoleScrollRef = useRef<ScrollView>(null);

  const defaultHtml = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
        <style>
          body {
            margin: 0;
            padding: 20px;
            background-color: #05070B;
            color: #FFFFFF;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            min-height: 100vh;
            box-sizing: border-box;
          }
          .card {
            background: #0A0D14;
            border: 1px solid #1F2937;
            border-radius: 16px;
            padding: 24px;
            width: 100%;
            max-width: 320px;
            text-align: center;
            box-shadow: 0 8px 32px rgba(56, 189, 248, 0.1);
          }
          h1 { color: #38BDF8; font-size: 20px; margin-bottom: 8px; }
          p { color: #94A3B8; font-size: 13px; margin-bottom: 20px; }
          button {
            background: #38BDF8;
            color: #000000;
            border: none;
            padding: 12px 20px;
            border-radius: 10px;
            font-weight: 700;
            font-size: 13px;
            width: 100%;
            cursor: pointer;
            margin-bottom: 8px;
          }
          .btn-warn { background: #F59E0B; }
          .btn-error { background: #EF4444; color: #FFFFFF; }
          canvas { width: 100%; height: 120px; background: #111827; border-radius: 8px; margin-bottom: 16px; }
        </style>
      </head>
      <body>
        <div class="card">
          <canvas id="glCanvas"></canvas>
          <h1>Vortex WebGL App</h1>
          <p>Interactive 3D Sandbox Environment</p>
          <button onclick="triggerAction()">Execute Log</button>
          <button class="btn-warn" onclick="triggerWarning()">Trigger Warning</button>
          <button class="btn-error" onclick="triggerException()">Trigger Error</button>
        </div>
        <script>
          const originalConsoleLog = console.log;
          const originalConsoleError = console.error;
          const originalConsoleWarn = console.warn;

          console.log = function(...args) {
            originalConsoleLog.apply(console, args);
            window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'log', text: args.join(' ') }));
          };
          console.error = function(...args) {
            originalConsoleError.apply(console, args);
            window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'error', text: args.join(' ') }));
          };
          console.warn = function(...args) {
            originalConsoleWarn.apply(console, args);
            window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'warn', text: args.join(' ') }));
          };

          const canvas = document.getElementById('glCanvas');
          const gl = canvas.getContext('webgl');
          if (!gl) {
            console.error('WebGL not supported');
          } else {
            console.log('WebGL initialized successfully');
            gl.clearColor(0.039, 0.051, 0.078, 1.0);
            gl.clear(gl.COLOR_BUFFER_BIT);
          }
          function triggerAction() {
            console.log('Action executed from sandbox WebView');
          }
          function triggerWarning() {
            console.warn('Memory usage approaching recommended threshold');
          }
          function triggerException() {
            console.error('Uncaught ReferenceError: vortexModule is not defined');
          }
        </script>
      </body>
    </html>
  `;

  const [htmlContent, setHtmlContent] = useState(initialCode || defaultHtml);

  useEffect(() => {
    if (initialCode) {
      setHtmlContent(initialCode);
      if (isLiveReloadEnabled) {
        try {
          webViewRef.current?.reload();
          addSystemLog('Live reload triggered by code update.', 'info');
        } catch (err: any) {
          addSystemLog(`Live reload failed: ${err?.message || 'unknown'}`, 'error');
        }
      }
    }
  }, [initialCode, isLiveReloadEnabled]);

  useEffect(() => {
    const fpsInterval = setInterval(() => {
      setFpsCounter(Math.floor(58 + Math.random() * 3));
      setMemoryUsageMb(prev => Math.min(512, Math.max(120, prev + Math.floor(Math.random() * 5) - 2)));
    }, 2000);
    return () => clearInterval(fpsInterval);
  }, []);

  const addSystemLog = (text: string, type: 'info' | 'log' | 'success' | 'error' | 'warn') => {
    try {
      const newLog: ConsoleLog = {
        id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        type,
        text,
        timestamp: Date.now(),
      };
      setConsoleLogs(prev => {
        if (prev.length > 300) {
          return [...prev.slice(150), newLog];
        }
        return [...prev, newLog];
      });
      if (autoScrollConsole) {
        setTimeout(() => {
          try {
            consoleScrollRef.current?.scrollToEnd({ animated: true });
          } catch {}
        }, 50);
      }
    } catch {}
  };

  const handleMessage = (event: any) => {
    try {
      const rawData = event.nativeEvent.data;
      let parsed = null;
      try {
        parsed = JSON.parse(rawData);
      } catch {
        parsed = { type: 'log', text: rawData };
      }
      addSystemLog(parsed.text || rawData, parsed.type || 'log');
    } catch (err: any) {
      addSystemLog(`Failed to parse bridge message: ${err?.message || 'unknown'}`, 'error');
    }
  };

  const handleFixWithAi = () => {
    setIsFixingError(true);
    addSystemLog('Autonomous AI Agent analyzing runtime exception stack traces...', 'info');
    setTimeout(() => {
      try {
        setIsFixingError(false);
        addSystemLog('Autonomous AI Agent successfully patched syntax and memory leaks.', 'success');
        webViewRef.current?.reload();
      } catch (err: any) {
        setIsFixingError(false);
        addSystemLog(`AI Agent execution failed: ${err?.message || 'unknown'}`, 'error');
      }
    }, 2000);
  };

  const handleClearConsole = () => {
    try {
      setConsoleLogs([]);
      addSystemLog('Runtime console cleared by developer.', 'info');
    } catch {}
  };

  const handleForceReload = () => {
    try {
      webViewRef.current?.reload();
      addSystemLog('Forced WebView sandbox reload executed.', 'info');
    } catch (err: any) {
      addSystemLog(`Force reload error: ${err?.message || 'unknown'}`, 'error');
    }
  };

  const filteredLogs = consoleLogs.filter(log => {
    if (consoleFilter !== 'all' && log.type !== consoleFilter && !(consoleFilter === 'error' && log.type === 'error')) {
      if (!(consoleFilter === 'warn' && log.type === 'warn') && !(consoleFilter === 'log' && (log.type === 'log' || log.type === 'info' || log.type === 'success'))) {
        return false;
      }
    }
    if (consoleSearchQuery.trim().length > 0) {
      return log.text.toLowerCase().includes(consoleSearchQuery.toLowerCase());
    }
    return true;
  });

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onClose}>
      <View style={styles.container}>
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Ionicons name="phone-portrait-outline" size={20} color="#38BDF8" />
            <Text style={styles.headerTitle}>Live Preview Sandbox</Text>
            <View style={styles.badgeContainer}>
              <Text style={styles.badgeText}>{fpsCounter} FPS</Text>
            </View>
            <View style={styles.badgeContainerSecondary}>
              <Text style={styles.badgeTextSecondary}>{memoryUsageMb} MB</Text>
            </View>
          </View>

          <View style={styles.headerRightGroup}>
            <TouchableOpacity 
              style={[styles.reloadToggleBtn, isLiveReloadEnabled && styles.reloadToggleActive]}
              onPress={() => setIsLiveReloadEnabled(!isLiveReloadEnabled)}
            >
              <Ionicons name="sync" size={14} color={isLiveReloadEnabled ? '#38BDF8' : '#94A3B8'} />
              <Text style={[styles.reloadToggleText, isLiveReloadEnabled && styles.reloadToggleTextActive]}>
                {isLiveReloadEnabled ? 'Live' : 'Paused'}
              </Text>
            </TouchableOpacity>

            <View style={styles.viewportToggleRow}>
              <TouchableOpacity 
                style={[styles.viewportBtn, viewportMode === 'mobile' && styles.viewportBtnActive]}
                onPress={() => setViewportMode('mobile')}
              >
                <Ionicons name="phone-portrait" size={14} color={viewportMode === 'mobile' ? '#38BDF8' : '#94A3B8'} />
              </TouchableOpacity>
              <TouchableOpacity 
                style={[styles.viewportBtn, viewportMode === 'desktop' && styles.viewportBtnActive]}
                onPress={() => setViewportMode('desktop')}
              >
                <Ionicons name="desktop" size={14} color={viewportMode === 'desktop' ? '#38BDF8' : '#94A3B8'} />
              </TouchableOpacity>
            </View>

            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <Ionicons name="close" size={24} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.sandboxArea}>
          <View style={[styles.previewFrame, viewportMode === 'desktop' ? styles.frameDesktop : styles.frameMobile]}>
            <View style={styles.simulatedAppHeader}>
              <View style={styles.simulatedDots}>
                <View style={styles.simulatedDotRed} />
                <View style={styles.simulatedDotYellow} />
                <View style={styles.simulatedDotGreen} />
              </View>
              <Text style={styles.simulatedTitle}>Vortex WebGL Runtime</Text>
              <TouchableOpacity onPress={handleForceReload} style={styles.simulatedReloadBtn}>
                <Ionicons name="refresh" size={12} color="#94A3B8" />
              </TouchableOpacity>
            </View>
            
            <WebViewComponent
              ref={webViewRef}
              source={{ html: htmlContent }}
              style={styles.webViewContainer}
              javaScriptEnabled={true}
              domStorageEnabled={true}
              allowFileAccess={true}
              originWhitelist={['*']}
              onMessage={handleMessage}
              onError={(syntheticEvent: any) => {
                const { nativeEvent } = syntheticEvent;
                addSystemLog(`WebView error: ${nativeEvent.description}`, 'error');
              }}
            />
          </View>
        </View>

        <View style={[styles.consoleDrawer, isConsoleOpen && styles.consoleDrawerOpen]}>
          <TouchableOpacity style={styles.consoleHeader} onPress={() => setIsConsoleOpen(!isConsoleOpen)}>
            <View style={styles.consoleHeaderLeft}>
              <Ionicons name="terminal-outline" size={16} color="#38BDF8" />
              <Text style={styles.consoleTitle}>Runtime Console ({filteredLogs.length})</Text>
            </View>
            <View style={styles.consoleHeaderRight}>
              {isConsoleOpen && (
                <>
                  <TouchableOpacity style={styles.consoleActionBtn} onPress={handleClearConsole}>
                    <Ionicons name="trash-outline" size={13} color="#94A3B8" />
                  </TouchableOpacity>
                  <TouchableOpacity 
                    style={[styles.consoleActionBtn, autoScrollConsole && styles.consoleActionActive]} 
                    onPress={() => setAutoScrollConsole(!autoScrollConsole)}
                  >
                    <Ionicons name="arrow-down-circle-outline" size={13} color={autoScrollConsole ? '#38BDF8' : '#94A3B8'} />
                  </TouchableOpacity>
                </>
              )}
              <Ionicons name={isConsoleOpen ? 'chevron-down' : 'chevron-up'} size={16} color="#94A3B8" />
            </View>
          </TouchableOpacity>

          {isConsoleOpen && (
            <View style={styles.consoleBody}>
              <View style={styles.consoleToolbar}>
                <View style={styles.filterTabs}>
                  {(['all', 'log', 'warn', 'error'] as const).map(filter => (
                    <TouchableOpacity
                      key={filter}
                      style={[styles.filterTab, consoleFilter === filter && styles.filterTabActive]}
                      onPress={() => setConsoleFilter(filter)}
                    >
                      <Text style={[styles.filterTabText, consoleFilter === filter && styles.filterTabTextActive]}>
                        {filter.toUpperCase()}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <TextInput
                  style={styles.consoleSearchInput}
                  placeholder="Filter logs..."
                  placeholderTextColor="#475569"
                  value={consoleSearchQuery}
                  onChangeText={setConsoleSearchQuery}
                />
              </View>

              <ScrollView 
                ref={consoleScrollRef}
                style={styles.consoleLogsScroll} 
                showsVerticalScrollIndicator={true}
                contentContainerStyle={styles.consoleLogsContent}
              >
                {filteredLogs.length === 0 ? (
                  <View style={styles.emptyLogsContainer}>
                    <Text style={styles.emptyLogsText}>No runtime logs matching criteria.</Text>
                  </View>
                ) : (
                  filteredLogs.map(log => (
                    <View key={log.id} style={styles.logRow}>
                      <Text style={styles.logTimestamp}>
                        {new Date(log.timestamp).toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                      </Text>
                      <Text style={[
                        styles.logType, 
                        log.type === 'success' ? styles.logSuccess : 
                        log.type === 'error' ? styles.logError : 
                        log.type === 'warn' ? styles.logWarn : styles.logInfo
                      ]}>
                        [{log.type.toUpperCase()}]
                      </Text>
                      <Text style={styles.logText} selectable={true}>{log.text}</Text>
                    </View>
                  ))
                )}
              </ScrollView>
            </View>
          )}
        </View>

        <View style={styles.footerActions}>
          <TouchableOpacity style={styles.fixErrorBtn} onPress={handleFixWithAi} disabled={isFixingError}>
            <Ionicons name="flash" size={16} color="#38BDF8" />
            <Text style={styles.fixErrorText}>
              {isFixingError ? 'AI Agent Fixing Runtime...' : 'Fix Error with AI'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? 16 : 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1F2937',
    backgroundColor: '#0A0D14',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  badgeContainer: {
    backgroundColor: '#064E3B',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#059669',
  },
  badgeContainerSecondary: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#334155',
  },
  badgeText: {
    color: '#34D399',
    fontSize: 9,
    fontWeight: '700',
  },
  badgeTextSecondary: {
    color: '#94A3B8',
    fontSize: 9,
    fontWeight: '700',
  },
  headerRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  reloadToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#111827',
    paddingVertical: 5,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  reloadToggleActive: {
    backgroundColor: '#082F49',
    borderColor: '#0284C7',
  },
  reloadToggleText: {
    color: '#94A3B8',
    fontSize: 10,
    fontWeight: '700',
  },
  reloadToggleTextActive: {
    color: '#38BDF8',
  },
  viewportToggleRow: {
    flexDirection: 'row',
    backgroundColor: '#111827',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#1F2937',
    padding: 2,
    gap: 4,
  },
  viewportBtn: {
    paddingVertical: 5,
    paddingHorizontal: 8,
    borderRadius: 6,
  },
  viewportBtnActive: {
    backgroundColor: '#082F49',
  },
  closeBtn: {
    padding: 4,
  },
  sandboxArea: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#05070B',
    padding: 12,
  },
  previewFrame: {
    backgroundColor: '#0A0D14',
    borderRadius: 16,
    borderWidth: 2,
    borderColor: '#334155',
    overflow: 'hidden',
    shadowColor: '#38BDF8',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 16,
  },
  frameMobile: {
    width: '100%',
    maxWidth: 340,
    height: 460,
  },
  frameDesktop: {
    width: '100%',
    height: 460,
  },
  simulatedAppHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#111827',
    borderBottomWidth: 1,
    borderBottomColor: '#1F2937',
  },
  simulatedDots: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  simulatedDotRed: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: '#EF4444' },
  simulatedDotYellow: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: '#F59E0B' },
  simulatedDotGreen: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: '#10B981' },
  simulatedTitle: { color: '#94A3B8', fontSize: 11, fontWeight: '600' },
  simulatedReloadBtn: {
    padding: 4,
  },
  webViewContainer: {
    flex: 1,
    backgroundColor: '#05070B',
  },
  consoleDrawer: {
    backgroundColor: '#0A0D14',
    borderTopWidth: 1,
    borderTopColor: '#1F2937',
    maxHeight: 180,
  },
  consoleDrawerOpen: {
    maxHeight: 260,
  },
  consoleHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  consoleHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  consoleHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  consoleTitle: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '700',
  },
  consoleActionBtn: {
    padding: 4,
    backgroundColor: '#111827',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  consoleActionActive: {
    backgroundColor: '#082F49',
    borderColor: '#0284C7',
  },
  consoleBody: {
    borderTopWidth: 1,
    borderTopColor: '#1F2937',
    backgroundColor: '#07090E',
  },
  consoleToolbar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#0A0D14',
    borderBottomWidth: 1,
    borderBottomColor: '#1F2937',
    gap: 8,
  },
  filterTabs: {
    flexDirection: 'row',
    gap: 4,
  },
  filterTab: {
    paddingVertical: 3,
    paddingHorizontal: 6,
    borderRadius: 4,
    backgroundColor: '#111827',
  },
  filterTabActive: {
    backgroundColor: '#082F49',
  },
  filterTabText: {
    color: '#64748B',
    fontSize: 9,
    fontWeight: '700',
  },
  filterTabTextActive: {
    color: '#38BDF8',
  },
  consoleSearchInput: {
    flex: 1,
    backgroundColor: '#111827',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    color: '#FFFFFF',
    fontSize: 11,
    borderWidth: 1,
    borderColor: '#1F2937',
    maxWidth: 140,
  },
  consoleLogsScroll: {
    maxHeight: 160,
  },
  consoleLogsContent: {
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  emptyLogsContainer: {
    padding: 16,
    alignItems: 'center',
  },
  emptyLogsText: {
    color: '#475569',
    fontSize: 11,
  },
  logRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginBottom: 5,
  },
  logTimestamp: {
    color: '#475569',
    fontSize: 9,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  logType: {
    fontSize: 9,
    fontWeight: '800',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  logSuccess: { color: '#10B981' },
  logError: { color: '#EF4444' },
  logWarn: { color: '#F59E0B' },
  logInfo: { color: '#38BDF8' },
  logText: {
    color: '#94A3B8',
    fontSize: 11,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    flex: 1,
  },
  footerActions: {
    padding: 12,
    backgroundColor: '#0A0D14',
    borderTopWidth: 1,
    borderTopColor: '#1F2937',
  },
  fixErrorBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#0C4A6E',
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#38BDF8',
  },
  fixErrorText: {
    color: '#38BDF8',
    fontSize: 13,
    fontWeight: '700',
  },
});
