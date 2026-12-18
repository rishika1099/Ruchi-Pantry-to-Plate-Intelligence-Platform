// Database tags and English ingredient mentions are separate evidence.
// Never infer absence from a missing tag or an unrecognized ingredient.
const terms = {
  Milk: /\b(milk|dairy|whey|casein(?:ates?)?|lactose|buttermilk|ghee|cheese|yogurt|yoghurt|cream|paneer|butter)\b/i,
  Eggs: /\b(eggs?|albumen|eggwhite|yolks?)\b/i,
  Peanuts: /\b(peanuts?|groundnuts?|arachis)\b/i,
  'Tree nuts': /\b(nuts?|almonds?|hazelnuts?|walnuts?|pecans?|cashews?|pistachios?|macadamias?|brazil nuts?)\b/i,
  Soy: /\b(soy|soya|soybeans?|soya beans?|tofu|edamame|tempeh)\b/i,
  Wheat: /\b(wheat|durum|spelt|semolina|farro|atta|maida)\b/i,
  Gluten: /\b(gluten|wheat|barley|rye|spelt|durum|semolina|triticale)\b/i,
  Sesame: /\b(sesame|tahini|gingelly)\b/i,
  Fish: /\b(fish|salmon|tuna|cod|anchovy|anchovies|sardines?|haddock)\b/i,
  Crustaceans: /\b(crustaceans?|shrimp|prawns?|lobsters?|crabs?|crayfish)\b/i,
  Molluscs: /\b(mollus[ck]s?|clams?|mussels?|oysters?|scallops?|squid|octopus)\b/i,
  Mustard: /\bmustard\b/i,
  Celery: /\b(celery|celeriac)\b/i,
  Lupin: /\blupines?\b|\blupins?\b/i,
  Sulphites: /\b(sulphites?|sulfites?|sulphur dioxide|sulfur dioxide)\b/i,
}

export const allergyOptions = Object.keys(terms)

export function allergyMatches(product, preferences) {
  const selected = allergyOptions.filter(name => preferences.includes(name))
  const reported = selected.filter(name => terms[name].test(product.allergens))
  const traces = selected.filter(name => terms[name].test(product.traces))
  const mentions = selected.flatMap(name => {
    if (reported.includes(name)) return []
    const hit = product.ingredients?.match(terms[name])
    return hit ? [name + ' (' + hit[0] + ')'] : []
  })
  return { reported, traces, mentions }
}
