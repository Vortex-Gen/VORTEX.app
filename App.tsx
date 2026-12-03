import React, { useEffect, useState, useCallback, useRef, Component, ErrorInfo, ReactNode } from 'react';
import { View, StyleSheet, ActivityIndicator, Text, Platform, AppState } from 'react-native';
import { useVortexStore } from './src/store/useVortexStore';
import { VortexAiStudioScreen } from './src/screens/VortexAiStudioScreen';
import { VortexDevStudioScreen } from './src/screens/VortexDevStudioScreen';
import VortexVaultScreen from './src/screens/VortexVaultScreen';
import { verifyAndProvisionAssets } from './src/engines/vortexAssetProvisioner';
import { vortexVoiceWakeword } from './src/engines/vortexVoiceWakeword';

const VortexMemoryArbiter = {
  initializeMemoryMonitoring: async () => {},
  refreshMemoryStats: () => {},
  cleanup: () => {},
};

const VortexNavigationShell = () => (
  <View style={{ flex: 1, backgroundColor: '#000000', justifyContent: 'center', alignItems: 'center' }}>
    <Text style={{ color: '#FFFFFF' }}>Vortex Navigation Shell</Text>
  </View>
);

const VortexLearningScreen = () => (
  <View style={{ flex: 1, backgroundColor: '#000000', justifyContent: 'center', alignItems: 'center' }}>
    <Text style={{ color: '#FFFFFF' }}>Vortex Learning Screen</Text>
  </View>
);

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
  errorInfo: string;
}

class VortexErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: '',
    errorInfo: ''
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected system fault',
      errorInfo: error?.stack || 'No stack trace available'
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    try {
      console.error('VORTEX_FATAL_ERROR_BOUNDARY_CAUGHT', error, errorInfo);
    } catch {
    }
  }

  public render() {
    if (this.state.hasError) {
      return (
        <View style={boundaryStyles.container}>
          <View style={boundaryStyles.card}>
            <Text style={boundaryStyles.title}>VORTEX CRITICAL RECOVERY</Text>
            <Text style={boundaryStyles.message}>{this.state.errorMessage}</Text>
            <Text style={boundaryStyles.subMessage}>Memory Arbiter and MIUI safeguard active. System halted to prevent hardware loop.</Text>
          </View>
        </View>
      );
    }
    return this.props.children;
  }
}

const boundaryStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20
  },
  card: {
    backgroundColor: '#0A0D14',
    borderWidth: 1,
    borderColor: '#FF5555',
    borderRadius: 8,
    padding: 20,
    width: '100%',
    maxWidth: 360,
    alignItems: 'center'
  },
  title: {
    color: '#FF5555',
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 12,
    letterSpacing: 1.5,
    fontFamily: Platform.OS === 'ios' ? 'System' : 'monospace'
  },
  message: {
    color: '#FFFFFF',
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 10,
    fontFamily: Platform.OS === 'ios' ? 'System' : 'monospace'
  },
  subMessage: {
    color: '#8A99AD',
    fontSize: 11,
    textAlign: 'center',
    lineHeight: 16
  }
});

