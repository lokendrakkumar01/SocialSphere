import { Router } from 'express';
import {
  getMetrics,
  getUsers,
  updateUserStatus,
  getReports,
  updateReportStatus,
  createReport,
  getAuditLogs,
  createAccountByAdmin,
} from '../controllers/adminController';
import { deletePost } from '../controllers/postController';
import { authenticateToken, requireRole } from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';

const router = Router();

// Any authenticated user can submit a report
router.post('/reports', authenticateToken, asyncHandler(createReport));

// Moderator or Admin protected endpoints
router.use(authenticateToken);
router.use(requireRole('admin', 'moderator'));

router.get('/metrics', asyncHandler(getMetrics));
router.get('/users', asyncHandler(getUsers));
router.post('/users/create', requireRole('admin'), asyncHandler(createAccountByAdmin));
router.patch('/users/:id/status', asyncHandler(updateUserStatus));
router.get('/reports', asyncHandler(getReports));
router.patch('/reports/:id', asyncHandler(updateReportStatus));
router.delete('/posts/:id', asyncHandler(deletePost));
router.get('/audit-logs', asyncHandler(getAuditLogs));

export default router;
