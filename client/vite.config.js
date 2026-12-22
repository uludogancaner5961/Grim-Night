import { defineConfig } from 'vite';
import path from 'node:path';

const SERVER = process.env.GRIM_SERVER || 'http://localhost:3000';
const here = import.meta.dirname;

export default defineConfig({
  root: here,
  resolve: {
    alias: { '@grim/shared': path.resolve(here, '../shared') },
  },
  server: {
    port: 5173,
    fs: { allow: [path.resolve(here, '..')] },
    proxy: {
      '/api': SERVER,
      '/socket.io': { target: SERVER, ws: true },
    },
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    chunkSizeWarningLimit: 2500,
  },
});
