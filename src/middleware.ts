import { NextFunction, Request, Response } from 'express';
import { logger } from './logger';
import { HttpError } from './errors';

export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const start = Date.now();
  res.on('finish', () => {
    logger.info('request', {
      method: req.method,
      path: req.path,
      status: res.statusCode,
      durationMs: Date.now() - start,
    });
  });
  next();
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  const status = err instanceof HttpError ? err.status : 500;
  const message = err instanceof HttpError ? err.message : 'internal server error';

  if (status >= 500) {
    logger.error('unhandled error', { message: err instanceof Error ? err.message : String(err) });
  }

  res.status(status).json({ error: message });
}
