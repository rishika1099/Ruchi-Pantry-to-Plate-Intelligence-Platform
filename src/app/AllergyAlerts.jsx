import { useState } from 'react'
import { BellRing } from 'lucide-react'
import { allergyMatches, allergyOptions } from '../lib/allergies.js'

function readChoices(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '[]')
    if (Array.isArray(saved)) return allergyOptions.filter(name => saved.includes(name))
  } catch { /* Storage may be blocked in private browsing. */ }
  return null
}

export default function AllergyAlerts({ storageKey, product }) {
  const [choices, setChoices] = useState(() => readChoices(storageKey))
  const [temporary, setTemporary] = useState(choices === null)
  const selected = choices || []
  const matches = product && selected.length ? allergyMatches(product, selected) : null

  function save(next) {
    setChoices(next)
    try {
      if (next.length) localStorage.setItem(storageKey, JSON.stringify(next))
      else localStorage.removeItem(storageKey)
      setTemporary(false)
    } catch {
      setTemporary(true)
    }
  }

  return <>
    <details className="checker-card allergy-settings">
      <summary><BellRing size={19} aria-hidden="true" /> My allergy alerts
        <span>{selected.length ? selected.length + ' selected' : 'Set up'}</span>
      </summary>
      <p className="checker-source">Choose what to flag on every scan. Saved only in this browser, separately for guests and each account. Anyone using guest mode here can see guest choices.</p>
      <fieldset>
        <legend>Flag these allergens</legend>
        {allergyOptions.map(name => <label key={name}>
          <input type="checkbox" checked={selected.includes(name)} onChange={e =>
            save(e.target.checked ? [...selected, name] : selected.filter(item => item !== name))} />
          {name}
        </label>)}
      </fieldset>
      {selected.length > 0 && <button className="btn-soft" onClick={() => save([])}>Clear choices</button>}
    </details>
    {temporary && <p role="alert" className="checker-warning">Could not access saved choices. Review your selections before each visit.</p>}
    {matches && <section className="allergy-alert" role="alert">
      <h3>Allergy check for {product.name}</h3>
      {matches.reported.length > 0 && <p><strong>Reported allergens</strong> {matches.reported.join(', ')}</p>}
      {matches.traces.length > 0 && <p><strong>Possible traces</strong> {matches.traces.join(', ')}</p>}
      {matches.mentions.length > 0 && <p><strong>Check ingredient wording</strong> {matches.mentions.join(', ')}</p>}
      {!Object.values(matches).some(list => list.length) && <p>No selected matches found. This does not establish safety.</p>}
      <p>Checked {selected.join(', ')} using listed allergens, traces and English keywords. Wording can be ambiguous and records incomplete. Verify the package.</p>
    </section>}
  </>
}
