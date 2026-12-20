import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { createModelFromFilename, type LocalModelOption } from '../engine/agentEngine';

const MODELS_SUBDIR = 'models/';
const KOKORO_SUBDIR = 'kokoro/';

function getModelsDir(): string {
  const docDir = FileSystem.documentDirectory ?? '';
  return `${docDir}${MODELS_SUBDIR}`;
}

export function getKokoroDir(): string {
  const docDir = FileSystem.documentDirectory ?? '';
  return `${docDir}${KOKORO_SUBDIR}`;
}

export async function ensureModelsDirectory(): Promise<string> {
  const dir = getModelsDir();
  if (!dir) return '';
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  }
  return dir;
}

export async function verifyModelFile(
  fileUri: string
): Promise<{ exists: boolean; sizeBytes: number; error?: string }> {
  if (!fileUri) {
    return { exists: false, sizeBytes: 0, error: 'No model file URI provided.' };
  }
  try {
    const info = await FileSystem.getInfoAsync(fileUri);
    if (!info.exists) {
      return {
        exists: false,
        sizeBytes: 0,
        error: 'Model file not found in app storage. Re-import the .gguf from Files.',
      };
    }
    if (info.isDirectory) {
      return {
        exists: false,
        sizeBytes: 0,
        error: 'Selected path is a directory, not a .gguf file.',
      };
    }
    const sizeBytes = 'size' in info && typeof info.size === 'number' ? info.size : 0;
    if (sizeBytes <= 0) {
      return {
        exists: false,
        sizeBytes: 0,
        error: 'Model file is empty (0 bytes). Download may have been incomplete.',
      };
    }
    return { exists: true, sizeBytes };
  } catch (err) {
    return {
      exists: false,
      sizeBytes: 0,
      error: err instanceof Error ? err.message : 'Unable to verify model file.',
    };
  }
}

/**
 * Checks whether optional local Kokoro TTS weights exist in documentDirectory/kokoro/.
 */
export async function checkKokoroAssets(): Promise<{
  ready: boolean;
  reason: string;
}> {
  try {
    const dir = getKokoroDir();
    if (!dir) {
      return { ready: false, reason: 'Document directory unavailable.' };
    }
    const info = await FileSystem.getInfoAsync(dir);
    if (!info.exists || !info.isDirectory) {
      return {
        ready: false,
        reason: 'Kokoro weights not imported. Using iOS offline voices.',
      };
    }
    const entries = await FileSystem.readDirectoryAsync(dir);
    const hasWeights = entries.some((name) => /\.(onnx|bin|kokoro)$/i.test(name));
    if (!hasWeights) {
      return {
        ready: false,
        reason: 'Place kokoro .onnx model in Files → Kora → kokoro/.',
      };
    }
    return { ready: true, reason: 'Kokoro local weights detected.' };
  } catch {
    return {
      ready: false,
      reason: 'Kokoro check failed. Using iOS offline voices.',
    };
  }
}

async function scanDirectoryForGguf(dirUri: string): Promise<LocalModelOption[]> {
  if (!dirUri) return [];
  try {
    const info = await FileSystem.getInfoAsync(dirUri);
    if (!info.exists || !info.isDirectory) return [];

    const entries = await FileSystem.readDirectoryAsync(dirUri);
    const models: LocalModelOption[] = [];

    for (const filename of entries) {
      if (!filename.toLowerCase().endsWith('.gguf')) continue;
      const fullUri = dirUri.endsWith('/') ? `${dirUri}${filename}` : `${dirUri}/${filename}`;
      const verified = await verifyModelFile(fullUri);
      if (!verified.exists) continue;
      models.push(createModelFromFilename(filename, verified.sizeBytes, fullUri));
    }
    return models;
  } catch (err) {
    console.warn('[ModelStorage] Failed to scan directory:', dirUri, err);
    return [];
  }
}

/**
 * Lists all verified non-zero .gguf models in both root documentDirectory
 * (Files app → On My iPhone → Kora) and documentDirectory/models/.
 */
export async function listLocalGgufModels(): Promise<LocalModelOption[]> {
  const docDir = FileSystem.documentDirectory ?? '';
  const modelsDir = await ensureModelsDirectory();

  const [rootModels, subdirModels] = await Promise.all([
    scanDirectoryForGguf(docDir),
    scanDirectoryForGguf(modelsDir),
  ]);

  const seen = new Set<string>();
  const combined: LocalModelOption[] = [];
  for (const model of [...subdirModels, ...rootModels]) {
    const key = model.fileUri ?? model.id;
    if (!seen.has(key)) {
      seen.add(key);
      combined.push(model);
    }
  }
  return combined;
}

/**
 * Opens the iOS Files picker to import a .gguf model into documentDirectory/models/
 * and verifies that the copied file exists with non-zero size.
 */
export async function importGgufFromFiles(): Promise<{
  model: LocalModelOption | null;
  error?: string;
}> {
  try {
    const result = await DocumentPicker.getDocumentAsync({
      type: '*/*',
      copyToCacheDirectory: true,
      multiple: false,
    });

    if (result.canceled || !result.assets || result.assets.length === 0) {
      return { model: null };
    }

    const asset = result.assets[0];
    const filename = asset.name || 'model.gguf';
    if (!filename.toLowerCase().endsWith('.gguf')) {
      return {
        model: null,
        error: 'Please select a quantized .gguf model file.',
      };
    }

    const modelsDir = await ensureModelsDirectory();
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    const destUri = `${modelsDir}${safeName}`;

    const existing = await FileSystem.getInfoAsync(destUri);
    if (existing.exists) {
      await FileSystem.deleteAsync(destUri, { idempotent: true });
    }

    await FileSystem.copyAsync({
      from: asset.uri,
      to: destUri,
    });

    const verified = await verifyModelFile(destUri);
    if (!verified.exists) {
      return {
        model: null,
        error: verified.error ?? 'Copied .gguf file failed integrity check.',
      };
    }

    const model = createModelFromFilename(safeName, verified.sizeBytes, destUri);
    return { model };
  } catch (err) {
    console.warn('[ModelStorage] Import failed:', err);
    return {
      model: null,
      error: err instanceof Error ? err.message : 'Could not import GGUF file.',
    };
  }
}
