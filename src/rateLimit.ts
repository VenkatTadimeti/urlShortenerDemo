import { rateLimit, RateLimitRequestHandler } from 'express-rate-limit';

export function createRateLimiter(requestsPerMinute?: number): RateLimitRequestHandler {
  const limit = requestsPerMinute ?? (Number(process.env.RATE_LIMIT_PER_MINUTE) || 10);
  return rateLimit({
    windowMs: 60 * 1000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'too many requests, please try again later' },
  });
}
