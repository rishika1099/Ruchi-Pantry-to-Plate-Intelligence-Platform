import { describe, it, expect } from 'vitest'
import { ingredientName, itemsFromIngredients, listAsText, STORES } from '../shopping.js'

describe('ingredientName', () => {
  it.each([
    ['2 cups cooked basmati rice, rinsed', 'Cooked basmati rice'],
    ['1 tbsp olive oil', 'Olive oil'],
    ['200g paneer (cubed)', 'Paneer'],
    ['1/2 tsp turmeric', 'Turmeric'],
    ['3 cloves garlic, minced', 'Garlic'],
    ['1 can of coconut milk', 'Coconut milk'],
    ['½ cup yogurt', 'Yogurt'],
    ['1 large onion', 'Onion'],
    ['Salt to taste', 'Salt'],
    ['spinach', 'Spinach'],
  ])('%s -> %s', (line, name) => {
    expect(ingredientName(line)).toBe(name)
  })
})

describe('itemsFromIngredients', () => {
  it('dedupes, skips staples, and skips pantry items', () => {
    const lines = ['2 cups rice', '1 cup rice', '1 tsp salt', '2 eggs', '100g spinach', '1 lemon']
    expect(itemsFromIngredients(lines, ['eggs', 'spinach'])).toEqual(['Rice', 'Lemon'])
  })
})

describe('listAsText', () => {
  it('lists open items before checked ones', () => {
    const text = listAsText([{ name: 'Milk', checked: true }, { name: 'Rice', checked: false }])
    expect(text).toBe('Ruchi shopping list\n\n[ ] Rice\n[x] Milk\n')
  })
})

describe('STORES', () => {
  it('builds encoded search links', () => {
    for (const s of STORES) expect(s.url('red chilli & garlic')).toContain('red%20chilli%20%26%20garlic')
  })
})
