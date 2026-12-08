import { useState } from 'react'
import { motion } from 'framer-motion'
import { useStore } from '../lib/store.jsx'
import { weeklyMealPlan } from '../lib/ai.js'
import { itemsFromIngredients } from '../lib/shopping.js'

function dayTotals(meals = []) {
  return meals.reduce((acc, m) => ({
    calories: acc.calories + (m.calories || 0),
    protein: acc.protein + (m.macros?.protein || 0),
    carbs: acc.carbs + (m.macros?.carbs || 0),
    fat: acc.fat + (m.macros?.fat || 0),
  }), { calories: 0, protein: 0, carbs: 0, fat: 0 })
}

export default function MealPlan() {
  const { state, setMealPlan, clearMealPlan, addManyShopping } = useStore()
  const [loading, setLoading] = useState(false)
  const [added, setAdded] = useState(null) // number of items added, or null
  const plan = state.mealplan

  async function generate() {
    setLoading(true); setAdded(null)
    try {
      const prefs = [state.profile.diet, ...(state.profile.restrictions || [])].filter(Boolean).join(', ')
      const days = await weeklyMealPlan(state.pantry, state.goal, prefs)
      setMealPlan(days)
    } finally {
      setLoading(false)
    }
  }

  function shopWholeWeek() {
    const lines = (plan?.days || []).flatMap(d => d.meals.flatMap(m => m.ingredients || []))
    const items = itemsFromIngredients(lines, state.pantry)
    const before = new Set((state.shopping || []).map(i => i.name.toLowerCase()))
    if (addManyShopping(items)) setAdded(items.filter(i => !before.has(i.toLowerCase())).length)
  }

  return (
    <div className="screen">
      <header className="scr-head">
        <div>
          <p className="scr-eyebrow">AI Meal Planning</p>
          <h1 className="scr-title">Weekly Plan</h1>
        </div>
        <button className="btn-fill" onClick={generate} disabled={loading}>
          {loading ? 'Planning…' : plan ? '↻ Regenerate' : '🗓 Generate week'}
        </button>
      </header>

      <p className="scr-lede">
        Ruchi builds a balanced seven day plan from your pantry and daily targets
        ({state.goal.calories.toLocaleString()} cal · {state.goal.protein}g protein).
        Favoring what you already have, varied across the week.
      </p>

      {loading && (
        <div className="disc-loading"><div className="disc-spinner" /><p className="muted">Designing your week…</p></div>
      )}

      {!loading && !plan && (
        <div className="mp-empty">
          <span className="mp-empty-ic">🗓</span>
          <p>No plan yet. Tap <strong>Generate week</strong> to build one from your pantry and goals.</p>
        </div>
      )}

      {!loading && plan && (
        <>
          <div className="mp-actions">
            <button className="btn-soft" onClick={shopWholeWeek}>
              {added === null
                ? '🛒 Add week to shopping list'
                : added === 0 ? '✓ Nothing new: list and pantry cover it' : `✓ Added ${added} item${added === 1 ? '' : 's'}`}
            </button>
            <button className="btn-ghost" onClick={() => { clearMealPlan(); setAdded(null) }}>Clear plan</button>
          </div>

          <div className="mp-grid">
            {plan.days.map((d, di) => {
              const t = dayTotals(d.meals)
              return (
                <motion.div key={d.day + di} className="mp-day"
                  initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4, delay: di * 0.05 }}>
                  <div className="mp-day-head">
                    <h3>{d.day}</h3>
                    <span className="mp-day-cal">{t.calories.toLocaleString()} cal</span>
                  </div>
                  <div className="mp-meals">
                    {d.meals.map(m => (
                      <div key={m.id} className="mp-meal">
                        <span className="mp-meal-emoji">{m.emoji}</span>
                        <div className="mp-meal-body">
                          <span className="mp-meal-slot">{m.slot}</span>
                          <strong className="mp-meal-title">{m.title}</strong>
                          <span className="mp-meal-nums">{m.calories} cal · {m.minutes} min</span>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="mp-day-foot">P {t.protein}g · C {t.carbs}g · F {t.fat}g</div>
                </motion.div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
