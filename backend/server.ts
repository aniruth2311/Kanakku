import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { createDatabase } from '../database/db.ts';
import { createKanakkuApp } from './app.ts';

export async function startServer() {
  const port = Number(process.env.PORT ?? 3000);
  const db = createDatabase();
  await db.init();

  const app = createKanakkuApp(db);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  return app.listen(port, '0.0.0.0', () => {
    console.log(`Kanakku server listening on port ${port}`);
  });
}
