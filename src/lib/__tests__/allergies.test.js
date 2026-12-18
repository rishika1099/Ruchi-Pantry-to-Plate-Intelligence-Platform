import { expect, it } from 'vitest'
import { allergyMatches } from '../allergies.js'

it('shows only selected allergens and keeps possible traces separate', () => {
  expect(allergyMatches({ allergens: 'milk, nuts, soybeans', traces: 'peanuts, eggs' },
    ['Tree nuts', 'Soy', 'Peanuts'])).toEqual({ reported: ['Tree nuts', 'Soy'], traces: ['Peanuts'], mentions: [] })
})

it('flags ingredient mentions without upgrading them to reported allergens', () => {
  expect(allergyMatches({ ingredients: 'WHEY, tahini, SOYA', traces: 'milk' }, ['Milk', 'Sesame', 'Soy']))
    .toEqual({ reported: [], traces: ['Milk'], mentions: ['Milk (WHEY)', 'Soy (SOYA)', 'Sesame (tahini)'] })
})

it('does not confuse peanuts with tree nuts or gluten with wheat', () => {
  expect(allergyMatches({ allergens: 'peanuts, gluten' }, ['Tree nuts', 'Wheat']).reported).toEqual([])
})

it('keeps missing data and cleared selections free of inferred matches', () => {
  const empty = { reported: [], traces: [], mentions: [] }
  expect(allergyMatches({}, ['Eggs'])).toEqual(empty)
  expect(allergyMatches({ allergens: 'milk' }, [])).toEqual(empty)
})
