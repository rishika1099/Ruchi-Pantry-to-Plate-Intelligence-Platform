// Shopping list helpers: turn recipe ingredient lines into item names,
// export the list, and build grocery search links. There is no public
// ordering API for these stores, so links open a search, nothing more.

const UNITS = [
  'cups?', 'tbsps?', 'tablespoons?', 'tsps?', 'teaspoons?', 'g', 'grams?', 'kg', 'kilograms?',
  'ml', 'millilit(?:er|re)s?', 'l', 'lit(?:er|re)s?', 'oz', 'ounces?', 'lbs?', 'pounds?',
  'pinch(?:es)?', 'dash(?:es)?', 'cloves?', 'cans?', 'tins?', 'packs?', 'packets?', 'bunch(?:es)?',
  'handfuls?', 'slices?', 'pieces?', 'pcs?', 'sprigs?', 'stalks?', 'heads?', 'sticks?',
  'small', 'medium', 'large', 'whole',
].join('|')

const LEADING_QTY = new RegExp(
  String.raw`^\s*(?:about|approx\.?|~)?\s*(?:[\d¼-¾⅐-⅞]+(?:[./\s-]\d+)?\s*)+(?:(?:${UNITS})\b\.?\s*)*(?:of\s+)?`,
  'i',
)

// "2 cups cooked basmati rice, rinsed" -> "Cooked basmati rice"
export function ingredientName(line) {
  let s = String(line || '').trim()
  s = s.replace(LEADING_QTY, '')
  s = s.replace(/\(.*?\)/g, '') // drop notes in parentheses
  s = s.split(/,|;| for | to taste/i)[0] // drop prep notes
  s = s.replace(/\s+/g, ' ').trim()
  if (!s) return ''
  return s[0].toUpperCase() + s.slice(1)
}

// Unique item names from many ingredient lines, skipping anything the user
// already has in the pantry and basic staples.
const STAPLES = ['salt', 'pepper', 'water', 'oil', 'salt and pepper', 'salt, pepper, oil']

export function itemsFromIngredients(lines = [], pantry = []) {
  const have = pantry.map(p => p.toLowerCase())
  const seen = new Set()
  const out = []
  for (const line of lines) {
    const name = ingredientName(line)
    const key = name.toLowerCase()
    if (!key || seen.has(key)) continue
    if (STAPLES.includes(key)) continue
    if (have.some(p => key === p || key.includes(p))) continue
    seen.add(key)
    out.push(name)
  }
  return out
}

export function listAsText(items = []) {
  const open = items.filter(i => !i.checked)
  const done = items.filter(i => i.checked)
  const lines = ['Ruchi shopping list', '']
  for (const i of open) lines.push(`[ ] ${i.name}`)
  for (const i of done) lines.push(`[x] ${i.name}`)
  return lines.join('\n') + '\n'
}

export const STORES = [
  { id: 'blinkit', label: 'Blinkit', url: q => `https://blinkit.com/s/?q=${encodeURIComponent(q)}` },
  { id: 'zepto', label: 'Zepto', url: q => `https://www.zeptonow.com/search?query=${encodeURIComponent(q)}` },
  { id: 'bigbasket', label: 'BigBasket', url: q => `https://www.bigbasket.com/ps/?q=${encodeURIComponent(q)}` },
  { id: 'instacart', label: 'Instacart', url: q => `https://www.instacart.com/store/s?k=${encodeURIComponent(q)}` },
]
