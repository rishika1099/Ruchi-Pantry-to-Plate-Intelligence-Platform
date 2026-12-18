import { defineConfig } from 'vite'
import { handler } from './netlify/functions/product.js'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), {
    name: 'local-product-lookup',
    configureServer(server) {
      server.middlewares.use('/.netlify/functions/product', async (req, res) => {
        const code = new URL(req.url, 'http://localhost').searchParams.get('code')
        const result = await handler({ httpMethod: req.method, queryStringParameters: { code } })
        res.writeHead(result.statusCode, result.headers)
        res.end(result.body)
      })
    },
  }],
  server: {
    port: process.env.PORT ? Number(process.env.PORT) : 5173,
    strictPort: false,
  },
})
