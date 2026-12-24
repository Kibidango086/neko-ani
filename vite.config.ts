/// <reference types="vitest/config" />
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * 本地开发时提供 /api/* 路由，避免必须安装 vercel CLI。
 * 生产环境由 Vercel 的 api/ 目录处理。
 */
function devApiPlugin(env: Record<string, string>): Plugin {
  return {
    name: 'neko-ani-dev-api',
    apply: 'serve',
    configureServer(server) {
      // 让后端代码在 dev 下也能读到 env
      for (const [key, value] of Object.entries(env)) {
        if (value && process.env[key] === undefined) process.env[key] = value;
      }

      server.middlewares.use(async (req, res, next) => {
        const rawUrl = req.url || '/';
        if (!rawUrl.startsWith('/api/')) return next();

        const pathname = rawUrl.split('?')[0];
        try {
          if (pathname === '/api/helper.user.js') {
            const content = readFileSync(
              path.resolve(__dirname, 'neko-helper.user.js'),
              'utf-8',
            );
            res.statusCode = 200;
            res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
            res.setHeader('Cache-Control', 'no-store');
            res.end(content);
            return;
          }

          if (pathname === '/api/health') {
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ status: 'ok', timestamp: new Date().toISOString() }));
            return;
          }

          if (pathname === '/api/extract-video') {
            const mod = await server.ssrLoadModule('/api/extract-video.ts');
            await mod.default(req, res);
            return;
          }

          if (pathname === '/api/bt/search') {
            const mod = await server.ssrLoadModule('/api/bt/search.ts');
            await mod.default(req, res);
            return;
          }

          if (pathname === '/api/sources/sync') {
            const mod = await server.ssrLoadModule('/api/sources/sync.ts');
            await mod.default(req, res);
            return;
          }

          res.statusCode = 404;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Not found' }));
        } catch (error) {
          next(error);
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');

  return {
    server: {
      port: 3000,
      host: '0.0.0.0',
    },
    plugins: [react(), tailwindcss(), devApiPlugin(env)],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src'),
      },
    },
    build: {
      target: 'es2022',
      sourcemap: false,
      chunkSizeWarningLimit: 700,
      rollupOptions: {
        output: {
          manualChunks: {
            react: ['react', 'react-dom', 'react-router-dom'],
          },
        },
      },
    },
  };
});
