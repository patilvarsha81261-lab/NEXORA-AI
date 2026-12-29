import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from './server/config.ts';
import { NexoraDatabase } from './server/db.ts';
import { SlidingWindowRateLimiter } from './server/rateLimit.ts';
import { createApiRouter } from './server/routes.ts';

async function startServer() {
  const config = loadConfig();
  const db = new NexoraDatabase(config.dbPath, config.defaultModel);
  const rateLimiter = new SlidingWindowRateLimiter(
    config.rateLimitWindowMs,
    config.rateLimitMaxRequests,
  );

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Baseline security headers appropriate for an iframe-compatible web workspace.
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '1mb' }));

  // Handle malformed JSON request bodies cleanly.
  app.use((err: Error, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Malformed JSON request body.' });
      return;
    }
    next(err);
  });

  app.use('/api', createApiRouter(db, config, rateLimiter));

  // Unmatched API routes return clean JSON 404 rather than SPA HTML.
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const distPath = path.resolve(process.cwd(), 'dist');
  const shouldServeStatic = config.isProduction || fs.existsSync(path.join(distPath, 'index.html'));

  if (!config.isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (shouldServeStatic) {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Generic server error handler (never leaks secrets or stack traces in responses).
  app.use((_err: Error, _req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) {
      return;
    }
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(`NEXORA AI server running at http://localhost:${config.port}`);
  });

  const shutdown = () => {
    server.close(() => {
      db.close();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start NEXORA AI server:', err instanceof Error ? err.message : err);
  process.exit(1);
});
