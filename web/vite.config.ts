export default {
  base: './',
  esbuild: { jsx: 'automatic' },
  build: { target: 'es2022' },
  worker: { format: 'es' },
  server: { fs: { allow: ['.', '../presets'] } },
}
