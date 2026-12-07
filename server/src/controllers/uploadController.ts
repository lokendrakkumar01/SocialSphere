import { Response } from 'express';
import { AuthenticatedRequest } from '../types';
import { uploadToStorage } from '../services/mediaService';
import { v2 as cloudinary } from 'cloudinary';
import { env } from '../config/env';
import { randomUUID } from 'crypto';

const getUploadSignatures = (count: number) => {
  const timestamp = Math.floor(Date.now() / 1000);
  return Array.from({ length: count }, () => {
    const paramsToSign = {
      allowed_formats: 'jpg,jpeg,png,gif,webp,heic,heif,mp4,mov,webm,m4v,3gp,3g2',
      folder: 'socialsphere',
      overwrite: false,
      public_id: randomUUID(),
      timestamp,
    };
    return {
      cloudName: env.CLOUDINARY_CLOUD_NAME,
      apiKey: env.CLOUDINARY_API_KEY,
      timestamp,
      folder: paramsToSign.folder,
      allowedFormats: paramsToSign.allowed_formats,
      overwrite: paramsToSign.overwrite,
      publicId: paramsToSign.public_id,
      signature: cloudinary.utils.api_sign_request(paramsToSign, env.CLOUDINARY_API_SECRET!),
      maxFileSizeBytes: env.MAX_FILE_SIZE_MB * 1024 * 1024,
    };
  });
};

export const createUploadSignature = async (_req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
    res.status(503).json({ success: false, message: 'Cloudinary uploads are not configured' });
    return;
  }

  res.status(200).json({
    success: true,
    data: getUploadSignatures(1)[0],
  });
};

export const createUploadSignatures = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
    res.status(503).json({ success: false, message: 'Cloudinary uploads are not configured' });
    return;
  }
  const count = Number(req.body?.count);
  if (!Number.isInteger(count) || count < 1 || count > 20) {
    res.status(400).json({ success: false, message: 'Request between 1 and 20 upload signatures' });
    return;
  }
  res.status(200).json({ success: true, data: getUploadSignatures(count) });
};

export const uploadFile = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!req.file) {
    res.status(400).json({ success: false, message: 'No file provided for upload' });
    return;
  }

  try {
    const result = await uploadToStorage(req.file);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err: any) {
    res.status(err.message === 'Cloudinary storage is not configured' ? 503 : 502).json({
      success: false,
      message: 'Failed to process file upload',
      error: process.env.NODE_ENV === 'production' ? undefined : err.message,
    });
  }
};
