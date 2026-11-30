import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Relative asset paths: works on Vercel, Netlify, GitHub Pages or any static host.
  base: './',
  build: { chunkSizeWarningLimit: 2000 },
  test: { testTimeout: 60_000 },
});
