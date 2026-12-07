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
  'video/mp4', 'video/quicktime', 'video/webm',
]);

/** Upload directly from the browser to Cloudinary; Render only signs the request. */
export async function uploadMedia(file: File, onProgress?: (percent: number) => void): Promise<UploadedMedia> {
  if (!allowedTypes.has(file.type)) {
    throw new Error('Choose a JPEG, PNG, GIF, WebP, HEIC, HEIF, MP4, MOV, or WebM file.');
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
        timeout: 180000,
        onUploadProgress: (event) => {
          if (event.total) onProgress?.(Math.round((event.loaded / event.total) * 100));
        },
      },
    ));
  } catch (error) {
    const detail = axios.isAxiosError(error)
      ? error.response?.data?.error?.message || error.response?.data?.message || error.message
      : error instanceof Error ? error.message : 'Upload failed';
    throw new Error(detail);
  }

  if (!data.secure_url) throw new Error('Cloudinary did not return a media URL.');
  return {
    url: data.secure_url,
    type: data.resource_type === 'video' ? 'video' : 'image',
  };
}
