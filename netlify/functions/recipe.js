// Ruchi recipe intelligence (server-side AI).
//
// Provider order:
//   1. Gemini on Vertex AI, when GOOGLE_SERVICE_ACCOUNT_JSON is set (a service
//      account key, raw JSON or base64). Auth is a signed JWT exchanged for an
//      access token, using only node:crypto, so there are no extra dependencies.
//   2. OpenAI, when OPENAI_API_KEY is set.
//   3. Neither: return 502 "no-key" so the client falls back to its local
//      generator and the app stays usable.
// Secrets are read from the environment only and are never sent to the browser.

import { createSign } from 'node:crypto'

const OPENAI_MODEL = 'gpt-4o-mini'
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3-flash-preview'
const VERTEX_LOCATION = process.env.VERTEX_LOCATION || 'global'
// Gemini 3 thinking level (MINIMAL, LOW, MEDIUM or HIGH). MINIMAL keeps a full
// 7 day plan around 12 s, well under the function timeout.
const GEMINI_THINKING = process.env.GEMINI_THINKING || 'MINIMAL'

// The endpoint is public, so cap what one request can cost.
const MAX_NOTES = 600
const MAX_URL = 500
const MAX_INGREDIENTS = 40
const MAX_INGREDIENT_LEN = 60
const MAX_PREFS = 200
const OUTPUT_TOKENS = { video: 4096, pantry: 8192, mealplan: 12288 }

const NO_DASHES = 'Never use em dashes (\u2014) or en dashes (\u2013) in any text; use commas, colons, hyphens, or periods instead.'

const RECIPE_FIELDS = `      "title": string,
      "emoji": string (single food emoji),
      "cuisine": string,
      "difficulty": "Easy" | "Medium" | "Hard",
      "minutes": number,
      "servings": number,
      "calories": number (per serving),
      "macros": { "protein": number, "carbs": number, "fat": number } (grams per serving; protein*4 + carbs*4 + fat*9 should be close to calories),`

const VIDEO_SYSTEM = `You are Ruchi, a culinary intelligence that turns cooking videos into precise, structured recipes.
Given a video URL and/or a dish description, infer the most likely recipe.
Return STRICT JSON only, no prose, matching exactly this shape:
{
${RECIPE_FIELDS}
      "tags": string[] (2-4 short tags),
      "ingredients": string[] (with quantities),
      "steps": string[] (clear, ordered),
      "note": string (one short line of context)
}
${NO_DASHES}`

const PANTRY_SYSTEM = `You are Ruchi's Pantry-to-Plate engine. Given a list of ingredients a user has, propose exactly 4 distinct, realistic recipes they can make right now, ranked by how much they can make with what they have.
Always return 4 recipes, even when the pantry is small: assume common staples (salt, pepper, oil, water) and allow a few extra ingredients.
Return STRICT JSON only, no prose, matching exactly this shape:
{
  "recipes": [
    {
${RECIPE_FIELDS}
      "tags": string[],
      "matched": number (how many of the user's ingredients this uses),
      "haveCount": number (total ingredients the user listed),
      "ingredients": string[],
      "steps": string[],
      "note": string
    }
  ]
}
${NO_DASHES}`

const MEALPLAN_SYSTEM = `You are Ruchi's weekly meal planner. Given a user's pantry, daily calorie and macro goals, and dietary preferences, design a balanced 7 day plan.
Favor ingredients the user already has, keep variety across the week, and aim each day's total near the calorie and macro targets.
Return STRICT JSON only, no prose, matching exactly this shape:
{
  "days": [
    {
      "day": string (e.g. "Monday"),
      "meals": [
        {
          "slot": "Breakfast" | "Lunch" | "Dinner",
          "title": string,
          "emoji": string (single food emoji),
          "minutes": number,
          "calories": number,
          "macros": { "protein": number, "carbs": number, "fat": number },
          "ingredients": string[] (short, with rough quantities)
        }
      ]
    }
  ]
}
Provide exactly 7 days, Monday to Sunday, each with exactly 3 meals (Breakfast, Lunch, Dinner).
${NO_DASHES}`

// ---- providers -----------------------------------------------------------

