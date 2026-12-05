import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vite.dev/config/
// Security note: Dev and preview servers bind strictly to 127.0.0.1 (never 0.0.0.0).
// Cross-Origin-Opener-Policy uses `same-origin-allow-popups` so Firebase Google Sign-In
// popups can close and return auth results cleanly.
// Referrer-Policy uses `strict-origin-when-cross-origin` so API key HTTP referrer
// restrictions continue to work without leaking paths or query parameters.
const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
};

export default defineConfig({
  base: '/homefolio/',
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    headers: securityHeaders,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    headers: securityHeaders,
  },
});
