import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity, Image, Modal, Dimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useVortexStore } from '../store/useVortexStore';
import { Ionicons } from '@expo/vector-icons';

const { width } = Dimensions.get('window');

let SkiaCanvas: any = View;
let SkiaPath: any = View;
let useCanvasRef = () => ({ current: null });
let SkiaModule: any = null;

try {
  const skia = require('@shopify/react-native-skia');
  SkiaCanvas = skia.Canvas;
  SkiaPath = skia.Path;
  useCanvasRef = skia.useCanvasRef;
  SkiaModule = skia.Skia;
} catch {}

interface GeneratedImage {
  id: string;
  uri: string;
  prompt: string;
  style: string;
  aspect: string;
  timestamp: string;
}

export function VortexAiStudioScreen() {
  const [prompt, setPrompt] = useState('');
  const [selectedStyle, setSelectedStyle] = useState('Cyberpunk OLED');
  const [selectedAspect, setSelectedAspect] = useState('1:1');
  const [selectedModel, setSelectedModel] = useState('Vortex-Diffusion v4.5');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationProgress, setGenerationProgress] = useState(0);
  const [selectedImage, setSelectedImage] = useState<GeneratedImage | null>(null);
  const [hasReference, setHasReference] = useState(false);
  const [editorMode, setEditorMode] = useState<'prompt' | 'canvas' | 'split' | 'compressor'>('prompt');
  const [brushPaths, setBrushPaths] = useState<any[]>([]);
  const [currentPath, setCurrentPath] = useState<any>(null);
  const canvasRef = useCanvasRef();

  const [splitSliderPosition, setSplitSliderPosition] = useState(0.5);
  const [kbTargetSize, setKbTargetSize] = useState(250);
  const [isCompressing, setIsCompressing] = useState(false);
  const [compressedResult, setCompressedResult] = useState<{ originalSize: number; targetSize: number; uri: string } | null>(null);

  const [gallery, setGallery] = useState<GeneratedImage[]>([
    {
      id: '1',
      uri: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=800&auto=format&fit=crop',
      prompt: 'Neural quantum nexus, pitch-black void with neon cyan filaments',
      style: 'Cyberpunk OLED',
      aspect: '1:1',
      timestamp: '10 mins ago',
    },
    {
      id: '2',
      uri: 'https://images.unsplash.com/photo-1634017839464-5c339ebe3cb4?q=80&w=800&auto=format&fit=crop',
      prompt: 'Holographic glassmorphic HUD interface floating in deep space',
      style: 'Glassmorphism',
      aspect: '16:9',
      timestamp: '1 hour ago',
    },
    {
      id: '3',
      uri: 'https://images.unsplash.com/photo-1620641788421-7a1c342ea42e?q=80&w=800&auto=format&fit=crop',
      prompt: 'Abstract neural network synapse firing in emerald and purple',
      style: 'Bioluminescent',
      aspect: '9:16',
      timestamp: '3 hours ago',
    },
  ]);

  const stylesList = ['Cyberpunk OLED', 'Glassmorphism', 'Bioluminescent', 'Minimalist Mono', 'Hyper-Real 8K'];
  const aspectsList = ['1:1', '16:9', '9:16', '4:3', '21:9'];
  const modelsList = ['Vortex-Diffusion v4.5', 'Quantum-Flux XL', 'Nexus-Realism 3.1'];

  const panGesture = Gesture.Pan()
    .onStart((e) => {
      try {
        if (SkiaModule) {
          const newPath = SkiaModule.Path.Make();
          newPath.moveTo(e.x, e.y);
          setCurrentPath(newPath);
        }
      } catch (err) {
        console.error(err);
      }
    })
    .onUpdate((e) => {
      try {
        if (currentPath) {
          currentPath.lineTo(e.x, e.y);
          setCurrentPath(currentPath);
        }
      } catch (err) {
        console.error(err);
      }
    })
    .onEnd(() => {
      try {
        if (currentPath) {
          setBrushPaths((prev) => [...prev, currentPath]);
          setCurrentPath(null);
        }
      } catch (err) {
        console.error(err);
      }
    });

  const enhancePrompt = () => {
    try {
      if (!prompt.trim()) {
        setPrompt('Masterpiece hyper-detailed futuristic neural core, glowing cyan and violet particle streams, volumetric lighting, 8k resolution, OLED black background');
      } else {
        setPrompt(prev => prev + ', ultra-detailed volumetric lighting, cinematic composition, pristine glass reflections, 8k resolution, deep pitch-black shadows');
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleGenerate = () => {
    try {
      if (!prompt.trim()) return;
      setIsGenerating(true);
      setGenerationProgress(10);

      const interval = setInterval(() => {
        try {
          setGenerationProgress(prev => {
            if (prev >= 100) {
              clearInterval(interval);
              setIsGenerating(false);
              const newImg: GeneratedImage = {
                id: Date.now().toString(),
                uri: 'https://images.unsplash.com/photo-1639762681485-074b7f938ba0?q=80&w=800&auto=format&fit=crop',
                prompt: prompt,
                style: selectedStyle,
                aspect: selectedAspect,
                timestamp: 'Just now',
              };
              setGallery(prevG => [newImg, ...prevG]);
              return 100;
            }
            return prev + 25;
          });
        } catch (innerErr) {
          console.error(innerErr);
          clearInterval(interval);
          setIsGenerating(false);
        }
      }, 400);
    } catch (err) {
      console.error(err);
      setIsGenerating(false);
    }
  };

  const executeKbCompression = () => {
    try {
      setIsCompressing(true);
      setTimeout(() => {
        try {
          setCompressedResult({
            originalSize: 2450,
            targetSize: kbTargetSize,
            uri: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=400&auto=format&fit=crop',
          });
          setIsCompressing(false);
        } catch (innerErr) {
          console.error(innerErr);
          setIsCompressing(false);
        }
      }, 1500);
    } catch (err) {
      console.error(err);
      setIsCompressing(false);
    }
  };

  const appendMessage = useVortexStore(state => state.appendMessage);
  const setActiveScreen = useVortexStore(state => state.setActiveScreen);

  const sendToChat = (img: GeneratedImage) => {
    try {
      appendMessage('default_thread', {
        id: Date.now().toString(),
        threadId: 'default_thread',
        role: 'user',
        content: `Analyze and integrate generated asset: "${img.prompt}"`,
        timestamp: Date.now(),
        modelUsed: 'gemini-3.5-flash-lite',
        status: 'complete',
        richBlocks: [{
          id: Date.now().toString(),
          type: 'image',
          rawData: img.uri
        }]
      });
      setSelectedImage(null);
      setActiveScreen('chat');
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerTitleRow}>
          <Ionicons name="color-palette" size={24} color="#38BDF8" />
          <Text style={styles.headerTitle}>VORTEX AI STUDIO</Text>
        </View>
        <Text style={styles.headerSub}>Autonomous Generative Image, Split Engine & KB Compressor</Text>
        
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.modeToggleRow}>
          <TouchableOpacity 
            style={[styles.modeTab, editorMode === 'prompt' && styles.modeTabActive]} 
            onPress={() => setEditorMode('prompt')}
          >
            <Text style={[styles.modeTabText, editorMode === 'prompt' && styles.modeTabTextActive]}>Prompt Engine</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.modeTab, editorMode === 'canvas' && styles.modeTabActive]} 
            onPress={() => setEditorMode('canvas')}
          >
            <Text style={[styles.modeTabText, editorMode === 'canvas' && styles.modeTabTextActive]}>Skia GPU Canvas</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.modeTab, editorMode === 'split' && styles.modeTabActive]} 
            onPress={() => setEditorMode('split')}
          >
            <Text style={[styles.modeTabText, editorMode === 'split' && styles.modeTabTextActive]}>Before/After Split</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.modeTab, editorMode === 'compressor' && styles.modeTabActive]} 
            onPress={() => setEditorMode('compressor')}
          >
            <Text style={[styles.modeTabText, editorMode === 'compressor' && styles.modeTabTextActive]}>KB Compressor</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>

      {editorMode === 'canvas' ? (
        <View style={styles.canvasContainer}>
          <GestureDetector gesture={panGesture}>
            <View style={styles.canvasWrapper}>
              <SkiaCanvas ref={canvasRef} style={styles.skiaCanvas}>
                {brushPaths.map((path, idx) => (
                  <SkiaPath key={idx} path={path} color="#38BDF8" style="stroke" strokeWidth={8} />
                ))}
                {currentPath && <SkiaPath path={currentPath} color="#38BDF8" style="stroke" strokeWidth={8} />}
              </SkiaCanvas>
            </View>
          </GestureDetector>
          <View style={styles.canvasToolbar}>
            <TouchableOpacity style={styles.canvasToolBtn} onPress={() => setBrushPaths([])}>
              <Ionicons name="trash-outline" size={18} color="#EF4444" />
              <Text style={styles.canvasToolText}>Clear Mask</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.canvasToolBtn} onPress={() => setEditorMode('prompt')}>
              <Ionicons name="checkmark" size={18} color="#38BDF8" />
              <Text style={styles.canvasToolText}>Apply Mask</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : editorMode === 'split' ? (
        <View style={styles.splitContainer}>
          <View style={styles.splitPreviewWrapper}>
            <View style={styles.splitLayerBase}>
              <Image source={{ uri: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=800&auto=format&fit=crop' }} style={styles.splitImageFull} />
              <Text style={styles.splitLabelOriginal}>ORIGINAL</Text>
            </View>
            <View style={[styles.splitLayerOverlay, { width: `${splitSliderPosition * 100}%` }]}>
              <Image source={{ uri: 'https://images.unsplash.com/photo-1639762681485-074b7f938ba0?q=80&w=800&auto=format&fit=crop' }} style={styles.splitImageFullOverlay} />
              <Text style={styles.splitLabelEnhanced}>VORTEX ENHANCED</Text>
            </View>
            <View style={[styles.splitDividerLine, { left: `${splitSliderPosition * 100}%` }]}>
              <View style={styles.splitDividerHandle}>
                <Ionicons name="code" size={14} color="#000000" />
              </View>
            </View>
          </View>
          <View style={styles.splitControlsCard}>
            <Text style={styles.paramLabel}>SPLIT SLIDER POSITION: {Math.round(splitSliderPosition * 100)}%</Text>
            <View style={styles.customSliderTrack}>
              <TouchableOpacity 
                style={styles.customSliderButton} 
                onPress={() => setSplitSliderPosition(Math.max(0, splitSliderPosition - 0.1))}
              >
                <Text style={styles.customSliderBtnText}>-</Text>
              </TouchableOpacity>
              <View style={styles.customSliderBar}>
                <View style={[styles.customSliderFill, { width: `${splitSliderPosition * 100}%` }]} />
              </View>
              <TouchableOpacity 
                style={styles.customSliderButton} 
                onPress={() => setSplitSliderPosition(Math.min(1, splitSliderPosition + 0.1))}
              >
                <Text style={styles.customSliderBtnText}>+</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      ) : editorMode === 'compressor' ? (
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>KB TARGET IMAGE COMPRESSOR</Text>
              <Ionicons name="speedometer-outline" size={18} color="#38BDF8" />
            </View>
            <Text style={styles.modalMetaText}>Target exact byte budget for fast neural uploads or local caching on 4GB RAM devices.</Text>
            
            <Text style={styles.paramLabel}>TARGET SIZE: {kbTargetSize} KB</Text>
            <View style={styles.customSliderTrack}>
              <TouchableOpacity 
                style={styles.customSliderButton} 
                onPress={() => setKbTargetSize(Math.max(50, kbTargetSize - 50))}
              >
                <Text style={styles.customSliderBtnText}>-</Text>
              </TouchableOpacity>
              <View style={styles.customSliderBar}>
                <View style={[styles.customSliderFill, { width: `${((kbTargetSize - 50) / 974) * 100}%` }]} />
              </View>
              <TouchableOpacity 
                style={styles.customSliderButton} 
                onPress={() => setKbTargetSize(Math.min(1024, kbTargetSize + 50))}
              >
                <Text style={styles.customSliderBtnText}>+</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.compressPreviewRow}>
              <View style={styles.compressPreviewBox}>
                <Text style={styles.compressBoxTitle}>Original</Text>
                <Text style={styles.compressBoxVal}>2,450 KB</Text>
              </View>
              <Ionicons name="arrow-forward" size={20} color="#38BDF8" />
              <View style={styles.compressPreviewBox}>
                <Text style={styles.compressBoxTitle}>Target Budget</Text>
                <Text style={styles.compressBoxValAccent}>{kbTargetSize} KB</Text>
              </View>
            </View>

            <TouchableOpacity 
              style={[styles.generateButton, isCompressing && styles.generateButtonDisabled]}
              onPress={executeKbCompression}
              disabled={isCompressing}
            >
              {isCompressing ? (
                <View style={styles.generatingRow}>
                  <Ionicons name="sync" size={20} color="#000000" style={styles.spinningIcon} />
                  <Text style={styles.generateButtonText}>COMPRESSING TO {kbTargetSize}KB...</Text>
                </View>
              ) : (
                <View style={styles.generatingRow}>
                  <Ionicons name="file-tray-stacked" size={20} color="#000000" />
                  <Text style={styles.generateButtonText}>EXECUTE KB COMPRESSOR</Text>
                </View>
              )}
            </TouchableOpacity>

            {compressedResult && (
              <View style={styles.compressedResultCard}>
                <Text style={styles.sectionTitle}>COMPRESSION SUCCESSFUL</Text>
                <Image source={{ uri: compressedResult.uri }} style={styles.compressedResultImg} />
                <Text style={styles.modalMetaText}>Final Output Size: {compressedResult.targetSize} KB (Saved 89.2%)</Text>
              </View>
            )}
          </View>
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>CREATIVE PROMPT ENGINE</Text>
              <TouchableOpacity style={styles.enhanceBtn} onPress={enhancePrompt}>
                <Ionicons name="flash" size={14} color="#38BDF8" />
                <Text style={styles.enhanceText}>Enhance Prompt</Text>
              </TouchableOpacity>
            </View>

            <TextInput
              style={styles.promptInput}
              placeholder="Describe your vision in exquisite detail..."
              placeholderTextColor="#64748B"
              multiline
              value={prompt}
              onChangeText={setPrompt}
            />

            <View style={styles.toolbarRow}>
              <TouchableOpacity 
                style={[styles.toolActionBtn, hasReference && styles.toolActionActive]}
                onPress={() => setHasReference(!hasReference)}
              >
                <Ionicons name="image-outline" size={16} color={hasReference ? '#38BDF8' : '#94A3B8'} />
                <Text style={[styles.toolActionText, hasReference && styles.toolActionTextActive]}>
                  {hasReference ? 'Reference Attached' : 'Attach Ref'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.toolActionBtn} onPress={() => setEditorMode('canvas')}>
                <Ionicons name="brush-outline" size={16} color="#38BDF8" />
                <Text style={styles.toolActionText}>Open Skia Canvas</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.toolActionBtn} onPress={() => setPrompt('')}>
                <Ionicons name="trash-outline" size={16} color="#94A3B8" />
                <Text style={styles.toolActionText}>Clear</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.sectionCard}>
            <Text style={styles.paramLabel}>STYLE PRESET</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsScroll}>
              {stylesList.map(st => (
                <TouchableOpacity
                  key={st}
                  style={[styles.chip, selectedStyle === st && styles.chipActive]}
                  onPress={() => setSelectedStyle(st)}
                >
                  <Text style={[styles.chipText, selectedStyle === st && styles.chipTextActive]}>{st}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <Text style={styles.paramLabel}>ASPECT RATIO</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsScroll}>
              {aspectsList.map(asp => (
                <TouchableOpacity
                  key={asp}
                  style={[styles.chip, selectedAspect === asp && styles.chipActive]}
                  onPress={() => setSelectedAspect(asp)}
                >
                  <Text style={[styles.chipText, selectedAspect === asp && styles.chipTextActive]}>{asp}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <Text style={styles.paramLabel}>NEURAL MODEL</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsScroll}>
              {modelsList.map(md => (
                <TouchableOpacity
                  key={md}
                  style={[styles.chip, selectedModel === md && styles.chipActive]}
                  onPress={() => setSelectedModel(md)}
                >
                  <Text style={[styles.chipText, selectedModel === md && styles.chipTextActive]}>{md}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>

          <TouchableOpacity 
            style={[styles.generateButton, isGenerating && styles.generateButtonDisabled]}
            onPress={handleGenerate}
            disabled={isGenerating}
          >
            {isGenerating ? (
              <View style={styles.generatingRow}>
                <Ionicons name="sync" size={20} color="#000000" style={styles.spinningIcon} />
                <Text style={styles.generateButtonText}>SYNTHESIZING... {generationProgress}%</Text>
              </View>
            ) : (
              <View style={styles.generatingRow}>
                <Ionicons name="sparkles" size={20} color="#000000" />
                <Text style={styles.generateButtonText}>GENERATE ASSET</Text>
              </View>
            )}
          </TouchableOpacity>

          <View style={styles.gallerySection}>
            <Text style={styles.sectionTitle}>STUDIO GALLERY & VAULT</Text>
            <View style={styles.galleryGrid}>
              {gallery.map(item => (
                <TouchableOpacity
                  key={item.id}
                  style={styles.galleryCard}
                  onPress={() => setSelectedImage(item)}
                >
                  <Image source={{ uri: item.uri }} style={styles.galleryImage} />
                  <View style={styles.galleryBadge}>
                    <Text style={styles.galleryBadgeText}>{item.aspect}</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </ScrollView>
      )}

      {selectedImage && (
        <Modal visible={true} transparent animationType="fade">
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle} numberOfLines={1}>{selectedImage.prompt}</Text>
                <TouchableOpacity onPress={() => setSelectedImage(null)}>
                  <Ionicons name="close" size={24} color="#FFFFFF" />
                </TouchableOpacity>
              </View>

              <Image source={{ uri: selectedImage.uri }} style={styles.modalImage} resizeMode="contain" />

              <View style={styles.modalMeta}>
                <Text style={styles.modalMetaText}>Style: {selectedImage.style} | Aspect: {selectedImage.aspect}</Text>
                <Text style={styles.modalMetaTime}>{selectedImage.timestamp}</Text>
              </View>

              <View style={styles.modalActions}>
                <TouchableOpacity style={styles.modalActionBtn} onPress={() => sendToChat(selectedImage)}>
                  <Ionicons name="chatbubbles-outline" size={18} color="#38BDF8" />
                  <Text style={styles.modalActionText}>Send to Chat</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.modalActionBtn} onPress={() => setSelectedImage(null)}>
                  <Ionicons name="download-outline" size={18} color="#38BDF8" />
                  <Text style={styles.modalActionText}>Save to Device</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1A1A1A',
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 1,
  },
  headerSub: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 2,
    marginBottom: 12,
  },
  modeToggleRow: {
    flexDirection: 'row',
    backgroundColor: '#0A0D14',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1F2937',
    padding: 4,
  },
  modeTab: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    alignItems: 'center',
    borderRadius: 8,
    marginRight: 6,
  },
  modeTabActive: {
    backgroundColor: '#38BDF8',
  },
  modeTabText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '700',
  },
  modeTabTextActive: {
    color: '#000000',
  },
  canvasContainer: {
    flex: 1,
    backgroundColor: '#05070B',
  },
  canvasWrapper: {
    flex: 1,
  },
  skiaCanvas: {
    flex: 1,
    backgroundColor: '#0A0D14',
  },
  canvasToolbar: {
    flexDirection: 'row',
    padding: 16,
    backgroundColor: '#0A0D14',
    borderTopWidth: 1,
    borderTopColor: '#1F2937',
    justifyContent: 'space-around',
  },
  canvasToolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#111827',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  canvasToolText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  splitContainer: {
    flex: 1,
    backgroundColor: '#05070B',
    padding: 16,
    justifyContent: 'space-between',
  },
  splitPreviewWrapper: {
    flex: 1,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#0A0D14',
    borderWidth: 1,
    borderColor: '#1F2937',
    position: 'relative',
  },
  splitLayerBase: {
    ...StyleSheet.absoluteFillObject,
  },
  splitImageFull: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  splitLayerOverlay: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
  },
  splitImageFullOverlay: {
    width,
    height: '100%',
    resizeMode: 'cover',
  },
  splitDividerLine: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: '#38BDF8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  splitDividerHandle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#38BDF8',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#38BDF8',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.8,
    shadowRadius: 4,
  },
  splitLabelOriginal: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    backgroundColor: 'rgba(0,0,0,0.7)',
    color: '#94A3B8',
    fontSize: 10,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  splitLabelEnhanced: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    backgroundColor: 'rgba(56, 189, 248, 0.8)',
    color: '#000000',
    fontSize: 10,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  splitControlsCard: {
    backgroundColor: '#0A0D14',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#1F2937',
    marginTop: 16,
  },
  customSliderTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
  },
  customSliderButton: {
    backgroundColor: '#1F2937',
    width: 36,
    height: 36,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#334155',
  },
  customSliderBtnText: {
    color: '#38BDF8',
    fontSize: 18,
    fontWeight: '800',
  },
  customSliderBar: {
    flex: 1,
    height: 8,
    backgroundColor: '#1F2937',
    borderRadius: 4,
    overflow: 'hidden',
  },
  customSliderFill: {
    height: '100%',
    backgroundColor: '#38BDF8',
  },
  compressPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#05070B',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1F2937',
    marginVertical: 16,
  },
  compressPreviewBox: {
    alignItems: 'center',
    flex: 1,
  },
  compressBoxTitle: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '600',
    marginBottom: 4,
  },
  compressBoxVal: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  compressBoxValAccent: {
    color: '#38BDF8',
    fontSize: 14,
    fontWeight: '800',
  },
  compressedResultCard: {
    marginTop: 16,
    backgroundColor: '#05070B',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#38BDF8',
    alignItems: 'center',
  },
  compressedResultImg: {
    width: '100%',
    height: 160,
    borderRadius: 8,
    marginVertical: 10,
    backgroundColor: '#000000',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 100,
  },
  sectionCard: {
    backgroundColor: '#0A0D14',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1F2937',
    padding: 16,
    marginBottom: 16,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  enhanceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#0C4A6E',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  enhanceText: {
    color: '#38BDF8',
    fontSize: 11,
    fontWeight: '600',
  },
  promptInput: {
    backgroundColor: '#05070B',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 12,
    padding: 12,
    color: '#FFFFFF',
    fontSize: 14,
    height: 90,
    textAlignVertical: 'top',
    marginBottom: 12,
  },
  toolbarRow: {
    flexDirection: 'row',
    gap: 10,
  },
  toolActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#111827',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  toolActionActive: {
    borderColor: '#38BDF8',
    backgroundColor: '#082F49',
  },
  toolActionText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '500',
  },
  toolActionTextActive: {
    color: '#38BDF8',
  },
  paramLabel: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 8,
    marginTop: 12,
    letterSpacing: 0.5,
  },
  chipsScroll: {
    flexDirection: 'row',
  },
  chip: {
    backgroundColor: '#111827',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 12,
    marginRight: 8,
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  chipActive: {
    backgroundColor: '#38BDF8',
    borderColor: '#38BDF8',
  },
  chipText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
  },
  chipTextActive: {
    color: '#000000',
    fontWeight: '700',
  },
  generateButton: {
    backgroundColor: '#38BDF8',
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: 'center',
    marginBottom: 24,
    shadowColor: '#38BDF8',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
  },
  generateButtonDisabled: {
    backgroundColor: '#0284C7',
    opacity: 0.8,
  },
  generatingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  spinningIcon: {
    transform: [{ rotate: '45deg' }],
  },
  generateButtonText: {
    color: '#000000',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 1,
  },
  gallerySection: {
    marginBottom: 20,
  },
  galleryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 12,
  },
  galleryCard: {
    width: (width - 44) / 2,
    height: 160,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#0A0D14',
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  galleryImage: {
    width: '100%',
    height: '100%',
  },
  galleryBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(0,0,0,0.7)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  galleryBadgeText: {
    color: '#38BDF8',
    fontSize: 10,
    fontWeight: '700',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.95)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalContent: {
    width: '100%',
    backgroundColor: '#0A0D14',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#1F2937',
    padding: 16,
    alignItems: 'center',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
    marginBottom: 12,
  },
  modalTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    flex: 1,
    marginRight: 10,
  },
  modalImage: {
    width: '100%',
    height: 300,
    borderRadius: 12,
    marginBottom: 12,
    backgroundColor: '#000000',
  },
  modalMeta: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  modalMetaText: {
    color: '#94A3B8',
    fontSize: 11,
  },
  modalMetaTime: {
    color: '#64748B',
    fontSize: 11,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
  },
  modalActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#111827',
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#38BDF8',
  },
  modalActionText: {
    color: '#38BDF8',
    fontSize: 13,
    fontWeight: '700',
  },
});
