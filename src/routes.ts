import { DatabaseSync } from 'node:sqlite';
import { Router, RequestHandler } from 'express';
import { checkHealth, ClickStore, UrlStore } from './db';
import { logger } from './logger';
import { shortenRequestSchema } from './schema';
import { shortenUrl } from './shortener';

export function createRouter(
  store: UrlStore,
  clickStore: ClickStore,
  db: DatabaseSync,
  rateLimiter: RequestHandler,
): Router {
  const router = Router();

  router.get('/health', (req, res) => {
    if (!checkHealth(db)) {
      res.status(503).json({ status: 'error' });
      return;
    }
    res.status(200).json({ status: 'ok' });
  });

  router.post('/shorten', rateLimiter, (req, res) => {
    const parsed = shortenRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'invalid request' });
      return;
    }

    const { code, created } = shortenUrl(store, parsed.data.url);
    res.status(created ? 201 : 200).json({
      code,
      shortUrl: `${req.protocol}://${req.get('host')}/${code}`,
      originalUrl: parsed.data.url,
    });
  });

  router.get('/analytics', rateLimiter, (req, res) => {
    const urls = store.listAll();
    const stats = urls.map((url) => ({ ...clickStore.getStats(url.code), longUrl: url.long_url }));
    res.json(stats);
  });

  router.get('/:shortcode', (req, res) => {
    const record = store.findByCode(req.params.shortcode);
    if (!record) {
      res.status(404).json({ error: 'short code not found' });
      return;
    }
    res.redirect(302, record.long_url);

    try {
      clickStore.recordClick(record.code, {
        referrer: req.get('referer'),
        userAgent: req.get('user-agent'),
        ip: req.ip,
      });
    } catch (err) {
      logger.error('failed to record click', {
        code: record.code,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  });

  return router;
}
