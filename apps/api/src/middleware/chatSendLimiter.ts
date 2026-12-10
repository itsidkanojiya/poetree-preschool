import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

/**
 * A ceiling on chat messages per person.
 *
 * A chat is a conversation, not a broadcast: thirty messages in a minute is
 * already a fast argument. The limit stops a stuck key or a script from
 * filling a teacher's phone. Off in tests, like the export limiter.
 */
export const chatSendLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => env.isTest,
  keyGenerator: (req) => req.auth?.userId ?? req.ip ?? 'unknown',
  message: {
    error: {
      code: 'RATE_LIMITED',
      message: 'You are sending messages too quickly. Wait a minute and try again.',
    },
  },
});