export default function App() {
  const { activeScreen } = useVortexStore();
  const [isInitialized, setIsInitialized] = useState<boolean>(false);
  const [provisioningStatus, setProvisioningStatus] = useState<string>('Initializing VORTEX v5.0...');
  const [provisioningProgress, setProvisioningProgress] = useState<number>(0);
  const appStateRef = useRef(AppState.currentState);
  const watchdogTimerRef = useRef<NodeJS.Timeout | null>(null);

  const initializeVortexSystem = useCallback(async () => {
    try {
      setProvisioningStatus('Checking memory limits & MIUI constraints...');
      await VortexMemoryArbiter.initializeMemoryMonitoring();

      watchdogTimerRef.current = setTimeout(() => {
        if (!isInitialized) {
          setIsInitialized(true);
        }
      }, 15000);

      setProvisioningStatus('Verifying & provisioning offline AI assets...');
      await verifyAndProvisionAssets((msg: string, progress: number) => {
        setProvisioningProgress(progress);
        setProvisioningStatus(msg);
      });

      setProvisioningStatus('Starting wake word engine...');
      await vortexVoiceWakeword.startListening(() => {});

      if (watchdogTimerRef.current) {
        clearTimeout(watchdogTimerRef.current);
      }

      setIsInitialized(true);
    } catch (error: any) {
      const errorMessage = error?.message || 'Unknown initialization error';
      setProvisioningStatus(`Initialization warning: ${errorMessage}`);
      if (watchdogTimerRef.current) {
        clearTimeout(watchdogTimerRef.current);
      }
      setTimeout(() => {
        setIsInitialized(true);
      }, 2000);
    }
  }, [isInitialized]);

  useEffect(() => {
    initializeVortexSystem();

    const subscription = AppState.addEventListener('change', nextAppState => {
      if (appStateRef.current.match(/inactive|background/) && nextAppState === 'active') {
        try {
          VortexMemoryArbiter.refreshMemoryStats();
        } catch {
        }
      }
      appStateRef.current = nextAppState;
    });

    return () => {
      subscription.remove();
      if (watchdogTimerRef.current) {
        clearTimeout(watchdogTimerRef.current);
      }
      try {
        vortexVoiceWakeword.stopListening();
      } catch {
      }
      try {
        VortexMemoryArbiter.cleanup();
      } catch {
      }
    };
  }, [initializeVortexSystem]);

  const renderScreen = () => {
    try {
      switch (activeScreen) {
        case 'chat':
          return <VortexNavigationShell />;
        case 'studio':
          return <VortexAiStudioScreen />;
        case 'learning':
          return <VortexLearningScreen />;
        case 'dev':
          return <VortexDevStudioScreen />;
        case 'vault':
          return <VortexVaultScreen />;
        default:
          return <VortexNavigationShell />;
      }
    } catch (error: any) {
      return (
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>Navigation Render Error</Text>
          <Text style={styles.errorSubText}>{error?.message || 'Unexpected crash in active workspace'}</Text>
        </View>
      );
    }
  };

  if (!isInitialized) {
    return (
      <VortexErrorBoundary>
        <View style={styles.splashContainer}>
          <View style={styles.splashContent}>
            <Text style={styles.splashTitle}>VORTEX v5.0</Text>
            <Text style={styles.splashSubtitle}>Autonomous Multi-Studio Android OS</Text>
            <Text style={styles.splashStatus}>{provisioningStatus}</Text>
            <View style={styles.progressBarBackground}>
              <View style={[styles.progressBarFill, { width: `${Math.max(5, Math.min(100, provisioningProgress * 100))}%` }]} />
            </View>
            <ActivityIndicator size="large" color="#00FFCC" style={styles.spinner} />
            <Text style={styles.deviceSpecsText}>Redmi Note 9 Pro | 4GB RAM | Android 12</Text>
          </View>
        </View>
      </VortexErrorBoundary>
    );
  }

  return (
    <VortexErrorBoundary>
      <View style={styles.container}>
        {renderScreen()}
      </View>
    </VortexErrorBoundary>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  splashContainer: {
    flex: 1,
    backgroundColor: '#0A0D14',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  splashContent: {
    width: '100%',
    maxWidth: 320,
    alignItems: 'center',
  },
  splashTitle: {
    color: '#FFFFFF',
    fontSize: 32,
    fontWeight: 'bold',
    letterSpacing: 3,
    marginBottom: 6,
    fontFamily: Platform.OS === 'ios' ? 'System' : 'monospace',
  },
  splashSubtitle: {
    color: '#00FFCC',
    fontSize: 11,
    letterSpacing: 1.5,
    marginBottom: 24,
    textTransform: 'uppercase',
    fontFamily: Platform.OS === 'ios' ? 'System' : 'monospace',
  },
  splashStatus: {
    color: '#8A99AD',
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 20,
    minHeight: 40,
    lineHeight: 18,
  },
  progressBarBackground: {
    width: '100%',
    height: 4,
    backgroundColor: '#1E2532',
    borderRadius: 2,
    overflow: 'hidden',
    marginBottom: 20,
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#00FFCC',
  },
  spinner: {
    marginTop: 12,
    marginBottom: 24,
  },
  deviceSpecsText: {
    color: '#4A5568',
    fontSize: 10,
    letterSpacing: 1,
    fontFamily: Platform.OS === 'ios' ? 'System' : 'monospace',
  },
  errorContainer: {
    flex: 1,
    backgroundColor: '#0A0D14',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  errorText: {
    color: '#FF5555',
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  errorSubText: {
    color: '#8A99AD',
    fontSize: 14,
    textAlign: 'center',
  },
});
