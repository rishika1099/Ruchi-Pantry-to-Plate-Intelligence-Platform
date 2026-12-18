import { useEffect, useRef, useState } from 'react'
import { ScanBarcode, TriangleAlert } from 'lucide-react'
import AllergyAlerts from './AllergyAlerts.jsx'
import { useStore } from '../lib/store.jsx'
import { validBarcode } from '../lib/product.js'

function Camera({ onRead, onStop }) {
  const video = useRef(null)
  useEffect(() => {
    let closed = false
    let stream, timer
    function release() {
      closed = true
      clearInterval(timer)
      stream?.getTracks().forEach(track => track.stop())
    }
    function hide() {
      if (document.hidden) {
        release()
        onStop()
      }
    }
    async function start() {
      try {
        const { makeDecoder } = await import('../lib/barcodeCamera.js')
        if (closed) return
        const read = makeDecoder()
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false,
        })
        if (closed) return release()
        const element = video.current
        element.srcObject = stream
        await element.play()
        if (closed) return
        timer = setInterval(() => {
          const code = read(element)
          if (validBarcode(code)) {
            release()
            onRead(code)
          }
        }, 200)
      } catch {
        if (!closed) {
          release()
          onStop('Could not open the camera. Check camera permission or enter the barcode below.')
        }
      }
    }
    document.addEventListener('visibilitychange', hide)
    start()
    return () => {
      document.removeEventListener('visibilitychange', hide)
      release()
    }
  }, [onRead, onStop])

  return <div className="checker-camera">
    <video ref={video} muted playsInline aria-label="Barcode camera preview" />
    <p>Hold the bars upright and center the entire barcode on the line.</p>
    <button className="btn-soft" onClick={() => onStop()}>Stop camera</button>
  </div>
}

function Product({ product, code }) {
  return <article className="checker-card checker-result" aria-live="polite">
    <p className="scr-eyebrow">{product.brand || 'Product'} · {code}</p>
    <h2>{product.name}</h2>
    <dl>
      <div><dt>Vegetarian</dt><dd>{product.vegetarian}</dd></div>
      <div><dt>Vegan</dt><dd>{product.vegan}</dd></div>
      <div><dt>Reported allergens</dt><dd>{product.allergens || 'Unknown'}</dd></div>
      <div><dt>May contain traces of</dt><dd>{product.traces || 'Unknown'}</dd></div>
    </dl>
    <p className="checker-warning"><TriangleAlert size={20} aria-hidden="true" />
      Match the product and check the package every time. Missing data does not rule out allergens or cross-contact.</p>
    <h3>Ingredients</h3>
    <p>{product.ingredients || 'No ingredient list available. Read the package.'}</p>
    <p className="checker-source">Diet estimates and product data from <a href={'https://world.openfoodfacts.org/product/' + code} target="_blank" rel="noreferrer">Open Food Facts ↗</a> (ODbL). Community records may be incomplete or outdated.</p>
  </article>
}

export default function IngredientChecker() {
  const { auth } = useStore()
  const storageKey = 'ruchi-allergy-alerts:' + (auth.user?.id || 'guest')
  const [digits, setDigits] = useState('')
  const [camera, setCamera] = useState(false)
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')
  const [product, setProduct] = useState(null)
  const request = useRef(null)
  useEffect(() => () => request.current?.abort(), [])

  function stop(reason = '') {
    setCamera(false)
    setMessage(reason)
  }

  async function lookup(code) {
    stop()
    setProduct(null)
    setDigits(code)
    if (!validBarcode(code)) {
      setMessage('Check all digits, including leading zeros. Use an 8, 12, 13 or 14 digit barcode.')
      return
    }
    setPending(true)
    const controller = new AbortController()
    request.current = controller
    const timeout = setTimeout(() => controller.abort(), 12000)
    try {
      const res = await fetch('/.netlify/functions/product?code=' + code, { signal: controller.signal })
      if (res.status === 404) {
        setMessage('No product found. Check the digits and read the package label.')
        return
      }
      if (!res.ok) throw new Error()
      setProduct(await res.json())
    } catch {
      setMessage('Product lookup unavailable. Check your connection and use the package label.')
    } finally {
      clearTimeout(timeout)
      setPending(false)
    }
  }

  return <div className="screen checker">
    <header className="scr-head"><div>
      <p className="scr-eyebrow">In the store</p>
      <h1 className="scr-title">Ingredient checker</h1>
    </div></header>
    <p className="scr-lede">Check a packaged food for vegetarian and vegan suitability, reported allergens and possible traces.</p>
    <section className="checker-card" aria-label="Check a barcode">
      {camera ? <Camera onRead={lookup} onStop={stop} /> :
        <button className="btn-fill lg" disabled={pending} onClick={() => {
          setProduct(null)
          setDigits('')
          setMessage('')
          setCamera(true)
        }}><ScanBarcode aria-hidden="true" />{product ? 'Scan another product' : 'Scan barcode'}</button>}
      <p className="checker-source">Camera images stay on your device. Only the barcode goes to Open Food Facts.</p>
      {!camera && <form onSubmit={e => { e.preventDefault(); lookup(digits.replace(/[\s-]/g, '')) }}>
        <label htmlFor="barcode">Or type the number under the bars</label>
        <div className="pantry-add">
          <input id="barcode" inputMode="numeric" autoComplete="off" placeholder="Barcode number" maxLength={24}
            value={digits} disabled={pending} onChange={e => {
              setDigits(e.target.value)
              setProduct(null)
              setMessage('')
            }} />
          <button className="btn-soft" disabled={pending || !digits.trim()}>Check</button>
        </div>
      </form>}
      <div role="status">{pending ? 'Looking up product…' : message}</div>
    </section>
    {auth.ready && <AllergyAlerts key={storageKey} storageKey={storageKey} product={product} />}
    {product && <Product product={product} code={digits} />}
  </div>
}
