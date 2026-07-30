import express, { Express } from 'express';
import path from 'node:path';
import { UrlStore } from './db';
import { createRouter } from './routes';

export function createApp(store: UrlStore): Express {
  const app = express();
  app.use(express.json());
  app.use(express.static(path.join(__dirname, '..', 'public')));
  app.use(createRouter(store));
  return app;
}
