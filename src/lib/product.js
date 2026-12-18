// Keep leading zeros and validate the GS1 check digit before a lookup.
export function validBarcode(code) {
  if (typeof code !== 'string' || !/^(?:\d{8}|\d{12,14})$/.test(code)) return false
  return [...code].reverse().reduce((sum, digit, i) => sum + digit * (i % 2 ? 3 : 1), 0) % 10 === 0
}

function tags(value) {
  return Array.isArray(value) ? value.filter(t => typeof t === 'string' && t.trim()) : []
}

function names(value) {
  return tags(value).map(t => t.replace(/^en:/, '').replaceAll('-', ' ')).join(', ')
}

export function summarizeProduct(product) {
  const analysis = tags(product.ingredients_analysis_tags)
  const allergens = tags(product.allergens_tags)
  function diet(type) {
    const positive = analysis.includes('en:' + type)
    const negative = analysis.includes('en:non-' + type)
    if (analysis.includes('en:' + type + '-status-unknown') || positive === negative) return 'Unknown'
    if (positive && (
      analysis.includes('en:non-vegetarian') ||
      allergens.some(a => ['en:fish', 'en:molluscs', 'en:crustaceans'].includes(a)) ||
      (type === 'vegan' && allergens.some(a => ['en:eggs', 'en:milk'].includes(a)))
    )) return 'Unknown'
    return positive ? 'Likely' : 'No'
  }
  return {
    name: product.product_name || product.product_name_en || 'Unnamed product',
    brand: product.brands || '',
    ingredients: product.ingredients_text_en || product.ingredients_text || '',
    vegan: diet('vegan'),
    vegetarian: diet('vegetarian'),
    allergens: names(allergens),
    traces: names(product.traces_tags),
  }
}
