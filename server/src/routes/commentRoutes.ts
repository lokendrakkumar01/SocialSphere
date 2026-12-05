import { Router } from 'express';
import {
  createComment,
  getCommentsForPost,
  deleteComment,
  toggleLikeComment,
  createCommentSchema,
} from '../controllers/commentController';
import { authenticateToken, optionalAuth } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { asyncHandler } from '../middleware/asyncHandler';

const router = Router();

router.get('/post/:postId', optionalAuth, asyncHandler(getCommentsForPost));
router.post('/post/:postId', authenticateToken, validateBody(createCommentSchema), asyncHandler(createComment));
router.delete('/:commentId', authenticateToken, asyncHandler(deleteComment));
router.post('/:commentId/like', authenticateToken, asyncHandler(toggleLikeComment));

export default router;
