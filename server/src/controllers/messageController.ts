import { Response } from 'express';
import mongoose from 'mongoose';
import { Conversation } from '../models/Conversation';
import { Message } from '../models/Message';
import { User } from '../models/User';
import { AuthenticatedRequest } from '../types';
import { emitToConversation, emitToUser, isUserOnline } from '../services/socket';

export const getConversations = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const userId = req.user!.userId;

  const conversations = await Conversation.find({ participants: userId })
    .sort({ updatedAt: -1 })
    .limit(100)
    .populate('participants', 'username displayName avatar isVerified status')
    .populate({
      path: 'lastMessage',
      populate: { path: 'sender', select: 'username displayName' },
    });

  // Fetch unread totals in one indexed aggregation instead of one query per conversation.
  const unreadRows = await Message.aggregate([
    { $match: { conversation: { $in: conversations.map((conv) => conv._id) }, sender: { $ne: new mongoose.Types.ObjectId(userId) }, readBy: { $ne: new mongoose.Types.ObjectId(userId) }, deletedFor: { $ne: new mongoose.Types.ObjectId(userId) } } },
    { $group: { _id: '$conversation', count: { $sum: 1 } } },
  ]);
  const unreadCounts = new Map(unreadRows.map((row) => [row._id.toString(), row.count]));

  const results = conversations.map((conv) => {
      const unreadCount = unreadCounts.get(conv._id.toString()) || 0;
      // Filter out self from otherParticipant
      const otherParticipant = conv.participants.find(
        (p: any) => p._id.toString() !== userId
      );

      const otherUserId = otherParticipant ? (otherParticipant as any)._id.toString() : '';

      return {
        ...conv.toJSON(),
        unreadCount,
        otherParticipant,
        isOnline: otherUserId ? isUserOnline(otherUserId) : false,
      };
    });

  res.status(200).json({
    success: true,
    data: results,
  });
};

export const getOrCreateConversation = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const currentUserId = req.user!.userId;
  const { participantId } = req.body;

  if (!participantId) {
    res.status(400).json({ success: false, message: 'participantId is required' });
    return;
  }

  if (!mongoose.Types.ObjectId.isValid(participantId)) {
    res.status(400).json({ success: false, message: 'Invalid participantId' });
    return;
  }

  if (currentUserId === participantId) {
    res.status(400).json({ success: false, message: 'Cannot start conversation with yourself' });
    return;
  }

  const activeParticipant = await User.findOne({ _id: participantId, status: 'active' }).select('_id');
  if (!activeParticipant) {
    res.status(404).json({ success: false, message: 'User not found' });
    return;
  }

  // Check if conversation already exists
  let conversation = await Conversation.findOne({
    participants: { $all: [currentUserId, participantId], $size: 2 },
  })
    .populate('participants', 'username displayName avatar isVerified')
    .populate('lastMessage');

  if (!conversation) {
    conversation = await Conversation.create({
      participants: [currentUserId, participantId],
    });
    conversation = await Conversation.findById(conversation._id)
      .populate('participants', 'username displayName avatar isVerified')
      .populate('lastMessage');
  }

  res.status(200).json({
    success: true,
    data: conversation,
  });
};

export const createGroupConversation = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const creatorId = req.user!.userId;
  const groupName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const requestedIds = Array.isArray(req.body?.participantIds) ? req.body.participantIds : [];
  const participantIds = [...new Set(requestedIds.map(String).filter((id: string) => mongoose.Types.ObjectId.isValid(id)))];

  if (!groupName || groupName.length > 64) {
    res.status(400).json({ success: false, message: 'Group name must be 1 to 64 characters' });
    return;
  }
  if (participantIds.length !== requestedIds.length || participantIds.includes(creatorId)) {
    res.status(400).json({ success: false, message: 'Choose valid, unique group members' });
    return;
  }
  if (participantIds.length < 2 || participantIds.length > 49) {
    res.status(400).json({ success: false, message: 'A group must have 2 to 49 invited members' });
    return;
  }

  const members = await User.find({ _id: { $in: participantIds }, status: 'active' }).select('_id');
  if (members.length !== participantIds.length) {
    res.status(400).json({ success: false, message: 'One or more selected members are unavailable' });
    return;
  }

  const conversation = await Conversation.create({
    participants: [creatorId, ...members.map((member) => member._id)],
    isGroup: true,
    groupName,
    createdBy: creatorId,
  });
  const populated = await Conversation.findById(conversation._id)
    .populate('participants', 'username displayName avatar isVerified status')
    .lean();
  res.status(201).json({ success: true, data: populated });
};

