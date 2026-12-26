import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import './interactivo.css'

// Presentación narrada ("microvideo"): diapositivas animadas con voz.
// Voz: audio propio por diapositiva > narración completa de la lección > voz del navegador.
export default function Presentacion({ diapositivas = [], audioLeccion, titulo, onTerminada }) {
  const lista = diapositivas.length ? diapositivas : [{ plantilla: 'portada', titulo: titulo || 'Lección', texto: 'Esta lección aún no tiene diapositivas.' }]
  const [i, setI] = useState(0)
  const [reproduciendo, setReproduciendo] = useState(false)
  const [subtitulos, setSubtitulos] = useState(true)
  const [velocidad, setVelocidad] = useState(1)
  const [frase, setFrase] = useState('')
  // poster → (al reproducir) intro animada del logo → diapositivas
  const [fase, setFase] = useState(diapositivas.length ? 'poster' : 'diapos')
  const caja = useRef(null)
  const audio = useRef(null)
  const turno = useRef(0)
  const voz = useVozEspanol()
  const d = lista[i]
  const ultima = i === lista.length - 1

  // Reparto de la narración completa entre diapositivas (según lo largo de cada narración)
  const cortes = useMemo(() => {
    const pesos = lista.map(x => Math.max(20, (x.narracion || x.texto || '').length))
    const total = pesos.reduce((a, b) => a + b, 0)
    let acum = 0
    return pesos.map(p => (acum += p) / total)
  }, [lista])

  const detener = useCallback(() => {
    turno.current++
    try { window.speechSynthesis?.cancel() } catch (_) {}
    if (audio.current && !audioLeccion) { audio.current.pause() }
    setFrase('')
  }, [audioLeccion])

  useEffect(() => () => { turno.current++; try { window.speechSynthesis?.cancel() } catch (_) {}; audio.current?.pause() }, [])

  const avanzar = useCallback(() => {
    setI(n => {
      if (n >= lista.length - 1) { setReproduciendo(false); onTerminada?.(); return n }
      return n + 1
    })
  }, [lista.length, onTerminada])

  // Narración de la diapositiva actual
  useEffect(() => {
    if (!reproduciendo) return
    if (audioLeccion) return // la narración completa se controla con su propio <audio>
    const mio = ++turno.current
    try { window.speechSynthesis?.cancel() } catch (_) {}
    if (d.audio_url) {
      const a = audio.current || (audio.current = new Audio())
      a.src = d.audio_url; a.playbackRate = velocidad
      a.onended = () => { if (turno.current === mio) setTimeout(avanzar, 500) }
      a.play().catch(() => setReproduciendo(false))
      setFrase(d.narracion || '')
      return
    }
    const texto = d.narracion || [d.titulo, d.texto, ...(d.puntos || [])].filter(Boolean).join('. ')
    if (!('speechSynthesis' in window) || !texto) { const t = setTimeout(() => turno.current === mio && avanzar(), 6000); return () => clearTimeout(t) }
    const frases = texto.match(/[^.!?¿¡]+[.!?]*|[¿¡][^?!]+[?!]/g) || [texto]
    let k = 0
    const decir = () => {
      if (turno.current !== mio) return
      if (k >= frases.length) { setFrase(''); setTimeout(() => turno.current === mio && avanzar(), 600); return }
      const u = new SpeechSynthesisUtterance(frases[k].trim())
      u.lang = voz?.lang || 'es-MX'; if (voz) u.voice = voz
      u.rate = velocidad
      setFrase(frases[k].trim())
      u.onend = () => { k++; decir() }
      u.onerror = () => { k++; decir() }
      window.speechSynthesis.speak(u)
    }
    decir()
  }, [i, reproduciendo, velocidad, voz, audioLeccion]) // eslint-disable-line react-hooks/exhaustive-deps

  function iniciar() {
    const reducir = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    setFase('intro')
    setTimeout(() => { setFase('diapos'); setI(0); setReproduciendo(true); if (audioLeccion) audio.current?.play().catch(() => setReproduciendo(false)) }, reducir ? 300 : 2600)
  }
  function alternar() {
    if (fase !== 'diapos') { if (fase === 'poster') iniciar(); return }
    if (reproduciendo) { setReproduciendo(false); detener(); if (audioLeccion) audio.current?.pause(); return }
    if (ultima && !audioLeccion) setI(0)
    setReproduciendo(true)
    if (audioLeccion) audio.current?.play().catch(() => setReproduciendo(false))
  }
  function ir(n) {
    setFase('diapos')
    detener()
    const destino = Math.max(0, Math.min(lista.length - 1, n))
    setI(destino)
    if (audioLeccion && audio.current?.duration) audio.current.currentTime = (destino ? cortes[destino - 1] : 0) * audio.current.duration
    if (destino === lista.length - 1 && !audioLeccion) onTerminada?.()
  }
  function pantallaCompleta() {
    const el = caja.current
    if (!document.fullscreenElement) el?.requestFullscreen?.().catch(() => {})
    else document.exitFullscreen?.()
  }
  useEffect(() => {
    const h = e => {
      if (!caja.current?.contains(document.activeElement) && document.activeElement !== document.body) return
      if (e.key === 'ArrowRight') ir(i + 1)
      else if (e.key === 'ArrowLeft') ir(i - 1)
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })

  return (
    <div className="pr" ref={caja}>
      {audioLeccion && (
        <audio ref={audio} src={audioLeccion} preload="metadata"
          onTimeUpdate={e => { const a = e.currentTarget; if (!a.duration) return; const p = a.currentTime / a.duration; const n = cortes.findIndex(x => p < x); if (n >= 0 && n !== i) setI(n) }}
          onEnded={() => { setReproduciendo(false); onTerminada?.() }} onPause={() => setReproduciendo(false)} onPlay={() => setReproduciendo(true)} />
      )}
      <div className={`pr-escena pr-t-${d.plantilla || 'concepto'}`} aria-live="polite" aria-roledescription="diapositiva" aria-label={`Diapositiva ${i + 1} de ${lista.length}`}>
        {fase === 'diapos' && <>
          <Decoracion plantilla={d.plantilla || 'concepto'} key={'d' + i} />
          <Diapositiva key={i} d={d} n={i} />
          <span className="pr-logo" aria-hidden="true"><img src="/marca/logo-hcd-3d.webp" alt="" /></span>
        </>}
        {fase === 'poster' && (
          <button type="button" className="pr-poster" onClick={iniciar} aria-label={`Reproducir: ${titulo || lista[0]?.titulo || 'lección'}`}>
            <span className="pr-poster-logo"><img src="/marca/logo-hcd-3d.webp" alt="Hablando con Datos" /></span>
            <span className="pr-poster-titulo">{titulo || lista[0]?.titulo}</span>
            <span className="pr-poster-play" aria-hidden="true"><svg width="30" height="30" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" fill="currentColor" /></svg></span>
            <span className="pr-poster-meta">{lista.length} diapositivas · con voz</span>
          </button>
        )}
        {fase === 'intro' && (
          <div className="pr-intro" aria-hidden="true">
            <span className="pr-intro-onda" /><span className="pr-intro-onda pr-intro-onda2" />
            <span className="pr-intro-logo"><img src="/marca/logo-hcd-3d.webp" alt="" /><i className="pr-intro-brillo" /></span>
            <span className="pr-intro-lema">Campus en línea</span>
          </div>
        )}
        {fase === 'diapos' && subtitulos && frase && <div className="pr-subtitulo">{frase}</div>}
      </div>
      <div className="pr-barra-avance" aria-hidden="true"><span style={{ width: `${((i + 1) / lista.length) * 100}%` }} /></div>
      <div className="pr-controles">
        <button type="button" className="pr-play" onClick={alternar} aria-label={reproduciendo ? 'Pausar' : 'Reproducir con voz'}>
          {reproduciendo ? <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" /><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" /></svg>
            : <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor" /></svg>}
          <span>{reproduciendo ? 'Pausa' : i === 0 || fase !== 'diapos' ? 'Reproducir' : 'Continuar'}</span>
        </button>
        <button type="button" className="pr-btn" onClick={() => ir(i - 1)} disabled={i === 0} aria-label="Diapositiva anterior">‹</button>
        <span className="pr-contador">{i + 1} / {lista.length}</span>
        <button type="button" className="pr-btn" onClick={() => ir(i + 1)} disabled={ultima} aria-label="Diapositiva siguiente">›</button>
        <span className="pr-espacio" />
        <button type="button" className="pr-btn pr-texto" aria-pressed={subtitulos} onClick={() => setSubtitulos(s => !s)}>Subtítulos</button>
        <select className="pr-vel" aria-label="Velocidad de la voz" value={velocidad} onChange={e => { setVelocidad(Number(e.target.value)); if (audio.current) audio.current.playbackRate = Number(e.target.value) }}>
          <option value={0.85}>0.85×</option><option value={1}>1×</option><option value={1.15}>1.15×</option><option value={1.3}>1.3×</option>
        </select>
        <button type="button" className="pr-btn" onClick={pantallaCompleta} aria-label="Pantalla completa">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
        </button>
      </div>
      <ol className="pr-puntos" aria-label="Ir a diapositiva">
        {lista.map((x, n) => <li key={n}><button type="button" aria-current={n === i ? 'step' : undefined} onClick={() => ir(n)} aria-label={`Diapositiva ${n + 1}: ${x.titulo || ''}`} /></li>)}
      </ol>
    </div>
  )
}

function Diapositiva({ d, n }) {
  const p = d.plantilla || 'concepto'
  const puntos = d.puntos || []
  if (p === 'portada') return (
    <div className="pr-cont pr-centro">
      <span className="pr-chip pr-a1">Lección</span>
      <h3 className="pr-grande pr-a2">{d.titulo}</h3>
      {d.texto && <p className="pr-sub pr-a3">{d.texto}</p>}
      <span className="pr-orbe" aria-hidden="true" />
    </div>
  )
  if (p === 'dato') return (
    <div className="pr-cont pr-centro">
      <span className="pr-chip pr-a1">{d.titulo}</span>
      <div className="pr-dato pr-a2">{d.dato || puntos[0] || d.texto}</div>
      {d.texto && d.dato && <p className="pr-sub pr-a3">{d.texto}</p>}
    </div>
  )
  if (p === 'pasos') return (
    <div className="pr-cont">
      <h3 className="pr-titulo pr-a1">{d.titulo}</h3>
      {d.texto && <p className="pr-sub pr-a2">{d.texto}</p>}
      <ol className="pr-pasos-lista">{puntos.map((x, k) => <li key={k} style={{ animationDelay: `${0.25 + k * 0.14}s` }}><span>{k + 1}</span>{x}</li>)}</ol>
    </div>
  )
  if (p === 'comparar') {
    const filas = puntos.map(x => x.split('::').map(s => s.trim()))
    const [izq, der] = (d.texto || '').includes('::') ? d.texto.split('::').map(s => s.trim()) : ['', '']
    return (
      <div className="pr-cont">
        <h3 className="pr-titulo pr-a1">{d.titulo}</h3>
        <div className="pr-cols pr-a2">
          <div><strong>{izq || 'Antes'}</strong><ul>{filas.map((f, k) => <li key={k}>{f[0]}</li>)}</ul></div>
          <div><strong>{der || 'Después'}</strong><ul>{filas.map((f, k) => <li key={k}>{f[1] || ''}</li>)}</ul></div>
        </div>
      </div>
    )
  }
  if (p === 'ejemplo') return (
    <div className="pr-cont">
      <span className="pr-chip pr-a1">En planta</span>
      <h3 className="pr-titulo pr-a2">{d.titulo}</h3>
      <blockquote className="pr-cita pr-a3">{d.texto}</blockquote>
      {!!puntos.length && <ul className="pr-lista">{puntos.map((x, k) => <li key={k} style={{ animationDelay: `${0.5 + k * 0.12}s` }}>{x}</li>)}</ul>}
    </div>
  )
  if (p === 'cierre') return (
    <div className="pr-cont">
      <span className="pr-chip pr-a1">Resumen</span>
      <h3 className="pr-titulo pr-a2">{d.titulo}</h3>
      <ul className="pr-checks">{(puntos.length ? puntos : [d.texto]).filter(Boolean).map((x, k) => <li key={k} style={{ animationDelay: `${0.3 + k * 0.14}s` }}>{x}</li>)}</ul>
    </div>
  )
  // concepto y puntos
  return (
    <div className="pr-cont">
      <span className="pr-num pr-a1" aria-hidden="true">{String(n).padStart(2, '0')}</span>
      <h3 className="pr-titulo pr-a1">{d.titulo}</h3>
      {d.texto && <p className={p === 'concepto' ? 'pr-definicion pr-a2' : 'pr-sub pr-a2'}>{d.texto}</p>}
      {!!puntos.length && <ul className="pr-lista">{puntos.map((x, k) => <li key={k} style={{ animationDelay: `${0.35 + k * 0.12}s` }}>{x}</li>)}</ul>}
    </div>
  )
}

// Decoración animada para llenar los espacios de cada plantilla (no distrae: lenta y tenue)
function Decoracion({ plantilla }) {
  if (plantilla === 'portada' || plantilla === 'dato') return (
    <span className="pr-deco pr-deco-centro" aria-hidden="true"><i className="pr-d-anillo" /><i className="pr-d-anillo pr-d-anillo2" /><i className="pr-d-puntos" /></span>
  )
  return (
    <span className={`pr-deco pr-deco-${plantilla}`} aria-hidden="true">
      <i className="pr-d-anillo" /><i className="pr-d-anillo pr-d-anillo2" />
      <i className="pr-d-puntos" />
      <i className="pr-d-barra" /><i className="pr-d-barra pr-d-barra2" /><i className="pr-d-barra pr-d-barra3" />
      <img className="pr-d-marca" src="/marca/logo-hcd-marca.webp" alt="" />
    </span>
  )
}

function useVozEspanol() {
  const [voz, setVoz] = useState(null)
  useEffect(() => {
    if (!('speechSynthesis' in window)) return
    const elegir = () => {
      const vs = window.speechSynthesis.getVoices().filter(v => /^es/i.test(v.lang))
      const pref = vs.find(v => /es-MX/i.test(v.lang) && /natural|online|google/i.test(v.name)) || vs.find(v => /es-MX/i.test(v.lang))
        || vs.find(v => /es-US|es-419/i.test(v.lang)) || vs.find(v => /natural|google/i.test(v.name)) || vs[0]
      setVoz(pref || null)
    }
    elegir()
    window.speechSynthesis.addEventListener?.('voiceschanged', elegir)
    return () => window.speechSynthesis.removeEventListener?.('voiceschanged', elegir)
  }, [])
  return voz
}
