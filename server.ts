import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { publicAndAuthRouter } from './server/routes/publicAndAuth.ts';
import { academicsRouter } from './server/routes/academics.ts';
import { assessmentsRouter } from './server/routes/assessments.ts';
import { adminAndAiRouter } from './server/routes/adminAndAi.ts';
import { attachWebSocketServer } from './server/ws.ts';
import './server/db.ts';

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT || 3000);

  app.set('trust proxy', true);
  app.use(express.json({ limit: '5mb' }));

  // Basic security headers (no X-Frame-Options to preserve iframe preview)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Mount API routes
  app.use('/api', publicAndAuthRouter);
  app.use('/api', academicsRouter);
  app.use('/api', assessmentsRouter);
  app.use('/api', adminAndAiRouter);

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const server = http.createServer(app);
  attachWebSocketServer(server);

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: process.env.DISABLE_HMR !== 'true' },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  server.listen(port, '0.0.0.0', () => {
    console.log(`EduNexa server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start EduNexa server:', err);
  process.exit(1);
});
