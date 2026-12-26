# Ruchi · రుచి

**The taste of living well.** Ruchi is an AI-powered food intelligence web app that unifies
recipe discovery, pantry-to-plate cooking, and personalised health tracking into one fluid,
food-themed experience.

> _Ruchi_ (రుచి) means "taste" in Telugu.

### Live app

**https://ruchi-351650350866.us-central1.run.app**

---

## Table of contents

- [Features](#features)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
  - [High-level overview](#high-level-overview)
  - [Routing](#routing)
  - [State management](#state-management)
  - [Authentication and data sync](#authentication-and-data-sync)
  - [The save gate](#the-save-gate)
  - [AI recipe pipeline](#ai-recipe-pipeline)
- [Design system](#design-system)
- [Data model](#data-model)
- [Project structure](#project-structure)
- [Local development](#local-development)
- [Environment variables](#environment-variables)
  - [Enabling accounts and sync](#enabling-accounts-and-sync-supabase)
  - [Enabling live AI](#enabling-live-ai-gemini-on-vertex-ai)
- [Database setup](#database-setup)
- [Deployment](#deployment)
- [Security model](#security-model)
- [License](#license)

---

## Features

| Screen | What it does |
|--------|--------------|
| **Dashboard** | Daily calorie hero, animated macro rings, quick actions, suggested recipes |
| **Discover** | Paste any cooking-video link (TikTok, Reels, YouTube), get a structured recipe back |
| **Ingredient checker** | Scan a grocery barcode or enter the digits for diet estimates, allergens, traces and ingredients |
| **Pantry** | Add what you have, then "What can I cook?" surfaces 3 to 4 ranked recipe matches |
| **Meal Plan** | A 7 day breakfast, lunch and dinner plan built from your pantry and daily targets |
| **Shopping** | A checklist fed by recipes and meal plans, with copy, share, `.txt` download and grocery-app search links |
| **Cookbook** | Your saved recipes with search and cuisine filters |
| **Health** | Editable calorie/macro goals plus a running log of today's meals |

Guests can browse and generate freely. Saving (recipes, meal logs, pantry edits, health
goals, meal plans, shopping lists) requires an account, at which point data syncs to the cloud
across devices. AI generation is powered by a Cloud Run service that calls Gemini on
Google Cloud Vertex AI server-side (OpenAI is supported as a fallback provider), with a graceful
local fallback so the app always works even without any key.

Discover does not download or watch the video: the model sees the link text and your note about
the dish. Grocery links open a search on the store's site; Ruchi does not place orders.

### Ingredient checker

Open Discover or Shopping and choose **Ingredient checker**. Guests can also go directly to
`/app/checker`. Camera access requires HTTPS or localhost and permission. ZXing decodes UPC and
EAN barcodes on the device. Manual entry supports GTIN-8, GTIN-12, GTIN-13 and GTIN-14.

Under **My allergy alerts**, choose allergens to flag on each lookup. Preferences stay in this
browser, with separate selections for each account and a shared guest selection. The checker
compares reported allergens, possible traces and a limited set of English ingredient keywords.
A match may reflect ambiguous wording and a missing match does not establish safety.

The product function queries [Open Food Facts](https://world.openfoodfacts.org/) (ODbL) by
barcode. No camera image is uploaded and no AI credentials are needed. Diet estimates follow
the database ingredient analysis. Reported allergens and possible traces appear separately.
Missing information is unknown. Always verify the product and current packaging before purchase.

## Tech stack

- **React 19 + Vite 8**: SPA with fast HMR and production builds
- **React Router 7**: nested routes for the landing page (`/`) and app shell (`/app/*`)
- **Framer Motion 12**: physics-based animations, scroll reveals, and the interactive background
- **Supabase**: email/password auth plus a Postgres row per user (with row-level security)
- **API handlers**: serverless `recipe` endpoint wrapping Gemini on Vertex AI (or OpenAI)
- **Google Cloud Vertex AI**: `gemini-3-flash-preview`, called with a service account
- **Cloud Run**: Node server, static website and API handlers
- **lucide-react**: icon set

## Architecture

### High-level overview

![Ruchi architecture: The React app calls a recipe service on Cloud Run with a video link, pantry items or a week to plan. Gemini 3 Flash returns recipes as JSON, with GPT-4o mini as the second option. If a pantry request returns fewer than three recipes, the service asks once more. If the model fails, the app builds simple recipes itself. Supabase handles sign-in and sync, and barcodes are looked up in Open Food Facts.](docs/architecture.svg)

<details>
<summary>Pages and services in detail</summary>

```
                        ┌──────────────────────────────────────────┐
                        │                Browser (SPA)              │
                        │                                           │
   /  (Landing) ───────▶│  React Router                             │
   /app/* (App shell) ─▶│   ├─ Landing  (marketing, animated)       │
                        │   └─ AppShell (Outlet)                    │
                        │        ├─ Dashboard                       │
                        │        ├─ Discover                        │
                        │        ├─ Pantry                          │
                        │        ├─ Meal Plan                       │
                        │        ├─ Shopping                        │
                        │        ├─ Cookbook                        │
                        │        └─ Health                          │
                        │                                           │
                        │  StoreProvider (single source of truth)   │
                        │   • localStorage cache (guests + offline) │
                        │   • Supabase sync (signed-in users)       │
                        └──────┬───────────────────────┬────────────┘
                               │                       │
                  recipe extraction            auth + data sync
                               │                       │
                               ▼                       ▼
              ┌────────────────────────┐   ┌───────────────────────────┐
              │  Cloud Run API          │   │  Supabase                 │
              │  /.netlify/functions/   │   │   • Auth (JWT)            │
              │  recipe                 │   │   • profiles table        │
              │   └─ Gemini (Vertex AI) │   │     (jsonb + RLS)         │
              │      or gpt-4o-mini     │   │                           │
              └────────────────────────┘   └───────────────────────────┘
```

</details>

The client is the centre of gravity. Both backends are optional: if Supabase keys are
absent the app runs in guest mode (localStorage only), and if no model credentials are set the
function returns 502 so the client falls back to a built-in recipe generator. The app is
always usable.

### Routing

Defined in `src/main.jsx` (top level) and `src/app/AppRoot.jsx` (the lazily-loaded `/app/*`
routes) with `BrowserRouter`:

- `/` → `Landing` (standalone marketing page)
- `/app` → `AppShell` (persistent sidebar + animated `<Outlet />`)
  - index → `Dashboard`
  - `discover`, `pantry`, `mealplan`, `shopping`, `cookbook`, `health` → their screens
  - everything except `discover` and `checker` is wrapped in `RequireAuth` when Supabase is configured
- `*` → redirect to `/`

`netlify.toml` adds an SPA redirect (`/* → /index.html` 200) so client-side routes resolve
on hard refresh.

### State management

A single React Context (`StoreProvider` in `src/lib/store.jsx`) holds the entire app state
and exposes an `api` of actions via the `useStore()` hook. There is no Redux/Zustand; the
state shape is small and the context is read by every screen.

State flow:

1. **Initial load**: `load()` reads `localStorage` (key `ruchi-state-v1`), merged over
   seed defaults from `sample.js` so the app feels alive on first open.
2. **Every change**: a `useEffect` writes the state back to `localStorage`. This is the
   guest cache and the offline fallback.
3. **Signed-in users**: state additionally syncs to Supabase (see below).

Only a whitelist of keys (`cookbook`, `pantry`, `goal`, `log`, `profile`, `mealplan`,
`shopping`) is synced; derived
values like today's totals are computed on read.

### Authentication and data sync

Auth is handled entirely by Supabase via `src/lib/supabase.js`, which lazily creates a
client only when `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are present
(`isSupabaseConfigured`). The store wires three lifecycle effects:

1. **Session bootstrap**: on mount, `supabase.auth.getSession()` restores any existing
   session, and `onAuthStateChange` keeps `user` in sync.
2. **Hydration on login**: when a user signs in, the store pulls their row from the
   `profiles` table. If the row is empty (first login) it seeds the cloud from the current
   local state, so recipes saved as a guest carry over. Otherwise the cloud copy wins. A
   `hydrating` ref prevents this initial pull from triggering a write-back.
3. **Debounced push**: any change to synced state, while signed in, upserts the whole blob
   to `profiles.data` after an 800 ms debounce.

Signing out resets the in-memory state to defaults (the cloud copy remains the source of
truth on next login).

### The save gate

Guests can browse, generate recipes, and explore pantry matches, but **persisting** actions
require an account. This is enforced centrally in the store rather than per-component:

```js
const needsAuth = () => isSupabaseConfigured && !user
const guard = () => {
  if (needsAuth()) { setAuthPrompt(true); return false }  // open sign-in modal
  return true
}
```

Every mutating action (`saveRecipe`, `removeRecipe`, `addPantry`, `removePantry`,
`logMeal`, `removeLog`, `setGoal`, `setProfile`, `setMealPlan`, `clearMealPlan`, and the
shopping actions) calls `guard()` first and returns a boolean.
When a guest triggers one, the global `AuthModal` opens instead, and callers that chain UI
side-effects (e.g. closing a modal after logging a meal) only proceed on a `true` result.

Because the gate keys off `isSupabaseConfigured`, local dev without Supabase keys stays fully
usable; the gate only activates in environments where signing in is actually possible.

### AI recipe pipeline

Two layers, defined in `src/lib/ai.js` (client) and `netlify/functions/recipe.js` (server):

```
recipeFromVideo(url, notes)   recipesFromPantry(ingredients, prefs)   weeklyMealPlan(pantry, goal, prefs)
        │                               │                                    │
        ▼                               ▼                                    ▼
   POST /.netlify/functions/recipe  { mode: 'video' | 'pantry' | 'mealplan', ... }
        │
        ▼
   recipe.js handler
        ├─ clips inputs (notes, URL, up to 40 ingredients) and caps output tokens per mode
        ├─ provider: Gemini on Vertex AI if GOOGLE_SERVICE_ACCOUNT_JSON is set,
        │            else OpenAI if OPENAI_API_KEY is set, else HTTP 502 "no-key"
        ├─ Vertex auth: RS256 JWT signed with node:crypto → OAuth access token (cached ~1 h)
        ├─ JSON output enforced (responseMimeType / response_format) + schema in the system prompt
        ├─ pantry: if fewer than 3 recipes come back, one follow-up call for the missing ones
        ├─ strips em and en dashes from every string in the output
        └─ on any failure → HTTP 502
        │
        ▼ (502 or network error)
   client catches → local generator (localFromVideo / localFromPantry / localMealPlan)
```

The local generator uses keyword-to-emoji heuristics and templated steps so Discover, Pantry and
Meal Plan produce believable results even with no credentials. System prompts forbid em and en
dashes to match the project's writing style, and the server removes any that slip through.

Gemini runs with `thinkingLevel: MINIMAL`, which keeps a full 7 day plan at about 13 s (one recipe
is about 4 s), well under the function timeout. `GEMINI_MODEL`, `GEMINI_THINKING` and
`VERTEX_LOCATION` override the defaults.

## Design system

A warm, food-themed luxury aesthetic driven by CSS custom properties:

- **Palette**: saffron, gold, terracotta, sage on a near-black background (`--bg`), with
  cream/muted/faint text tiers and a subtle `--border`.
- **Type**: a serif display face for headings/brand and a sans for body/UI.
- **Motion**: Framer Motion throughout: a scroll-progress bar, `whileInView` reveal
  variants on the landing page, an interactive animated `Background`, a tilting `Phone`
  mockup, page transitions on the app `<Outlet />`, and spring-based micro-interactions.
- **Layout**: the app uses a sticky sidebar on desktop and a bottom tab bar on mobile.
- The brand mark pairs the Latin "Ruchi" with the Telugu "రుచి".

## Data model

App state (cached in `localStorage`, synced to `profiles.data` as JSON):

```jsonc
{
  "cookbook": [ Recipe, ... ],      // saved recipes
  "pantry":   [ "eggs", "rice" ],   // lowercased, deduped ingredient strings
  "goal":     { "calories": 1840, "protein": 120, "carbs": 220, "fat": 65 },
  "log":      { "2026-05-29": [ LogEntry, ... ] },  // keyed by ISO date
  "profile":  { "name": "Rishika", "diet": "Balanced", "restrictions": [] },
  "mealplan": { "generatedAt": 1733650000000, "days": [ { "day": "Monday", "meals": [ PlanMeal, ... ] } ] },
  "shopping": [ { "id": "sh-...", "name": "Basmati rice", "checked": false } ]
}
```

```jsonc
// Recipe
{
  "id": "r-greek-bowl", "title": "...", "emoji": "🥗", "cuisine": "Mediterranean",
  "difficulty": "Easy", "minutes": 25, "servings": 2, "calories": 420,
  "macros": { "protein": 22, "carbs": 48, "fat": 16 },
  "tags": ["High Protein", ...], "ingredients": ["..."], "steps": ["..."],
  "note": "...", "source": "Video import"
}

// PlanMeal
{ "id": "m-...", "slot": "Breakfast", "title": "...", "emoji": "🥣", "minutes": 10,
  "calories": 420, "macros": { ... }, "ingredients": ["..."] }

// LogEntry
{ "id": "r-greek-bowl-1716998400000", "title": "...", "emoji": "🥗",
  "calories": 420, "macros": { ... }, "at": 1716998400000 }
```

Supabase `profiles` table:

| Column | Type | Notes |
|--------|------|-------|
| `id` | `uuid` | primary key, references `auth.users(id)` on delete cascade |
| `data` | `jsonb` | the whole synced app state blob |
| `updated_at` | `timestamptz` | last write |

Row-level security policies restrict `select`/`insert`/`update` to `auth.uid() = id`.

## Project structure

```
src/
  main.jsx        app entry: BrowserRouter, landing route, lazy /app/* route
  index.css       global tokens (colors, fonts) and resets
  landing/
    Landing.jsx   marketing landing page (hero, features, how-it-works, live vs. roadmap integrations, CTA)
    Landing.css   landing styles
    Background.jsx animated interactive background
    Phone.jsx     animated phone mockup
    content.js    PILLARS, INTEGRATIONS (with live / soon status), DAY copy
  app/
    AppRoot.jsx   lazily-loaded chunk: StoreProvider + /app routes
    AppShell.jsx  sidebar + mobile tabbar + animated Outlet + auth controls
    RequireAuth.jsx gate for personal screens when accounts are enabled
    Dashboard.jsx daily energy, macro rings, quick actions, suggestions
    Discover.jsx  video-link to structured recipe
    Pantry.jsx    ingredient list + "what can I cook"
    MealPlan.jsx  7 day plan grid, regenerate, send the week to the shopping list
    Shopping.jsx  checklist, copy/share/download, grocery search links
    Cookbook.jsx  saved recipes with search/filter
    Health.jsx    editable goals + today's meal log
    RecipeCard.jsx recipe card + detail modal (save, log, add ingredients to list)
    AuthModal.jsx sign in / sign up modal
    app.css       app shell + screen styles
  lib/
    store.jsx     state, actions, auth lifecycle, sync, save gate
    supabase.js   Supabase client (null when unconfigured)
    ai.js         client AI calls + local fallback generators
    shopping.js   ingredient-name cleanup, list export, store search links
    sample.js     seed recipes, pantry, starter goals
    __tests__/    shopping helper tests
netlify/
  functions/
    recipe.js     server-side AI (Gemini on Vertex AI or OpenAI; video, pantry, mealplan modes)
    __tests__/    function tests (Netlify skips _-prefixed and nested test dirs)
eval/
  llm_eval.mjs    LLM output-quality harness (see results/README.md)
results/          evaluation, test, audit and bundle evidence
supabase/
  schema.sql      profiles table + row-level security policies
netlify.toml      build, publish dir, functions dir, SPA redirect, headers
.env.example      documented environment variables
```

## Local development

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build to dist/
npm run preview  # serve the production build locally
npm run lint     # eslint
npm test         # vitest (function + shopping helper tests)
```

Without any environment variables the app runs in full guest mode (localStorage only) with
the local AI fallback, so you can develop offline. To exercise the real function locally, use
`netlify dev` (it serves `/.netlify/functions/recipe` next to Vite).

## Environment variables

Copy `.env.example` to `.env.local` for local development. A production build reads the public Supabase settings from `.env.production.local` or the shell.

### Enabling accounts and sync (Supabase)

Client-side, safe to expose (these are the public anon credentials):

```
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-public-key
```

These are `VITE_`-prefixed, so they are baked in at build time. After adding or changing
them, rebuild the client and deploy a fresh image. Without them the app runs in guest mode.

### Enabling live AI (Gemini on Vertex AI)

Cloud Run uses the attached runtime service account with `aiplatform.endpoints.predict`.
Set `VERTEX_PROJECT_ID` on the service. The server fetches short-lived credentials from the
metadata server. Local and legacy deployments support `GOOGLE_SERVICE_ACCOUNT_JSON` or
`OPENAI_API_KEY`. Keep all credentials out of the client bundle.

### Instacart

Select Instacart in Shopping. When a production key is configured, the user can send the
unchecked item names to Instacart to create a one-day shareable shopping list. They choose
a store, review product matches and add items on Instacart. Ruchi does not place orders.
Without a key, the panel provides copy and store search options.

Store the [production key](https://docs.instacart.com/developer_platform_api/get_started/api-keys/)
in Google Secret Manager. Grant the runtime identity secret accessor on that secret only.
Run the following with the appropriate project, secret and numeric version.

```sh
gcloud run services update ruchi --project="$PROJECT" --region=us-central1 \
  --update-secrets="INSTACART_API_KEY=$SECRET:$VERSION"
```

## Database setup

1. Create a free project at [supabase.com](https://supabase.com).
2. In the SQL Editor, run `supabase/schema.sql` to create the `profiles` table with
   row-level security.
3. Copy your project URL and anon key from **Project Settings → API** into the env vars
   above before building the site.

Row-level security guarantees users can only read and write their own row, which is why the
anon key is safe to ship to the browser.

## Deployment

Production runs on Cloud Run in us-central1. Set `PROJECT` to the existing Google Cloud
project. The following updates the existing service, retaining its identity and secrets.
Before building, set both public Supabase variables. Confirm the Supabase Auth site URL
points to the Cloud Run domain. Browser-only settings must be selected again on a new domain.

```sh
set -e
npm ci
npm test
npm run lint
npm run build
IMAGE="us-central1-docker.pkg.dev/$PROJECT/ruchi/web:$(git rev-parse --short HEAD)"
gcloud builds submit . --project="$PROJECT" --region=us-central1 --tag="$IMAGE"
gcloud run services update ruchi --project="$PROJECT" --region=us-central1 --image="$IMAGE"
```

`.gcloudignore` limits uploads to the build output and runtime files. The Node server
also serves the existing `/.netlify/functions/` paths on Cloud Run. The legacy Netlify
site is separate. A Git push alone does not deploy Cloud Run.

## Security model

- The Cloud Run service uses its runtime identity. The Instacart key stays server-side.
- API requests are limited per instance. A budget alert does not stop spending.
- The function endpoint is public, so it clips inputs, caps output tokens per request, and the
  Google Cloud project carries a monthly budget alert.
- Supabase access uses the public anon key plus row-level security, so a user can only ever
  touch their own `profiles` row. The `service_role` key is never used client-side.
- Secrets (`.env`, `.env.*`) are gitignored; only `.env.example` is committed.

## License

Concept project. Not for redistribution.
