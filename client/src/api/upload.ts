import axios from 'axios';
import { api } from './client';

export interface UploadedMedia {
  url: string;
  type: 'image' | 'video';
}

export interface BatchUploadResult {
  uploaded: UploadedMedia[];
  failed: string[];
}

type UploadProgress = (percent: number, completed: number, total: number) => void;

interface UploadSignature {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  folder: string;
  allowedFormats: string;
  overwrite: boolean;
  publicId: string;
  signature: string;
  maxFileSizeBytes: number;
}

// Cloudinary requires chunked requests for files larger than 100 MB. A 20 MiB
// chunk follows its recommended default and keeps retries/weak mobile links manageable.
const CLOUDINARY_CHUNK_THRESHOLD = 100 * 1024 * 1024;
const CLOUDINARY_CHUNK_SIZE = 20 * 1024 * 1024;

const allowedTypes = new Set([
  'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/heic', 'image/heif',
  'video/mp4', 'video/quicktime', 'video/webm', 'video/x-m4v', 'video/3gpp', 'video/3gpp2',
]);

const allowedExtensions = new Set([
  'jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'heif', 'mp4', 'mov', 'webm', 'm4v', '3gp', '3g2',
]);

function getUploadTimeoutMs(file: Blob): number {
  const connection = typeof navigator === 'undefined'
    ? undefined
    : (navigator as Navigator & { connection?: { effectiveType?: string; downlink?: number } }).connection;
  const bytesPerSecondByType: Record<string, number> = {
    'slow-2g': 24 * 1024,
    '2g': 64 * 1024,
    '3g': 180 * 1024,
    '4g': 512 * 1024,
  };
  let bytesPerSecond = bytesPerSecondByType[connection?.effectiveType || ''] || 128 * 1024;

  // The browser's downlink is only a hint; use half of it as a conservative upload estimate.
  if (connection?.downlink && connection.downlink > 0) {
    bytesPerSecond = Math.min(bytesPerSecond, (connection.downlink * 1024 * 1024) / 16);
  }

  const estimatedMs = (file.size / Math.max(bytesPerSecond, 8 * 1024)) * 2 + 90_000;
  return Math.min(30 * 60_000, Math.max(180_000, Math.ceil(estimatedMs)));
}

function getFileValidationError(file: File): string | null {
  const extension = file.name.split('.').pop()?.toLowerCase() || '';
  if (!allowedTypes.has(file.type) && !allowedExtensions.has(extension)) {
    return 'Unsupported file type';
  }
  return null;
}

