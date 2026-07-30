import path from 'node:path';
import { createApp } from './app';
import { ClickStore, createDb, UrlStore } from './db';

const PORT = Number(process.env.PORT) || 3000;
const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'urls.sqlite');

const db = createDb(DB_PATH);
const store = new UrlStore(db);
const clickStore = new ClickStore(db);
const app = createApp(store, clickStore);

app.listen(PORT, () => {
  console.log(`url-shortener listening on http://localhost:${PORT}`);
});
