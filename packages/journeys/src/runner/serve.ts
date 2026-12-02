/** Serves an already-built app folder (`<appDir>/dist`) with `vite preview`. */
import { createServer } from 'node:net';
import { preview } from 'vite';

export interface Served {
  url: string;
  stop(): Promise<void>;
}

export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.unref();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const addr = s.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      s.close(() => resolve(port));
    });
  });
}

/** Starts `vite preview` on a free local port. Builds nothing. */
export async function serveDist(appDir: string): Promise<Served> {
  const port = await freePort();
  const server = await preview({
    root: appDir,
    logLevel: 'silent',
    build: { outDir: 'dist' },
    preview: { port, strictPort: true, host: '127.0.0.1', open: false },
  });
  const url = server.resolvedUrls?.local[0] ?? `http://127.0.0.1:${port}/`;
  let stopped = false;
  return {
    url,
    async stop() {
      if (stopped) return;
      stopped = true;
      await server.close();
    },
  };
}