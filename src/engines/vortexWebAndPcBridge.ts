import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import * as SecureStore from 'expo-secure-store';
import { NativeModules, Platform } from 'react-native';
import {
  acknowledgePcSyncBatch,
  enqueuePcSyncDelta,
  getPendingPcSyncCount,
  peekPcSyncBatch,
} from '../db/vortexSqliteRag';
import { useVortexStore } from '../store/useVortexStore';
import { generateVortexStream } from './vortexLlmRouter';

const { VortexBridge } = NativeModules;

export interface VortexAttachment {
  id: string;
  type: 'image' | 'file' | 'code' | 'audio';
  name: string;
  uri: string;
  size?: number;
  mimeType?: string;
  metadata?: Record<string, any>;
}

export type PollinationsModel = 'flux' | 'flux-realism' | 'turbo';
export type ImageAspectRatio = '1:1' | '16:9' | '9:16';

export interface GeneratedImageResult {
  imageUrl: string;
  localUri: string;
  enhancedPrompt: string;
  width: number;
  height: number;
  seed: number;
  model: PollinationsModel;
}

export interface WebPageInspectionResult {
  url: string;
  title: string;
  cleanText: string;
  links: Array<{ label: string; href: string }>;
  fetchedAt: number;
}

export interface PcSyncExecutionReport {
  connected: boolean;
  pushedCount: number;
  remainingCount: number;
  message: string;
}

const ASPECT_DIMENSIONS: Record<ImageAspectRatio, { width: number; height: number }> = {
  '1:1': { width: 1024, height: 1024 },
  '16:9': { width: 1280, height: 720 },
  '9:16': { width: 720, height: 1280 },
};

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x27;/gi, "'");
}

class VortexWebAndPcBridge {
  private getDynamicImageManipulator() {
    try {
      return require('expo-image-manipulator');
    } catch (e) {
      return null;
    }
  }

  private getDynamicSkia() {
    try {
      return require('@shopify/react-native-skia');
    } catch (e) {
      return null;
    }
  }

