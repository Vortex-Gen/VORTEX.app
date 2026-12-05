import * as ImagePicker from 'expo-image-picker';
import {
  Check,
  Crop,
  Download,
  Eye,
  FlipHorizontal,
  FlipVertical,
  Image as ImageIcon,
  Layers,
  Plus,
  Redo2,
  RotateCw,
  Scissors,
  Sliders,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Wand2,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Svg, {
  Defs,
  FeColorMatrix,
  Filter,
  Image as SvgImage,
  Rect,
  Text as SvgText,
} from 'react-native-svg';
import { useVortexStore } from '../store/useVortexStore';
import {
  BatchCompressionItem,
  BinaryImageMetadata,
  buildColorMatrix20,
  cloneEditState,
  compressToTargetKb,
  computeAutoToneAdjustments,
  computeImageHistogram,
  CropAspectRatio,
  DEFAULT_EDIT_STATE,
  ExportImageFormat,
  generatePollinationsImage,
  GenerativeImageRequest,
  GRADING_PRESETS,
  ImageEditState,
  ImageHistogramData,
  ImageHistoryStack,
  inspectImageBinaryMetadata,
  removeBackgroundModnet,
  renderNonDestructivePipeline,
  runBatchImageCompression,
  saveStudioExportWithRecipe,
  TextWatermarkLayer,
} from '../engines/vortexImageEngine';

type StudioTab = 'ADJUST' | 'PRESETS' | 'TRANSFORM' | 'LAYERS' | 'CUTOUT' | 'COMPRESS' | 'GENERATE';

const SCREEN_WIDTH = Dimensions.get('window').width;
const CANVAS_WIDTH = SCREEN_WIDTH - 28;
const CANVAS_HEIGHT = 290;

const ADJUSTMENT_CONTROLS: Array<{
  key: keyof Pick<
    ImageEditState,
    | 'exposure'
    | 'contrast'
    | 'highlights'
    | 'shadows'
    | 'whites'
    | 'blacks'
    | 'temperature'
    | 'tint'
    | 'vibrance'
    | 'saturation'
    | 'clarity'
    | 'fade'
    | 'vignette'
    | 'grain'
  >;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultVal: number;
}> = [
  { key: 'exposure', label: 'Exposure', min: -1.5, max: 1.5, step: 0.05, defaultVal: 0 },
  { key: 'contrast', label: 'Contrast', min: 0.5, max: 1.8, step: 0.02, defaultVal: 1 },
  { key: 'highlights', label: 'Highlights', min: -0.6, max: 0.6, step: 0.02, defaultVal: 0 },
  { key: 'shadows', label: 'Shadows', min: -0.6, max: 0.6, step: 0.02, defaultVal: 0 },
  { key: 'whites', label: 'Whites', min: -0.5, max: 0.5, step: 0.02, defaultVal: 0 },
  { key: 'blacks', label: 'Blacks', min: -0.5, max: 0.5, step: 0.02, defaultVal: 0 },
  { key: 'temperature', label: 'Temperature', min: -0.5, max: 0.5, step: 0.02, defaultVal: 0 },
  { key: 'tint', label: 'Tint', min: -0.5, max: 0.5, step: 0.02, defaultVal: 0 },
  { key: 'vibrance', label: 'Vibrance', min: -0.8, max: 0.8, step: 0.02, defaultVal: 0 },
  { key: 'saturation', label: 'Saturation', min: -1, max: 0.8, step: 0.02, defaultVal: 0 },
  { key: 'clarity', label: 'Clarity', min: -0.5, max: 0.8, step: 0.02, defaultVal: 0 },
  { key: 'fade', label: 'Matte Fade', min: 0, max: 0.5, step: 0.02, defaultVal: 0 },
  { key: 'vignette', label: 'Vignette', min: 0, max: 0.8, step: 0.02, defaultVal: 0 },
  { key: 'grain', label: 'Film Grain', min: 0, max: 0.6, step: 0.02, defaultVal: 0 },
];

const ASPECT_OPTIONS: CropAspectRatio[] = ['FREE', '1:1', '4:5', '16:9', '9:16', '3:2', 'DOC_A4'];
const GEN_STYLES: GenerativeImageRequest['stylePreset'][] = [
  'OLED_MINIMAL',
  'CYBERPUNK',
  'PHOTOREAL',
  'ANIME_STUDIO',
  '3D_RENDER',
];
const GEN_RATIOS: GenerativeImageRequest['aspectRatio'][] = ['1:1', '16:9', '9:16', '4:3'];
const LAYER_COLORS = ['#38BDF8', '#F8FAFC', '#34D399', '#A78BFA', '#FBBF24', '#F87171'];

export const VortexAiStudioScreen: React.FC = () => {
  const [sourceUri, setSourceUri] = useState<string | null>(null);
  const [workingUri, setWorkingUri] = useState<string | null>(null);
  const [editState, setEditState] = useState<ImageEditState>(DEFAULT_EDIT_STATE);
  const [activeTab, setActiveTab] = useState<StudioTab>('ADJUST');
  const [metadata, setMetadata] = useState<BinaryImageMetadata | null>(null);
  const [histogram, setHistogram] = useState<ImageHistogramData | null>(null);
  const [showOriginalHold, setShowOriginalHold] = useState(false);
  const [showHistogram, setShowHistogram] = useState(true);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string>('');

  const [newLayerText, setNewLayerText] = useState('VORTEX STUDIO');
  const [newLayerColor, setNewLayerColor] = useState('#38BDF8');
  const loadedFontFamilies = useVortexStore((s) => s.loadedFontFamilies);
  const [selectedFontFamily, setSelectedFontFamily] = useState(loadedFontFamilies[0] || 'SpaceGrotesk');

  useEffect(() => {
    if (loadedFontFamilies.length > 0 && !loadedFontFamilies.includes(selectedFontFamily)) {
      setSelectedFontFamily(loadedFontFamilies[0]);
    }
  }, [loadedFontFamilies, selectedFontFamily]);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);

  const [cutoutFeather, setCutoutFeather] = useState(0.45);
  const [cutoutCoverage, setCutoutCoverage] = useState<number | null>(null);

  const [targetKbInput, setTargetKbInput] = useState('120');
  const [exportFormat, setExportFormat] = useState<ExportImageFormat>('jpeg');
  const [batchQueue, setBatchQueue] = useState<BatchCompressionItem[]>([]);

  const [genPrompt, setGenPrompt] = useState('');
  const [genNegPrompt, setGenNegPrompt] = useState('blurry, watermark, lowres, deformed');
  const [genStyle, setGenStyle] = useState<GenerativeImageRequest['stylePreset']>('OLED_MINIMAL');
  const [genRatio, setGenRatio] = useState<GenerativeImageRequest['aspectRatio']>('1:1');
  const [lastSeed, setLastSeed] = useState<number | null>(null);

  const historyRef = useRef<ImageHistoryStack>(new ImageHistoryStack(DEFAULT_EDIT_STATE));
  const [historyTick, setHistoryTick] = useState(0);

  const commitStateChange = useCallback((label: string, nextState: ImageEditState) => {
    setEditState(nextState);
    historyRef.current.push(label, nextState);
    setHistoryTick((t) => t + 1);
  }, []);

  const refreshDiagnostics = useCallback(async (uri: string) => {
    try {
      const [meta, hist] = await Promise.all([
        inspectImageBinaryMetadata(uri),
        computeImageHistogram(uri),
      ]);
      setMetadata(meta);
      setHistogram(hist);
    } catch {}
  }, []);

  const loadNewCanvasImage = useCallback(
    async (uri: string, originLabel: string) => {
      setSourceUri(uri);
      setWorkingUri(uri);
      const fresh = cloneEditState(DEFAULT_EDIT_STATE);
      setEditState(fresh);
      historyRef.current = new ImageHistoryStack(fresh);
      setHistoryTick((t) => t + 1);
      setStatusBanner(originLabel);
      await refreshDiagnostics(uri);
    },
    [refreshDiagnostics]
  );

  const handleImportImage = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 1,
    });
    if (!res.canceled && res.assets?.[0]) {
      await loadNewCanvasImage(res.assets[0].uri, 'Imported master image');
    }
  };

  const handleUndo = () => {
    const prev = historyRef.current.undo();
    if (prev) {
      setEditState(prev);
      setHistoryTick((t) => t + 1);
    }
  };

  const handleRedo = () => {
    const next = historyRef.current.redo();
    if (next) {
      setEditState(next);
      setHistoryTick((t) => t + 1);
    }
  };

  const handleAutoTone = async () => {
    if (!workingUri) return;
    setBusyLabel('Analyzing luminance curve...');
    try {
      const auto = await computeAutoToneAdjustments(workingUri);
      const next = { ...editState, ...auto };
      commitStateChange('Auto-Tone Balance', next);
      setStatusBanner('Applied Auto-Tone exposure & dynamic range curve');
    } finally {
      setBusyLabel(null);
    }
  };

  const handleApplyPreset = (presetKey: string) => {
    const patch = GRADING_PRESETS[presetKey] || {};
    const next: ImageEditState = {
      ...editState,
      ...patch,
      presetName: presetKey,
    };
    commitStateChange(`Preset: ${presetKey}`, next);
  };

  const updateSliderParam = (
    key: (typeof ADJUSTMENT_CONTROLS)[number]['key'],
    delta: number,
    min: number,
    max: number
  ) => {
    const raw = Number(editState[key]) + delta;
    const clamped = Number(Math.max(min, Math.min(max, raw)).toFixed(2));
    const next = { ...editState, [key]: clamped };
    commitStateChange(`Adjust ${key}`, next);
  };

  const handleApplyGeometry = async (
    nextRotation: number,
    nextFlipH: boolean,
    nextFlipV: boolean,
    nextAspect: CropAspectRatio
  ) => {
    const next: ImageEditState = {
      ...editState,
      rotation: nextRotation,
      flipH: nextFlipH,
      flipV: nextFlipV,
      aspectRatio: nextAspect,
    };
    commitStateChange('Transform Geometry', next);
    if (sourceUri) {
      setBusyLabel('Applying non-destructive geometry...');
      try {
        const rendered = await renderNonDestructivePipeline(sourceUri, next, 'png', 0.96, false);
        setWorkingUri(rendered.uri);
        await refreshDiagnostics(rendered.uri);
      } finally {
        setBusyLabel(null);
      }
    }
  };

  const colorMatrix20 = useMemo(() => buildColorMatrix20(editState), [editState]);
  const matrixValuesStr = useMemo(() => colorMatrix20.join(' '), [colorMatrix20]);
  const canUndo = useMemo(() => historyRef.current.canUndo(), [historyTick]);
  const canRedo = useMemo(() => historyRef.current.canRedo(), [historyTick]);

  useEffect(() => {
    if (editState.layers.length > 0 && !selectedLayerId) {
      setSelectedLayerId(editState.layers[0].id);
    }
  }, [editState.layers, selectedLayerId]);

  const handleAddTextLayer = () => {
    if (!newLayerText.trim()) return;
    const layer: TextWatermarkLayer = {
      id: `lyr_${Date.now()}`,
      text: newLayerText.trim(),
      fontFamily: selectedFontFamily || loadedFontFamilies[0] || 'SpaceGrotesk',
      color: newLayerColor,
      strokeColor: '#000000',
      fontSize: 22,
      xPercent: 50,
      yPercent: 82,
      opacity: 0.95,
      glowRadius: 4,
      rotationDeg: 0,
    };
    const next = { ...editState, layers: [...editState.layers, layer] };
    commitStateChange('Add Text Layer', next);
    setSelectedLayerId(layer.id);
  };

  const handleMoveSelectedLayer = (dxPercent: number, dyPercent: number, dSize: number) => {
    if (!selectedLayerId) return;
    const nextLayers = editState.layers.map((l) => {
      if (l.id !== selectedLayerId) return l;
      return {
        ...l,
        xPercent: Math.max(8, Math.min(92, l.xPercent + dxPercent)),
        yPercent: Math.max(10, Math.min(94, l.yPercent + dyPercent)),
        fontSize: Math.max(12, Math.min(54, l.fontSize + dSize)),
      };
    });
    commitStateChange('Adjust Layer', { ...editState, layers: nextLayers });
  };

  const handleDeleteLayer = (id: string) => {
    const nextLayers = editState.layers.filter((l) => l.id !== id);
    commitStateChange('Remove Layer', { ...editState, layers: nextLayers });
    if (selectedLayerId === id) {
      setSelectedLayerId(nextLayers[0]?.id || null);
    }
  };

  const handleRunModnetCutout = async () => {
    if (!workingUri) return;
    setBusyLabel('Running MODNet ONNX segmentation...');
    try {
      const res = await removeBackgroundModnet(workingUri, cutoutFeather, editState.backdropColor);
      setWorkingUri(res.uri);
      setCutoutCoverage(res.foregroundCoveragePct);
      setStatusBanner(
        `Cutout complete in ${res.inferenceMs}ms (Subject: ${res.foregroundCoveragePct}%)`
      );
      await refreshDiagnostics(res.uri);
    } catch (e: any) {
      setStatusBanner(`MODNet Error: ${e?.message || 'Model unavailable'}`);
    } finally {
      setBusyLabel(null);
    }
  };

  const handleSingleKbCompress = async () => {
    if (!workingUri) return;
    const kb = Math.max(15, parseInt(targetKbInput, 10) || 120);
    setBusyLabel(`Binary-searching exact ${kb} KB target...`);
    try {
      const fmt = exportFormat === 'webp' ? 'webp' : 'jpeg';
      const preState: ImageEditState =
        workingUri === sourceUri
          ? editState
          : { ...editState, rotation: 0, flipH: false, flipV: false, aspectRatio: 'FREE' };
      const preRendered = await renderNonDestructivePipeline(workingUri, preState, fmt, 0.94);
      const out = await compressToTargetKb(preRendered.uri, kb, fmt);
      setWorkingUri(out.uri);
      setStatusBanner(`Compressed to ${out.sizeKb} KB (${out.width}x${out.height} ${fmt.toUpperCase()})`);
      await refreshDiagnostics(out.uri);
    } catch (e: any) {
      setStatusBanner(`Compress Error: ${e?.message}`);
    } finally {
      setBusyLabel(null);
    }
  };

  const handleAddBatchItems = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true,
      quality: 1,
    });
    if (res.canceled || !res.assets) return;
    const kb = Math.max(15, parseInt(targetKbInput, 10) || 120);
    const additions: BatchCompressionItem[] = res.assets.map((asset, idx) => ({
      id: `batch_${Date.now()}_${idx}`,
      sourceUri: asset.uri,
      fileName: asset.fileName || `image_${idx + 1}.jpg`,
      targetKb: kb,
      status: 'QUEUED',
    }));
    setBatchQueue((prev) => [...prev, ...additions]);
  };

  const handleRunBatchQueue = async () => {
    if (batchQueue.length === 0) return;
    setBusyLabel(`Processing ${batchQueue.length} batch images...`);
    try {
      const finished = await runBatchImageCompression(batchQueue, (updated) => {
        setBatchQueue(updated);
      });
      const doneCount = finished.filter((f) => f.status === 'DONE').length;
      setStatusBanner(`Batch complete: ${doneCount}/${finished.length} exported`);
    } finally {
      setBusyLabel(null);
    }
  };

  const handleGenerateArtwork = async () => {
    if (!genPrompt.trim()) return;
    setBusyLabel('Synthesizing generative artwork...');
    try {
      const out = await generatePollinationsImage({
        prompt: genPrompt,
        negativePrompt: genNegPrompt,
        aspectRatio: genRatio,
        stylePreset: genStyle,
      });
      setLastSeed(out.seedUsed);
      await loadNewCanvasImage(out.uri, `Generated seed #${out.seedUsed}`);
    } catch (e: any) {
      setStatusBanner(`Generation Error: ${e?.message || 'Network error'}`);
    } finally {
      setBusyLabel(null);
    }
  };

  const handleExportMaster = async () => {
    if (!workingUri) return;
    setBusyLabel('Rendering master file & .vortexedit recipe...');
    try {
      const exportState: ImageEditState =
        workingUri === sourceUri
          ? editState
          : { ...editState, rotation: 0, flipH: false, flipV: false, aspectRatio: 'FREE' };
      const rendered = await renderNonDestructivePipeline(
        workingUri,
        exportState,
        exportFormat,
        0.94
      );
      const saved = await saveStudioExportWithRecipe(rendered.uri, editState);
      setStatusBanner(
        `Exported ${rendered.sizeKb} KB -> ${saved.exportUri.split('/').pop()}`
      );
    } catch (e: any) {
      setStatusBanner(`Export Error: ${e?.message}`);
    } finally {
      setBusyLabel(null);
    }
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.scrollContent}>
      <View style={styles.topUtilityBar}>
        <Pressable onPress={handleImportImage} style={styles.utilityPrimary}>
          <ImageIcon size={15} color="#000000" />
          <Text style={styles.utilityPrimaryText}>Import</Text>
        </Pressable>

        <Pressable
          onPress={handleUndo}
          disabled={!canUndo}
          style={[styles.utilityIconBtn, !canUndo && { opacity: 0.35 }]}
        >
          <Undo2 size={16} color="#E2E8F0" />
        </Pressable>

        <Pressable
          onPress={handleRedo}
          disabled={!canRedo}
          style={[styles.utilityIconBtn, !canRedo && { opacity: 0.35 }]}
        >
          <Redo2 size={16} color="#E2E8F0" />
        </Pressable>

        <Pressable
          onPressIn={() => setShowOriginalHold(true)}
          onPressOut={() => setShowOriginalHold(false)}
          disabled={!workingUri}
          style={[styles.utilityIconBtn, !workingUri && { opacity: 0.35 }]}
        >
          <Eye size={16} color={showOriginalHold ? '#38BDF8' : '#E2E8F0'} />
        </Pressable>

        <Pressable
          onPress={handleAutoTone}
          disabled={!workingUri}
          style={[styles.utilitySecondary, !workingUri && { opacity: 0.35 }]}
        >
          <Sparkles size={14} color="#38BDF8" />
          <Text style={styles.utilitySecondaryText}>Auto</Text>
        </Pressable>

        <Pressable
          onPress={handleExportMaster}
          disabled={!workingUri}
          style={[styles.utilityExport, !workingUri && { opacity: 0.35 }]}
        >
          <Download size={14} color="#000000" />
          <Text style={styles.utilityPrimaryText}>Save</Text>
        </Pressable>
      </View>

      <View style={styles.canvasFrame}>
        {workingUri ? (
          <View style={styles.svgCanvasContainer}>
            <Svg width={CANVAS_WIDTH} height={CANVAS_HEIGHT}>
              <Defs>
                <Filter id="vortexColorGrade">
                  <FeColorMatrix type="matrix" values={matrixValuesStr} />
                </Filter>
              </Defs>
              {editState.backdropColor !== 'TRANSPARENT' ? (
                <Rect
                  x={0}
                  y={0}
                  width={CANVAS_WIDTH}
                  height={CANVAS_HEIGHT}
                  fill={editState.backdropColor}
                />
              ) : null}
              <SvgImage
                href={{ uri: workingUri }}
                x={0}
                y={0}
                width={CANVAS_WIDTH}
                height={CANVAS_HEIGHT}
                preserveAspectRatio="xMidYMid meet"
                filter={showOriginalHold ? undefined : 'url(#vortexColorGrade)'}
              />
              {!showOriginalHold && editState.vignette > 0.02 ? (
                <Rect
                  x={0}
                  y={0}
                  width={CANVAS_WIDTH}
                  height={CANVAS_HEIGHT}
                  fill="none"
                  stroke="#000000"
                  strokeWidth={Math.round(editState.vignette * 48)}
                  strokeOpacity={Math.min(0.85, editState.vignette)}
                />
              ) : null}
              {!showOriginalHold
                ? editState.layers.map((lyr) => (
                    <SvgText
                      key={lyr.id}
                      x={(lyr.xPercent / 100) * CANVAS_WIDTH}
                      y={(lyr.yPercent / 100) * CANVAS_HEIGHT}
                      fill={lyr.color}
                      stroke={lyr.strokeColor}
                      strokeWidth={1.2}
                      fontSize={lyr.fontSize}
                      fontFamily={lyr.fontFamily}
                      fontWeight="bold"
                      textAnchor="middle"
                      opacity={lyr.opacity}
                    >
                      {lyr.text}
                    </SvgText>
                  ))
                : null}
            </Svg>

            <View style={styles.badgeOverlayTop}>
              <Text style={styles.badgePill}>
                {showOriginalHold ? 'ORIGINAL' : editState.presetName}
              </Text>
              {metadata ? (
                <Text style={styles.badgePill}>
                  {metadata.width}x{metadata.height} | {metadata.sizeKb} KB
                </Text>
              ) : null}
            </View>
          </View>
        ) : (
          <Pressable onPress={handleImportImage} style={styles.emptyCanvasTouch}>
            <ImageIcon size={38} color="#38BDF8" />
            <Text style={styles.emptyCanvasTitle}>VORTEX GPU IMAGE STUDIO</Text>
            <Text style={styles.emptyCanvasSub}>
              Tap to import photo or switch to GENERATE tab
            </Text>
          </Pressable>
        )}

        {busyLabel ? (
          <View style={styles.busyOverlay}>
            <ActivityIndicator color="#38BDF8" size="large" />
            <Text style={styles.busyText}>{busyLabel}</Text>
          </View>
        ) : null}
      </View>

      {statusBanner ? (
        <View style={styles.statusStrip}>
          <Text style={styles.statusStripText}>{statusBanner}</Text>
        </View>
      ) : null}

      {histogram && showHistogram ? (
        <View style={styles.histogramCard}>
          <View style={styles.rowBetween}>
            <Text style={styles.microLabel}>
              LUMINANCE HISTOGRAM | MEAN {histogram.meanBrightness} | DR {histogram.dynamicRangeScore}%
            </Text>
            <Pressable onPress={() => setShowHistogram(false)}>
              <Text style={styles.microAction}>HIDE</Text>
            </Pressable>
          </View>
          <View style={styles.histogramBars}>
            {histogram.luminance.map((val, idx) => (
              <View key={idx} style={styles.histBarCol}>
                <View
                  style={[
                    styles.histBarFill,
                    {
                      height: Math.max(3, Math.round(val * 34)),
                      backgroundColor:
                        idx < 8 ? '#64748B' : idx > 23 ? '#38BDF8' : '#A78BFA',
                    },
                  ]}
                />
              </View>
            ))}
          </View>
        </View>
      ) : null}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabStrip}>
        {(
          [
            { id: 'ADJUST', label: 'Adjust', icon: Sliders },
            { id: 'PRESETS', label: 'Presets', icon: Sparkles },
            { id: 'TRANSFORM', label: 'Crop', icon: Crop },
            { id: 'LAYERS', label: 'Layers', icon: Type },
            { id: 'CUTOUT', label: 'Cutout', icon: Scissors },
            { id: 'COMPRESS', label: 'KB Size', icon: Download },
            { id: 'GENERATE', label: 'AI Gen', icon: Wand2 },
          ] as Array<{ id: StudioTab; label: string; icon: any }>
        ).map((t) => {
          const IconComp = t.icon;
          const active = activeTab === t.id;
          return (
            <Pressable
              key={t.id}
              onPress={() => setActiveTab(t.id)}
              style={[styles.studioTab, active && styles.studioTabActive]}
            >
              <IconComp size={14} color={active ? '#000000' : '#94A3B8'} />
              <Text style={[styles.studioTabText, active && { color: '#000000' }]}>
                {t.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {activeTab === 'ADJUST' ? (
        <View style={styles.panelCard}>
          <View style={styles.rowBetween}>
            <Text style={styles.panelHeading}>14-CHANNEL TONAL & COLOR ENGINE</Text>
            <Pressable
              onPress={() => commitStateChange('Reset Adjustments', cloneEditState(DEFAULT_EDIT_STATE))}
            >
              <Text style={styles.microAction}>RESET ALL</Text>
            </Pressable>
          </View>
          {ADJUSTMENT_CONTROLS.map((ctrl) => {
            const currentVal = Number(editState[ctrl.key]);
            const pct = Math.max(
              0,
              Math.min(100, ((currentVal - ctrl.min) / (ctrl.max - ctrl.min)) * 100)
            );
            return (
              <View key={ctrl.key} style={styles.sliderRow}>
                <View style={styles.rowBetween}>
                  <Text style={styles.sliderLabel}>{ctrl.label}</Text>
                  <Text style={styles.sliderValue}>{currentVal.toFixed(2)}</Text>
                </View>
                <View style={styles.sliderControlLine}>
                  <Pressable
                    onPress={() => updateSliderParam(ctrl.key, -ctrl.step * 2, ctrl.min, ctrl.max)}
                    style={styles.stepBtn}
                  >
                    <Text style={styles.stepBtnText}>-</Text>
                  </Pressable>
                  <View style={styles.trackBg}>
                    <View style={[styles.trackFill, { width: `${pct}%` }]} />
                  </View>
                  <Pressable
                    onPress={() => updateSliderParam(ctrl.key, ctrl.step * 2, ctrl.min, ctrl.max)}
                    style={styles.stepBtn}
                  >
                    <Text style={styles.stepBtnText}>+</Text>
                  </Pressable>
                </View>
              </View>
            );
          })}
        </View>
      ) : null}

      {activeTab === 'PRESETS' ? (
        <View style={styles.panelCard}>
          <Text style={styles.panelHeading}>12 CINEMA & OLED GRADING LUTS</Text>
          <View style={styles.presetGrid}>
            {Object.keys(GRADING_PRESETS).map((key) => {
              const selected = editState.presetName === key;
              return (
                <Pressable
                  key={key}
                  onPress={() => handleApplyPreset(key)}
                  style={[styles.presetCardItem, selected && styles.presetCardItemActive]}
                >
                  <Text style={[styles.presetCardTitle, selected && { color: '#000000' }]}>
                    {key.replace(/_/g, ' ')}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      {activeTab === 'TRANSFORM' ? (
        <View style={styles.panelCard}>
          <Text style={styles.panelHeading}>NON-DESTRUCTIVE CROP & GEOMETRY</Text>
          <View style={styles.actionGridRow}>
            <Pressable
              onPress={() =>
                handleApplyGeometry(
                  (editState.rotation + 90) % 360,
                  editState.flipH,
                  editState.flipV,
                  editState.aspectRatio
                )
              }
              style={styles.toolTile}
            >
              <RotateCw size={16} color="#38BDF8" />
              <Text style={styles.toolTileText}>Rotate 90 ({editState.rotation})</Text>
            </Pressable>

            <Pressable
              onPress={() =>
                handleApplyGeometry(
                  editState.rotation,
                  !editState.flipH,
                  editState.flipV,
                  editState.aspectRatio
                )
              }
              style={styles.toolTile}
            >
              <FlipHorizontal size={16} color="#38BDF8" />
              <Text style={styles.toolTileText}>Flip H</Text>
            </Pressable>

            <Pressable
              onPress={() =>
                handleApplyGeometry(
                  editState.rotation,
                  editState.flipH,
                  !editState.flipV,
                  editState.aspectRatio
                )
              }
              style={styles.toolTile}
            >
              <FlipVertical size={16} color="#38BDF8" />
              <Text style={styles.toolTileText}>Flip V</Text>
            </Pressable>
          </View>

          <Text style={styles.microLabel}>ASPECT RATIO CROP</Text>
          <View style={styles.chipWrap}>
            {ASPECT_OPTIONS.map((ar) => {
              const active = editState.aspectRatio === ar;
              return (
                <Pressable
                  key={ar}
                  onPress={() =>
                    handleApplyGeometry(editState.rotation, editState.flipH, editState.flipV, ar)
                  }
                  style={[styles.choiceChip, active && styles.choiceChipActive]}
                >
                  <Text style={[styles.choiceChipText, active && { color: '#000000' }]}>{ar}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      {activeTab === 'LAYERS' ? (
        <View style={styles.panelCard}>
          <Text style={styles.panelHeading}>TYPOGRAPHY & WATERMARK LAYERS</Text>
          <TextInput
            value={newLayerText}
            onChangeText={setNewLayerText}
            placeholder="Watermark or poster headline..."
            placeholderTextColor="#64748B"
            style={styles.textInput}
          />

          <Text style={styles.microLabel}>SCANNED FONTS ({loadedFontFamilies.length})</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {loadedFontFamilies.map((fam) => {
              const selected = selectedFontFamily === fam;
              return (
                <Pressable
                  key={fam}
                  onPress={() => setSelectedFontFamily(fam)}
                  style={[styles.choiceChip, selected && styles.choiceChipActive, { marginRight: 6 }]}
                >
                  <Text style={[styles.choiceChipText, selected && { color: '#000000' }, { fontFamily: fam }]}>
                    {fam}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={styles.chipWrap}>
            {LAYER_COLORS.map((hex) => (
              <Pressable
                key={hex}
                onPress={() => setNewLayerColor(hex)}
                style={[
                  styles.colorDot,
                  { backgroundColor: hex },
                  newLayerColor === hex && styles.colorDotSelected,
                ]}
              />
            ))}
          </View>
          <Pressable onPress={handleAddTextLayer} style={styles.fullPrimaryBtn}>
            <Plus size={16} color="#000000" />
            <Text style={styles.utilityPrimaryText}>Add Text Overlay</Text>
          </Pressable>

          {selectedLayerId ? (
            <View style={styles.actionGridRow}>
              <Pressable onPress={() => handleMoveSelectedLayer(0, -6, 0)} style={styles.toolTile}>
                <Text style={styles.toolTileText}>Move Up</Text>
              </Pressable>
              <Pressable onPress={() => handleMoveSelectedLayer(0, 6, 0)} style={styles.toolTile}>
                <Text style={styles.toolTileText}>Move Down</Text>
              </Pressable>
              <Pressable onPress={() => handleMoveSelectedLayer(0, 0, 3)} style={styles.toolTile}>
                <Text style={styles.toolTileText}>Size +</Text>
              </Pressable>
              <Pressable onPress={() => handleMoveSelectedLayer(0, 0, -3)} style={styles.toolTile}>
                <Text style={styles.toolTileText}>Size -</Text>
              </Pressable>
            </View>
          ) : null}

          {editState.layers.map((l) => (
            <View key={l.id} style={styles.layerListRow}>
              <Pressable onPress={() => setSelectedLayerId(l.id)} style={{ flex: 1 }}>
                <Text style={[styles.layerItemText, { color: l.color, fontFamily: l.fontFamily }]}>
                  {l.text} ({l.fontSize}px - {l.fontFamily})
                </Text>
              </Pressable>
              <Pressable onPress={() => handleDeleteLayer(l.id)}>
                <Trash2 size={15} color="#F87171" />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}

      {activeTab === 'CUTOUT' ? (
        <View style={styles.panelCard}>
          <Text style={styles.panelHeading}>MODNET ONNX SUBJECT SEGMENTATION</Text>
          <Text style={styles.helperCopy}>
            Runs offline 512x512 alpha-matte inference via VortexMemoryGovernor (4GB RAM safe).
          </Text>
          <View style={styles.rowBetween}>
            <Text style={styles.sliderLabel}>Edge Feather Threshold</Text>
            <Text style={styles.sliderValue}>{cutoutFeather.toFixed(2)}</Text>
          </View>
          <View style={styles.actionGridRow}>
            <Pressable
              onPress={() => setCutoutFeather((v) => Math.max(0.15, Number((v - 0.05).toFixed(2))))}
              style={styles.toolTile}
            >
              <Text style={styles.toolTileText}>Softer Edge (-)</Text>
            </Pressable>
            <Pressable
              onPress={() => setCutoutFeather((v) => Math.min(0.85, Number((v + 0.05).toFixed(2))))}
              style={styles.toolTile}
            >
              <Text style={styles.toolTileText}>Sharper Edge (+)</Text>
            </Pressable>
          </View>

          <Text style={styles.microLabel}>STUDIO BACKDROP FILL</Text>
          <View style={styles.chipWrap}>
            {['TRANSPARENT', '#000000', '#0F172A', '#FFFFFF', '#38BDF8'].map((bg) => (
              <Pressable
                key={bg}
                onPress={() => commitStateChange('Backdrop Fill', { ...editState, backdropColor: bg })}
                style={[
                  styles.choiceChip,
                  editState.backdropColor === bg && styles.choiceChipActive,
                ]}
              >
                <Text
                  style={[
                    styles.choiceChipText,
                    editState.backdropColor === bg && { color: '#000000' },
                  ]}
                >
                  {bg}
                </Text>
              </Pressable>
            ))}
          </View>

          <Pressable onPress={handleRunModnetCutout} style={styles.fullPrimaryBtn}>
            <Scissors size={16} color="#000000" />
            <Text style={styles.utilityPrimaryText}>
              {cutoutCoverage !== null
                ? `Re-Run Cutout (${cutoutCoverage}% Subject)`
                : 'Remove Background Offline'}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {activeTab === 'COMPRESS' ? (
        <View style={styles.panelCard}>
          <Text style={styles.panelHeading}>EXACT-KB BINARY-SEARCH COMPRESSOR</Text>
          <View style={styles.chipWrap}>
            {(['jpeg', 'webp', 'png'] as ExportImageFormat[]).map((fmt) => (
              <Pressable
                key={fmt}
                onPress={() => setExportFormat(fmt)}
                style={[styles.choiceChip, exportFormat === fmt && styles.choiceChipActive]}
              >
                <Text
                  style={[styles.choiceChipText, exportFormat === fmt && { color: '#000000' }]}
                >
                  {fmt.toUpperCase()}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.actionGridRow}>
            <TextInput
              value={targetKbInput}
              onChangeText={setTargetKbInput}
              keyboardType="numeric"
              placeholder="Target KB"
              placeholderTextColor="#64748B"
              style={[styles.textInput, { width: 110 }]}
            />
            <Pressable onPress={handleSingleKbCompress} style={styles.fullPrimaryBtn}>
              <Check size={16} color="#000000" />
              <Text style={styles.utilityPrimaryText}>Compress Current</Text>
            </Pressable>
          </View>

          <View style={styles.chipWrap}>
            {['50', '100', '200', '500'].map((presetKb) => (
              <Pressable
                key={presetKb}
                onPress={() => setTargetKbInput(presetKb)}
                style={styles.choiceChip}
              >
                <Text style={styles.choiceChipText}>{presetKb} KB</Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.microLabel}>BATCH QUEUE ({batchQueue.length} IMAGES)</Text>
          <View style={styles.actionGridRow}>
            <Pressable onPress={handleAddBatchItems} style={styles.toolTile}>
              <Layers size={15} color="#38BDF8" />
              <Text style={styles.toolTileText}>Add Multiple</Text>
            </Pressable>
            <Pressable onPress={handleRunBatchQueue} style={styles.toolTile}>
              <Download size={15} color="#34D399" />
              <Text style={[styles.toolTileText, { color: '#34D399' }]}>Run Batch</Text>
            </Pressable>
          </View>
          {batchQueue.map((item) => (
            <View key={item.id} style={styles.layerListRow}>
              <Text numberOfLines={1} style={styles.batchFileName}>
                {item.fileName}
              </Text>
              <Text style={styles.batchStatusText}>
                {item.status === 'DONE' ? `${item.finalKb} KB` : item.status}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {activeTab === 'GENERATE' ? (
        <View style={styles.panelCard}>
          <Text style={styles.panelHeading}>POLLINATIONS GENERATIVE AI LAB</Text>
          <TextInput
            value={genPrompt}
            onChangeText={setGenPrompt}
            placeholder="Describe scene, lighting, subject, and composition..."
            placeholderTextColor="#64748B"
            multiline
            style={[styles.textInput, { minHeight: 74 }]}
          />
          <TextInput
            value={genNegPrompt}
            onChangeText={setGenNegPrompt}
            placeholder="Negative prompt exclusions..."
            placeholderTextColor="#64748B"
            style={styles.textInput}
          />
          <Text style={styles.microLabel}>STYLE ENGINE</Text>
          <View style={styles.chipWrap}>
            {GEN_STYLES.map((st) => (
              <Pressable
                key={st}
                onPress={() => setGenStyle(st)}
                style={[styles.choiceChip, genStyle === st && styles.choiceChipActive]}
              >
                <Text style={[styles.choiceChipText, genStyle === st && { color: '#000000' }]}>
                  {st}
                </Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.microLabel}>CANVAS RATIO</Text>
          <View style={styles.chipWrap}>
            {GEN_RATIOS.map((r) => (
              <Pressable
                key={r}
                onPress={() => setGenRatio(r)}
                style={[styles.choiceChip, genRatio === r && styles.choiceChipActive]}
              >
                <Text style={[styles.choiceChipText, genRatio === r && { color: '#000000' }]}>
                  {r}
                </Text>
              </Pressable>
            ))}
          </View>
          <Pressable onPress={handleGenerateArtwork} style={styles.fullPrimaryBtn}>
            <Wand2 size={16} color="#000000" />
            <Text style={styles.utilityPrimaryText}>
              {lastSeed ? `Synthesize New (Last #${lastSeed})` : 'Synthesize & Load to Canvas'}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  scrollContent: { padding: 14, gap: 10, paddingBottom: 34 },
  topUtilityBar: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  utilityPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#38BDF8',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 11,
  },
  utilityPrimaryText: { color: '#000000', fontSize: 12, fontWeight: '800' },
  utilityIconBtn: {
    backgroundColor: '#0A0D14',
    padding: 8,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  utilitySecondary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#0A0D14',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  utilitySecondaryText: { color: '#38BDF8', fontSize: 12, fontWeight: '700' },
  utilityExport: {
    marginLeft: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#34D399',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 11,
  },
  canvasFrame: {
    height: CANVAS_HEIGHT,
    backgroundColor: '#030508',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1E293B',
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  svgCanvasContainer: { width: CANVAS_WIDTH, height: CANVAS_HEIGHT },
  badgeOverlayTop: {
    position: 'absolute',
    top: 8,
    left: 8,
    right: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  badgePill: {
    backgroundColor: 'rgba(0,0,0,0.78)',
    color: '#38BDF8',
    fontSize: 10,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    overflow: 'hidden',
  },
  emptyCanvasTouch: { alignItems: 'center', gap: 8, padding: 20 },
  emptyCanvasTitle: { color: '#F8FAFC', fontSize: 14, fontWeight: '800', letterSpacing: 1 },
  emptyCanvasSub: { color: '#64748B', fontSize: 12, textAlign: 'center' },
  busyOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.82)',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  busyText: { color: '#38BDF8', fontSize: 12, fontWeight: '700' },
  statusStrip: {
    backgroundColor: '#070B12',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  statusStripText: { color: '#34D399', fontSize: 11, fontWeight: '700' },
  histogramCard: {
    backgroundColor: '#05070B',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: '#111827',
    gap: 6,
  },
  histogramBars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: 36,
    gap: 2,
  },
  histBarCol: { flex: 1, justifyContent: 'flex-end', height: '100%' },
  histBarFill: { width: '100%', borderRadius: 2 },
  tabStrip: { flexDirection: 'row' },
  studioTab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#0A0D14',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1E293B',
    marginRight: 7,
  },
  studioTabActive: { backgroundColor: '#38BDF8', borderColor: '#38BDF8' },
  studioTabText: { color: '#94A3B8', fontSize: 11, fontWeight: '800' },
  panelCard: {
    backgroundColor: '#05070B',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
    gap: 10,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  panelHeading: { color: '#38BDF8', fontSize: 10, fontWeight: '800', letterSpacing: 1.1 },
  microLabel: { color: '#64748B', fontSize: 10, fontWeight: '800', letterSpacing: 0.9 },
  microAction: { color: '#A78BFA', fontSize: 10, fontWeight: '800' },
  sliderRow: { gap: 4 },
  sliderLabel: { color: '#CBD5E1', fontSize: 12, fontWeight: '600' },
  sliderValue: { color: '#38BDF8', fontSize: 11, fontWeight: '800' },
  sliderControlLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepBtn: {
    width: 28,
    height: 26,
    borderRadius: 8,
    backgroundColor: '#0A0D14',
    borderWidth: 1,
    borderColor: '#1E293B',
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepBtnText: { color: '#F8FAFC', fontSize: 15, fontWeight: '800' },
  trackBg: {
    flex: 1,
    height: 6,
    backgroundColor: '#0F172A',
    borderRadius: 4,
    overflow: 'hidden',
  },
  trackFill: { height: '100%', backgroundColor: '#38BDF8' },
  presetGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  presetCardItem: {
    width: '48%',
    backgroundColor: '#0A0D14',
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  presetCardItemActive: { backgroundColor: '#38BDF8', borderColor: '#38BDF8' },
  presetCardTitle: { color: '#E2E8F0', fontSize: 11, fontWeight: '800' },
  actionGridRow: { flexDirection: 'row', gap: 8 },
  toolTile: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#0A0D14',
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  toolTileText: { color: '#E2E8F0', fontSize: 11, fontWeight: '700' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  choiceChip: {
    backgroundColor: '#0A0D14',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  choiceChipActive: { backgroundColor: '#38BDF8', borderColor: '#38BDF8' },
  choiceChipText: { color: '#CBD5E1', fontSize: 11, fontWeight: '700' },
  textInput: {
    backgroundColor: '#0A0D14',
    color: '#F8FAFC',
    borderRadius: 12,
    padding: 11,
    borderWidth: 1,
    borderColor: '#1E293B',
    fontSize: 13,
  },
  colorDot: { width: 26, height: 26, borderRadius: 13, borderWidth: 1, borderColor: '#1E293B' },
  colorDotSelected: { borderWidth: 3, borderColor: '#FFFFFF' },
  fullPrimaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#38BDF8',
    paddingVertical: 12,
    borderRadius: 13,
  },
  layerListRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#0A0D14',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  layerItemText: { fontSize: 12, fontWeight: '700' },
  helperCopy: { color: '#94A3B8', fontSize: 12, lineHeight: 18 },
  batchFileName: { color: '#E2E8F0', fontSize: 12, flex: 1, marginRight: 8 },
  batchStatusText: { color: '#34D399', fontSize: 11, fontWeight: '800' },
});
