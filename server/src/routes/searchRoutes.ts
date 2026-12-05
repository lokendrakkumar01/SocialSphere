import { Router } from 'express';
import { searchGlobal, getTrending, getSuggestedUsers } from '../controllers/searchController';
import { optionalAuth } from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';

const router = Router();

router.get('/', optionalAuth, asyncHandler(searchGlobal));
router.get('/trending', optionalAuth, asyncHandler(getTrending));
router.get('/suggested', optionalAuth, asyncHandler(getSuggestedUsers));

export default router;
