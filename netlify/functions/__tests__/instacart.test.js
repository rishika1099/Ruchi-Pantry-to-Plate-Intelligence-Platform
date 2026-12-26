import { it, expect, vi, afterEach } from 'vitest'
import { handler } from '../instacart.js'
import { handler as recipe, resetTokenCache } from '../recipe.js'

const post = items => handler({ httpMethod: 'POST', body: JSON.stringify({ items }) })
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  resetTokenCache()
})

it('keeps transfer disabled without a key and rejects invalid items', async () => {
  vi.stubEnv('INSTACART_API_KEY', '')
  vi.stubGlobal('fetch', vi.fn())
  expect(JSON.parse((await handler({ httpMethod: 'GET' })).body)).toEqual({ enabled: false })
  expect((await post(['oats'])).statusCode).toBe(503)
  vi.stubEnv('INSTACART_API_KEY', 'test')
  for (const items of [[], [' '], [null], Array(101).fill('rice')]) expect((await post(items)).statusCode).toBe(400)
  expect(fetch).not.toHaveBeenCalled()
})

it('creates a one-day list with just names and validates the returned URL', async () => {
  vi.stubEnv('INSTACART_API_KEY', 'test')
  const url = 'https://www.instacart.com/store/shopping_lists/test'
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(Response.json({ products_link_url: url }))
    .mockResolvedValueOnce(Response.json({ products_link_url: 'https://instacart.com.example.org/' })))
  expect(JSON.parse((await post([' oats ', 'milk'])).body)).toEqual({ url })
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
    title: 'Ruchi shopping list', link_type: 'shopping_list', expires_in: 1, line_items: [{ name: 'oats' }, { name: 'milk' }],
  })
  expect((await post(['beans'])).statusCode).toBe(502)
})

it('uses the attached Cloud Run identity without needing key files', async () => {
  vi.stubEnv('VERTEX_PROJECT_ID', 'example')
  vi.stubEnv('GOOGLE_SERVICE_ACCOUNT_JSON', 'ignored')
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(Response.json({ access_token: 'test', expires_in: 3600 }))
    .mockResolvedValueOnce(Response.json({ candidates: [{ content: { parts: [{ text: '{"title":"Soup"}' }] } }] })))
  const result = await recipe({ httpMethod: 'POST', body: '{"mode":"video","notes":"soup"}' })
  expect(result.statusCode).toBe(200)
  expect(fetch.mock.calls[0][1].headers['Metadata-Flavor']).toBe('Google')
  expect(fetch.mock.calls[1][0]).toContain('/projects/example/')
  expect(fetch.mock.calls[1][1].headers.Authorization).toBe('Bearer test')
})
