import { Router } from 'express';
import { createUploadSignature, createUploadSignatures, uploadFile } from '../controllers/uploadController';
import { authenticateToken } from '../middleware/auth';
import { upload } from '../middleware/upload';
import { asyncHandler } from '../middleware/asyncHandler';
import { apiLimiter } from '../middleware/rateLimiter';

const router = Router();

router.post('/signature', authenticateToken, apiLimiter, asyncHandler(createUploadSignature));
router.post('/signatures', authenticateToken, apiLimiter, asyncHandler(createUploadSignatures));
router.post('/', authenticateToken, apiLimiter, upload.single('file'), asyncHandler(uploadFile));

export default router;
