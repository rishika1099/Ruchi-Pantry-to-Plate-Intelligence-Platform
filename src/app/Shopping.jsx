import InstacartList from './InstacartList.jsx'
import { Link } from 'react-router-dom'
import { ScanBarcode } from 'lucide-react'
import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useStore } from '../lib/store.jsx'
import { listAsText, STORES } from '../lib/shopping.js'

const STORE_KEY = 'ruchi-shop-store'

function readStore() {
  try { return localStorage.getItem(STORE_KEY) || STORES[0].id } catch { return STORES[0].id }
}

export default function Shopping() {
  const { state, addShopping, toggleShopping, removeShopping, clearShopping } = useStore()
  const [draft, setDraft] = useState('')
  const [storeId, setStoreId] = useState(readStore)
  const [flash, setFlash] = useState('')
  const items = state.shopping || []
  const open = items.filter(i => !i.checked)
  const names = open.map(item => item.name)
  const done = items.filter(i => i.checked)
  const store = STORES.find(s => s.id === storeId) || STORES[0]

  function pickStore(id) {
    setStoreId(id)
    try { localStorage.setItem(STORE_KEY, id) } catch { /* private mode: keep in memory */ }
  }

  function add(e) {
    e.preventDefault()
    if (addShopping(draft)) setDraft('')
  }

  function notify(msg) {
    setFlash(msg)
    setTimeout(() => setFlash(''), 2200)
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(listAsText(items))
      notify('Copied to clipboard')
    } catch {
      notify('Copy failed, try Download instead')
    }
  }

  function download() {
    const blob = new Blob([listAsText(items)], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'ruchi-shopping-list.txt'
    a.click()
    URL.revokeObjectURL(url)
  }

  async function share() {
    try {
      await navigator.share({ title: 'Ruchi shopping list', text: listAsText(items) })
    } catch { /* user cancelled */ }
  }

  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  return (
    <div className="screen">
      <header className="scr-head checker-entry">
        <div>
          <p className="scr-eyebrow">Shopping List</p>
          <h1 className="scr-title">Groceries</h1>
        </div>
        <Link className="btn-soft" to="/app/checker"><ScanBarcode size={20} aria-hidden="true" /> Ingredient checker</Link>
      </header>

      <p className="scr-lede">
        Add items yourself, or send ingredients here from a recipe or your weekly plan.
        Tick things off as you shop, then copy or download the list.
      </p>

      <form className="pantry-add" onSubmit={add}>
        <input value={draft} onChange={e => setDraft(e.target.value)} placeholder="Add an item, e.g. paneer" aria-label="New shopping item" />
        <button className="btn-fill" type="submit" disabled={!draft.trim()}>+ Add</button>
      </form>

      {items.length === 0 ? (
        <div className="mp-empty">
          <span className="mp-empty-ic">🛒</span>
          <p>Your list is empty. Add items above, use <strong>Add ingredients to list</strong> on any recipe, or add a whole week from your meal plan.</p>
        </div>
      ) : (
        <>
          <div className="shop-toolbar">
            <span className="muted">{open.length} to buy · {done.length} done</span>
            <div className="shop-tools">
              <button className="btn-soft" onClick={copy}>Copy</button>
              <button className="btn-soft" onClick={download}>Download .txt</button>
              {canShare && <button className="btn-soft" onClick={share}>Share</button>}
            </div>
          </div>

          <div className="shop-stores" role="group" aria-label="Search items on">
            <span className="muted">Search on</span>
            {STORES.map(s => (
              <button key={s.id} className={s.id === store.id ? 'chip filter active' : 'chip filter'} onClick={() => pickStore(s.id)}>
                {s.label}
              </button>
            ))}
          </div>

          {store.id === 'instacart' && names.length > 0 &&
            <InstacartList key={JSON.stringify(names)} names={names} />}
          <ul className="shop-list">
            <AnimatePresence initial={false}>
              {[...open, ...done].map(i => (
                <motion.li key={i.id} layout className={i.checked ? 'shop-item done' : 'shop-item'}
                  initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -12 }}
                  transition={{ duration: 0.22 }}>
                  <label className="shop-check">
                    <input type="checkbox" checked={i.checked} onChange={() => toggleShopping(i.id)} />
                    <span className="shop-box" aria-hidden="true">{i.checked ? '✓' : ''}</span>
                    <span className="shop-name">{i.name}</span>
                  </label>
                  <a className="shop-link" href={store.url(i.name)} target="_blank" rel="noopener noreferrer"
                    title={`Search ${i.name} on ${store.label}`}>
                    {store.label} ↗
                  </a>
                  <button className="log-x" onClick={() => removeShopping(i.id)} aria-label={`Remove ${i.name}`}>✕</button>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>

          <div className="mp-actions">
            {done.length > 0 && <button className="btn-soft" onClick={() => clearShopping(true)}>Clear checked</button>}
            <button className="btn-ghost" onClick={() => clearShopping(false)}>Clear all</button>
          </div>
          <p className="shop-note">Store links open a search on that site. Ruchi does not place orders.</p>
        </>
      )}

      <AnimatePresence>
        {flash && (
          <motion.div className="toast" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }}>
            {flash}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
