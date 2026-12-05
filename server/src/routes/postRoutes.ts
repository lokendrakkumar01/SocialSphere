import { Router } from 'express';
import {
  createPost,
  getFeed,
  getExploreFeed,
  getPostById,
  updatePost,
  deletePost,
  toggleLike,
  toggleBookmark,
  createPostSchema,
} from '../controllers/postController';
import { authenticateToken, optionalAuth } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { apiLimiter } from '../middleware/rateLimiter';
import { asyncHandler } from '../middleware/asyncHandler';

const router = Router();

router.get('/feed', optionalAuth, asyncHandler(getFeed));
router.get('/explore', optionalAuth, asyncHandler(getExploreFeed));
router.post('/', authenticateToken, apiLimiter, validateBody(createPostSchema), asyncHandler(createPost));
router.get('/:id', optionalAuth, asyncHandler(getPostById));
router.patch('/:id', authenticateToken, asyncHandler(updatePost));
router.delete('/:id', authenticateToken, asyncHandler(deletePost));
router.post('/:id/like', authenticateToken, asyncHandler(toggleLike));
router.post('/:id/bookmark', authenticateToken, asyncHandler(toggleBookmark));

export default router;
