import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const requestedBase = process.env.BASE_PATH?.trim() || '/';
const base = requestedBase === '/' ? '/' : `/${requestedBase.replace(/^\/+|\/+$/g, '')}/`;

export default defineConfig({
  base,
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    strictPort: true,
    allowedHosts: true,
  },
  build: {
    sourcemap: false,
    target: 'es2022',
  },
});
