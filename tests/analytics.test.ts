import request from 'supertest';
import { Express } from 'express';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../src/app';
import { ClickStore, createDb, UrlStore } from '../src/db';

describe('click analytics', () => {
  let db: DatabaseSync;
  let store: UrlStore;
  let clickStore: ClickStore;
  let app: Express;

  beforeEach(() => {
    db = createDb(':memory:');
    store = new UrlStore(db);
    clickStore = new ClickStore(db);
    app = createApp(store, clickStore, db, 10_000);
  });

  it('still redirects successfully even if click recording throws', async () => {
    const shorten = await request(app).post('/shorten').send({ url: 'https://example.com/fail' });
    const code = shorten.body.code;

    jest.spyOn(clickStore, 'recordClick').mockImplementation(() => {
      throw new Error('simulated click store failure');
    });
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    const res = await request(app).get(`/${code}`);

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('https://example.com/fail');
    expect(consoleSpy).toHaveBeenCalled();

    consoleSpy.mockRestore();
  });

  it('records a click with referrer and user agent when provided', async () => {
    const shorten = await request(app).post('/shorten').send({ url: 'https://example.com/tracked' });
    const code = shorten.body.code;

    await request(app)
      .get(`/${code}`)
      .set('Referer', 'https://referrer.example.com')
      .set('User-Agent', 'test-agent/1.0');

    const rows = db.prepare('SELECT * FROM clicks WHERE code = ?').all(code) as Array<{
      code: string;
      clicked_at: string;
      referrer: string | null;
      user_agent: string | null;
    }>;

    expect(rows).toHaveLength(1);
    expect(rows[0].code).toBe(code);
    expect(rows[0].clicked_at).toEqual(expect.any(String));
    expect(rows[0].referrer).toBe('https://referrer.example.com');
    expect(rows[0].user_agent).toBe('test-agent/1.0');
  });

  it('records a click with null referrer/user-agent when headers are absent', async () => {
    const shorten = await request(app).post('/shorten').send({ url: 'https://example.com/notracked' });
    const code = shorten.body.code;

    await request(app).get(`/${code}`).unset('User-Agent');

    const rows = db.prepare('SELECT * FROM clicks WHERE code = ?').all(code) as Array<{
      referrer: string | null;
    }>;

    expect(rows).toHaveLength(1);
    expect(rows[0].referrer).toBeNull();
  });

  it('does not record a click for an unknown short code', async () => {
    await request(app).get('/does-not-exist');

    const rows = db.prepare('SELECT * FROM clicks').all();
    expect(rows).toHaveLength(0);
  });

  it('GET /analytics includes a shortcode with zero clicks', async () => {
    await request(app).post('/shorten').send({ url: 'https://example.com/unclicked' });

    const res = await request(app).get('/analytics');

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({ totalClicks: 0, last30DaysClicks: 0 });
  });

  it('GET /analytics includes longUrl matching the shortcode\'s stored long URL', async () => {
    await request(app).post('/shorten').send({ url: 'https://example.com/with-long-url' });

    const res = await request(app).get('/analytics');

    expect(res.body).toHaveLength(1);
    expect(res.body[0].longUrl).toBe('https://example.com/with-long-url');
  });

  it('GET /analytics separates clicks inside and outside the last 30 days', async () => {
    const shorten = await request(app).post('/shorten').send({ url: 'https://example.com/aged' });
    const code = shorten.body.code;

    db.prepare('INSERT INTO clicks (code, clicked_at) VALUES (?, datetime(\'now\'))').run(code);
    db.prepare("INSERT INTO clicks (code, clicked_at) VALUES (?, datetime('now', '-40 days'))").run(code);

    const res = await request(app).get('/analytics');
    const entry = res.body.find((r: { code: string }) => r.code === code);

    expect(entry.totalClicks).toBe(2);
    expect(entry.last30DaysClicks).toBe(1);
  });
});
