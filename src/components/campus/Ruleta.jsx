import { useEffect, useRef, useState } from 'react'
import { resumenRuleta, premiosRuleta, girarRuleta, ligaRecomendacion, TIPO_PREMIO } from '../../lib/ruleta'
import { asegurarCodigoReferido } from '../../lib/tokens'
import './interactivo.css'

// Ruleta del alumno: fichas, giro (el premio lo decide el servidor) y premios con sus condiciones.
export default function Ruleta({ estudiante }) {
  const [res, setRes] = useState(undefined)
  const [premios, setPremios] = useState([])
  const [angulo, setAngulo] = useState(0)
  const [girando, setGirando] = useState(false)
  const [ganado, setGanado] = useState(null)
  const [error, setError] = useState('')
  const [copiado, setCopiado] = useState(false)
  const [codigo, setCodigo] = useState(estudiante.codigo_referido || '')
  const vivo = useRef(true)

  async function cargar() {
    const [r, p] = await Promise.all([resumenRuleta(estudiante.id), premiosRuleta()])
    if (!vivo.current) return
    setRes(r); setPremios(p)
    if (r?.codigo_referido) setCodigo(r.codigo_referido)
  }
  useEffect(() => { vivo.current = true; cargar(); return () => { vivo.current = false } }, [estudiante.id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (res === undefined) return <div className="cr-vidrio-fuerte est-hueco" aria-busy="true" />
  if (!res || !res.activa || !premios.length) return null

  const n = premios.length, seg = 360 / n
  const puede = res.saldo >= res.costo && !girando

  async function girar() {
    setError(''); setGanado(null); setGirando(true)
    try {
      const r = await girarRuleta(estudiante.id)
      const idx = Math.max(0, premios.findIndex(p => p.id === r.premio_id))
      const centro = idx * seg + seg / 2
      const reducir = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      const destino = angulo - (angulo % 360) + (reducir ? 360 : 360 * 6) + (360 - centro) + (Math.random() - 0.5) * seg * 0.5
      setAngulo(destino)
      setTimeout(() => { if (!vivo.current) return; setGirando(false); setGanado(r); cargar() }, reducir ? 400 : 4800)
    } catch (e) { setGirando(false); setError(e.message) }
  }

  async function copiarLiga() {
    let c = codigo
    try { if (!c) { c = await asegurarCodigoReferido(estudiante); setCodigo(c) } } catch (_) {}
    const liga = ligaRecomendacion(c)
    try { await navigator.clipboard.writeText(liga); setCopiado(true); setTimeout(() => setCopiado(false), 2200) } catch (_) { window.prompt('Copia tu liga:', liga) }
  }
  const compartirWA = async () => {
    let c = codigo
    try { if (!c) { c = await asegurarCodigoReferido(estudiante); setCodigo(c) } } catch (_) {}
    const t = `Estoy tomando cursos en línea de calidad automotriz en el Campus de Hablando con Datos (Core Tools, AMEF, MSA…). Te los recomiendo: ${ligaRecomendacion(c)}`
    window.open(`https://wa.me/?text=${encodeURIComponent(t)}`, '_blank', 'noopener')
  }

  return (
    <section className="ru cr-vidrio-fuerte" aria-label="Ruleta de premios">
      <div className="ru-izq">
        <div className="ru-rueda-caja">
          <span className="ru-flecha" aria-hidden="true" />
          <svg className="ru-rueda" viewBox="-110 -110 220 220" style={{ transform: `rotate(${angulo}deg)` }} role="img" aria-label={`Ruleta con ${n} premios`}>
            {premios.map((p, k) => {
              const a1 = (k * seg - 90) * Math.PI / 180, a2 = ((k + 1) * seg - 90) * Math.PI / 180
              const x1 = 100 * Math.cos(a1), y1 = 100 * Math.sin(a1), x2 = 100 * Math.cos(a2), y2 = 100 * Math.sin(a2)
              const am = ((k + 0.5) * seg - 90)
              return (
                <g key={p.id}>
                  <path d={`M0 0 L${x1} ${y1} A100 100 0 ${seg > 180 ? 1 : 0} 1 ${x2} ${y2} Z`} fill={p.color || '#8B1A1A'} stroke="#fff" strokeWidth="1.5" />
                  <text transform={`rotate(${am}) translate(58 0)`} textAnchor="middle" dominantBaseline="middle" fill="#fff" fontSize={n > 8 ? 7 : 8.5} fontWeight="700" fontFamily="Inter, sans-serif">
                    {corto(p.nombre)}
                  </text>
                </g>
              )
            })}
            <circle r="16" fill="#1a1114" stroke="#f6d78b" strokeWidth="3" />
          </svg>
        </div>
        <button type="button" className="ru-girar" onClick={girar} disabled={!puede}>
          {girando ? 'Girando…' : `Girar · ${res.costo} fichas`}
        </button>
        {error && <p className="ru-error" role="alert">{error}</p>}
      </div>

      <div className="ru-der">
        <span className="jg-etiqueta">Ruleta de premios</span>
        <h2 className="cr-titulo" style={{ fontSize: 24, margin: '2px 0 6px' }}>Tienes <span className="ru-saldo">{res.saldo}</span> {res.saldo === 1 ? 'ficha' : 'fichas'}</h2>
        <p className="cr-suave" style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>{res.mensaje || `Cada lección que terminas a tiempo te da ${res.fichas_por_leccion} ficha(s).`}</p>
        {res.saldo < res.costo && <p style={{ margin: '8px 0 0', fontSize: 14, fontWeight: 600 }}>Te faltan {res.costo - res.saldo} para tu siguiente giro. ¡Avanza una lección!</p>}

        {ganado && (
          <div className={`ru-ganado ${ganado.tipo === 'nada' ? 'ru-nada' : ''}`} role="status">
            {ganado.tipo === 'nada' ? <><strong>{ganado.premio}</strong> {ganado.descripcion}</>
              : <><strong>¡Ganaste: {ganado.premio}!</strong> Para cobrarlo termina tu curso a tiempo y recomienda el Campus: cuando alguien compre con tu liga, te lo enviamos.</>}
          </div>
        )}

        {!!(res.premios || []).length && (
          <div className="ru-mis">
            <h3>Mis premios</h3>
            <ul>
              {res.premios.map(p => {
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
        )}
        <div className="ru-compartir">
          <button type="button" className="cr-btn" onClick={compartirWA}>Recomendar por WhatsApp</button>
          <button type="button" className="cr-btn-sec" onClick={copiarLiga}>{copiado ? 'Liga copiada' : 'Copiar mi liga'}</button>
        </div>
      </div>
    </section>
  )
}

const corto = t => { const s = String(t || ''); return s.length > 16 ? s.slice(0, 15) + '…' : s }
