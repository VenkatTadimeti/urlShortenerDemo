import path from 'node:path';
import { createApp } from './app';
import { ClickStore, createDb, UrlStore } from './db';
import { logger } from './logger';
import { gracefulShutdown } from './shutdown';

const PORT = Number(process.env.PORT) || 3000;
const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'urls.sqlite');

const db = createDb(DB_PATH);
const store = new UrlStore(db);
const clickStore = new ClickStore(db);
const app = createApp(store, clickStore, db);

const server = app.listen(PORT, () => {
  logger.info('server started', { port: PORT });
});

async function handleSignal(signal: string): Promise<void> {
  logger.info('shutdown signal received', { signal });
  await gracefulShutdown(server, db);
  process.exit(0);
}

process.on('SIGTERM', () => void handleSignal('SIGTERM'));
process.on('SIGINT', () => void handleSignal('SIGINT'));
