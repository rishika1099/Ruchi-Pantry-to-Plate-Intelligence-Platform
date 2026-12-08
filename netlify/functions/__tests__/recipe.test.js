import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { generateKeyPairSync, createVerify } from 'node:crypto'
import { handler, resetTokenCache } from '../recipe.js'

const ENV_KEYS = ['OPENAI_API_KEY', 'GOOGLE_SERVICE_ACCOUNT_JSON']

function post(body) {
  return { httpMethod: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }
}

// OpenAI-shaped success response.
const openai = payload => ({
  ok: true,
  json: async () => ({ choices: [{ message: { content: JSON.stringify(payload) } }] }),
})

// Vertex Gemini-shaped success response (with a thought part that must be ignored).
const gemini = payload => ({
  ok: true,
  json: async () => ({
    candidates: [{ content: { parts: [{ thought: true, text: 'thinking...' }, { text: JSON.stringify(payload) }] } }],
  }),
})

const tokenResponse = { ok: true, json: async () => ({ access_token: 'ya29.test', expires_in: 3600 }) }

// Route mocked fetches by URL: token exchange vs. model call.
const vertexFetch = modelResponse => vi.spyOn(globalThis, 'fetch').mockImplementation(async url =>
  String(url).includes('oauth2.googleapis.com') ? tokenResponse : modelResponse)

// A throwaway service account, generated per test run.
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const serviceAccount = {
  type: 'service_account',
  project_id: 'ruchi-test',
  private_key_id: 'kid-1',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  client_email: 'ruchi-recipe@ruchi-test.iam.gserviceaccount.com',
  token_uri: 'https://oauth2.googleapis.com/token',
}

const SALMON = {
  title: 'Lemon Garlic Salmon', emoji: '🐟', cuisine: 'Mediterranean',
  difficulty: 'Easy', minutes: 25, servings: 2, calories: 480,
  macros: { protein: 38, carbs: 12, fat: 30 }, tags: ['quick', 'high-protein'],
  ingredients: ['2 salmon fillets', '1 lemon'], steps: ['Sear', 'Bake'], note: 'Weeknight friendly.',
}

