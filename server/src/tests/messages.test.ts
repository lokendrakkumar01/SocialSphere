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
  let thirdMemberToken: string;
  let recipientId: string;
  let thirdMemberId: string;
  let conversationId: string;
  let messageId: string;

  beforeAll(async () => {
    await connectDB();
    await Promise.all([Message.deleteMany({}), Conversation.deleteMany({}), User.deleteMany({})]);

    const [sender, recipient, thirdMember] = await User.create([
      { username: 'message_sender', email: 'sender@example.com', passwordHash: 'dummy', displayName: 'Sender' },
      { username: 'message_recipient', email: 'recipient@example.com', passwordHash: 'dummy', displayName: 'Recipient' },
      { username: 'message_third', email: 'third@example.com', passwordHash: 'dummy', displayName: 'Third Member' },
    ]);
    const tokenFor = (user: typeof sender) => generateAccessToken({
      userId: user._id.toString(), username: user.username, role: 'user', status: 'active',
    });
    senderToken = tokenFor(sender);
    recipientToken = tokenFor(recipient);
    thirdMemberToken = tokenFor(thirdMember);
    recipientId = recipient._id.toString();
    thirdMemberId = thirdMember._id.toString();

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

  it('creates group chats and delivers messages to every group member', async () => {
    const groupResponse = await request(app)
      .post('/api/v1/messages/groups')
      .set('Authorization', `Bearer ${senderToken}`)
      .send({ name: 'Launch Team', participantIds: [recipientId, thirdMemberId] });

    expect(groupResponse.status).toBe(201);
    expect(groupResponse.body.data.isGroup).toBe(true);
    expect(groupResponse.body.data.participants).toHaveLength(3);
    const groupId = groupResponse.body.data._id;

    const sent = await request(app)
      .post(`/api/v1/messages/conversations/${groupId}/messages`)
      .set('Authorization', `Bearer ${senderToken}`)
      .send({ content: 'Ready to ship', media: { url: 'https://cdn.example.com/demo.mp4', type: 'video' } });
    expect(sent.status).toBe(201);
    expect(sent.body.data.media.type).toBe('video');

    const [recipientHistory, thirdMemberHistory] = await Promise.all([
      request(app).get(`/api/v1/messages/conversations/${groupId}/messages`).set('Authorization', `Bearer ${recipientToken}`),
      request(app).get(`/api/v1/messages/conversations/${groupId}/messages`).set('Authorization', `Bearer ${thirdMemberToken}`),
    ]);
    expect(recipientHistory.body.data).toHaveLength(1);
    expect(thirdMemberHistory.body.data[0].content).toBe('Ready to ship');
  });

  it('requires at least two invited users to create a group', async () => {
    const response = await request(app)
      .post('/api/v1/messages/groups')
      .set('Authorization', `Bearer ${senderToken}`)
      .send({ name: 'Too Small', participantIds: [recipientId] });
    expect(response.status).toBe(400);
  });
});
