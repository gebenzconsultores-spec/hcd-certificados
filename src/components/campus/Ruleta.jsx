import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { resumenRuleta, premiosRuleta, girarRuleta, ligaRecomendacion, TIPO_PREMIO } from '../../lib/ruleta'
import { asegurarCodigoReferido } from '../../lib/tokens'
import { supabase } from '../../lib/supabase'
import './interactivo.css'
import './ruleta3d.css'

// Ruleta del alumno: tarjeta en el portal + ventana a pantalla completa con la ruleta 3D.
// El premio lo decide el servidor; la ruleta solo se anima hacia el resultado.
export default function Ruleta({ estudiante }) {
  const [res, setRes] = useState(undefined)
  const [premios, setPremios] = useState([])
  const [abierta, setAbierta] = useState(false)
  const [codigo, setCodigo] = useState(estudiante.codigo_referido || '')
  const [copiado, setCopiado] = useState(false)
  const [segundos, setSegundos] = useState(8)
  const vivo = useRef(true)

  async function cargar() {
    const [r, p, cfg] = await Promise.all([resumenRuleta(estudiante.id), premiosRuleta(),
      supabase.from('ruleta_config').select('*').eq('id', 1).maybeSingle().then(x => x.data, () => null)])
    if (!vivo.current) return
    if (cfg?.segundos_giro) setSegundos(Math.min(20, Math.max(3, Number(cfg.segundos_giro))))
    setRes(r); setPremios(p)
    if (r?.codigo_referido) setCodigo(r.codigo_referido)
  }
  useEffect(() => { vivo.current = true; cargar(); return () => { vivo.current = false } }, [estudiante.id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (res === undefined) return <div className="cr-vidrio-fuerte est-hueco" aria-busy="true" />
  if (!res || !res.activa || !premios.length) return null

  async function liga() {
    let c = codigo
    try { if (!c) { c = await asegurarCodigoReferido(estudiante); setCodigo(c) } } catch (_) {}
    return ligaRecomendacion(c)
  }
  async function copiarLiga() {
    const l = await liga()
    try { await navigator.clipboard.writeText(l); setCopiado(true); setTimeout(() => setCopiado(false), 2200) } catch (_) { window.prompt('Copia tu liga:', l) }
  }
  async function compartirWA() {
    const t = `Estoy tomando cursos en línea de calidad automotriz en el Campus de Hablando con Datos (Core Tools, AMEF, MSA…). Te los recomiendo: ${await liga()}`
    window.open(`https://wa.me/?text=${encodeURIComponent(t)}`, '_blank', 'noopener')
  }
  const puede = res.saldo >= res.costo

  return (
    <section className="ru cr-vidrio-fuerte" aria-label="Ruleta de premios">
      <button type="button" className="ru-mini" onClick={() => setAbierta(true)} aria-label="Abrir la ruleta de premios">
        <Rueda premios={premios} angulo={-12} mini />
        <span className="ru-mini-cta">{puede ? '¡Girar!' : 'Ver ruleta'}</span>
      </button>

      <div className="ru-der">
        <span className="jg-etiqueta">Ruleta de premios</span>
        <h2 className="cr-titulo" style={{ fontSize: 24, margin: '2px 0 6px' }}>Tienes <span className="ru-saldo">{res.saldo}</span> {res.saldo === 1 ? 'ficha' : 'fichas'}</h2>
        <p className="cr-suave" style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>{res.mensaje || `Cada lección que terminas a tiempo te da ${res.fichas_por_leccion} ficha(s).`}</p>
        {!puede && <p style={{ margin: '8px 0 0', fontSize: 14, fontWeight: 600 }}>Te faltan {res.costo - res.saldo} para tu siguiente giro. ¡Avanza una lección!</p>}
        <div className="ru-compartir">
          <button type="button" className="ru-abrir" onClick={() => setAbierta(true)}>{puede ? `Girar la ruleta · ${res.costo} fichas` : 'Ver la ruleta y premios'}</button>
        </div>
        <MisPremios premios={res.premios} />
        <div className="ru-compartir">
          <button type="button" className="cr-btn" onClick={compartirWA}>Recomendar por WhatsApp</button>
          <button type="button" className="cr-btn-sec" onClick={copiarLiga}>{copiado ? 'Liga copiada' : 'Copiar mi liga'}</button>
        </div>
      </div>
      {abierta && <VentanaRuleta segundos={segundos} estudiante={estudiante} res={res} premios={premios} onCerrar={() => { setAbierta(false); cargar() }} onCambio={cargar} compartirWA={compartirWA} />}
    </section>
  )
}

function MisPremios({ premios }) {
  if (!(premios || []).length) return null
  return (
    <div className="ru-mis">
      <h3>Mis premios</h3>
      <ul>
        {premios.map(p => {
          const listo = p.curso_ok && p.referido_ok
          return (
            <li key={p.id}>
              <div><strong>{p.premio}</strong> <span className="cr-suave">· {TIPO_PREMIO[p.tipo] || p.tipo}</span></div>
              {p.estado === 'enviado' ? <span className="ru-estado ru-ok">Enviado</span> : (
                <div className="ru-condiciones">
                  <span className={p.curso_ok ? 'ru-ok' : ''}>{p.curso_ok ? '✓' : '○'} Terminaste un curso a tiempo</span>
                  <span className={p.referido_ok ? 'ru-ok' : ''}>{p.referido_ok ? '✓' : '○'} Alguien que recomendaste compró un curso</span>
                  {listo && <span className="ru-estado ru-ok">¡Listo! Te contactaremos para enviarlo</span>}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

// Ventana a pantalla completa con la ruleta 3D
function VentanaRuleta({ segundos = 8, estudiante, res, premios, onCerrar, onCambio, compartirWA }) {
  const [saldo, setSaldo] = useState(res.saldo)
  const [angulo, setAngulo] = useState(0)
  const [girando, setGirando] = useState(false)
  const [ganado, setGanado] = useState(null)
  const [error, setError] = useState('')
  const cerrarRef = useRef(null)
  const n = premios.length, seg = 360 / n

  useEffect(() => {
    const esc = e => { if (e.key === 'Escape' && !girando) onCerrar() }
    window.addEventListener('keydown', esc)
    document.body.style.overflow = 'hidden'
    cerrarRef.current?.focus()
    return () => { window.removeEventListener('keydown', esc); document.body.style.overflow = '' }
  }, [girando]) // eslint-disable-line react-hooks/exhaustive-deps

  async function girar() {
    setError(''); setGanado(null); setGirando(true)
    try {
      const r = await girarRuleta(estudiante.id)
      const idx = Math.max(0, premios.findIndex(p => p.id === r.premio_id))
      const centro = idx * seg + seg / 2
      const reducir = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      const vueltas = Math.max(5, Math.round(segundos * 1.4))
      setAngulo(a => a - (a % 360) + (reducir ? 360 : 360 * vueltas) + (360 - centro) + (Math.random() - 0.5) * seg * 0.5)
      setTimeout(() => { setGirando(false); setGanado(r); setSaldo(r.saldo); onCambio() }, reducir ? 400 : segundos * 1000 + 250)
    } catch (e) { setGirando(false); setError(e.message) }
  }

  return createPortal(
    <div className="r3-ventana" role="dialog" aria-modal="true" aria-label="Ruleta de premios">
      <div className="r3-luces" aria-hidden="true" />
      <header className="r3-cabeza">
        <img src="/marca/logo-hcd-3d.webp" alt="Hablando con Datos" className="r3-logo" />
        <button ref={cerrarRef} type="button" className="r3-cerrar" onClick={onCerrar} disabled={girando} aria-label="Cerrar la ruleta">✕</button>
      </header>
      <div className="r3-escenario">
        <Rueda premios={premios} angulo={angulo} girando={girando} segundos={segundos} />
      </div>
      <div className="r3-panel" aria-live="polite">
        {ganado ? (
          <div className={`r3-ganado${ganado.tipo === 'nada' ? ' r3-nada' : ''}`}>
            {ganado.tipo !== 'nada' && <Confeti />}
            <span className="r3-ganado-etq">{ganado.tipo === 'nada' ? 'Esta vez no' : '¡Ganaste!'}</span>
            <strong>{ganado.premio}</strong>
            <p>{ganado.tipo === 'nada' ? (ganado.descripcion || 'Sigue avanzando para tu próximo giro.') : 'Para cobrarlo termina tu curso a tiempo y recomienda el Campus: cuando alguien compre con tu liga, te lo enviamos.'}</p>
            {ganado.tipo !== 'nada' && <button type="button" className="r3-btn-sec" onClick={compartirWA}>Recomendar por WhatsApp</button>}
          </div>
        ) : <p className="r3-texto">Tienes <strong>{saldo}</strong> {saldo === 1 ? 'ficha' : 'fichas'} · cada giro cuesta {res.costo}</p>}
        <button type="button" className="r3-girar" onClick={girar} disabled={girando || saldo < res.costo}>
          {girando ? 'Girando…' : saldo < res.costo ? `Te faltan ${res.costo - saldo} fichas` : ganado ? 'Girar otra vez' : '¡Girar!'}
        </button>
        {error && <p className="r3-error" role="alert">{error}</p>}
      </div>
    </div>,
    document.body
  )
}

// Ruleta con volumen: disco inclinado, canto metálico, foquitos y centro con el logo
export function Rueda({ premios, angulo = 0, girando = false, mini = false, segundos = 8 }) {
  const n = premios.length, seg = 360 / n
  const focos = Array.from({ length: mini ? 12 : 24 })
  return (
    <div className={`r3${mini ? ' r3-mini' : ''}${girando ? ' r3-girando' : ''}`}>
      <span className="r3-flecha" aria-hidden="true" />
      <div className="r3-inclina">
        <span className="r3-canto" aria-hidden="true" />
        <div className="r3-disco" style={{ transform: `rotate(${angulo}deg)`, transitionDuration: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? '.3s' : `${segundos}s` }}>
          <svg viewBox="-110 -110 220 220" role="img" aria-label={`Ruleta con ${n} premios`}>
            <defs>
              <radialGradient id="r3-luz" cx="35%" cy="30%" r="80%"><stop offset="0" stopColor="#fff" stopOpacity=".32" /><stop offset=".55" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".28" /></radialGradient>
              <linearGradient id="r3-oro" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff1c4" /><stop offset=".45" stopColor="#e0b45a" /><stop offset="1" stopColor="#8a6421" /></linearGradient>
            </defs>
            <circle r="108" fill="url(#r3-oro)" />
            <circle r="99" fill="#1a1114" />
            {premios.map((p, k) => {
              const a1 = (k * seg - 90) * Math.PI / 180, a2 = ((k + 1) * seg - 90) * Math.PI / 180
              const x1 = 96 * Math.cos(a1), y1 = 96 * Math.sin(a1), x2 = 96 * Math.cos(a2), y2 = 96 * Math.sin(a2)
              return (
                <g key={p.id}>
                  <path d={`M0 0 L${x1} ${y1} A96 96 0 ${seg > 180 ? 1 : 0} 1 ${x2} ${y2} Z`} fill={p.color || '#8B1A1A'} stroke="rgba(255,240,200,.85)" strokeWidth="1.2" />
                  {!mini && (
                    <text transform={`rotate(${(k + 0.5) * seg - 90}) translate(60 0)`} textAnchor="middle" dominantBaseline="middle" fill="#fff" fontSize={n > 8 ? 6.8 : 8} fontWeight="800" fontFamily="Inter, sans-serif" style={{ paintOrder: 'stroke', stroke: 'rgba(0,0,0,.25)', strokeWidth: 1.5 }}>
                      {corto(p.nombre)}
                    </text>
                  )}
                </g>
              )
            })}
            <circle r="96" fill="url(#r3-luz)" pointerEvents="none" />
            {focos.map((_, k) => {
              const a = (k / focos.length) * Math.PI * 2
              return <circle key={k} className={`r3-foco${k % 2 ? ' r3-foco-b' : ''}`} cx={103.5 * Math.cos(a)} cy={103.5 * Math.sin(a)} r="2.6" />
            })}
            <circle r="19" fill="url(#r3-oro)" />
            <circle r="15" fill="#fff" />
            <image href="/marca/logo-hcd-marca.webp" x="-11" y="-11" width="22" height="22" />
          </svg>
        </div>
      </div>
    </div>
  )
}

function Confeti() {
  const colores = ['#f6d78b', '#8B1A1A', '#ffffff', '#e08a2c', '#b3263a', '#2e9b57']
  return (
    <span className="r3-confeti" aria-hidden="true">
      {Array.from({ length: 36 }).map((_, i) => (
        <i key={i} style={{ '--x': `${(Math.random() - 0.5) * 520}px`, '--y': `${-140 - Math.random() * 260}px`, '--r': `${Math.random() * 720}deg`, background: colores[i % colores.length], animationDelay: `${Math.random() * 0.15}s` }} />
      ))}
    </span>
  )
}

const corto = t => { const s = String(t || ''); return s.length > 16 ? s.slice(0, 15) + '…' : s }
