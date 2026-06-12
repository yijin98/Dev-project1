import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import express from 'express';
import { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@ddz/shared';
import { setupSocket } from './socket.js';

const PORT = Number(process.env.PORT ?? 3001);
const app = express();
const httpServer = createServer(app);

const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
  // dev: vite proxies /socket.io so same-origin; harmless in prod
  cors: { origin: true },
});

setupSocket(io);

// production: serve the built client from one port
const clientDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
app.use(express.static(clientDist));
app.get('/healthz', (_req, res) => {
  res.json({ ok: true });
});
app.use((req, res, next) => {
  if (req.method === 'GET' && !req.path.startsWith('/socket.io')) {
    res.sendFile(path.join(clientDist, 'index.html'), (err) => {
      if (err) next();
    });
  } else {
    next();
  }
});

httpServer.listen(PORT, () => {
  console.log(`[ddz] server listening on http://localhost:${PORT}`);
});
