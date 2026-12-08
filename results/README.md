# Ruchi: Evaluation & Test Results

This folder holds the end-to-end evaluation evidence for **Ruchi** (రుచి, Telugu for *taste*), the
pantry-to-plate food-intelligence platform. Everything here was produced by running the project's own
harnesses against the real code path: no estimates, no hand-waving.

| Area | Tool | Result file | Headline |
|------|------|-------------|----------|
| LLM output quality | `eval/llm_eval.mjs` | [`llm-eval.txt`](./llm-eval.txt) | 100% valid JSON & schema, 1.1% mean macro error, pantry count 100% |
| Backend correctness | Vitest | [`unit-tests.txt`](./unit-tests.txt) | 30/30 passing |
| Dependency security | `npm audit` | [`security-audit.txt`](./security-audit.txt) | 0 vulnerabilities |
| Bundle / delivery | Vite build | [`bundle-analysis.txt`](./bundle-analysis.txt) | 122 KB gzip landing chunk |

---

## 1. LLM Evaluation

The recipe generator is an LLM (Gemini `gemini-3-flash-preview` on Google Cloud Vertex AI, with OpenAI
`gpt-4o-mini` as a fallback provider) wrapped in a serverless function that forces structured JSON output.
The risk with any LLM feature is that it *mostly* works but silently degrades: malformed JSON, missing
fields, nonsensical nutrition, or style violations. The harness in
[`../eval/llm_eval.mjs`](../eval/llm_eval.mjs) turns those risks into measurable pass/fail metrics.

### Methodology

- **14 requests** across all three product modes:
  - **8 video cases**: single-recipe prompts (e.g. *"thai green curry with chicken and basil"*).
  - **4 pantry cases**: ingredient lists that should yield 3 to 4 matching recipes.
  - **2 meal plan cases**: a pantry, daily calorie and macro targets, and a diet preference.
- Each returned recipe (**24 total**) is scored independently, and each plan is checked for shape and
  calorie targeting:

| Metric | What it checks | Why it matters |
|--------|----------------|----------------|
| **JSON valid** | Response body parses as JSON | A parse failure breaks the entire UI |
| **Schema complete + typed** | All 11 required fields present with correct types (`title`, `emoji`, `cuisine`, `difficulty`, `minutes`, `servings`, `calories`, `tags`, `ingredients`, `steps`, `note`) + `macros{protein,carbs,fat}` | Missing/mistyped fields cause render crashes |
| **Difficulty enum** | `difficulty ∈ {Easy, Medium, Hard}` | Drives UI badges and filtering |
| **Dash style** | No em dash (U+2014) or en dash (U+2013) anywhere in the output | Project style rule (they look machine-generated) |
| **Macro→calorie plausibility** | `protein×4 + carbs×4 + fat×9` vs stated `calories`, relative error | Catches physically impossible nutrition |
| **Pantry constraints** | List size 3 to 4, and `matched ≤ ingredients supplied` | Validates the pantry-matching contract |
| **Meal plan shape** | Exactly 7 days, each with Breakfast, Lunch, and Dinner | The weekly grid renders one card per day |
| **Plan calorie targeting** | Each day's summed calories vs the user's daily target | The plan is supposed to hit the user's goal |

Latency is recorded per request (mean / p50 / p95).

### Results (Gemini, 2026-12-08)

```
Requests:                 14  (failed: 0)
Recipes scored:           24
Request success rate:     100.0%
JSON valid (parsable):    100.0%
Schema complete + typed:  100.0%
Difficulty enum valid:    100.0%
Dash style violations:    0 (0.0%)
Macro→calorie |err| mean: 1.1%
Macro within 15% of kcal: 100.0%
Pantry count 3-4 OK:      100.0%
Pantry matched<=have OK:  100.0%
Meal plan 7x3 shape OK:   100.0%
Plan day kcal |err| mean: 0.0%  (within 10%: 100.0%)
Latency mean/p50/p95:     6502ms / 4842ms / 13387ms
```

The earlier OpenAI run (2026-05-29, 12 requests, no meal plan mode) is kept in
[`llm-eval-openai-2026-05-29.txt`](./llm-eval-openai-2026-05-29.txt) for comparison.

| Metric | OpenAI gpt-4o-mini (May) | Gemini 3 Flash (Dec) |
|--------|--------------------------|----------------------|
| Schema complete + typed | 100% | 100% |
| Macro→calorie mean error | 4.3% | 1.1% |
| Macro within 15% of kcal | 94.4% | 100% |
| Pantry count 3 to 4 | 50% | 100% |
| Video latency (mean) | ~5.0 s | ~4.0 s |

### Interpretation

- **Structural reliability is perfect.** Every request returned parsable JSON with a complete, correctly
  typed schema and a valid difficulty enum. This is the part that, if it broke, would crash the app.
- **Nutrition is trustworthy.** The 4-4-9 macro/calorie identity holds to a **1.1% mean error**, with
  every recipe within 15%.
- **The pantry count follow-up is fixed.** The May run returned only 2 recipes in 2 of 4 pantry prompts.
  Two changes closed it: the prompt now asks for exactly 4 recipes and allows common staples, and the
  function makes one follow-up call for the missing recipes if fewer than 3 come back (covered by unit
  tests). In this run every pantry prompt returned 4 recipes on the first call.