describe('recipe serverless function', () => {
  let saved
  beforeEach(() => {
    saved = Object.fromEntries(ENV_KEYS.map(k => [k, process.env[k]]))
    for (const k of ENV_KEYS) delete process.env[k]
  })
  afterEach(() => {
    for (const k of ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k]
      else process.env[k] = saved[k]
    }
    vi.restoreAllMocks()
  })

  it('rejects non-POST requests with 405', async () => {
    const res = await handler({ httpMethod: 'GET' })
    expect(res.statusCode).toBe(405)
  })

  it('returns 400 on invalid JSON', async () => {
    const res = await handler({ httpMethod: 'POST', body: '{not json' })
    expect(res.statusCode).toBe(400)
  })

  it('returns 400 on an unknown mode', async () => {
    process.env.OPENAI_API_KEY = 'sk-test'
    const res = await handler(post({ mode: 'nope' }))
    expect(res.statusCode).toBe(400)
  })

  it('returns 502 with "no-key" when no provider is configured (client falls back)', async () => {
    const res = await handler(post({ mode: 'video', notes: 'salmon' }))
    expect(res.statusCode).toBe(502)
    expect(JSON.parse(res.body).error).toContain('no-key')
  })

  describe('OpenAI provider', () => {
    beforeEach(() => { process.env.OPENAI_API_KEY = 'sk-test' })

    it('returns a structured recipe on success', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(openai(SALMON))
      const res = await handler(post({ mode: 'video', notes: 'salmon' }))
      expect(res.statusCode).toBe(200)
      expect(JSON.parse(res.body).recipe.title).toBe('Lemon Garlic Salmon')
      expect(globalThis.fetch).toHaveBeenCalledOnce()
      expect(globalThis.fetch.mock.calls[0][0]).toContain('api.openai.com')
    })

    it('returns 502 when OpenAI errors out', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false, status: 500, text: async () => 'boom' })
      const res = await handler(post({ mode: 'video', notes: 'x' }))
      expect(res.statusCode).toBe(502)
    })
  })

  describe('Vertex Gemini provider', () => {
    beforeEach(() => {
      process.env.GOOGLE_SERVICE_ACCOUNT_JSON = JSON.stringify(serviceAccount)
      process.env.OPENAI_API_KEY = 'sk-should-not-be-used'
      resetTokenCache()
    })

    it('signs a valid JWT, exchanges it for a token, and calls Vertex', async () => {
      const fetch = vertexFetch(gemini(SALMON))
      const res = await handler(post({ mode: 'video', notes: 'salmon' }))
      expect(res.statusCode).toBe(200)
      expect(JSON.parse(res.body).recipe.title).toBe('Lemon Garlic Salmon')

      // Token exchange: an RS256 JWT signed by the service account key.
      const [tokenUrl, tokenInit] = fetch.mock.calls[0]
      expect(tokenUrl).toBe('https://oauth2.googleapis.com/token')
      const assertion = new URLSearchParams(tokenInit.body).get('assertion')
      const [h, c, sig] = assertion.split('.')
      const claims = JSON.parse(Buffer.from(c, 'base64url').toString())
      expect(claims.iss).toBe(serviceAccount.client_email)
      expect(claims.scope).toContain('cloud-platform')
      const ok = createVerify('RSA-SHA256').update(`${h}.${c}`).verify(publicKey, Buffer.from(sig, 'base64url'))
      expect(ok).toBe(true)

      // Model call: Vertex endpoint for the key's project, bearer token, JSON output.
      const [modelUrl, modelInit] = fetch.mock.calls.at(-1)
      expect(modelUrl).toContain('aiplatform.googleapis.com/v1/projects/ruchi-test/locations/global/publishers/google/models/')
      expect(modelInit.headers.Authorization).toBe('Bearer ya29.test')
      const sent = JSON.parse(modelInit.body)
      expect(sent.generationConfig.responseMimeType).toBe('application/json')
      expect(sent.generationConfig.maxOutputTokens).toBeGreaterThan(0)
    })

    it('accepts base64-encoded credentials', async () => {
      process.env.GOOGLE_SERVICE_ACCOUNT_JSON = Buffer.from(JSON.stringify(serviceAccount)).toString('base64')
      vertexFetch(gemini(SALMON))
      const res = await handler(post({ mode: 'video', notes: 'salmon' }))
      expect(res.statusCode).toBe(200)
    })

    it('reuses the access token across requests', async () => {
      const fetch = vertexFetch(gemini(SALMON))
      await handler(post({ mode: 'video', notes: 'a' }))
      await handler(post({ mode: 'video', notes: 'b' }))
      const tokenCalls = fetch.mock.calls.filter(([u]) => String(u).includes('oauth2'))
      expect(tokenCalls).toHaveLength(1)
    })

    it('returns 502 when Vertex errors out', async () => {
      vertexFetch({ ok: false, status: 429, text: async () => 'quota' })
      const res = await handler(post({ mode: 'video', notes: 'x' }))
      expect(res.statusCode).toBe(502)
      expect(JSON.parse(res.body).error).toContain('vertex 429')
    })
  })

  describe('pantry mode', () => {
    beforeEach(() => { process.env.OPENAI_API_KEY = 'sk-test' })

    it('injects haveCount into pantry recipes', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(openai({
        recipes: ['Omelette', 'Frittata', 'Scramble'].map(title => ({ title })),
      }))
      const res = await handler(post({ mode: 'pantry', ingredients: ['eggs', 'cheese', 'spinach'] }))
      expect(res.statusCode).toBe(200)
      const { recipes } = JSON.parse(res.body)
      expect(recipes[0].haveCount).toBe(3)
    })

    it('tops up to 4 recipes when the model returns fewer than 3', async () => {
      const fetch = vi.spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce(openai({ recipes: [{ title: 'Omelette' }, { title: 'Frittata' }] }))
        .mockResolvedValueOnce(openai({ recipes: [{ title: 'Frittata' }, { title: 'Shakshuka' }, { title: 'Egg Fried Rice' }] }))
      const res = await handler(post({ mode: 'pantry', ingredients: ['eggs'] }))
      const titles = JSON.parse(res.body).recipes.map(r => r.title)
      expect(fetch).toHaveBeenCalledTimes(2)
      expect(titles).toEqual(['Omelette', 'Frittata', 'Shakshuka', 'Egg Fried Rice'])
      // The follow-up asks for the missing count and excludes existing titles.
      const followUp = JSON.parse(fetch.mock.calls[1][1].body).messages[1].content
      expect(followUp).toContain('exactly 2 more')
      expect(followUp).toContain('Omelette; Frittata')
    })

    it('does not make a second call when 3 or more recipes come back', async () => {
      const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(openai({
        recipes: ['A', 'B', 'C', 'D', 'E'].map(title => ({ title })),
      }))
      const res = await handler(post({ mode: 'pantry', ingredients: ['eggs'] }))
      expect(fetch).toHaveBeenCalledOnce()
      expect(JSON.parse(res.body).recipes).toHaveLength(4)
    })

    it('caps the ingredient list sent to the model', async () => {
      const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(openai({ recipes: [{}, {}, {}] }))
      const many = Array.from({ length: 200 }, (_, i) => `item${i}`)
      const res = await handler(post({ mode: 'pantry', ingredients: many }))
      expect(JSON.parse(res.body).recipes[0].haveCount).toBe(40)
      expect(JSON.parse(fetch.mock.calls[0][1].body).messages[1].content).not.toContain('item40')
    })
  })

  describe('meal plan mode', () => {
    beforeEach(() => { process.env.OPENAI_API_KEY = 'sk-test' })

    it('returns at most 7 days and passes goals to the model', async () => {
      const day = d => ({ day: d, meals: [{ slot: 'Breakfast', title: 'Oats', calories: 400 }] })
      const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(openai({
        days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Extra'].map(day),
      }))
      const res = await handler(post({
        mode: 'mealplan', ingredients: ['rice'], goal: { calories: 1840, protein: 120, carbs: 220, fat: 65 },
      }))
      expect(res.statusCode).toBe(200)
      expect(JSON.parse(res.body).days).toHaveLength(7)
      const prompt = JSON.parse(fetch.mock.calls[0][1].body).messages[1].content
      expect(prompt).toContain('1840 calories')
      expect(prompt).toContain('120g protein')
    })

    it('returns an empty list when the model sends no days', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(openai({}))
      const res = await handler(post({ mode: 'mealplan' }))
      expect(JSON.parse(res.body).days).toEqual([])
    })
  })

  it('removes em and en dashes from model output', async () => {
    process.env.OPENAI_API_KEY = 'sk-test'
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(openai({
      ...SALMON, note: 'Bright \u2014 and quick', steps: ['Bake 10\u201312 minutes'],
    }))
    const { recipe } = JSON.parse((await handler(post({ mode: 'video', notes: 'salmon' }))).body)
    expect(recipe.note).toBe('Bright, and quick')
    expect(recipe.steps[0]).toBe('Bake 10-12 minutes')
  })
})
