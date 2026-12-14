import { Router } from 'express';
import { createRateLimiter } from '../../lib/rate-limiter';
import {
  getPublicAttempt,
  getPublicAttemptResult,
  getPublicExam,
  recordPublicEvent,
  recordPublicFlag,
  recordPublicHeartbeat,
  savePublicAnswer,
  startPublicAttempt,
  submitPublicAttempt,
} from './public-exams.controller';

/**
 * Mounted at /api/v1/public in main.ts, before any requireAuth router.
 * Candidates are anonymous; the attempt endpoints authenticate with the
 * scoped attempt token issued by POST /exams/:slug/start.
 */
export const publicExamRouter = Router();

publicExamRouter.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

publicExamRouter.get('/exams/:slug', getPublicExam);
// Access codes are six digits; bcrypt slows each guess, and this limiter
// caps the guessing rate per IP per exam (see review finding: the public
// start endpoint previously had no dedicated limiter at all).
const publicStartLimiter = createRateLimiter({
  prefix: 'rl:public_start',
  windowSec: 60,
  max: 10,
  keyGenerator: (req) => `${req.ip}:${String(req.params.slug ?? '')}`,
  message: 'Too many sign-in attempts for this examination. Please wait a minute and try again.',
});

publicExamRouter.post('/exams/:slug/start', publicStartLimiter, startPublicAttempt);

publicExamRouter.get('/attempts/:id', getPublicAttempt);
publicExamRouter.get('/attempts/:id/result', getPublicAttemptResult);
publicExamRouter.put('/attempts/:id/answers', savePublicAnswer);
publicExamRouter.post('/attempts/:id/answers', savePublicAnswer);
publicExamRouter.put('/attempts/:id/answer', savePublicAnswer);
publicExamRouter.post('/attempts/:id/answer', savePublicAnswer);
publicExamRouter.post('/attempts/:id/heartbeat', recordPublicHeartbeat);
publicExamRouter.post('/attempts/:id/events', recordPublicEvent);
publicExamRouter.post('/attempts/:id/flag', recordPublicFlag);
publicExamRouter.post('/attempts/:id/submit', submitPublicAttempt);
