export const PILLARS = [
  {
    n: '01',
    emoji: '🎬',
    accent: 'saffron',
    title: 'Video-to-Recipe Intelligence',
    desc: 'Paste a link to a cooking video from TikTok, Instagram Reels, or YouTube, add a line about the dish, and Ruchi writes a fully structured recipe: ingredients with quantities, step-by-step instructions, cook time, servings, calories, and macros. Save it to your personal cookbook with a single tap, tagged by cuisine and difficulty.',
    tags: ['AI Recipe Writing', 'Link Import', 'Personal Cookbook', 'Auto-Tagging', 'Nutrition Estimates'],
  },
  {
    n: '02',
    emoji: '🧺',
    accent: 'sage',
    title: 'Pantry-to-Plate Engine',
    desc: 'Tell Ruchi what is in your fridge and pantry, with quick-add chips for the staples. Ask “What can I cook?” and get recipes you can make right now, ranked by how much of what you already have they use. Each result carries calories and macros, and any missing ingredients go to your shopping list in one tap. The gap between “I have food but nothing to eat” and “dinner is ready” disappears.',
    tags: ['Quick Add', 'Recipe Matching', 'Nutrition Data', 'Macro Breakdown', 'Shopping List'],
  },
  {
    n: '03',
    emoji: '❤️',
    accent: 'terra',
    title: 'Personalised Health & Diet Coach',
    desc: 'Set your daily calorie and macro targets and Ruchi tracks every meal you log against them, with live rings for protein, carbs, and fat. The weekly meal planner builds seven days of breakfasts, lunches, and dinners aimed at those same targets, using what is already in your pantry.',
    tags: ['Calorie Tracking', 'Macro Rings', 'Weekly Meal Plans', 'Editable Goals', 'Daily Log'],
  },
]

// status: 'live' ships in the app today; 'soon' is on the roadmap and is
// labelled that way on the landing page.
export const INTEGRATIONS = [
  { status: 'live', icon: '🤖', title: 'AI Meal Planning', desc: 'A full seven day plan built from your pantry, calorie and macro targets, and diet preferences. Regenerate any time, and send the whole week to your shopping list in one tap.', ex: 'Gemini on Google Cloud Vertex AI' },
  { status: 'live', icon: '🛒', title: 'Shopping List', desc: 'Recipes and meal plans fill a shopping list you can tick off, copy, share, or download. Each item opens a search on your preferred grocery app. Ruchi does not place orders.', ex: 'Blinkit · Zepto · BigBasket · Instacart' },
  { status: 'live', icon: '🔄', title: 'Accounts & Sync', desc: 'Sign in once and your cookbook, pantry, goals, meal log, plan, and list follow you across devices, protected by row-level security.', ex: 'Supabase Auth · Postgres' },
  { status: 'soon', icon: '⌚', title: 'Wearables & Fitness', desc: 'Activity data to recalibrate calorie targets and meal suggestions, so a long run reshapes dinner.', ex: 'Planned: Fitbit · Whoop' },
  { status: 'soon', icon: '👥', title: 'Social & Community', desc: 'Share recipes, cookbooks, and milestones with friends, with challenge groups and leaderboards.', ex: 'Planned: Friends · Cookbook sharing · Challenges' },
  { status: 'soon', icon: '📱', title: 'Share-Sheet Import', desc: 'Send a cooking video straight from a social app to Ruchi. Needs a native mobile app; for now, paste the link into Discover.', ex: 'Planned: iOS and Android share sheet' },
]

export const DAY = [
  { time: '07:30', label: 'Morning', text: 'Open Ruchi to a personalised breakfast suggestion based on what’s in the fridge and today’s calorie target. One-tap log after eating.' },
  { time: '12:00', label: 'Lunchtime', text: 'A cooking reel catches your eye. Paste the link into Discover, and Ruchi writes up the recipe, saves it, and puts the missing ingredients on your shopping list.' },
  { time: '17:30', label: 'Errands', text: 'On the way home, open the shopping list, tap an item to search for it on your grocery app, and tick it off as it goes in the basket.' },
  { time: '18:30', label: 'Dinner', text: 'Follow the guided recipe with step-by-step instructions. Log the meal. Your daily nutrition summary updates instantly.' },
  { time: '21:00', label: 'Evening', text: 'Review today’s totals against your goals, and check what the weekly plan has lined up for tomorrow.' },
]

export const STATS = [
  { num: '$220B', label: 'Global digital health & food-tech market, 2028 projected' },
  { num: '73%', label: 'Consumers who want personalised nutrition advice' },
  { num: '2.1B', label: 'Food-related videos viewed daily across social platforms' },
  { num: '$4.5B', label: 'Health & fitness app revenue globally, 2025' },
  { num: '68%', label: 'Adults who find current recipe apps too generic' },
  { num: '3×', label: 'Higher retention for apps combining social + health' },
]

export const TECH = [
  { group: 'AI & Intelligence', items: ['Computer vision for ingredient ID & video parsing', 'LLM integration for recipe & meal generation', 'ML personalisation engine that adapts over time', 'USDA FoodData Central & Open Food Facts'] },
  { group: 'Frontend & Mobile', items: ['React Native: one codebase, native iOS & Android', 'Physics-based animation library for fluid UI', 'Real-time camera processing for scanning', 'Offline-first architecture'] },
  { group: 'Backend & Infrastructure', items: ['Node.js / Python microservices', 'PostgreSQL + Redis for data & realtime', 'AWS / GCP with auto-scaling', 'HealthKit, Google Fit, Fitbit & Garmin APIs'] },
  { group: 'Privacy & Security', items: ['On-device health processing where possible', 'Granular user controls over shared data', 'HIPAA-aligned health record handling', 'No selling of user data to third parties, ever'] },
]

export const PHASES = [
  { phase: 'Phase 1', months: 'Months 1 to 3', title: 'Foundation & MVP', items: ['Video-to-recipe core engine', 'Camera-based pantry scanner', 'Basic calorie & macro tracking', 'Personal cookbook & saved recipes', 'Manual grocery list generation', 'Private beta with 500 users'] },
  { phase: 'Phase 2', months: 'Months 4 to 6', title: 'Intelligence Layer', items: ['AI weekly meal-plan generation', 'Wearables & Apple Health sync', 'Grocery delivery (Instacart)', 'Social video import', 'Advanced dietary recommendations', 'App Store & Google Play launch'] },
  { phase: 'Phase 3', months: 'Months 7 to 12', title: 'Community & Scale', items: ['Social feed, friends & challenges', 'Cookbook sharing & discovery', 'Calendar meal scheduling', 'Premium subscription tier', 'Brand partnerships', 'Target: 100,000+ active users'] },
]

export const MONEY = [
  'Freemium model: core features free, advanced AI planning & coaching behind Ruchi Pro',
  'Ruchi Pro subscription, est. $8.99/month or $69.99/year',
  'Affiliate commission on grocery orders initiated in-app',
  'Opt-in branded content with food & wellness brands',
  'Future: white-label licensing to insurers & corporate wellness',
]
