import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { claudeApi } from './server/claudeApi.ts';

// API は手元の claude CLI（サブスクリプション）を動かすので、ほかの端末から使えないよう 127.0.0.1 だけで待ち受ける。
export default defineConfig({
  plugins: [react(), claudeApi()],
  server: { host: '127.0.0.1', port: 5178 },
  preview: { host: '127.0.0.1', port: 5178 },
});