  public async generatePollinationsImage(params: {
    prompt: string;
    model?: PollinationsModel;
    aspectRatio?: ImageAspectRatio;
    enhancePrompt?: boolean;
    seed?: number;
  }): Promise<GeneratedImageResult> {
    const rawPrompt = params.prompt.trim();
    const model: PollinationsModel = params.model || 'flux';
    const aspect: ImageAspectRatio = params.aspectRatio || '1:1';
    const dims = ASPECT_DIMENSIONS[aspect];
    const seed =
      typeof params.seed === 'number' && params.seed > 0
        ? Math.floor(params.seed)
        : Math.floor(Math.random() * 899999) + 100000;

    let finalPrompt = rawPrompt;
    if (params.enhancePrompt) {
      try {
        const res = await generateVortexStream({
          messages: [{
            role: 'user',
            text: `Rewrite this image generation prompt into a vivid, detailed visual description (lighting, composition, textures, style) in under 55 words. Return ONLY the improved prompt text:\n"${rawPrompt}"`
          }],
          onToken: () => {}
        });
        const content = res.text || '';
        if (content.length >= 10) {
          finalPrompt = content.replace(/^["']|["']$/g, '').trim();
        }
      } catch (_e) {
      }
    }

    const encodedPrompt = encodeURIComponent(finalPrompt);
    const imageUrl = `https://image.pollinations.ai/prompt/${encodedPrompt}?width=${dims.width}&height=${dims.height}&model=${model}&seed=${seed}&nologo=true&enhance=false`;

    const localUri = `${FileSystem.cacheDirectory}vortex_art_${seed}.jpg`;
    let resolvedUri = imageUrl;
    try {
      const download = await FileSystem.downloadAsync(imageUrl, localUri);
      if (download.status === 200 && download.uri) {
        resolvedUri = download.uri;
      }
    } catch (_e) {
    }

    return {
      imageUrl,
      localUri: resolvedUri,
      enhancedPrompt: finalPrompt,
      width: dims.width,
      height: dims.height,
      seed,
      model,
    };
  }

  public async fetchAndInspectWebUrl(rawUrl: string): Promise<WebPageInspectionResult> {
    const normalizedUrl = /^https?:\/\//i.test(rawUrl.trim())
      ? rawUrl.trim()
      : `https://${rawUrl.trim()}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 16_000);

    try {
      const response = await fetch(normalizedUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Linux; Android 14; VORTEX-Autonomous) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
        },
        signal: controller.signal,
      });

      const html = await response.text();
      const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const title = titleMatch
        ? decodeHtmlEntities(titleMatch[1]).replace(/\s+/g, ' ').trim()
        : normalizedUrl;

      const links: Array<{ label: string; href: string }> = [];
      const anchorRegex = /<a\s+[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
      let match: RegExpExecArray | null = anchorRegex.exec(html);
      while (match && links.length < 15) {
        const href = match[1].trim();
        const label = decodeHtmlEntities(match[2].replace(/<[^>]+>/g, ' '))
          .replace(/\s+/g, ' ')
          .trim();
        if (href.startsWith('http') && label.length >= 3) {
          links.push({ label: label.slice(0, 70), href });
        }
        match = anchorRegex.exec(html);
      }

      const stripped = decodeHtmlEntities(
        html
          .replace(/<script[\s\S]*?<\/script>/gi, ' ')
          .replace(/<style[\s\S]*?<\/style>/gi, ' ')
          .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
          .replace(/<[^>]+>/g, ' ')
      )
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 5500);

      return {
        url: normalizedUrl,
        title,
        cleanText: stripped,
        links,
        fetchedAt: Date.now(),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  public async searchLiveWeb(query: string): Promise<string> {
    const cleanQuery = query.trim();
    if (!cleanQuery) return '';

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14_000);

    try {
      const endpoint = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(cleanQuery)}`;
      const res = await fetch(endpoint, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Linux; Android 14; VORTEX) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36',
        },
        signal: controller.signal,
      });
      const html = await res.text();
      const snippets: string[] = [];
      const snippetRegex = /class="result__snippet"[^>]*>([\s\S]*?)<\/a>/gi;
      let m: RegExpExecArray | null = snippetRegex.exec(html);
      while (m && snippets.length < 5) {
        const clean = decodeHtmlEntities(m[1].replace(/<[^>]+>/g, ' '))
          .replace(/\s+/g, ' ')
          .trim();
        if (clean.length > 15) {
          snippets.push(`• ${clean}`);
        }
        m = snippetRegex.exec(html);
      }

