import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app';
import { connectDB, disconnectDB } from '../config/db';
import { Story } from '../models/Story';
import { User } from '../models/User';
import { generateAccessToken } from '../utils/jwt';

describe('Story expiration', () => {
  const app = createApp();
  let token: string;
  let storyId: string;

  beforeAll(async () => {
    await connectDB();
    await Promise.all([Story.deleteMany({}), User.deleteMany({})]);
    const user = await User.create({
      username: 'story_author',
      email: 'story@example.com',
      passwordHash: 'dummy',
      displayName: 'Story Author',
    });
    token = generateAccessToken({
      userId: user._id.toString(), username: user.username, role: 'user', status: 'active',
    });
  });

  afterAll(async () => {
    await disconnectDB();
  });

  it('sets story expiry to exactly 24 hours after creation', async () => {
    const beforeCreate = Date.now();
    const response = await request(app)
      .post('/api/v1/stories')
      .set('Authorization', `Bearer ${token}`)
      .send({ mediaUrl: 'https://res.cloudinary.com/demo/image/upload/story.jpg', mediaType: 'image' });

    expect(response.status).toBe(201);
    storyId = response.body.data._id;
    const expiresAt = Date.parse(response.body.data.expiresAt);
    expect(expiresAt - beforeCreate).toBeGreaterThanOrEqual(24 * 60 * 60 * 1000);
    expect(expiresAt - beforeCreate).toBeLessThan(24 * 60 * 60 * 1000 + 5000);
  });

  it('hides an expired story from the feed immediately', async () => {
    await Story.findByIdAndUpdate(storyId, { expiresAt: new Date(Date.now() - 1000) });

    const response = await request(app)
      .get('/api/v1/stories/feed')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
  });
});
