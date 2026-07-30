import request from 'supertest';
import { Express } from 'express';
import { createApp } from '../src/app';
import { ClickStore, createDb, UrlStore } from '../src/db';

describe('POST /shorten', () => {
  let app: Express;

  beforeEach(() => {
    const db = createDb(':memory:');
    app = createApp(new UrlStore(db), new ClickStore(db), db, 10_000);
  });

  it('returns 201 and a unique code for a new URL', async () => {
    const res = await request(app).post('/shorten').send({ url: 'https://example.com/a' });

    expect(res.status).toBe(201);
    expect(res.body.code).toEqual(expect.any(String));
    expect(res.body.code.length).toBeGreaterThan(0);
    expect(res.body.originalUrl).toBe('https://example.com/a');
  });

  it('returns 200 and the same code when the same exact URL is submitted again', async () => {
    const first = await request(app).post('/shorten').send({ url: 'https://example.com/b' });
    const second = await request(app).post('/shorten').send({ url: 'https://example.com/b' });

    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.body.code).toBe(first.body.code);
  });

  it('gives two different URLs two different codes', async () => {
    const first = await request(app).post('/shorten').send({ url: 'https://example.com/c1' });
    const second = await request(app).post('/shorten').send({ url: 'https://example.com/c2' });

    expect(first.body.code).not.toBe(second.body.code);
  });

  it('treats a URL differing only by trailing slash as distinct', async () => {
    const first = await request(app).post('/shorten').send({ url: 'https://example.com/d' });
    const second = await request(app).post('/shorten').send({ url: 'https://example.com/d/' });

    expect(second.status).toBe(201);
    expect(second.body.code).not.toBe(first.body.code);
  });

  it('treats a URL differing only by casing as distinct', async () => {
    const first = await request(app).post('/shorten').send({ url: 'https://example.com/e' });
    const second = await request(app).post('/shorten').send({ url: 'HTTPS://EXAMPLE.com/e' });

    expect(second.status).toBe(201);
    expect(second.body.code).not.toBe(first.body.code);
  });

  it('returns 400 for a malformed URL', async () => {
    const res = await request(app).post('/shorten').send({ url: 'not-a-url' });

    expect(res.status).toBe(400);
    expect(res.body.error).toEqual(expect.any(String));
  });

  it('returns 400 when the url field is missing', async () => {
    const res = await request(app).post('/shorten').send({});

    expect(res.status).toBe(400);
  });

  it('returns 400 for a non-http(s) scheme', async () => {
    const res = await request(app).post('/shorten').send({ url: 'ftp://example.com/file' });

    expect(res.status).toBe(400);
  });
});
