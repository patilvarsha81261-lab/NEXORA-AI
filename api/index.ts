import 'express-async-errors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { loadConfig } from '../server/config.ts';
import { NexoraDatabase } from '../server/db.ts';
import { SlidingWindowRateLimiter } from '../server/rateLimit.ts';
import { createApiRouter } from '../server/routes.ts';

const config = loadConfig();
const db = new NexoraDatabase(config.dbPath, config.defaultModel);
const rateLimiter = new SlidingWindowRateLimiter(config.rateLimitWindowMs, config.rateLimitMaxRequests);
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use(express.json({ limit: '1mb' }));
app.use('/api', createApiRouter(db, config, rateLimiter));
app.use('/api', (_req, res) => res.status(404).json({ error: 'API endpoint not found.' }));
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  if (res.headersSent) return;
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({ error: 'Malformed JSON request body.' });
    return;
  }
  res.status(500).json({ error: 'An unexpected server error occurred.' });
});
export default app;
