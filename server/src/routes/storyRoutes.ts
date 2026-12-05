import { Router } from 'express';
import {
  getStoriesFeed,
  createStory,
  markStoryViewed,
  deleteStory,
} from '../controllers/storyController';
import { authenticateToken } from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';

const router = Router();

router.use(authenticateToken);

router.get('/feed', asyncHandler(getStoriesFeed));
router.post('/', asyncHandler(createStory));
router.post('/:storyId/view', asyncHandler(markStoryViewed));
router.delete('/:storyId', asyncHandler(deleteStory));

export default router;
