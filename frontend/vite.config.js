import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// En développement, /api est relayé vers les services lancés en local.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api/auth': 'http://localhost:3001',
      '/api/books': 'http://localhost:3002',
      '/api/loans': 'http://localhost:3003',
    },
  },
});