function googleCreds() {
  if (process.env.VERTEX_PROJECT_ID) return { project_id: process.env.VERTEX_PROJECT_ID, attached: true }
  const raw = (process.env.GOOGLE_SERVICE_ACCOUNT_JSON || '').trim()
  if (!raw) return null
  const text = raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8')
  const c = JSON.parse(text)
  if (!c.client_email || !c.private_key || !c.project_id) throw new Error('bad-google-credentials')
  return c
}

function provider() {
  if (process.env.VERTEX_PROJECT_ID || process.env.GOOGLE_SERVICE_ACCOUNT_JSON) return 'vertex'
  if (process.env.OPENAI_API_KEY) return 'openai'
  throw new Error('no-key')
}

const b64url = buf => Buffer.from(buf).toString('base64url')

// Access tokens last an hour; reuse one across warm invocations.
let cachedToken = null // { token, exp, email }

async function googleAccessToken(creds) {
  const now = Math.floor(Date.now() / 1000)
  if (cachedToken && cachedToken.email === creds.client_email && cachedToken.exp - 60 > now) {
    return cachedToken.token
  }
  if (creds.attached) {
    const res = await fetch('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token', {
      headers: { 'Metadata-Flavor': 'Google' }, signal: AbortSignal.timeout(4000),
    })
    if (!res.ok) throw new Error('runtime identity unavailable')
    const data = await res.json()
    if (!data.access_token) throw new Error('runtime token unavailable')
    cachedToken = { token: data.access_token, exp: now + data.expires_in }
    return cachedToken.token
  }
  const tokenUri = creds.token_uri || 'https://oauth2.googleapis.com/token'
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: creds.private_key_id }))
  const claims = b64url(JSON.stringify({
    iss: creds.client_email,
    scope: 'https://www.googleapis.com/auth/cloud-platform',
    aud: tokenUri,
    iat: now,
    exp: now + 3600,
  }))
  const signer = createSign('RSA-SHA256')
  signer.update(`${header}.${claims}`)
  const assertion = `${header}.${claims}.${b64url(signer.sign(creds.private_key))}`

  const res = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
  })
  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    throw new Error(`google-auth ${res.status} ${detail.slice(0, 200)}`)
  }
  const data = await res.json()
  if (!data.access_token) throw new Error('google-auth empty')
  cachedToken = { token: data.access_token, exp: now + (data.expires_in || 3600), email: creds.client_email }
  return data.access_token
}

// Test hook: forget the cached access token.
export function resetTokenCache() { cachedToken = null }

async function chatVertex(system, user, maxTokens) {
  const creds = googleCreds()
  const token = await googleAccessToken(creds)
  const host = VERTEX_LOCATION === 'global' ? 'aiplatform.googleapis.com' : `${VERTEX_LOCATION}-aiplatform.googleapis.com`
  const url = `https://${host}/v1/projects/${creds.project_id}/locations/${VERTEX_LOCATION}/publishers/google/models/${GEMINI_MODEL}:generateContent`

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: user }] }],
      generationConfig: {
        temperature: 0.7,
        responseMimeType: 'application/json',
        maxOutputTokens: maxTokens,
        thinkingConfig: { thinkingLevel: GEMINI_THINKING },
      },
    }),
  })
  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    throw new Error(`vertex ${res.status} ${detail.slice(0, 200)}`)
  }
  const data = await res.json()
  const parts = data.candidates?.[0]?.content?.parts || []
  const content = parts.filter(p => !p.thought && typeof p.text === 'string').map(p => p.text).join('')
  if (!content) throw new Error(`empty ${data.candidates?.[0]?.finishReason || ''}`.trim())
  return parseJson(content)
}

async function chatOpenAI(system, user, maxTokens) {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: OPENAI_MODEL,
      temperature: 0.7,
      max_tokens: maxTokens,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  })
  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    throw new Error(`openai ${res.status} ${detail.slice(0, 200)}`)
  }
  const data = await res.json()
  const content = data.choices?.[0]?.message?.content
  if (!content) throw new Error('empty')
  return parseJson(content)
}

async function chat(system, user, maxTokens = 4096) {
  const p = provider()
  const out = p === 'vertex'
    ? await chatVertex(system, user, maxTokens)
    : await chatOpenAI(system, user, maxTokens)
  return scrubDashes(out)
}

// ---- helpers ---------------------------------------------------------------

function parseJson(text) {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  return JSON.parse(t)
}

