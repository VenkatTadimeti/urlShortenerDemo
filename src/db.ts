import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';

export interface UrlRecord {
  id: number;
  code: string;
  long_url: string;
  created_at: string;
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS urls (
    id         INTEGER PRIMARY KEY,
    code       TEXT NOT NULL UNIQUE,
    long_url   TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`;

export function createDb(dbPath: string): DatabaseSync {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec(SCHEMA);
  return db;
}

export class UniqueConstraintError extends Error {
  constructor(public readonly column: 'code' | 'long_url') {
    super(`unique constraint violated on ${column}`);
  }
}

export class UrlStore {
  private readonly findByLongUrlStmt;
  private readonly findByCodeStmt;
  private readonly insertStmt;

  constructor(private readonly db: DatabaseSync) {
    this.findByLongUrlStmt = db.prepare('SELECT * FROM urls WHERE long_url = ?');
    this.findByCodeStmt = db.prepare('SELECT * FROM urls WHERE code = ?');
    this.insertStmt = db.prepare('INSERT INTO urls (code, long_url) VALUES (?, ?)');
  }

  findByLongUrl(longUrl: string): UrlRecord | undefined {
    return this.findByLongUrlStmt.get(longUrl) as UrlRecord | undefined;
  }

  findByCode(code: string): UrlRecord | undefined {
    return this.findByCodeStmt.get(code) as UrlRecord | undefined;
  }

  insertUrl(code: string, longUrl: string): UrlRecord {
    try {
      this.insertStmt.run(code, longUrl);
    } catch (err) {
      throw toUniqueConstraintError(err);
    }
    return this.findByCode(code)!;
  }
}

function toUniqueConstraintError(err: unknown): Error {
  if (err instanceof Error && (err as NodeJS.ErrnoException).code === 'ERR_SQLITE_ERROR') {
    if (err.message.includes('urls.code')) return new UniqueConstraintError('code');
    if (err.message.includes('urls.long_url')) return new UniqueConstraintError('long_url');
  }
  return err as Error;
}
