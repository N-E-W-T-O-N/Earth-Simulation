import { defineConfig } from 'vite';

// Vite config tuned for a Three.js / WebGPU app.
// - target: 'esnext' so async/await and top-level await in shader/module code pass through cleanly.
// - server.host: true so the dev URL is reachable on the LAN (useful for testing on a GPU laptop / phone).
export default defineConfig({
  base: './',
  build: {
    target: 'esnext',
    sourcemap: true,
  },
  server: {
    host: true,
    port: 5173,
    open: true,
  },
  resolve: {
    // Three.js ships two builds (three.module.js + three.webgpu.js).  If both
    // get pulled into the graph the runtime logs "Multiple instances of
    // Three.js being imported" and instanceof checks across the boundary
    // silently fail.  Forcing dedupe keeps one copy.
    dedupe: ['three'],
    // Prefer .ts over .js when both coexist (during the TypeScript migration
    // any legacy .js stubs are kept side-by-side with the new .ts modules).
    extensions: ['.ts', '.tsx', '.mts', '.mjs', '.js', '.jsx', '.json'],
  },
  optimizeDeps: {
    // Pre-bundling three/webgpu smooths cold starts; three/tsl is included
    // so future TSL shader work doesn't trigger a full rebundle.
    include: ['three', 'three/webgpu', 'three/tsl', 'lil-gui', 'stats.js'],
  },
});
