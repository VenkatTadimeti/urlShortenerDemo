import { nanoid } from 'nanoid';
import { UniqueConstraintError, UrlStore } from './db';

const MAX_CODE_RETRIES = 5;

export interface ShortenResult {
  code: string;
  created: boolean;
}

export function shortenUrl(store: UrlStore, longUrl: string): ShortenResult {
  const existing = store.findByLongUrl(longUrl);
  if (existing) {
    return { code: existing.code, created: false };
  }

  for (let attempt = 0; attempt < MAX_CODE_RETRIES; attempt++) {
    const code = nanoid();
    try {
      const record = store.insertUrl(code, longUrl);
      return { code: record.code, created: true };
    } catch (err) {
      if (err instanceof UniqueConstraintError && err.column === 'code') {
        continue;
      }
      if (err instanceof UniqueConstraintError && err.column === 'long_url') {
        const winner = store.findByLongUrl(longUrl);
        if (winner) return { code: winner.code, created: false };
      }
      throw err;
    }
  }

  throw new Error('failed to generate a unique short code after multiple attempts');
}
