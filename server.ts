import 'dotenv/config';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { closePool } from './src/db/index.ts';
import { createApiApp } from './src/server/app.ts';
import { loadServerConfig, validateRuntimeEnv } from './src/server/config/env.ts';

async function startServer(): Promise<void> {
  const envCheck = validateRuntimeEnv();
  for (const warning of envCheck.warnings) {
    console.warn(`[LEVELUP env warning] ${warning}`);
  }
  if (envCheck.missingRequired.length > 0) {
    throw new Error(
      `Missing required database environment variables: ${envCheck.missingRequired.join(', ')}`
    );
  }

  const config = loadServerConfig();
  const app = createApiApp({ config });

  if (!config.isProduction) {
    // Mount Vite middlewares in dev (HMR remains governed by container environment)
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(`LEVELUP server listening on http://0.0.0.0:${config.port} (${config.nodeEnv})`);
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}, shutting down LEVELUP server gracefully...`);
    server.close(async () => {
      try {
        await closePool();
        process.exit(0);
      } catch (err) {
        console.error('Error closing database pool:', err);
        process.exit(1);
      }
    });
    setTimeout(() => {
      console.error('Forced shutdown after timeout.');
      process.exit(1);
    }, 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start LEVELUP server:', err);
  process.exit(1);
});