export const getMessages = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const userId = req.user!.userId;
  const { conversationId } = req.params;
  const page = parseInt(req.query.page as string, 10) || 1;
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string, 10) || 30));

  // Verify participation
  const conversation = await Conversation.findOne({
    _id: conversationId,
    participants: userId,
  });

  if (!conversation) {
    res.status(403).json({ success: false, message: 'Conversation not found or access denied' });
    return;
  }

  const rows = await Message.find({ conversation: conversationId, deletedFor: { $ne: userId } })
    .sort({ createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit + 1)
    .populate('sender', 'username displayName avatar')
    .lean();
  const hasMore = rows.length > limit;
  const messages = rows.slice(0, limit).reverse();

  res.status(200).json({
    success: true,
    data: messages,
    pagination: {
      page,
      limit,
      hasMore,
    },
  });
};

export const sendMessage = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const senderId = req.user!.userId;
  const { conversationId } = req.params;
  const { content, media } = req.body;

  if (!content?.trim() && !media) {
    res.status(400).json({ success: false, message: 'Message content or media is required' });
    return;
  }

  const conversation = await Conversation.findOne({
    _id: conversationId,
    participants: senderId,
  });

  if (!conversation) {
    res.status(403).json({ success: false, message: 'Conversation not found or access denied' });
    return;
  }

  const message = await Message.create({
    conversation: conversationId,
    sender: senderId,
    content: content ? content.trim() : '',
    media: media || undefined,
    readBy: [senderId],
  });

  const [, populatedMessage] = await Promise.all([
    Conversation.updateOne({ _id: conversationId }, { $set: { lastMessage: message._id, updatedAt: new Date() } }),
    Message.findById(message._id).populate('sender', 'username displayName avatar'),
  ]);

  // Broadcast to room
  emitToConversation(conversationId, 'new_message', populatedMessage);

  // Also emit to the recipient's personal socket room for unread badges
  const recipientIds = conversation.participants.filter((id) => id.toString() !== senderId);
  for (const recipientId of recipientIds) {
    emitToUser(recipientId.toString(), 'new_message_notification', {
      conversationId,
      message: populatedMessage,
    });
  }

  res.status(201).json({
    success: true,
    data: populatedMessage,
  });
};

export const markConversationAsRead = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const userId = req.user!.userId;
  const { conversationId } = req.params;

  const conversation = await Conversation.exists({ _id: conversationId, participants: userId });
  if (!conversation) {
    res.status(404).json({ success: false, message: 'Conversation not found' });
    return;
  }

  await Message.updateMany(
    {
      conversation: conversationId,
      sender: { $ne: userId },
      readBy: { $ne: userId },
    },
    {
      $addToSet: { readBy: userId },
    }
  );

  emitToConversation(conversationId, 'messages_marked_read', {
    conversationId,
    userId,
  });

  res.status(200).json({
    success: true,
    message: 'Conversation marked as read',
  });
};

export const deleteMessage = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const userId = req.user!.userId;
  const { messageId } = req.params;
  const forEveryone = req.body?.forEveryone === true;

  const message = await Message.findById(messageId).populate('conversation');
  if (!message) {
    res.status(404).json({ success: false, message: 'Message not found' });
    return;
  }

  const conv = message.conversation as any;
  const isParticipant = conv.participants?.some((p: any) => p.toString() === userId);
  if (!isParticipant) {
    res.status(403).json({ success: false, message: 'Access denied' });
    return;
  }

  const isOwner = message.sender.toString() === userId;

  if (forEveryone && !isOwner) {
    res.status(403).json({ success: false, message: 'Only the sender can delete a message for everyone' });
    return;
  }

  if (forEveryone) {
    await message.deleteOne();
    emitToConversation(conv._id.toString(), 'message_deleted', { messageId });
  } else {
    await Message.updateOne({ _id: messageId }, { $addToSet: { deletedFor: userId } });
    emitToUser(userId, 'message_deleted_for_me', { messageId });
  }

  res.status(200).json({ success: true, message: 'Message deleted' });
};

export const editMessage = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const userId = req.user!.userId;
  const { messageId } = req.params;
  const { content } = req.body;

  if (!content?.trim()) {
    res.status(400).json({ success: false, message: 'Content is required' });
    return;
  }

  const message = await Message.findById(messageId).populate('conversation');
  if (!message) {
    res.status(404).json({ success: false, message: 'Message not found' });
    return;
  }

  if (message.sender.toString() !== userId) {
    res.status(403).json({ success: false, message: 'You can only edit your own messages' });
    return;
  }

  message.content = content.trim();
  (message as any).isEdited = true;
  await message.save();

  const conv = message.conversation as any;
  emitToConversation(conv._id.toString(), 'message_edited', {
    messageId,
    content: message.content,
  });

  res.status(200).json({ success: true, data: message });
};
