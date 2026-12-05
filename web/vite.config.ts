import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

/**
 * Vite configuration for the Carevia Admin Web Portal.
 *
 * How the portal reaches the existing Express backend during development:
 * the browser only ever calls this dev server at "/api/...", and Vite
 * forwards those requests to the backend (API_PROXY_TARGET, default
 * http://localhost:4000), removing the "/api" prefix:
 *
 *   browser → http://localhost:5173/api/health → backend http://localhost:4000/health
 *
 * Because the browser sees a single origin, the backend needs no CORS
 * changes for development, and cookies (planned for admin sessions in
 * Module 4) work normally. Production needs the same "/api" forwarding from
 * its web server: see deploy/nginx.conf.example and README.md (Module 15).
 */
/**
 * Security headers for the built dashboard. `npm run preview` sends them, so a
 * local production run behaves like the real server; deploy/nginx.conf.example
 * sends the same ones (keep the two in step).
 * style-src needs 'unsafe-inline' for React/Recharts style attributes; scripts
 * stay 'self' only.
 */
export const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
};

export default defineConfig(({ mode }) => {
  // The third argument '' loads every variable, including API_PROXY_TARGET.
  // Only VITE_-prefixed variables ever reach browser code; this one stays here.
  const env = loadEnv(mode, process.cwd(), '');
  const apiTarget = env.API_PROXY_TARGET || 'http://localhost:4000';

  const proxy = {
    '/api': {
      target: apiTarget,
      changeOrigin: true,
      rewrite: (path: string) => path.replace(/^\/api/, ''),
    },
  };

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      // "/src" is relative to the project root, not a disk path. A disk path
      // here can differ in drive-letter case on Windows ("e:" vs "E:"), which
      // makes Vite treat src/ as outside the project and load React twice.
      alias: { '@': '/src' },
    },
    server: { port: 5173, strictPort: true, proxy },
    preview: { port: 4173, strictPort: true, proxy, headers: SECURITY_HEADERS },
    // Source maps are written for debugging but not linked from the served files
    // (don't upload the .map files to the web server).
    build: { sourcemap: 'hidden' },
  };
});