async function uploadSignedFile(
  file: File,
  signature: UploadSignature,
  onProgress: (loaded: number) => void,
): Promise<UploadedMedia> {
  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(signature.cloudName)}/auto/upload`;
  const chunked = file.size > CLOUDINARY_CHUNK_THRESHOLD;
  const chunkSize = chunked ? CLOUDINARY_CHUNK_SIZE : file.size;
  const uploadId = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  let data: any;

  const uploadChunk = async (start: number, end: number): Promise<any> => {
    const part = file.slice(start, end);
    const form = new FormData();
    form.append('file', part, file.name);
    form.append('api_key', signature.apiKey);
    form.append('timestamp', String(signature.timestamp));
    form.append('folder', signature.folder);
    form.append('signature', signature.signature);
    form.append('allowed_formats', signature.allowedFormats);
    form.append('overwrite', String(signature.overwrite));
    form.append('public_id', signature.publicId);

    try {
      const response = await axios.post(endpoint, form, {
        timeout: getUploadTimeoutMs(part),
        headers: chunked ? {
          'X-Unique-Upload-Id': uploadId,
          'Content-Range': `bytes ${start}-${end - 1}/${file.size}`,
        } : undefined,
        onUploadProgress: (event) => onProgress(Math.min(file.size, start + event.loaded)),
      });
      return response.data;
    } catch (error) {
      const detail = axios.isAxiosError(error)
        ? error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT'
          ? 'This video chunk timed out. Check your connection and retry the upload.'
          : error.response?.data?.error?.message || error.response?.data?.message || error.message
        : error instanceof Error ? error.message : 'Upload failed';
      throw new Error(detail);
    }
  };

  for (let start = 0; start < file.size; start += chunkSize) {
    const end = Math.min(start + chunkSize, file.size);
    data = await uploadChunk(start, end);
  }

  if (!data?.secure_url) throw new Error('Cloudinary did not return a media URL.');
  return {
    url: data.secure_url,
    type: data.resource_type === 'video' ? 'video' : 'image',
  };
}

/** Sign once, then upload a bounded number of files directly to Cloudinary in parallel. */
export async function uploadMediaBatch(
  files: File[],
  onProgress?: UploadProgress,
  onFileUploaded?: (media: UploadedMedia, index: number) => void,
): Promise<BatchUploadResult> {
  if (!files.length) return { uploaded: [], failed: [] };
  const results: Array<UploadedMedia | undefined> = new Array(files.length);
  const failures: string[] = [];
  const accepted = files
    .map((file, index) => ({ file, index, validationError: getFileValidationError(file) }))
    .filter((item) => {
      if (item.validationError) failures.push(`${item.file.name}: ${item.validationError}`);
      return !item.validationError;
    });
  if (!accepted.length) return { uploaded: [], failed: failures };

  // One Render request signs the batch; upload payloads travel directly from browser to Cloudinary.
  const { data: response } = await api.post<{ success: boolean; data: UploadSignature[] }>(
    '/uploads/signatures',
    { count: accepted.length },
  );
  const signatures = response.data;
  let nextIndex = 0;
  let completed = 0;
  const loadedByIndex = new Map<number, number>();
  const totalBytes = accepted.reduce((sum, { file }) => sum + file.size, 0);

  const reportProgress = () => {
    const loaded = [...loadedByIndex.values()].reduce((sum, value) => sum + value, 0);
    onProgress?.(Math.min(99, Math.round((loaded / Math.max(totalBytes, 1)) * 100)), completed, files.length);
  };
  const worker = async () => {
    while (true) {
      const current = nextIndex++;
      if (current >= accepted.length) return;
      const item = accepted[current];
      const signature = signatures[current];
      if (!signature) {
        failures.push(`${item.file.name}: Missing upload signature`);
        completed += 1;
        continue;
      }
      if (item.file.size > signature.maxFileSizeBytes) {
        failures.push(`${item.file.name}: Maximum size is ${Math.round(signature.maxFileSizeBytes / 1024 / 1024)} MB`);
        completed += 1;
        continue;
      }
      try {
        results[item.index] = await uploadSignedFile(item.file, signature, (loaded) => {
          loadedByIndex.set(item.index, Math.min(loaded, item.file.size));
          reportProgress();
        });
        loadedByIndex.set(item.index, item.file.size);
        onFileUploaded?.(results[item.index]!, item.index);
      } catch (error) {
        failures.push(`${item.file.name}: ${error instanceof Error ? error.message : 'Upload failed'}`);
      } finally {
        completed += 1;
        reportProgress();
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(3, accepted.length) }, () => worker()));
  onProgress?.(100, files.length, files.length);
  return { uploaded: results.filter((item): item is UploadedMedia => Boolean(item)), failed: failures };
}

/** Backward-compatible single-file helper used for avatars, stories, and chat attachments. */
export async function uploadMedia(file: File, onProgress?: (percent: number) => void): Promise<UploadedMedia> {
  const result = await uploadMediaBatch([file], (percent) => onProgress?.(percent));
  if (result.failed.length) throw new Error(result.failed[0].replace(`${file.name}: `, ''));
  if (!result.uploaded[0]) throw new Error('Upload failed. Please try again.');
  return result.uploaded[0];
}
