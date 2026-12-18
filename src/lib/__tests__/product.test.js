import { afterEach, expect, it, vi } from 'vitest'
import { validBarcode, summarizeProduct } from '../product.js'
import { makeDecoder } from '../barcodeCamera.js'
import { handler } from '../../../netlify/functions/product.js'

afterEach(() => vi.unstubAllGlobals())

it('validates GS1 numbers and preserves leading zeros', () => {
  for (const code of ['96385074', '036000291452', '3017620422003', '0036000291452', '00036000291452']) {
    expect(validBarcode(code)).toBe(true)
  }
  for (const code of ['3017620422004', '123', '1234567890', '../1234567', undefined]) {
    expect(validBarcode(code)).toBe(false)
  }
})

it('decodes a synthetic EAN-13 camera frame for 4006381333931', () => {
  // Quiet zones, start, LGLLGG encoded left side, center, right side and end.
  const bits = '000000000000 101 0001101 0100111 0101111 0111101 0001001 0110011 01010 1000010 1000010 1000010 1110100 1000010 1100110 101 000000000000'.replaceAll(' ', '')
  const width = bits.length * 3
  const data = new Uint8ClampedArray(width * 100 * 4)
  for (let i = 0; i < width * 100; i++) {
    if (bits[Math.floor(i % width / 3)] === '1') data[i * 4 + 3] = 255
  }
  const context = { drawImage() {}, getImageData: () => ({ data }) }
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) })
  expect(makeDecoder()({ videoWidth: width, videoHeight: 100, readyState: 4 })).toBe('4006381333931')
})

it('distinguishes ingredients from traces and keeps missing classifications unknown', () => {
  expect(summarizeProduct({})).toMatchObject({ vegetarian: 'Unknown', vegan: 'Unknown', allergens: '', traces: '' })
  expect(summarizeProduct({
    ingredients_analysis_tags: ['en:vegetarian', 'en:non-vegan'],
    allergens_tags: ['en:milk', 'en:soybeans'], traces_tags: ['en:peanuts'],
  })).toMatchObject({ vegetarian: 'Likely', vegan: 'No', allergens: 'milk, soybeans', traces: 'peanuts' })
})

it('does not endorse a conflicting diet classification', () => {
  expect(summarizeProduct({ ingredients_analysis_tags: ['en:vegan'], allergens_tags: ['en:milk'] }).vegan).toBe('Unknown')
  expect(summarizeProduct({ ingredients_analysis_tags: ['en:vegan', 'en:non-vegan'] }).vegan).toBe('Unknown')
})

const lookup = (code = '036000291452') => handler({ httpMethod: 'GET', queryStringParameters: { code } })

it('rejects invalid codes before contacting the database', async () => {
  vi.stubGlobal('fetch', vi.fn())
  expect((await lookup('036000291453')).statusCode).toBe(400)
  expect(fetch).not.toHaveBeenCalled()
})

it('accepts normalized UPC responses and rejects mismatches', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ status: 1, product: { code: '0036000291452' } }))
    .mockResolvedValueOnce(Response.json({ status: 1, product: { code: '96385074' } })))
  expect((await lookup()).statusCode).toBe(200)
  expect((await lookup()).statusCode).toBe(502)
})

it('distinguishes missing products from temporary failures', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(null, { status: 404 })).mockRejectedValueOnce(new Error()))
  expect((await lookup()).statusCode).toBe(404)
  expect((await lookup()).statusCode).toBe(503)
})
