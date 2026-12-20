import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// One interface, two shells: web (GitHub Pages) and desktop (Tauri).
// Tauri expects a fixed dev port and ignores the Rust folder while watching.
export default defineConfig({
  plugins: [react()],
  base: './',
  clearScreen: false,
  server: { port: 1420, strictPort: true, watch: { ignored: ['**/src-tauri/**'] } },
  // Kinetika lesson: onnxruntime-web breaks under Vite dep pre-bundling
  // (its .wasm assets must resolve as files, not optimized chunks).
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  // Use the extern-wasm build: we ship ort-wasm-simd-threaded.wasm as
  // our own asset (wasmPaths in detectWeb.ts), not the bundled copies.
  resolve: { conditions: ['onnxruntime-web-use-extern-wasm'] },
});
