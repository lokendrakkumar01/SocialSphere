import axios from 'axios';
import { api } from './client';

export interface UploadedMedia {
  url: string;
  type: 'image' | 'video';
}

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

const allowedTypes = new Set([
  'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/heic', 'image/heif',
  'video/mp4', 'video/quicktime', 'video/webm', 'video/x-m4v', 'video/3gpp', 'video/3gpp2',
]);

const allowedExtensions = new Set([
  'jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'heif', 'mp4', 'mov', 'webm', 'm4v', '3gp', '3g2',
]);

function getUploadTimeoutMs(file: File): number {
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

/** Upload directly from the browser to Cloudinary; Render only signs the request. */
export async function uploadMedia(file: File, onProgress?: (percent: number) => void): Promise<UploadedMedia> {
  const extension = file.name.split('.').pop()?.toLowerCase() || '';
  if (!allowedTypes.has(file.type) && !allowedExtensions.has(extension)) {
    throw new Error('Choose a JPEG, PNG, GIF, WebP, HEIC, HEIF, MP4, MOV, WebM, M4V, or 3GP video.');
  }

  const { data: response } = await api.post<{ success: boolean; data: UploadSignature }>('/uploads/signature');
  const signature = response.data;
  if (file.size > signature.maxFileSizeBytes) {
    throw new Error(`File is too large. Maximum size is ${Math.round(signature.maxFileSizeBytes / 1024 / 1024)} MB.`);
  }

  const form = new FormData();
  form.append('file', file);
  form.append('api_key', signature.apiKey);
  form.append('timestamp', String(signature.timestamp));
  form.append('folder', signature.folder);
  form.append('signature', signature.signature);

  form.append('allowed_formats', signature.allowedFormats);
  form.append('overwrite', String(signature.overwrite));
  form.append('public_id', signature.publicId);

  let data: any;
  try {
    ({ data } = await axios.post(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(signature.cloudName)}/auto/upload`,
      form,
      {
        // Large videos on mobile uplinks can need several minutes. Estimate a safe
        // bounded timeout instead of failing every upload at the same 3-minute mark.
        timeout: getUploadTimeoutMs(file),
        onUploadProgress: (event) => {
          if (event.total) onProgress?.(Math.min(99, Math.round((event.loaded / event.total) * 100)));
        },
      },
    ));
  } catch (error) {
    const detail = axios.isAxiosError(error)
      ? error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT'
        ? 'The upload is taking longer than your connection allows. Try a faster Wi-Fi connection or a smaller video, then retry.'
        : error.response?.data?.error?.message || error.response?.data?.message || error.message
      : error instanceof Error ? error.message : 'Upload failed';
    throw new Error(detail);
  }

  if (!data.secure_url) throw new Error('Cloudinary did not return a media URL.');
  onProgress?.(100);
  return {
    url: data.secure_url,
    type: data.resource_type === 'video' ? 'video' : 'image',
  };
}
