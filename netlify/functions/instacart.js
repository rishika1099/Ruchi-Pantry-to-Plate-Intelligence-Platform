const reply = (statusCode, value) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  body: JSON.stringify(value),
})

export async function handler({ httpMethod, body }) {
  const key = process.env.INSTACART_API_KEY?.trim()
  if (httpMethod === 'GET') return reply(200, { enabled: Boolean(key) })
  if (httpMethod !== 'POST') return reply(405, { error: 'method' })
  if (!key) return reply(503, { error: 'unconfigured' })
  let items
  try {
    items = JSON.parse(body)?.items
  } catch {
    return reply(400, { error: 'invalid' })
  }
  if (!Array.isArray(items) || !items.length || items.length > 100 ||
      items.some(item => typeof item !== 'string' || !item.trim() || item.length > 150)) {
    return reply(400, { error: 'invalid' })
  }
  try {
    const response = await fetch('https://connect.instacart.com/idp/v1/products/products_link', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        title: 'Ruchi shopping list',
        link_type: 'shopping_list',
        expires_in: 1,
        line_items: items.map(name => ({ name: name.trim() })),
      }),
      signal: AbortSignal.timeout(10000),
    })
    if (!response.ok) return reply(502, { error: 'upstream' })
    const link = new URL((await response.json()).products_link_url)
    if (link.protocol !== 'https:' || !/(^|\.)instacart\.(com|ca)$/.test(link.hostname) || link.username || link.password) {
      return reply(502, { error: 'link' })
    }
    return reply(200, { url: link.href })
  } catch {
    return reply(502, { error: 'upstream' })
  }
}
