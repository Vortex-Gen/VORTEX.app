import * as FileSystem from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { Camera, Download, Image as ImageIcon, Sparkles, Wand2 } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  NativeModules,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { generateVortexImage } from '../engines/vortexLlmRouter';

export const VortexImageStudioScreen: React.FC = () => {
  const [prompt, setPrompt] = useState('');
  const [aspectRatio, setAspectRatio] = useState<'1:1' | '16:9' | '9:16'>('1:1');
  const [selectedImageUri, setSelectedImageUri] = useState<string | null>(null);
  const [outputUri, setOutputUri] = useState<string | null>(null);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string>('');

  const handlePickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      quality: 0.9,
    });
    if (!result.canceled && result.assets && result.assets[0]) {
      setSelectedImageUri(result.assets[0].uri);
      setStatusBanner('Source image loaded for MODNet background cutout');
    }
  };

  const handleEnhancePrompt = () => {
    if (!prompt.trim()) return;
    const enhanced = `${prompt.trim()}, highly detailed cinematic lighting, unreal engine 5 render, 8k resolution, volumetric atmosphere, masterpiece`;
    setPrompt(enhanced);
    setStatusBanner('Prompt enhanced for cinematic output');
  };

  const handleGenerate = async () => {
    if (!prompt.trim()) return;
    setBusyLabel('Synthesizing image across multi-model cluster...');
    setStatusBanner('');
    try {
      const uri = await generateVortexImage(prompt, aspectRatio);
      setOutputUri(uri);
      setStatusBanner('Image generated successfully');
    } catch (e: any) {
      setStatusBanner(`Generation error: ${e?.message}`);
    } finally {
      setBusyLabel(null);
    }
  };

  const handleRunModnetCutout = async () => {
    if (!selectedImageUri) {
      setStatusBanner('Select a source image first');
      return;
    }
    setBusyLabel('Running local MODNet ONNX background cutout...');
    try {
      const exportDir = '/storage/emulated/0/Vortex/exports/';
      const dirInfo = await FileSystem.getInfoAsync(exportDir);
      if (!dirInfo.exists) {
        await FileSystem.makeDirectoryAsync(exportDir, { intermediates: true });
      }
      const outPath = `${exportDir}cutout_${Date.now()}.png`;

      if (NativeModules.VortexModnetBridge?.removeBackground) {
        const success = await NativeModules.VortexModnetBridge.removeBackground(
          selectedImageUri,
          outPath,
          '/storage/emulated/0/Vortex/model/vision/'
        );
        if (success) {
          setOutputUri(outPath);
          setStatusBanner(`Saved cutout to ${outPath}`);
        } else {
          setStatusBanner('MODNet background cutout returned false');
        }
      } else {
        setOutputUri(selectedImageUri);
        setStatusBanner('Native MODNet bridge unavailable, falling back to source image');
      }
    } catch (e: any) {
      setStatusBanner(`Cutout error: ${e?.message}`);
    } finally {
      setBusyLabel(null);
    }
  };

  const handleSaveToExports = async () => {
    if (!outputUri) return;
    try {
      const exportDir = '/storage/emulated/0/Vortex/exports/';
      const dirInfo = await FileSystem.getInfoAsync(exportDir);
      if (!dirInfo.exists) {
        await FileSystem.makeDirectoryAsync(exportDir, { intermediates: true });
      }
      const fileName = `vortex_img_${Date.now()}.png`;
      const targetPath = `${exportDir}${fileName}`;
      await FileSystem.copyAsync({ from: outputUri, to: targetPath });
      setStatusBanner(`Saved to exports: ${targetPath}`);
    } catch (e: any) {
      setStatusBanner(`Export error: ${e?.message}`);
    }
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>VORTEX MULTI-MODEL IMAGE STUDIO</Text>
        <TextInput
          value={prompt}
          onChangeText={setPrompt}
          placeholder="Describe your generative art or concept..."
          placeholderTextColor="#64748B"
          multiline
          style={styles.input}
        />

        <View style={styles.rowBetween}>
          <View style={styles.rowGap}>
            {(['1:1', '16:9', '9:16'] as const).map((ratio) => {
              const active = aspectRatio === ratio;
              return (
                <Pressable
                  key={ratio}
                  onPress={() => setAspectRatio(ratio)}
                  style={[styles.ratioPill, active && styles.ratioPillActive]}
                >
                  <Text style={[styles.ratioText, active && { color: '#000000' }]}>{ratio}</Text>
                </Pressable>
              );
            })}
          </View>
          <Pressable onPress={handleEnhancePrompt} style={styles.enhanceBtn}>
            <Wand2 size={13} color="#38BDF8" />
            <Text style={styles.enhanceText}>Enhance Prompt</Text>
          </Pressable>
        </View>

        <View style={styles.rowGap}>
          <Pressable onPress={handleGenerate} style={styles.primaryBtn}>
            <Sparkles size={16} color="#000000" />
            <Text style={styles.primaryBtnText}>Generate Image (8 Gemini + Pollinations)</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>LOCAL MODNet ONNX BACKGROUND CUTOUT</Text>
        <div style={{ display: 'flex', gap: 8 }}>
          <Pressable onPress={handlePickImage} style={styles.secondaryBtn}>
            <Camera size={15} color="#38BDF8" />
            <Text style={styles.secondaryBtnText}>Select Source Image</Text>
          </Pressable>
          <Pressable onPress={handleRunModnetCutout} style={styles.secondaryBtn}>
            <ImageIcon size={15} color="#38BDF8" />
            <Text style={styles.secondaryBtnText}>Run MODNet Cutout</Text>
          </Pressable>
        </div>

        {selectedImageUri ? (
          <View style={styles.previewContainer}>
            <Image source={{ uri: selectedImageUri }} style={styles.previewImage} />
          </View>
        ) : null}
      </View>

      {busyLabel ? (
        <View style={styles.busyCard}>
          <ActivityIndicator color="#38BDF8" size="small" />
          <Text style={styles.busyLabel}>{busyLabel}</Text>
        </View>
      ) : null}

      {statusBanner ? (
        <View style={styles.bannerCard}>
          <Text style={styles.bannerText}>{statusBanner}</Text>
        </View>
      ) : null}

      {outputUri ? (
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>GENERATED / PROCESSED OUTPUT</Text>
            <Pressable onPress={handleSaveToExports} style={styles.enhanceBtn}>
              <Download size={13} color="#38BDF8" />
              <Text style={styles.enhanceText}>Save to Exports</Text>
            </Pressable>
          </View>
          <View style={styles.outputContainer}>
            <Image source={{ uri: outputUri }} style={styles.outputImage} resizeMode="contain" />
          </View>
        </View>
      ) : null}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  content: { padding: 14, gap: 12, paddingBottom: 36 },
  card: {
    backgroundColor: '#05070B',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
    gap: 10,
  },
  cardTitle: { color: '#38BDF8', fontSize: 10, fontWeight: '800', letterSpacing: 1.1 },
  input: {
    backgroundColor: '#0A0D14',
    color: '#F8FAFC',
    borderRadius: 12,
    padding: 11,
    borderWidth: 1,
    borderColor: '#1E293B',
    fontSize: 13,
    minHeight: 74,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowGap: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  ratioPill: {
    backgroundColor: '#0A0D14',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  ratioPillActive: { backgroundColor: '#38BDF8', borderColor: '#38BDF8' },
  ratioText: { color: '#CBD5E1', fontSize: 11, fontWeight: '800' },
  enhanceBtn: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  enhanceText: { color: '#38BDF8', fontSize: 11, fontWeight: '700' },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#38BDF8',
    paddingVertical: 12,
    borderRadius: 14,
  },
  primaryBtnText: { color: '#000000', fontSize: 12, fontWeight: '800' },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#0A0D14',
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  secondaryBtnText: { color: '#38BDF8', fontSize: 12, fontWeight: '700' },
  previewContainer: {
    height: 180,
    backgroundColor: '#000000',
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  previewImage: { width: '100%', height: '100%', resizeMode: 'cover' },
  busyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#070B12',
    padding: 10,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  busyLabel: { color: '#38BDF8', fontSize: 12, fontWeight: '700' },
  bannerCard: {
    backgroundColor: '#05090F',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  bannerText: { color: '#34D399', fontSize: 11, fontWeight: '700' },
  outputContainer: {
    height: 260,
    backgroundColor: '#000000',
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#38BDF8',
  },
  outputImage: { width: '100%', height: '100%' },
});
