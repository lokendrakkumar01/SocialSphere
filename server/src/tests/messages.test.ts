import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app';
import { connectDB, disconnectDB } from '../config/db';
import { Conversation } from '../models/Conversation';
import { Message } from '../models/Message';
import { User } from '../models/User';
import { generateAccessToken } from '../utils/jwt';

describe('Message actions', () => {
  const app = createApp();
  let senderToken: string;
  let recipientToken: string;
  let conversationId: string;
  let messageId: string;

  beforeAll(async () => {
    await connectDB();
    await Promise.all([Message.deleteMany({}), Conversation.deleteMany({}), User.deleteMany({})]);

    const [sender, recipient] = await User.create([
      { username: 'message_sender', email: 'sender@example.com', passwordHash: 'dummy', displayName: 'Sender' },
      { username: 'message_recipient', email: 'recipient@example.com', passwordHash: 'dummy', displayName: 'Recipient' },
    ]);
    const tokenFor = (user: typeof sender) => generateAccessToken({
      userId: user._id.toString(), username: user.username, role: 'user', status: 'active',
    });
    senderToken = tokenFor(sender);
    recipientToken = tokenFor(recipient);

    const conversation = await Conversation.create({ participants: [sender._id, recipient._id] });
    conversationId = conversation._id.toString();
    const message = await Message.create({ conversation: conversation._id, sender: sender._id, content: 'Hello' });
    messageId = message._id.toString();
  });

  afterAll(async () => {
    await disconnectDB();
  });

  it('deletes a message only from the requesting user’s history', async () => {
    const removeForRecipient = await request(app)
      .delete(`/api/v1/messages/${messageId}`)
      .set('Authorization', `Bearer ${recipientToken}`)
      .send({ forEveryone: false });
    expect(removeForRecipient.status).toBe(200);

    const recipientHistory = await request(app)
      .get(`/api/v1/messages/conversations/${conversationId}/messages`)
      .set('Authorization', `Bearer ${recipientToken}`);
    const senderHistory = await request(app)
      .get(`/api/v1/messages/conversations/${conversationId}/messages`)
      .set('Authorization', `Bearer ${senderToken}`);

    expect(recipientHistory.body.data).toHaveLength(0);
    expect(senderHistory.body.data).toHaveLength(1);
  });

  it('does not let a recipient delete another user’s message for everyone', async () => {
    const response = await request(app)
      .delete(`/api/v1/messages/${messageId}`)
      .set('Authorization', `Bearer ${recipientToken}`)
      .send({ forEveryone: true });
    expect(response.status).toBe(403);
  });
});
