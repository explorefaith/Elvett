import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const webDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(webDir, '..');

/**
 * Public client configuration only.
 * Vercel injects SUPABASE_URL and SUPABASE_ANON_KEY from the linked Supabase resource.
 * Local development reads them from the repository-level .env.local.
 * Never read or expose SUPABASE_SERVICE_ROLE_KEY here.
 */
export default defineConfig(({ mode }) => {
  const rootEnv = loadEnv(mode, repoRoot, '');
  const localWebEnv = loadEnv(mode, webDir, '');
  const supabaseUrl = process.env.SUPABASE_URL || rootEnv.SUPABASE_URL || localWebEnv.VITE_SUPABASE_URL || '';
  const supabaseAnonKey =
    process.env.SUPABASE_ANON_KEY || rootEnv.SUPABASE_ANON_KEY || localWebEnv.VITE_SUPABASE_ANON_KEY || '';
  const siteUrl = process.env.SITE_URL || rootEnv.SITE_URL || 'https://meowpack.vercel.app';

  return {
    plugins: [react()],
    define: {
      __SUPABASE_URL__: JSON.stringify(supabaseUrl),
      __SUPABASE_ANON_KEY__: JSON.stringify(supabaseAnonKey),
      __SITE_URL__: JSON.stringify(siteUrl),
    },
    // `vite` alone has no serverless functions. Point /api at a second terminal
    // running `vercel dev --listen 3000` (or set API_PROXY_TARGET) and the admin
    // panel, OTP flows and studio APIs all work locally.
    server: {
      proxy: {
        '/api': {
          target: process.env.API_PROXY_TARGET || 'http://localhost:3000',
          changeOrigin: false,
        },
      },
    },
    build: {
      target: 'es2022',
      sourcemap: false,
    },
  };
});
