import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import type { Connect } from 'vite'
import { BusTracker } from './server/worker.ts'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'EDINBURGH_TRACKER_')

  const tracker = new BusTracker(null, env)
  const api: Connect.NextHandleFunction = async (request, response, next) => {
    try {
      const url = new URL(request.originalUrl ?? request.url ?? '/', 'http://localhost')
      const result = await tracker.fetch(new Request(url, { method: request.method }))
      response.writeHead(result.status, Object.fromEntries(result.headers))
      response.end(await result.text())
    } catch (error) {
      next(error)
    }
  }

  return {
    devtools: false,
    resolve: {
      // The CSP bundle matches the separately served MapLibre v5 worker.
      alias: [{ find: /^maplibre-gl$/, replacement: 'maplibre-gl/dist/maplibre-gl-csp.js' }],
    },
    plugins: [
      react(),
      {
        name: 'bus-feed',
        configureServer(server) {
          server.middlewares.use('/api', api)
        },
        configurePreviewServer(server) {
          server.middlewares.use('/api', api)
        },
      },
    ],
  }
})
