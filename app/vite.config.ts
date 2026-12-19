import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// One interface, two shells: web (GitHub Pages) and desktop (Tauri).
// Tauri expects a fixed dev port and ignores the Rust folder while watching.
export default defineConfig({
  plugins: [react()],
  base: './',
  clearScreen: false,
  server: { port: 1420, strictPort: true, watch: { ignored: ['**/src-tauri/**'] } },
});