// Enforce the house style on whatever the model returns.
function scrubDashes(v) {
  if (typeof v === 'string') return v.replace(/\s*\u2014\s*/g, ', ').replace(/\u2013/g, '-')
  if (Array.isArray(v)) return v.map(scrubDashes)
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, scrubDashes(x)]))
  }
  return v
}

const clip = (s, n) => String(s ?? '').slice(0, n)

function cleanIngredients(list) {
  return (Array.isArray(list) ? list : [])
    .map(i => clip(i, MAX_INGREDIENT_LEN).trim())
    .filter(Boolean)
    .slice(0, MAX_INGREDIENTS)
}

const num = (x, fallback) => (Number.isFinite(Number(x)) && Number(x) > 0 ? Math.round(Number(x)) : fallback)

// Pantry mode promises 3 to 4 recipes. If the model returns fewer, ask once
// more for the missing ones (excluding titles we already have), then cap at 4.
async function pantryRecipes(prompt) {
  const first = await chat(PANTRY_SYSTEM, prompt, OUTPUT_TOKENS.pantry)
  let recipes = Array.isArray(first.recipes) ? first.recipes : []
  if (recipes.length < 3) {
    const need = 4 - recipes.length
    const have = recipes.map(r => r.title).filter(Boolean)
    const more = await chat(
      PANTRY_SYSTEM,
      `${prompt}\nReturn exactly ${need} more recipes${have.length ? `, all different from: ${have.join('; ')}` : ''}.`,
      OUTPUT_TOKENS.pantry,
    ).catch(() => ({ recipes: [] }))
    const seen = new Set(have.map(t => t.toLowerCase()))
    for (const r of Array.isArray(more.recipes) ? more.recipes : []) {
      const key = String(r.title || '').toLowerCase()
      if (key && !seen.has(key)) { seen.add(key); recipes.push(r) }
    }
  }
  return recipes.slice(0, 4)
}

// ---- handler ---------------------------------------------------------------

export async function handler(event) {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' }
  }

  let body
  try {
    body = JSON.parse(event.body || '{}')
  } catch {
    return { statusCode: 400, body: 'Invalid JSON' }
  }
  if (!body || typeof body !== 'object') return { statusCode: 400, body: 'Invalid JSON' }

  const prefs = body.prefs ? `Dietary preferences: ${clip(body.prefs, MAX_PREFS)}.` : ''

  try {
    if (body.mode === 'video') {
      const prompt = [
        body.url ? `Video URL: ${clip(body.url, MAX_URL)}` : 'No video URL provided.',
        body.notes ? `Dish description / notes: ${clip(body.notes, MAX_NOTES)}` : '',
        'Produce the single most likely recipe for this dish.',
      ]
        .filter(Boolean)
        .join('\n')
      const recipe = await chat(VIDEO_SYSTEM, prompt, OUTPUT_TOKENS.video)
      return json({ recipe })
    }

    if (body.mode === 'pantry') {
      const ingredients = cleanIngredients(body.ingredients)
      const prompt = `Ingredients on hand: ${ingredients.join(', ') || '(none)'}. ${prefs}`.trim()
      const recipes = (await pantryRecipes(prompt)).map(r => ({
        haveCount: ingredients.length,
        ...r,
      }))
      return json({ recipes })
    }

    if (body.mode === 'mealplan') {
      const ingredients = cleanIngredients(body.ingredients)
      const goal = body.goal && typeof body.goal === 'object' ? body.goal : {}
      const prompt = [
        `Pantry on hand: ${ingredients.join(', ') || '(little to nothing)'}.`,
        `Daily targets: ${num(goal.calories, 2000)} calories, ${num(goal.protein, 120)}g protein, ${num(goal.carbs, 220)}g carbs, ${num(goal.fat, 65)}g fat.`,
        prefs,
        'Design the 7 day plan now.',
      ].filter(Boolean).join('\n')
      const out = await chat(MEALPLAN_SYSTEM, prompt, OUTPUT_TOKENS.mealplan)
      return json({ days: Array.isArray(out.days) ? out.days.slice(0, 7) : [] })
    }

    return { statusCode: 400, body: 'Unknown mode' }
  } catch (err) {
    // Signal the client to use its local fallback.
    return {
      statusCode: 502,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: String(err.message || err) }),
    }
  }
}

function json(payload) {
  return {
    statusCode: 200,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }
}
