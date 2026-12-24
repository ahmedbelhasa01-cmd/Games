import { defineConfig } from 'vite';
export default defineConfig({ base: './', server: { hmr: process.env.KNELL_HMR === '0' ? false : undefined, port: 5173, host: '127.0.0.1' }, build: { target: 'es2022', chunkSizeWarningLimit: 6000, assetsInlineLimit: 0 } });
