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

  CREATE TABLE IF NOT EXISTS clicks (
    id         INTEGER PRIMARY KEY,
    code       TEXT NOT NULL,
    clicked_at TEXT NOT NULL DEFAULT (datetime('now')),
    referrer   TEXT,
    user_agent TEXT,
    ip         TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_clicks_code ON clicks(code);
`;

export function createDb(dbPath: string): DatabaseSync {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec(SCHEMA);
  return db;
}

export function checkHealth(db: DatabaseSync): boolean {
  try {
    db.prepare('SELECT 1').get();
    return true;
  } catch {
    return false;
  }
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
  private readonly listAllStmt;

  constructor(private readonly db: DatabaseSync) {
    this.findByLongUrlStmt = db.prepare('SELECT * FROM urls WHERE long_url = ?');
    this.findByCodeStmt = db.prepare('SELECT * FROM urls WHERE code = ?');
    this.insertStmt = db.prepare('INSERT INTO urls (code, long_url) VALUES (?, ?)');
    this.listAllStmt = db.prepare('SELECT * FROM urls ORDER BY id');
  }

  findByLongUrl(longUrl: string): UrlRecord | undefined {
    return this.findByLongUrlStmt.get(longUrl) as UrlRecord | undefined;
  }

  findByCode(code: string): UrlRecord | undefined {
    return this.findByCodeStmt.get(code) as UrlRecord | undefined;
  }

  listAll(): UrlRecord[] {
    return this.listAllStmt.all() as unknown as UrlRecord[];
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

export interface ClickInput {
  referrer?: string | null;
  userAgent?: string | null;
  ip?: string | null;
}

export interface ClickStats {
  code: string;
  totalClicks: number;
  last30DaysClicks: number;
}

export class ClickStore {
  private readonly insertStmt;
  private readonly statsStmt;

  constructor(private readonly db: DatabaseSync) {
    this.insertStmt = db.prepare(
      'INSERT INTO clicks (code, referrer, user_agent, ip) VALUES (?, ?, ?, ?)',
    );
    this.statsStmt = db.prepare(
      `SELECT
         COUNT(*) AS totalClicks,
         COUNT(CASE WHEN clicked_at >= datetime('now', '-30 days') THEN 1 END) AS last30DaysClicks
       FROM clicks
       WHERE code = ?`,
    );
  }

  recordClick(code: string, input: ClickInput = {}): void {
    this.insertStmt.run(code, input.referrer ?? null, input.userAgent ?? null, input.ip ?? null);
  }

  getStats(code: string): ClickStats {
    const row = this.statsStmt.get(code) as { totalClicks: number; last30DaysClicks: number };
    return { code, totalClicks: row.totalClicks, last30DaysClicks: row.last30DaysClicks };
  }
}

function toUniqueConstraintError(err: unknown): Error {
  if (err instanceof Error && (err as NodeJS.ErrnoException).code === 'ERR_SQLITE_ERROR') {
    if (err.message.includes('urls.code')) return new UniqueConstraintError('code');
    if (err.message.includes('urls.long_url')) return new UniqueConstraintError('long_url');
  }
  return err as Error;
}