      return snippets.join('\n');
    } catch (_e) {
      return '';
    } finally {
      clearTimeout(timer);
    }
  }

  public async pickImageAttachment(fromCamera = false): Promise<VortexAttachment | null> {
    const perm = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!perm.granted) return null;

    const result = fromCamera
      ? await ImagePicker.launchCameraAsync({
          mediaTypes: ImagePicker.MediaTypeOptions.Images,
          quality: 0.72,
          base64: true,
        })
      : await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ImagePicker.MediaTypeOptions.Images,
          quality: 0.72,
          base64: true,
        });

    if (result.canceled || !result.assets?.[0]) return null;
    const asset = result.assets[0];

    let finalUri = asset.uri;
    const manip = this.getDynamicImageManipulator();
    if (manip) {
      try {
        const processed = await manip.manipulateAsync(
          asset.uri,
          [{ resize: { width: 1600 } }],
          { compress: 0.8, format: manip.SaveFormat.JPEG }
        );
        finalUri = processed.uri;
      } catch (e) {}
    }

    return {
      id: `att_img_${Date.now()}`,
      type: 'image',
      name: asset.fileName || `capture_${Date.now()}.jpg`,
      uri: finalUri,
      size: asset.fileSize,
      mimeType: asset.mimeType,
    };
  }

  public async pickDocumentAttachment(): Promise<VortexAttachment | null> {
    const result = await DocumentPicker.getDocumentAsync({
      copyToCacheDirectory: true,
      multiple: false,
    });

    if (result.canceled || !result.assets?.[0]) return null;
    const asset = result.assets[0];

    try {
      await FileSystem.readAsStringAsync(asset.uri, {
        encoding: FileSystem.EncodingType.UTF8,
      });
    } catch (_e) {
    }

    return {
      id: `att_doc_${Date.now()}`,
      type: 'file',
      name: asset.name,
      uri: asset.uri,
      size: asset.size,
      mimeType: asset.mimeType || 'application/octet-stream',
    };
  }

  public async readClipboardAttachment(): Promise<VortexAttachment | null> {
    const hasStr = await Clipboard.hasStringAsync();
    if (!hasStr) return null;
    const text = (await Clipboard.getStringAsync()).trim();
    if (!text) return null;

    return {
      id: `att_clip_${Date.now()}`,
      type: 'code',
      name: `Clipboard (${text.length} chars)`,
      uri: '',
      metadata: { content: text },
    };
  }

  public async queueCodeFileForPc(filename: string, language: string, code: string): Promise<number> {
    await enqueuePcSyncDelta('code_file', JSON.stringify({
      filename,
      language,
      code,
      updatedAt: Date.now(),
    }));
    const count = await getPendingPcSyncCount();
    const store = useVortexStore.getState();
    store.updateSystemHealth({ activeProcessesCount: count });
    return count;
  }

  private async resolvePcBaseUrl(): Promise<string | null> {
    try {
      const saved = ((await SecureStore.getItemAsync('vortex_pc_host_v5')) || '').trim();
      if (saved && /^https?:\/\//i.test(saved)) {
        return saved.replace(/\/$/, '');
      }
    } catch {}
    const store = useVortexStore.getState();
    const pcConfig = (store.userPreferences as any).pcSync;
    if (pcConfig?.host && pcConfig?.port) {
      return `http://${pcConfig.host}:${pcConfig.port}`;
    }
    return null;
  }

  public async probePcCompanion(): Promise<boolean> {
    const store = useVortexStore.getState();
    const baseUrl = await this.resolvePcBaseUrl();
    const pending = await getPendingPcSyncCount();

    if (!baseUrl) {
      store.updateSystemHealth({
        shizukuStatus: 'inactive',
        activeProcessesCount: pending,
      });
      return false;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3200);

    try {
      const res = await fetch(`${baseUrl}/vortex/health`, {
        method: 'GET',
        signal: controller.signal,
      });
      const online = res.ok;
      store.updateSystemHealth({
        shizukuStatus: online ? 'active' : 'inactive',
        activeProcessesCount: pending,
      });
      return online;
    } catch (_e) {
      store.updateSystemHealth({
        shizukuStatus: 'inactive',
        activeProcessesCount: pending,
      });
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  public async syncOutboxToPc(): Promise<PcSyncExecutionReport> {
    const store = useVortexStore.getState();
    const baseUrl = await this.resolvePcBaseUrl();
    const batch = await peekPcSyncBatch(30);

    if (!baseUrl) {
      return {
        connected: false,
        pushedCount: 0,
        remainingCount: batch.length,
        message: 'Standalone Phone Mode active (PC host not configured).',
      };
    }

    if (batch.length === 0) {
      store.updateSystemHealth({ activeProcessesCount: 0 });
      return {
        connected: store.systemHealth.shizukuStatus === 'active',
        pushedCount: 0,
        remainingCount: 0,
        message: 'Outbox empty. Everything is already synced.',
      };
    }

    let token = '';
    try {
      if (VortexBridge?.getSecureVaultItem) {
        token = (await VortexBridge.getSecureVaultItem('vortex_pc_sync_token')) || '';
      }
    } catch (_e) {}

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);

    try {
      const res = await fetch(`${baseUrl}/vortex/sync/delta`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          device: `VORTEX-${Platform.OS}`,
          timestamp: Date.now(),
          items: batch,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      await acknowledgePcSyncBatch(batch.map((b) => b.id));
      const remaining = await getPendingPcSyncCount();
      store.updateSystemHealth({
        shizukuStatus: 'active',
        activeProcessesCount: remaining,
      });

      return {
        connected: true,
        pushedCount: batch.length,
        remainingCount: remaining,
        message: `Synced ${batch.length} delta nodes to ${baseUrl}.`,
      };
    } catch (_e) {
      const remaining = await getPendingPcSyncCount();
      store.updateSystemHealth({
        shizukuStatus: 'inactive',
        activeProcessesCount: remaining,
      });
      return {
        connected: false,
        pushedCount: 0,
        remainingCount: remaining,
        message: `PC node (${baseUrl}) offline. ${remaining} deltas safely queued in SQLite.`,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  public async validateFileIntegrity(uri: string): Promise<boolean> {
    try {
      const info = await FileSystem.getInfoAsync(uri);
      return info.exists;
    } catch (e) {
      return false;
    }
  }

  public async getFileMetadata(uri: string): Promise<Record<string, any>> {
    try {
      const info = await FileSystem.getInfoAsync(uri, { size: true, md5: true });
      if (info.exists) {
        return {
          size: info.size,
          modificationTime: info.modificationTime,
          md5: (info as any).md5,
          uri: info.uri,
        };
      }
    } catch (e) {}
    return {};
  }

  public async cleanupCache(): Promise<void> {
    try {
      const cacheDir = FileSystem.cacheDirectory;
      if (!cacheDir) return;
      const files = await FileSystem.readDirectoryAsync(cacheDir);
      for (const file of files) {
        if (file.startsWith('vortex_art_') || file.startsWith('capture_')) {
          await FileSystem.deleteAsync(`${cacheDir}${file}`, { idempotent: true });
        }
      }
    } catch (e) {}
  }

  public async downloadRemoteAsset(url: string, filename: string): Promise<string | null> {
    try {
      const target = `${FileSystem.documentDirectory}${filename}`;
      const result = await FileSystem.downloadAsync(url, target);
      return result.status === 200 ? result.uri : null;
    } catch (e) {
      return null;
    }
  }

  public async batchQueueFiles(files: Array<{ name: string; content: string; lang: string }>): Promise<number> {
    let lastCount = 0;
    for (const file of files) {
      lastCount = await this.queueCodeFileForPc(file.name, file.lang, file.content);
    }
    return lastCount;
  }

  public async getSyncDiagnostics(): Promise<Record<string, any>> {
    const pending = await getPendingPcSyncCount();
    const store = useVortexStore.getState();
    return {
      pendingCount: pending,
      lastHealthCheck: store.systemHealth.lastHealthCheckTimestamp,
      shizukuStatus: store.systemHealth.shizukuStatus,
      platform: Platform.OS,
      isLowPower: store.deviceSnapshot.isLowPowerModeEnabled,
    };
  }

  public async compressImageBeforeUpload(uri: string, quality: number = 0.5): Promise<string> {
    const manip = this.getDynamicImageManipulator();
    if (!manip) return uri;
    try {
      const result = await manip.manipulateAsync(
        uri,
        [{ resize: { width: 1200 } }],
        { compress: quality, format: manip.SaveFormat.JPEG }
      );
      return result.uri;
    } catch (e) {
      return uri;
    }
  }

  public async extractTextFromDocument(uri: string): Promise<string> {
    try {
      const content = await FileSystem.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.UTF8,
      });
      return content.slice(0, 10000);
    } catch (e) {
      return '';
    }
  }

  public async saveBase64ToCache(base64: string, extension: string): Promise<string | null> {
    try {
      const filename = `vortex_tmp_${Date.now()}.${extension}`;
      const path = `${FileSystem.cacheDirectory}${filename}`;
      await FileSystem.writeAsStringAsync(path, base64, {
        encoding: FileSystem.EncodingType.Base64,
      });
      return path;
    } catch (e) {
      return null;
    }
  }

  public async getNetworkStatus(): Promise<string> {
    const store = useVortexStore.getState();
    return store.deviceSnapshot.activeNetworkType;
  }

  public async formatByteSize(bytes: number): Promise<string> {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }
}

export const vortexWebAndPcBridge = new VortexWebAndPcBridge();
