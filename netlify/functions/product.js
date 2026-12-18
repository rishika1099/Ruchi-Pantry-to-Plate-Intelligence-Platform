import { validBarcode, summarizeProduct } from '../../src/lib/product.js'

const fields = 'code,product_name,product_name_en,brands,ingredients_text,ingredients_text_en,ingredients_analysis_tags,allergens_tags,traces_tags'

function reply(statusCode, data) {
  return { statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }
}

export async function handler({ httpMethod, queryStringParameters }) {
  if (httpMethod !== 'GET') return reply(405, { error: 'method' })
  const code = queryStringParameters?.code
  if (!validBarcode(code)) return reply(400, { error: 'barcode' })
  try {
    const res = await fetch('https://world.openfoodfacts.org/api/v2/product/' + code + '.json?fields=' + fields, {
      headers: { 'User-Agent': 'Ruchi/1.0 (https://ruchi-app.netlify.app)' },
      signal: AbortSignal.timeout(8000),
    })
    if (res.status === 404) return reply(404, { error: 'missing' })
    if (!res.ok) return reply(503, { error: 'unavailable' })
    const { product, status } = await res.json()
    if (status === 0) return reply(404, { error: 'missing' })
    if (status !== 1 || !validBarcode(product?.code) || product.code.padStart(14, '0') !== code.padStart(14, '0')) {
      return reply(502, { error: 'unverified' })
    }
    return reply(200, summarizeProduct(product))
  } catch {
    return reply(503, { error: 'unavailable' })
  }
}
