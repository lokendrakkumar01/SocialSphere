import { Response } from 'express';
import { AuthenticatedRequest } from '../types';
import { uploadToStorage } from '../services/mediaService';
import { v2 as cloudinary } from 'cloudinary';
import { env } from '../config/env';
import { randomUUID } from 'crypto';

export const createUploadSignature = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
    res.status(503).json({ success: false, message: 'Cloudinary uploads are not configured' });
    return;
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const paramsToSign = {
    allowed_formats: 'jpg,jpeg,png,gif,webp,heic,heif,mp4,mov,webm,m4v,3gp,3g2',
    folder: 'socialsphere',
    overwrite: false,
    public_id: randomUUID(),
    timestamp,
  };
  const signature = cloudinary.utils.api_sign_request(paramsToSign, env.CLOUDINARY_API_SECRET);

  res.status(200).json({
    success: true,
    data: {
      cloudName: env.CLOUDINARY_CLOUD_NAME,
      apiKey: env.CLOUDINARY_API_KEY,
      timestamp,
      folder: paramsToSign.folder,
      allowedFormats: paramsToSign.allowed_formats,
      overwrite: paramsToSign.overwrite,
      publicId: paramsToSign.public_id,
      signature,
      maxFileSizeBytes: env.MAX_FILE_SIZE_MB * 1024 * 1024,
    },
  });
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
