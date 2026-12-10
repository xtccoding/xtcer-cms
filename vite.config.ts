import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import build from '@hono/vite-build/cloudflare-pages'

/**
 * 双阶段极速构建（总耗时 ~1.5s，零 Astro / 零框架水合）：
 *   1. `vite build --mode client` -> dist/assets/app.css + app.js + admin.js + 自托管字体 + public/*
 *   2. `vite build`               -> dist/_worker.js + dist/_routes.json（Cloudflare Pages Advanced Mode）
 */
const assetVersion = process.env.CF_PAGES_COMMIT_SHA?.slice(0, 8) || Date.now().toString(36)

export default defineConfig(({ mode }) => {
  if (mode === 'client') {
    return {
      plugins: [tailwindcss()],
      publicDir: 'public',
      build: {
        outDir: 'dist',
        emptyOutDir: true,
        rollupOptions: {
          input: {
            app: 'src/client/app.ts',
            admin: 'src/client/admin.ts',
            style: 'src/client/app.css',
          },
          output: {
            entryFileNames: 'assets/[name].js',
            chunkFileNames: 'assets/chunk-[hash].js',
            assetFileNames: (info) => {
              if (info.name?.endsWith('.css')) return 'assets/app.css'
              return 'assets/[name]-[hash][extname]'
            },
          },
        },
      },
    }
  }

  return {
    define: {
      __ASSET_VERSION__: JSON.stringify(assetVersion),
    },
    plugins: [
      build({
        entry: 'src/index.tsx',
        outputDir: 'dist',
        emptyOutDir: false,
      }),
    ],
  }
})
