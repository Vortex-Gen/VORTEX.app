import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { logCrashToBlackbox } from '../engines/vortexSelfEvolve';

interface State {
  hasError: boolean;
  errorMsg: string;
}

export class VortexErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, errorMsg: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, errorMsg: error?.message || 'Unexpected runtime fault' };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    try {
      logCrashToBlackbox(error.message, error.stack || errorInfo.componentStack || '', 'VortexErrorBoundary');
    } catch {}
  }

  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.container}>
          <Text style={styles.title}>VORTEX RECOVERY GUARD</Text>
          <Text style={styles.msg}>{this.state.errorMsg}</Text>
          <TouchableOpacity
            style={styles.btn}
            onPress={() => this.setState({ hasError: false, errorMsg: '' })}
          >
            <Text style={styles.btnText}>REBOOT UI SHELL</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000', justifyContent: 'center', alignItems: 'center', padding: 24 },
  title: { color: '#38BDF8', fontSize: 16, fontWeight: '700', letterSpacing: 1.5, marginBottom: 12 },
  msg: { color: '#94A3B8', fontSize: 13, textAlign: 'center', marginBottom: 20 },
  btn: { borderWidth: 1, borderColor: '#38BDF8', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 10 },
  btnText: { color: '#F8FAFC', fontSize: 12, fontWeight: '600' },
});
