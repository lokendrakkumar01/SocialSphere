import { Router } from 'express';
import {
  getConversations,
  getOrCreateConversation,
  createGroupConversation,
  getMessages,
  sendMessage,
  markConversationAsRead,
  deleteMessage,
  editMessage,
} from '../controllers/messageController';
import { authenticateToken } from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';

const router = Router();

router.use(authenticateToken);

router.get('/conversations', asyncHandler(getConversations));
router.post('/conversations', asyncHandler(getOrCreateConversation));
router.post('/groups', asyncHandler(createGroupConversation));
router.get('/conversations/:conversationId/messages', asyncHandler(getMessages));
router.post('/conversations/:conversationId/messages', asyncHandler(sendMessage));
router.post('/conversations/:conversationId/read', asyncHandler(markConversationAsRead));

// Message-level actions
router.delete('/:messageId', asyncHandler(deleteMessage));
router.patch('/:messageId', asyncHandler(editMessage));

export default router;
