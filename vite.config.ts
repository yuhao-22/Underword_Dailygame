import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  base: './',
  build: {
    outDir: 'dist/client', emptyOutDir: true, target: 'es2022',
    ...(mode === 'reddit' ? { rollupOptions: { input: ['index.html', 'launch.html'] } } : {}),
  },
  server: { port: 5173, strictPort: true },
}));
