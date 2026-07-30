import { Router } from 'express';
import { UrlStore } from './db';
import { shortenRequestSchema } from './schema';
import { shortenUrl } from './shortener';

export function createRouter(store: UrlStore): Router {
  const router = Router();

  router.post('/shorten', (req, res) => {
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

  router.get('/:shortcode', (req, res) => {
    const record = store.findByCode(req.params.shortcode);
    if (!record) {
      res.status(404).json({ error: 'short code not found' });
      return;
    }
    res.redirect(302, record.long_url);
  });

  return router;
}
