import express, { Express } from 'express';
import helmet from 'helmet';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { ClickStore, UrlStore } from './db';
import { errorHandler, requestLogger } from './middleware';
import { createRateLimiter } from './rateLimit';
import { createRouter } from './routes';

export function createApp(
  store: UrlStore,
  clickStore: ClickStore,
  db: DatabaseSync,
  requestsPerMinute?: number,
): Express {
  const app = express();
  app.use(requestLogger);
  app.use(helmet());
  app.use(express.json());
  app.use(express.static(path.join(__dirname, '..', 'public')));
  app.use(createRouter(store, clickStore, db, createRateLimiter(requestsPerMinute)));
  app.use(errorHandler);
  return app;
}