- **Dashes:** the function also strips em and en dashes from model output before returning it, so the
  dash metric measures what users see, not raw model text.
- **Plan calorie targeting is suspiciously exact.** Every day summed to exactly the target. That means the
  model is fitting the per-meal numbers to the goal, which is what the UI needs, but per-meal calories are
  model estimates, not computed from a nutrition database.
- **Latency** is dominated by the model: ~4 s for one recipe, ~8 s for four pantry recipes, ~13 s for a
  full week. Gemini runs with `MINIMAL` thinking to keep the week well under the function timeout.

> Reproduce: `node eval/llm_eval.mjs` (hits production), or run the handler in-process with
> `GOOGLE_SERVICE_ACCOUNT_JSON="$(cat key.json)" LOCAL=1 node eval/llm_eval.mjs`
> (or `OPENAI_API_KEY=… LOCAL=1 …` for the OpenAI provider).

---

## 2. Unit Tests

The serverless recipe function ([`../netlify/functions/recipe.js`](../netlify/functions/recipe.js)) is the
trust boundary between the client and the model provider. Its tests
([`__tests__/recipe.test.js`](../netlify/functions/__tests__/recipe.test.js)) mock `fetch` so they run
offline and assert on contract behavior, not model output:

- Rejects non-POST with **405**; returns **400** on invalid JSON and on an unknown mode
- Returns **502** with a `no-key` error when no provider is configured (client then falls back to the
  local generator)
- **Vertex Gemini:** signs an RS256 JWT with the service account key (verified against the public key),
  exchanges it for an access token, calls the Vertex endpoint for the key's project, reuses the token
  across requests, accepts base64 credentials, and returns **502** on Vertex errors
- **OpenAI:** structured recipe on success, **502** on errors
- **Pantry:** injects `haveCount`, tops up to 4 recipes when fewer than 3 come back (asking only for the
  missing count and excluding existing titles), makes no extra call otherwise, and caps the ingredient list
- **Meal plan:** caps the plan at 7 days, passes calorie and macro goals to the model
- Strips em and en dashes from model output

Shopping list helpers ([`src/lib/__tests__/shopping.test.js`](../src/lib/__tests__/shopping.test.js)) cover
ingredient-name cleanup (`"2 cups cooked basmati rice, rinsed"` → `"Cooked basmati rice"`), dedupe, pantry
and staple filtering, text export, and encoded store search links.

**Result: `30 passed (30)`.** See [`unit-tests.txt`](./unit-tests.txt).

---

## 3. Security Audit

`npm audit` against the full dependency tree (after `npm audit fix` on 2026-12-08, which moved
`react-router` to 7.18.7, `vite` to 8.4.2, and `vitest` to 4.1.12 within their existing semver ranges):

```
found 0 vulnerabilities
```

Additional hardening shipped alongside (in `netlify.toml`): a strict Content-Security-Policy,
`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, and a locked-down
`Permissions-Policy`. Model credentials (a Google service account key that can only call Vertex AI
models, or an OpenAI key) live only as server-side Netlify environment secrets; they are never shipped
to the browser, and the client degrades gracefully to a local generator if they are missing. Because the
endpoint is public, the function caps input sizes and output tokens per request, and the Google Cloud
project has a monthly budget alert.

---

## 4. Bundle & Delivery

The public landing page is code-split from the authenticated app so first-time visitors download only
what they need. The store, Supabase client, app shell, and all screens live in a lazily-loaded `AppRoot`
chunk.

```
dist/index.html                     1.07 kB │ gzip:   0.57 kB
dist/assets/index-*.css            19.27 kB │ gzip:   4.68 kB
dist/assets/AppRoot-*.css          21.45 kB │ gzip:   4.56 kB
dist/assets/AppRoot-*.js          247.92 kB │ gzip:  65.63 kB
dist/assets/index-*.js            377.16 kB │ gzip: 121.88 kB
```

Measured with Supabase variables set (placeholder values), as on Netlify. Without them, Vite drops the
unused Supabase client and `AppRoot` shrinks to about 17 KB gzip, which is not what production ships.

- **Landing (initial load):** `index` JS+CSS ≈ **127 KB gzip**.
- **App (deferred):** `AppRoot` JS+CSS ≈ **70 KB gzip** (now including the meal plan and shopping
  screens), fetched only when a visitor enters `/app`.

Long-lived immutable caching (`max-age=31536000`) is set on `/assets/*` via `netlify.toml`, so repeat
visits pay zero bytes for unchanged chunks.

---

## Summary scorecard

| Dimension | Status |
|-----------|--------|
| JSON validity | ✅ 100% |
| Schema completeness + typing | ✅ 100% |
| Enum adherence | ✅ 100% |
| Style compliance (no em or en dashes) | ✅ 100% |
| Nutrition plausibility | ✅ 100% within 15%, 1.1% mean error |
| Pantry matching bounds | ✅ 100% |
| Pantry result count (3 to 4) | ✅ 100% (was 50% in May) |
| Meal plan shape (7 days × 3 meals) | ✅ 100% |
| Backend unit tests | ✅ 30/30 |
| Dependency vulnerabilities | ✅ 0 |
| Bundle (landing, gzip) | ✅ ~127 KB |

**Verdict:** structurally production-ready. The May follow-up (pantry recipe count) is closed.
