import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { obtenerPase } from '../lib/sesion'
import './visor.css'

// Pide el PDF al servidor (nunca hay una liga para descargarlo)
export async function pdfProtegido(datos) {
  const r = await fetch('/api/campus', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...datos, pase: obtenerPase() }) })
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || 'No se pudo abrir el manual.') }
  return r.arrayBuffer()
}

// Visor de solo consulta: páginas dibujadas en lienzo con marca de agua del alumno, sin descargar, imprimir ni copiar.
// Ninguna página web puede impedir al 100% una foto de pantalla o con el celular; la marca de agua con nombre e ID
// desanima y permite rastrear cualquier copia.
export default function VisorProtegido({ titulo, cargar, alumno, onCerrar }) {
  const caja = useRef(null)
  const [paginas, setPaginas] = useState(0)
  const [error, setError] = useState('')
  const [oculto, setOculto] = useState(false)
  const [zoom, setZoom] = useState(1)
  const docRef = useRef(null)
  const marca = `${alumno?.nombre || 'Alumno HCD'} · ${alumno?.id_empleado || ''} · ${new Date().toLocaleDateString('es-MX')} · Solo consulta`

  useEffect(() => {
    let vivo = true
    ;(async () => {
      try {
        const datos = await cargar()
        const pdfjs = await import('pdfjs-dist')
        const { default: worker } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
        pdfjs.GlobalWorkerOptions.workerSrc = worker
        const doc = await pdfjs.getDocument({ data: new Uint8Array(datos) }).promise
        if (!vivo) return
        docRef.current = doc
        setPaginas(doc.numPages)
      } catch (e) { if (vivo) setError(e.message || 'No se pudo abrir el manual.') }
    })()
    return () => { vivo = false; docRef.current?.destroy?.() }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Protecciones: menú contextual, atajos de guardar/imprimir/copiar, tecla Imprimir pantalla, cambio de ventana
  useEffect(() => {
    const no = e => e.preventDefault()
    const teclas = e => {
      const k = e.key.toLowerCase()
      if ((e.ctrlKey || e.metaKey) && ['s', 'p', 'c', 'a', 'u'].includes(k)) { e.preventDefault(); e.stopPropagation() }
      if (k === 'printscreen' || (e.metaKey && e.shiftKey)) { setOculto(true); try { navigator.clipboard?.writeText('') } catch (_) {} setTimeout(() => setOculto(false), 1500) }
      if (k === 'escape') onCerrar()
    }
    const fuera = () => setOculto(document.hidden || !document.hasFocus())
    document.addEventListener('contextmenu', no); document.addEventListener('keydown', teclas, true); document.addEventListener('keyup', teclas, true)
    document.addEventListener('copy', no); document.addEventListener('dragstart', no)
    window.addEventListener('blur', fuera); window.addEventListener('focus', fuera); document.addEventListener('visibilitychange', fuera)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('contextmenu', no); document.removeEventListener('keydown', teclas, true); document.removeEventListener('keyup', teclas, true)
      document.removeEventListener('copy', no); document.removeEventListener('dragstart', no)
      window.removeEventListener('blur', fuera); window.removeEventListener('focus', fuera); document.removeEventListener('visibilitychange', fuera)
      document.body.style.overflow = ''
    }
  }, [onCerrar])

  return createPortal(
    <div className="vp" role="dialog" aria-modal="true" aria-label={`Manual: ${titulo}`}>
      <header className="vp-cab">
        <div><b>{titulo}</b><small>Solo consulta en línea · no se puede descargar ni imprimir</small></div>
        <div className="vp-acc">
          <button type="button" onClick={() => setZoom(z => Math.max(0.6, z - 0.2))} aria-label="Alejar">−</button>
          <span>{Math.round(zoom * 100)}%</span>
          <button type="button" onClick={() => setZoom(z => Math.min(2, z + 0.2))} aria-label="Acercar">+</button>
          <button type="button" className="vp-cerrar" onClick={onCerrar}>Cerrar</button>
        </div>
      </header>
      <div className={`vp-hojas${oculto ? ' vp-oculto' : ''}`} ref={caja}>
        {error ? <p className="vp-error">{error}</p>
          : !paginas ? <p className="vp-cargando">Abriendo manual…</p>
          : Array.from({ length: paginas }, (_, i) => <Pagina key={`${i}-${zoom}`} doc={docRef.current} n={i + 1} zoom={zoom} marca={marca} />)}
      </div>
      {oculto && <div className="vp-aviso">El manual se oculta cuando sales de la ventana o intentas capturar la pantalla.</div>}
    </div>, document.body)
}

function Pagina({ doc, n, zoom, marca }) {
  const lienzo = useRef(null)
  const [visible, setVisible] = useState(n <= 2)
  useEffect(() => {
    if (visible) return
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setVisible(true); io.disconnect() } }, { rootMargin: '600px' })
    if (lienzo.current) io.observe(lienzo.current)
    return () => io.disconnect()
  }, [visible])
  useEffect(() => {
    if (!visible || !doc) return
    let tarea = null, vivo = true
    ;(async () => {
      const p = await doc.getPage(n)
      const ancho = Math.min(980, window.innerWidth - 32) * zoom
      const base = p.getViewport({ scale: 1 })
      const escala = (ancho / base.width) * Math.min(2, window.devicePixelRatio || 1)
      const vp = p.getViewport({ scale: escala })
      const c = lienzo.current; if (!c || !vivo) return
      c.width = vp.width; c.height = vp.height; c.style.width = `${ancho}px`
      const ctx = c.getContext('2d')
      tarea = p.render({ canvasContext: ctx, viewport: vp })
      await tarea.promise
      // Marca de agua dentro de la imagen (aparece en cualquier captura)
      ctx.save(); ctx.globalAlpha = 0.13; ctx.fillStyle = '#8B1A1A'
      ctx.font = `700 ${Math.round(vp.width / 34)}px Inter, Arial, sans-serif`
      ctx.translate(vp.width / 2, vp.height / 2); ctx.rotate(-Math.PI / 6)
      for (let y = -vp.height; y < vp.height; y += vp.width / 7) for (let x = -vp.width; x < vp.width; x += ctx.measureText(marca).width + 80) ctx.fillText(marca, x, y)
      ctx.restore()
    })().catch(() => {})
    return () => { vivo = false; try { tarea?.cancel() } catch (_) {} }
  }, [visible, doc, n, zoom, marca])
  return <canvas ref={lienzo} className="vp-hoja" aria-label={`Página ${n}`} draggable={false} style={!visible ? { width: Math.min(980, window.innerWidth - 32) * zoom, height: 1100 * zoom } : undefined} />
}
