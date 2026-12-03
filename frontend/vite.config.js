import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// En developpement, /api est relaye vers le backend Node (aucun probleme de CORS).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': { target: process.env.VITE_BACKEND_URL || 'http://localhost:4000', changeOrigin: true } },
  },
});
