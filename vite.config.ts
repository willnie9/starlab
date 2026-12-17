import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import { agentDevServerMiddleware } from './src/server/dev-middleware';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  for (const k of ['OPENAI_API_KEY', 'OPENAI_BASE_URL', 'OPENAI_DEFAULT_MODEL', 'ANTHROPIC_API_KEY', 'ANTHROPIC_BASE_URL', 'GEMINI_API_KEY']) {
    if (env[k] && !process.env[k]) process.env[k] = env[k];
  }
  const isDev = mode === 'development';
  return {
  plugins: [
    react(),
    {
      name: 'starlab-server-middleware',
      configureServer(server) {
        server.middlewares.use(agentDevServerMiddleware());
      },
    },
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  css: {
    preprocessorOptions: {
      less: {
        javascriptEnabled: true,
      },
    },
  },
    clearScreen: false,
    envPrefix: ['VITE_', 'TAURI_ENV_*'],
    server: {
      host: true,
      allowedHosts: true,
      port: Number(env.VITE_APP_PORT) || (isDev ? 7060 : 9060),
      strictPort: false,
    },
};
});
