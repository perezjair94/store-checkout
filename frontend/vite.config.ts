import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  build: { target: 'es2020', sourcemap: false, assetsInlineLimit: 2048 },
  server: { port: 5173 },
});
