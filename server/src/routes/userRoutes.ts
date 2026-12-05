import { Router } from 'express';
import {
  getUserProfile,
  updateProfile,
  followUser,
  unfollowUser,
  getFollowers,
  getFollowing,
  getUserPosts,
  getUserLikedPosts,
  getUserSavedPosts,
  blockUser,
  unblockUser,
  exportUserData,
  deleteAccount,
} from '../controllers/userController';
import { authenticateToken, optionalAuth } from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';

const router = Router();

router.get('/profile/:username', optionalAuth, asyncHandler(getUserProfile));
router.patch('/profile', authenticateToken, asyncHandler(updateProfile));
router.post('/:targetId/follow', authenticateToken, asyncHandler(followUser));
router.post('/:targetId/unfollow', authenticateToken, asyncHandler(unfollowUser));
router.get('/:targetId/followers', optionalAuth, asyncHandler(getFollowers));
router.get('/:targetId/following', optionalAuth, asyncHandler(getFollowing));
router.get('/:targetId/posts', optionalAuth, asyncHandler(getUserPosts));
router.get('/:targetId/likes', optionalAuth, asyncHandler(getUserLikedPosts));
router.get('/saved', authenticateToken, asyncHandler(getUserSavedPosts));
router.post('/:targetId/block', authenticateToken, asyncHandler(blockUser));
router.post('/:targetId/unblock', authenticateToken, asyncHandler(unblockUser));
router.get('/data/export', authenticateToken, asyncHandler(exportUserData));
router.delete('/data/account', authenticateToken, asyncHandler(deleteAccount));

export default router;
