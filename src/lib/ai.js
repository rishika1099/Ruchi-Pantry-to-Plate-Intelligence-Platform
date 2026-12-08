// Talks to the Netlify serverless function. Falls back to a local generator
// so the app is always usable (offline, no API key, local dev without functions).

const ENDPOINT = '/.netlify/functions/recipe'

const EMOJI_BY_WORD = [
  [/(pasta|noodle|ramen|spaghetti)/i, '🍝'],
  [/(salad|bowl|greens)/i, '🥗'],
  [/(egg|omelet|scramble)/i, '🍳'],
  [/(chicken|poultry)/i, '🍗'],
  [/(beef|steak|burger)/i, '🥩'],
  [/(fish|salmon|tuna|seafood)/i, '🐟'],
  [/(soup|stew|broth)/i, '🍲'],
  [/(rice|biryani|fried rice)/i, '🍚'],
  [/(taco|burrito|mexican)/i, '🌮'],
  [/(pizza)/i, '🍕'],
  [/(curry|masala|dal)/i, '🍛'],
  [/(cake|dessert|sweet|cookie)/i, '🍰'],
  [/(smoothie|juice|drink)/i, '🥤'],
  [/(pancake|waffle|breakfast)/i, '🥞'],
]

function pickEmoji(text = '') {
  for (const [re, e] of EMOJI_BY_WORD) if (re.test(text)) return e
  return '🍽️'
}

function uid(prefix = 'r') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

// ---- local fallback generators -------------------------------------------

function localFromVideo(url, notes) {
  const hint = (notes || url || '').toString()
  const titleSeed = notes?.trim()
    ? notes.split(/[.\n]/)[0].slice(0, 48)
    : 'Recipe from Video'
  const emoji = pickEmoji(hint)
  return {
    id: uid(),
    title: titleSeed.replace(/\b\w/g, c => c.toUpperCase()),
    emoji,
    cuisine: 'Inferred',
    difficulty: 'Medium',
    minutes: 30,
    servings: 2,
    calories: 480,
    macros: { protein: 24, carbs: 45, fat: 20 },
    tags: ['From Video', 'AI Draft'],
    ingredients: [
      'Main ingredient shown in the video',
      'Aromatics (onion, garlic, ginger)',
      'Oil or butter for cooking',
      'Seasoning: salt, pepper, spices to taste',
      'Fresh herbs to finish',
    ],
    steps: [
      'Prep and measure all ingredients seen in the clip (mise en place).',
      'Heat the pan and cook the aromatics until fragrant.',
      'Add the main ingredient and cook through, following the video timing.',
      'Season and adjust to taste.',
      'Plate and finish with fresh herbs.',
    ],
    note: 'Demo draft. Connect an OpenAI key to extract the exact recipe from the video.',
    source: url || 'Video import',
  }
}

