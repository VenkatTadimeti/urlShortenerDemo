import express, { Express } from 'express';
import path from 'node:path';
import { ClickStore, UrlStore } from './db';
import { createRouter } from './routes';

export function createApp(store: UrlStore, clickStore: ClickStore): Express {
  const app = express();
  app.use(express.json());
  app.use(express.static(path.join(__dirname, '..', 'public')));
  app.use(createRouter(store, clickStore));
  return app;
}
