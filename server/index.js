import { createServer } from 'node:http'
import { readFile, readdir } from 'node:fs/promises'
import { extname } from 'node:path'
import { handler as recipe } from '../netlify/functions/recipe.js'
import { handler as product } from '../netlify/functions/product.js'
import { handler as instacart } from '../netlify/functions/instacart.js'

const handlers = new Map(Object.entries({ recipe, product, instacart }))
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }
const files = new Map()
for (const name of await readdir('dist', { recursive: true, withFileTypes: true })) {
  if (!name.isFile()) continue
  const path = name.parentPath + '/' + name.name
  files.set(path.slice('dist'.length), await readFile(path))
}

const headers = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self' https://*.supabase.co wss://*.supabase.co; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  'Cache-Control': 'no-store',
}

// Per-instance burst limits bound public upstream requests on a small deployment.
let windowStart = Date.now()
const limits = { recipe: 20, product: 60, instacart: 15 }
let calls = {}

const server = createServer(async (req, res) => {
  function send(status, data, extra) {
    res.writeHead(status, { ...headers, ...extra })
    res.end(data)
  }
  try {
    const url = new URL(req.url, 'http://localhost')
    const prefix = '/.netlify/functions/'
    if (url.pathname.startsWith(prefix)) {
      const name = url.pathname.slice(prefix.length)
      const handler = handlers.get(name)
      if (!handler) return send(404, '')
      if (req.method === 'POST' && req.headers['content-type']?.split(';')[0] !== 'application/json') return send(415, '')
      if (Date.now() - windowStart >= 60000) {
        windowStart = Date.now()
        calls = {}
      }
      if (name !== 'instacart' || req.method === 'POST') {
        calls[name] = (calls[name] || 0) + 1
        if (calls[name] > limits[name]) return send(429, '{"error":"busy"}', { 'Retry-After': '60' })
      }
      const chunks = []
      let size = 0
      for await (const chunk of req) {
        size += chunk.length
        if (size > 32768) return send(413, '')
        chunks.push(chunk)
      }
      const result = await handler({
        httpMethod: req.method, body: Buffer.concat(chunks).toString(),
        queryStringParameters: Object.fromEntries(url.searchParams),
      })
      if (name === 'recipe' && result.statusCode >= 500) {
        const detail = JSON.parse(result.body).error
        console.error('Recipe upstream failure', detail.match(/^(vertex|google-auth) \d{3}/)?.[0] || 'provider')
        return send(502, '{"error":"unavailable"}', { 'Content-Type': 'application/json' })
      }
      return send(result.statusCode, result.body, result.headers)
    }
    if (!['GET', 'HEAD'].includes(req.method)) return send(405, '')
    const path = /^\/(?:app(?:\/.*)?)?$/.test(url.pathname) ? '/index.html' : url.pathname
    if (!files.has(path)) return send(404, '')
    send(200, files.get(path), {
      'Content-Type': types[extname(path)] || 'application/octet-stream',
      'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    })
  } catch {
    send(500, '{"error":"unavailable"}', { 'Content-Type': 'application/json' })
  }
})
server.listen(Number(process.env.PORT || 8080), '0.0.0.0')