function localFromPantry(ingredients) {
  const list = ingredients.map(i => i.toLowerCase())
  const has = (w) => list.some(i => i.includes(w))
  const ideas = []

  if (has('egg')) ideas.push({ title: 'Quick Veggie Scramble', emoji: '🍳', cal: 310, base: ['eggs'] })
  if (has('tomato') || has('quinoa') || has('feta')) ideas.push({ title: 'Fresh Grain Bowl', emoji: '🥗', cal: 420, base: ['quinoa', 'tomatoes'] })
  if (has('rice')) ideas.push({ title: 'Garden Fried Rice', emoji: '🍚', cal: 460, base: ['rice'] })
  if (has('pasta') || has('noodle')) ideas.push({ title: 'Pantry Pasta', emoji: '🍝', cal: 540, base: ['pasta'] })
  if (has('chicken')) ideas.push({ title: 'Simple Seared Chicken', emoji: '🍗', cal: 520, base: ['chicken'] })
  while (ideas.length < 3) {
    ideas.push({ title: 'Chef’s Improv Plate', emoji: '🍲', cal: 400, base: list.slice(0, 3) })
  }

  return ideas.slice(0, 4).map(idea => ({
    id: uid(),
    title: idea.title,
    emoji: idea.emoji,
    cuisine: 'Pantry',
    difficulty: 'Easy',
    minutes: 20,
    servings: 2,
    calories: idea.cal,
    macros: { protein: 20, carbs: 40, fat: 15 },
    tags: ['Pantry Match', 'AI Draft'],
    matched: list.filter(i => idea.base.some(b => i.includes(b))).length || Math.min(3, list.length),
    haveCount: list.length,
    ingredients: [...new Set([...idea.base, ...list])].slice(0, 8),
    steps: [
      'Gather the matched ingredients from your pantry.',
      'Prep, season, and cook the main components.',
      'Combine, taste, and adjust seasoning.',
      'Plate and enjoy.',
    ],
    note: 'Demo match. Connect an OpenAI key for precise, ranked suggestions.',
    source: 'Pantry engine',
  }))
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const SLOTS = [
  { slot: 'Breakfast', emoji: '🍳', minutes: 12, calories: 360, macros: { protein: 22, carbs: 34, fat: 14 } },
  { slot: 'Lunch', emoji: '🥗', minutes: 20, calories: 540, macros: { protein: 34, carbs: 52, fat: 20 } },
  { slot: 'Dinner', emoji: '🍲', minutes: 30, calories: 620, macros: { protein: 38, carbs: 58, fat: 22 } },
]

// Local fallback: a sensible rotating plan from the pantry so the feature is
// usable without an API key.
function localMealPlan(ingredients = [], goal = {}) {
  // Scale the template meals so each day lands on the user's calorie target.
  const templateDay = SLOTS.reduce((a, s) => a + s.calories, 0)
  const k = goal.calories > 0 ? goal.calories / templateDay : 1
  const scale = n => Math.round(n * k)
  const base = ingredients.length ? ingredients : ['eggs', 'rice', 'vegetables', 'chicken']
  const titles = {
    Breakfast: ['Veggie Scramble', 'Overnight Oats', 'Avocado Toast', 'Greek Yogurt Bowl', 'Banana Pancakes', 'Spinach Omelette', 'Berry Smoothie'],
    Lunch: ['Grain Power Bowl', 'Pantry Stir Fry', 'Hearty Soup', 'Wrap & Salad', 'Rice & Beans', 'Pasta Primavera', 'Buddha Bowl'],
    Dinner: ['Seared Protein Plate', 'Curry & Rice', 'Roasted Veg Tray', 'Comfort Pasta', 'Tacos Night', 'Grilled Bowl', 'One Pot Stew'],
  }
  return DAYS.map((day, di) => ({
    day,
    meals: SLOTS.map(s => ({
      slot: s.slot,
      title: titles[s.slot][di % 7],
      emoji: s.emoji,
      minutes: s.minutes,
      calories: scale(s.calories),
      macros: { protein: scale(s.macros.protein), carbs: scale(s.macros.carbs), fat: scale(s.macros.fat) },
      ingredients: [...new Set([...base.slice(0, 3), 'salt, pepper, oil'])],
    })),
  }))
}

// ---- public API -----------------------------------------------------------

async function callFn(payload) {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!res.ok) throw new Error(`fn ${res.status}`)
  return res.json()
}

export async function recipeFromVideo(url, notes) {
  try {
    const data = await callFn({ mode: 'video', url, notes })
    const r = data.recipe
    return { ...r, id: r.id || uid(), emoji: r.emoji || pickEmoji(r.title), source: url || 'Video import' }
  } catch {
    return localFromVideo(url, notes)
  }
}

export async function recipesFromPantry(ingredients, prefs) {
  try {
    const data = await callFn({ mode: 'pantry', ingredients, prefs })
    return (data.recipes || []).map(r => ({ ...r, id: r.id || uid(), emoji: r.emoji || pickEmoji(r.title) }))
  } catch {
    return localFromPantry(ingredients)
  }
}

export async function weeklyMealPlan(ingredients, goal, prefs) {
  let days
  try {
    const data = await callFn({ mode: 'mealplan', ingredients, goal, prefs })
    days = Array.isArray(data.days) && data.days.length ? data.days : localMealPlan(ingredients, goal)
  } catch {
    days = localMealPlan(ingredients, goal)
  }
  // Normalise: ensure ids and emojis so the UI can key and render safely.
  return days.slice(0, 7).map((d, di) => ({
    day: d.day || DAYS[di] || `Day ${di + 1}`,
    meals: (d.meals || []).map(m => ({
      ...m,
      id: uid('m'),
      emoji: m.emoji || pickEmoji(m.title),
      macros: m.macros || { protein: 0, carbs: 0, fat: 0 },
      ingredients: Array.isArray(m.ingredients) ? m.ingredients : [],
    })),
  }))
}
