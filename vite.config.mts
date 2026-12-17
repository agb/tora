import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  plugins: [react()],
  base: './',
  root: 'src/renderer',
  build: {
    outDir: '../../dist/renderer',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(projectRoot, 'src/renderer/index.html'),
        popup: resolve(projectRoot, 'src/renderer/popup.html'),
        settings: resolve(projectRoot, 'src/renderer/settings.html'),
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
});
