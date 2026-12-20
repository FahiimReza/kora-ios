import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { createModelFromFilename, type LocalModelOption } from '../engine/agentEngine';

const MODELS_SUBDIR = 'models/';

function getModelsDir(): string {
  const docDir = FileSystem.documentDirectory ?? '';
  return `${docDir}${MODELS_SUBDIR}`;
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
      const fileInfo = await FileSystem.getInfoAsync(fullUri);
      const sizeBytes = fileInfo.exists && 'size' in fileInfo ? fileInfo.size : undefined;
      models.push(createModelFromFilename(filename, sizeBytes, fullUri));
    }
    return models;
  } catch (err) {
    console.warn('[ModelStorage] Failed to scan directory:', dirUri, err);
    return [];
  }
}

/**
 * Lists all .gguf models in both the app's root documentDirectory (files dragged
 * via iPhone Files app -> On My iPhone -> Kora) and documentDirectory/models/.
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
 * Opens the iOS Files picker to import a .gguf model into documentDirectory/models/.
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

    // Replace existing copy if same filename is imported again
    const existing = await FileSystem.getInfoAsync(destUri);
    if (existing.exists) {
      await FileSystem.deleteAsync(destUri, { idempotent: true });
    }

    await FileSystem.copyAsync({
      from: asset.uri,
      to: destUri,
    });

    const copiedInfo = await FileSystem.getInfoAsync(destUri);
    const sizeBytes =
      copiedInfo.exists && 'size' in copiedInfo
        ? copiedInfo.size
        : asset.size;

    const model = createModelFromFilename(safeName, sizeBytes, destUri);
    return { model };
  } catch (err) {
    console.warn('[ModelStorage] Import failed:', err);
    return {
      model: null,
      error: err instanceof Error ? err.message : 'Could not import GGUF file.',
    };
  }
}
