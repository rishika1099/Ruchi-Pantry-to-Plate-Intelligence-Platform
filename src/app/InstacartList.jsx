import { useEffect, useState } from 'react'
import { ShoppingBasket } from 'lucide-react'

const endpoint = '/.netlify/functions/instacart'

export default function InstacartList({ names }) {
  const [enabled, setEnabled] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [link, setLink] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    fetch(endpoint, { signal: controller.signal })
      .then(res => res.json()).then(data => setEnabled(data.enabled === true)).catch(() => {})
    return () => controller.abort()
  }, [])

  async function send() {
    setBusy(true)
    setMessage('')
    try {
      const res = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: names }),
      })
      if (!res.ok) throw new Error()
      const data = await res.json()
      if (!data.url) throw new Error()
      setLink(data.url)
    } catch {
      setMessage('Could not create an Instacart list. Try again or copy the items.')
    } finally {
      setBusy(false)
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(names.join('\n'))
      setMessage('Copied unchecked items. Use them to search on Instacart.')
    } catch {
      setMessage('Copy unavailable. Use the individual search links below.')
    }
  }

  const available = enabled && names.length <= 100 && names.every(name => name.length <= 150)
  return <section className="checker-card instacart-list">
    <h2><ShoppingBasket size={22} aria-hidden="true" /> Shop with Instacart</h2>
    <p>{available
      ? 'Send only unchecked item names to create a shareable list for one day. Review matches, labels and quantities on Instacart before adding to your cart.'
      : 'Whole-list transfer is unavailable. Copy unchecked items or search for them individually on Instacart.'}</p>
    <div className="shop-tools">
      {link ? <a className="btn-fill" href={link} target="_blank" rel="noreferrer">Review list on Instacart ↗</a>
        : available && <button className="btn-fill" disabled={busy} onClick={send}>
          {busy ? 'Creating list…' : 'Send ' + names.length + (names.length === 1 ? ' item' : ' items') + ' to Instacart'}
        </button>}
      <button className="btn-soft" onClick={copy}>Copy unchecked items</button>
      {!available && <a className="btn-soft" href="https://www.instacart.com/store" target="_blank" rel="noreferrer">Open Instacart ↗</a>}
    </div>
    <div role="status">{message}</div>
  </section>
}
