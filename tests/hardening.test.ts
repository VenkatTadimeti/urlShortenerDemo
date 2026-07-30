import request from 'supertest';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../src/app';
import { ClickStore, createDb, UrlStore } from '../src/db';
import { gracefulShutdown } from '../src/shutdown';

describe('production hardening', () => {
  let db: DatabaseSync;
  let store: UrlStore;
  let clickStore: ClickStore;

  beforeEach(() => {
    db = createDb(':memory:');
    store = new UrlStore(db);
    clickStore = new ClickStore(db);
  });

  describe('centralized error handling', () => {
    it('returns a safe { error } response and does not crash when a route handler throws', async () => {
      jest.spyOn(store, 'listAll').mockImplementation(() => {
        throw new Error('boom');
      });
      const app = createApp(store, clickStore, db, 10_000);

      const res = await request(app).get('/analytics');

      expect(res.status).toBe(500);
      expect(res.body).toEqual({ error: 'internal server error' });
      expect(res.body.stack).toBeUndefined();
    });
  });

  describe('health check', () => {
    it('returns 200 { status: "ok" } when the database is reachable', async () => {
      const app = createApp(store, clickStore, db, 10_000);

      const res = await request(app).get('/health');

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ status: 'ok' });
    });
  });

  describe('rate limiting', () => {
    it('returns 429 for POST /shorten once the limit is exceeded', async () => {
      const app = createApp(store, clickStore, db, 2);

      await request(app).post('/shorten').send({ url: 'https://example.com/one' });
      await request(app).post('/shorten').send({ url: 'https://example.com/two' });
      const res = await request(app).post('/shorten').send({ url: 'https://example.com/three' });

      expect(res.status).toBe(429);
      expect(res.body).toEqual({ error: 'too many requests, please try again later' });
    });

    it('returns 429 for GET /analytics once the limit is exceeded', async () => {
      const app = createApp(store, clickStore, db, 2);

      await request(app).get('/analytics');
      await request(app).get('/analytics');
      const res = await request(app).get('/analytics');

      expect(res.status).toBe(429);
    });

    it('does not rate-limit GET /:shortcode even after exceeding the shorten/analytics threshold', async () => {
      const app = createApp(store, clickStore, db, 1);

      const shorten = await request(app).post('/shorten').send({ url: 'https://example.com/redirect-me' });
      const code = shorten.body.code;
      // Exceed the tiny limit on a limited route first.
      await request(app).post('/shorten').send({ url: 'https://example.com/another' });

      const res1 = await request(app).get(`/${code}`);
      const res2 = await request(app).get(`/${code}`);
      const res3 = await request(app).get(`/${code}`);

      expect(res1.status).toBe(302);
      expect(res2.status).toBe(302);
      expect(res3.status).toBe(302);
    });
  });

  describe('security headers', () => {
    it('includes helmet security headers on responses', async () => {
      const app = createApp(store, clickStore, db, 10_000);

      const res = await request(app).get('/health');

      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['x-dns-prefetch-control']).toBeDefined();
    });
  });

  describe('graceful shutdown', () => {
    it('closes the database after the server stops accepting connections', async () => {
      const app = createApp(store, clickStore, db, 10_000);
      const server = app.listen(0);
      await new Promise<void>((resolve) => server.once('listening', resolve));

      await gracefulShutdown(server, db);

      expect(() => db.prepare('SELECT 1').get()).toThrow();
    });

    it('resolves only after server.close() has invoked its callback (in-flight requests finish first)', async () => {
      const app = createApp(store, clickStore, db, 10_000);
      const server = app.listen(0);
      await new Promise<void>((resolve) => server.once('listening', resolve));

      let closeCallbackRan = false;
      const originalClose = server.close.bind(server);
      jest.spyOn(server, 'close').mockImplementation((cb?: (err?: Error) => void) => {
        return originalClose(() => {
          closeCallbackRan = true;
          cb?.();
        });
      });

      await gracefulShutdown(server, db);

      // Node's server.close() callback only fires once all in-flight connections
      // have finished - gracefulShutdown resolving after it means we inherit
      // that guarantee rather than re-implementing it.
      expect(closeCallbackRan).toBe(true);
    });
  });
});
