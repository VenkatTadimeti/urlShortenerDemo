import { Server } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { logger } from './logger';

export function gracefulShutdown(server: Server, db: DatabaseSync): Promise<void> {
  return new Promise((resolve) => {
    server.close(() => {
      db.close();
      logger.info('shutdown complete');
      resolve();
    });
  });
}
