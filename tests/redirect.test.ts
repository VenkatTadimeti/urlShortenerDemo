import request from 'supertest';
import { Express } from 'express';
import { createApp } from '../src/app';
import { ClickStore, createDb, UrlStore } from '../src/db';

describe('GET /:shortcode', () => {
  let app: Express;

  beforeEach(() => {
    const db = createDb(':memory:');
    app = createApp(new UrlStore(db), new ClickStore(db), db, 10_000);
  });

  it('redirects to the original URL for a known code', async () => {
    const shorten = await request(app).post('/shorten').send({ url: 'https://example.com/target' });
    const code = shorten.body.code;

    const res = await request(app).get(`/${code}`);

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('https://example.com/target');
  });

  it('returns 404 for an unknown code', async () => {
    const res = await request(app).get('/does-not-exist');

    expect(res.status).toBe(404);
  });
});
