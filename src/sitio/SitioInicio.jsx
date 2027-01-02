import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { catalogoCampus, dinero } from '../lib/campus'
import PortadaCurso from '../components/campus/PortadaCurso.jsx'
import Asistente from '../asistente/Asistente.jsx'
import '../asistente/asistente.css'
import '../components/campus/portada.css'
import { AlumnoDelMes, RankingCampus } from './RankingCampus.jsx'
import Diagnostico from './Diagnostico.jsx'
import { LinkTerminos } from '../pages/TerminosPrivacidad.jsx'
import './sitio.css'

export const WA = 'https://wa.me/522223549353'
export const waTexto = t => `${WA}?text=${encodeURIComponent(t)}`
export const CORREO = 'ventas@hablandocondatos.com.mx'

const NAV = [['Método', '#metodo'], ['Catálogo', '#catalogo'], ['Campus', '#campus'], ['Calendario', '#calendario'], ['Diagnóstico', '#diagnostico'], ['Software', '#software'], ['Contacto', '#contacto']]
const STATS = [{ n: 28, pre: '+', l: 'años de experiencia' }, { n: 99.9, dec: 1, suf: '%', l: 'calidad a la primera (FTQ)' }, { n: 500, pre: '+', l: 'profesionales certificados' }, { n: 2011, l: 'año de fundación', plano: true }]
const HERRAMIENTAS = ['ISO 9001', 'IATF 16949', 'TISAX', 'Core Tools', 'AMEF', 'SPC', 'MSA', 'APQP', 'PPAP', 'Plan de control', '8D']
const AREAS = [
  { n: '01', l: 'Herramientas Automotrices', c: 'Core Tools', img: '/sitio/4hcd.webp', items: ['AMEF', 'APQP', 'MSA', 'SPC', 'PPAP', 'Plan de Control', 'GD&T', 'Guías CQI del AIAG'] },
  { n: '02', l: 'Sistemas de Gestión', c: 'ISO / IATF', img: '/sitio/2hcd.webp', items: ['ISO 9001', 'ISO 14001', 'ISO 45001', 'ISO 50001', 'ISO 19011', 'ISO 27001', 'ISO/IEC 17025', 'IATF 16949', 'TISAX'] },
  { n: '03', l: 'Lean Six Sigma', c: 'Lean', img: '/sitio/ihcd.webp', items: ['Yellow, Green y Black Belt', 'DOE', '8D', '5S', 'SMED', 'VSM', 'TPM', 'Teoría de Restricciones'] },
  { n: '04', l: 'Estadística, Software y RH', c: 'Datos', img: '/sitio/6hcd.webp', items: ['Estadística aplicada', 'Minitab', 'Organigramas inteligentes', 'DNC', 'Formación de instructores'] },
]
const CLIENTES = ['Brose', 'Coats', 'Ideal automotive', 'Nicro Bolta', 'Novares', 'Pelzer de México', 'La Morena', 'Artecola', 'HPP Systems']
const GALERIA = [['/sitio/campo-1.webp', 'Plan de control · Coats'], ['/sitio/2.webp', 'Recorrido en planta'], ['/sitio/3.webp', 'Taller práctico en sitio'], ['/sitio/5.webp', 'Formación de equipos'], ['/sitio/4.webp', 'Análisis en piso'], ['/sitio/7.webp', 'Sesión con tu equipo']]
const SOFTWARE = [
  ['Matriz de habilidades', 'Quién está capacitado en qué contra lo que pide IATF, VDA o ISO para cada puesto, con alertas de vencimiento.'],
  ['Preparación para auditoría', 'Puntaje de preparación, cuenta regresiva y seguimiento 8D de cada hallazgo.'],
  ['Evidencias en un clic', 'Constancias en PDF, matriz y registros listos para el auditor en un ZIP.'],
  ['Ruta de capacitación con IA', 'Dinos tu industria y tus normas: el asistente arma el plan por etapas.'],
  ['Bolsa de talento certificado', 'Publica vacantes y recibe candidatos con constancias HCD verificables.'],
  ['Indicadores vs. capacitación', 'Scrap, reclamos y PPM junto a las horas de capacitación, listo para dirección.'],
]

// Aparece al hacer scroll (respeta "reducir movimiento")
function useAparecer() {
  useEffect(() => {
    const els = document.querySelectorAll('.sw-aparece')
    if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) { els.forEach(e => e.classList.add('sw-visible')); return }
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('sw-visible'); io.unobserve(e.target) } }), { rootMargin: '0px 0px -8% 0px', threshold: 0.05 })
    els.forEach(e => io.observe(e))
    return () => io.disconnect()
  })
}

function Contador({ n, dec = 0, pre = '', suf = '', plano }) {
  const ref = useRef(null)
  const [v, setV] = useState(plano ? n : 0)
  useEffect(() => {
    if (plano || matchMedia('(prefers-reduced-motion: reduce)').matches) { setV(n); return }
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      io.disconnect()
      const t0 = performance.now()
      const paso = t => { const p = Math.min(1, (t - t0) / 1400); setV(n * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(paso) }
      requestAnimationFrame(paso)
    })
    if (ref.current) io.observe(ref.current)
    return () => io.disconnect()
  }, [n, plano])
  return <strong ref={ref}>{pre}{v.toFixed(dec)}{suf}</strong>
}

export function Encabezado({ inicio = false, onCotizar }) {
  const [menu, setMenu] = useState(false)
  const [solido, setSolido] = useState(!inicio)
  useEffect(() => {
    if (!inicio) return
    const f = () => setSolido(window.scrollY > 40)
    f(); window.addEventListener('scroll', f, { passive: true })
    return () => window.removeEventListener('scroll', f)
  }, [inicio])
  useEffect(() => { document.body.style.overflow = menu ? 'hidden' : ''; return () => { document.body.style.overflow = '' } }, [menu])
  const ir = h => inicio ? h : `/${h}`
  return (
    <header className={`sw-cab${solido ? ' sw-cab-solida' : ''}`}>
      <div className="sw-cab-int">
        <a href={inicio ? '#inicio' : '/'} className="sw-marca" aria-label="Hablando con Datos, inicio">
          <span className="sw-marca-logo"><img src="/marca/logo-hcd-marca.webp" alt="" width="30" height="30" /></span>
          <span>Hablando con Datos</span>
        </a>
        <nav className="sw-nav" aria-label="Secciones">
          {NAV.map(([t, h]) => <a key={h} href={ir(h)}>{t}</a>)}
        </nav>
        <div className="sw-cab-acc">
          <Link to="/campus" className="sw-btn sw-btn-oro sw-solo-esc">Campus</Link>
          <Link to="/portal" className="sw-btn sw-btn-borde">Entrar</Link>
          <button type="button" className="sw-menu-btn" onClick={() => setMenu(true)} aria-label="Abrir menú" aria-expanded={menu}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
          </button>
        </div>
      </div>
      {menu && createPortal(
        <div className="sw-menu" role="dialog" aria-modal="true" aria-label="Menú">
          <div className="sw-menu-cab">
            <span className="sw-marca"><span className="sw-marca-logo"><img src="/marca/logo-hcd-marca.webp" alt="" width="30" height="30" /></span><span>Hablando con Datos</span></span>
            <button type="button" className="sw-menu-btn" onClick={() => setMenu(false)} aria-label="Cerrar menú">✕</button>
          </div>
          <nav>
            {NAV.map(([t, h], i) => <a key={h} href={ir(h)} onClick={() => setMenu(false)}><small>{String(i + 1).padStart(2, '0')}</small>{t}</a>)}
          </nav>
          <div className="sw-menu-pie">
            <Link to="/campus" className="sw-btn sw-btn-oro" onClick={() => setMenu(false)}>Entrar al Campus</Link>
            {onCotizar && <button type="button" className="sw-btn sw-btn-borde" onClick={() => { setMenu(false); onCotizar() }}>Cotizar gratis</button>}
            <a href={WA} className="sw-suave" target="_blank" rel="noopener noreferrer">WhatsApp · 222 354 9353</a>
            <a href={`mailto:${CORREO}`} className="sw-suave">{CORREO}</a>
          </div>
        </div>, document.body)}
    </header>
  )
}

export function Pie() {
  return (
    <footer className="sw-pie">
      <div className="sw-pie-int">
        <div>
          <span className="sw-marca"><span className="sw-marca-logo"><img src="/marca/logo-hcd-marca.webp" alt="" width="30" height="30" /></span><span>Hablando con Datos</span></span>
          <p className="sw-suave">Consultoría en sistemas de gestión y capacitación para la industria desde 2011.</p>
          <img src="/sitio/aiag-member.webp" alt="Miembro AIAG" width="140" height="70" className="sw-aiag" loading="lazy" />
        </div>
        <div>
          <h4>Sitio</h4>
          {NAV.map(([t, h]) => <a key={h} href={`/${h}`}>{t}</a>)}
        </div>
        <div>
          <h4>Plataforma</h4>
          <Link to="/campus">Campus en línea</Link>
          <Link to="/ranking">Ranking de alumnos</Link>
          <Link to="/estudiante/acceso">Portal de alumno</Link>
          <Link to="/empresa/acceso">Portal de empresa</Link>
        </div>
        <div>
          <h4>Contacto</h4>
          <a href={WA} target="_blank" rel="noopener noreferrer">WhatsApp · 222 354 9353</a>
          <a href={`mailto:${CORREO}`}>{CORREO}</a>
          <span className="sw-legal"><LinkTerminos /></span>
        </div>
      </div>
      <p className="sw-pie-fin">© {new Date().getFullYear()} Hablando con Datos · Puebla, México</p>
    </footer>
  )
}

export function WhatsAppFlotante() {
  return (
    <a className="sw-wa" href={waTexto('Hola, quiero información de Hablando con Datos.')} target="_blank" rel="noopener noreferrer" aria-label="Escríbenos por WhatsApp">
      <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.3 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.6-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.9s.7-2.1 1-2.4c.3-.3.6-.3.8-.3h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .5l-.4.6-.4.4c-.1.2-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1c.2-.3.4-.2.6-.1l2 .9c.3.1.5.2.5.3.1.2.1.7-.1 1.3Z" /></svg>
    </a>
  )
}

export function CotizarPublico({ abierto, texto, onCerrar }) {
  if (!abierto) return null
  return createPortal(
    <div className="asis-capa cr-claro">
      <div className="asis-velo" onClick={onCerrar} aria-hidden="true" />
      <div className="asis-cajon" role="dialog" aria-modal="true" aria-label="Cotizar un curso">
        <Asistente key={abierto} rol="publico" ctx={{}} variante="panel" titulo="Cotiza gratis" soloCotizacion mensajeInicial={texto || undefined} enfocar onCerrar={onCerrar} />
      </div>
    </div>, document.body)
}

export default function SitioInicio() {
  const [cursos, setCursos] = useState(null)
  const [campus, setCampus] = useState([])
  const [cotizar, setCotizar] = useState(null) // { n, texto }
  useAparecer()

  useEffect(() => {
    document.title = 'Hablando con Datos · Consultoría y capacitación en calidad industrial'
    const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' })
    supabase.from('proximos_cursos').select('id, curso_nombre, fecha, hora, modalidad, tipo_costo, precio, cupo_maximo, cupo_ocupado, codigo_promo, estado, tipo_curso, mostrar_en, empresa_id')
      .gte('fecha', hoy).order('fecha', { ascending: true }).limit(12)
      .then(({ data }) => setCursos((data || []).filter(c => c.estado !== 'cerrado' && c.tipo_curso !== 'empresa' && c.mostrar_en !== 'empresa' && !c.empresa_id)))
      .catch(() => setCursos([]))
    catalogoCampus().then(l => setCampus(l.filter(c => c.precio !== null && c.precio !== undefined).slice(0, 3))).catch(() => {})
  }, [])

  const abrirCotizar = texto => setCotizar({ n: Date.now(), texto })
  useEffect(() => { if (window.location.pathname === '/cotizar') abrirCotizar() }, [])

  return (
    <div className="sw">
      <a href="#contenido" className="sw-saltar">Saltar al contenido</a>
      <Encabezado inicio onCotizar={() => abrirCotizar()} />
      <main id="contenido">
        {/* ── Portada ── */}
        <section id="inicio" className="sw-hero">
          <video className="sw-hero-video" src="/sitio/hcd.mp4" poster="/sitio/ihcd.webp" autoPlay muted loop playsInline preload="metadata" aria-hidden="true" />
          <div className="sw-hero-velo" aria-hidden="true" />
          <div className="sw-hero-int">
            <p className="sw-etq sw-etq-claro">Consultoría de ingeniería de calidad · desde 2011</p>
            <h1>Transformación sistémica de datos en <em>eficiencia operativa.</em></h1>
            <p className="sw-hero-sub">Convertimos la variabilidad de tus procesos en estructura, control y excelencia operativa. Capacitación, consultoría y software para cualquier industria.</p>
            <div className="sw-hero-acc">
              <a href="#diagnostico" className="sw-btn sw-btn-oro sw-btn-g">Iniciar diagnóstico →</a>
              <button type="button" className="sw-btn sw-btn-vidrio sw-btn-g" onClick={() => abrirCotizar()}>Cotizar gratis</button>
              <a href="#campus" className="sw-liga-clara">Conoce el Campus en línea ↓</a>
            </div>
          </div>
          <div className="sw-cinta" aria-hidden="true"><div>{[...HERRAMIENTAS, ...HERRAMIENTAS].map((t, i) => <span key={i}>{t}</span>)}</div></div>
        </section>

        {/* ── Números ── */}
        <section className="sw-stats" aria-label="Hablando con Datos en números">
          {STATS.map(s => <div key={s.l} className="sw-aparece"><Contador {...s} /><span>{s.l}</span></div>)}
        </section>

        {/* ── Método ── */}
        <section id="metodo" className="sw-sec sw-metodo">
          <div className="sw-metodo-img sw-aparece"><img src="/sitio/5hcd.webp" alt="Automóvil desarmado pieza por pieza" loading="lazy" /><span>Desarmamos tu proceso, pieza por pieza</span></div>
          <div className="sw-aparece">
            <p className="sw-etq">01 — Nuestro método</p>
            <h2>Capacitamos con tus propios casos</h2>
            <p className="sw-lead">Tus ISO, AMEF, SPC y demás documentos de planta son el material del curso. Trabajamos sobre ellos y tu equipo aprende a hacerlos haciéndolos.</p>
            <div className="sw-chips">{HERRAMIENTAS.map(t => <span key={t}>{t}</span>)}</div>
            <a href={waTexto('Hola, quiero hablar con un consultor.')} target="_blank" rel="noopener noreferrer" className="sw-btn sw-btn-guinda">Hablar con un consultor →</a>
          </div>
        </section>

        {/* ── Catálogo ── */}
        <section id="catalogo" className="sw-sec">
          <div className="sw-sec-cab sw-aparece">
            <p className="sw-etq">02 — Catálogo</p>
            <h2>Formación técnica que se aplica en el piso</h2>
            <p className="sw-lead">Cuatro áreas, un mismo método: tu equipo trabaja sobre los documentos reales de tu planta.</p>
          </div>
          <div className="sw-areas">
            {AREAS.map(a => (
              <article key={a.n} className="sw-area sw-aparece">
                <div className="sw-area-img"><img src={a.img} alt="" loading="lazy" /><span>{a.n}</span></div>
                <div className="sw-area-cuerpo">
                  <small>{a.c}</small>
                  <h3>{a.l}</h3>
                  <ul>{a.items.map(it => <li key={it}>{it}</li>)}</ul>
                  <div className="sw-area-acc">
                    <button type="button" className="sw-btn sw-btn-guinda" onClick={() => abrirCotizar(`Quiero cotizar un curso de ${a.l}`)}>Cotizar</button>
                    <a href="#calendario" className="sw-liga">Ver fechas →</a>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* ── Campus (énfasis) ── */}
        <section id="campus" className="sw-campus">
          <div className="sw-campus-int">
            <div className="sw-campus-cab sw-aparece">
              <p className="sw-etq sw-etq-oro">03 — Campus en línea</p>
              <h2>Aprende, compite y gana</h2>
              <p className="sw-lead sw-claro">Cursos con presentaciones narradas, juegos y casos reales. Cada lección suma puntos, cada constancia sube tu cinta y el mejor del mes se lleva el reconocimiento. Terminando a tiempo ganas fichas para la ruleta de premios.</p>
              <div className="sw-campus-pasos">
                {[['🎯', '10 puntos', 'por cada lección terminada'], ['🏅', '100 puntos', 'por cada constancia'], ['🥋', 'Cintas', 'de blanca a negra según tus cursos'], ['🎡', 'Ruleta', 'premios por terminar a tiempo']].map(([i, t, d]) => (
                  <div key={t}><span aria-hidden="true">{i}</span><b>{t}</b><small>{d}</small></div>
                ))}
              </div>
              <div className="sw-hero-acc">
                <Link to="/campus" className="sw-btn sw-btn-oro sw-btn-g">Entrar al Campus</Link>
                <Link to="/ranking" className="sw-liga-clara">Ver ranking completo →</Link>
              </div>
            </div>
            <div className="sw-campus-rk sw-aparece">
              <AlumnoDelMes oscuro />
              <div className="sw-campus-tabla"><RankingCampus limite={5} compacto /></div>
            </div>
          </div>
          {campus.length > 0 && (
            <div className="sw-campus-cursos">
              {campus.map(c => (
                <Link key={c.id} to={`/campus/${c.slug || c.id}`} className="sw-curso sw-aparece">
                  <PortadaCurso curso={c} titulo={!c.imagen_url} />
                  <div className="sw-curso-cuerpo">
                    <b>{c.titulo}</b>
                    <span>{Number(c.precio) === 0 ? 'Gratis' : dinero(c.precio)}{c.inscritos ? ` · ${c.inscritos} inscritos` : ''}</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
          <img className="sw-hamster" src="/marca/hamster-base.webp" alt="" aria-hidden="true" loading="lazy" />
        </section>

        {/* ── Clientes ── */}
        <section id="clientes" className="sw-sec">
          <div className="sw-sec-cab sw-aparece">
            <p className="sw-etq">04 — Clientes</p>
            <h2>Más de 100 empresas del ramo industrial nos respaldan</h2>
          </div>
          <ul className="sw-clientes sw-aparece">{CLIENTES.map(c => <li key={c}>{c}</li>)}</ul>
          <div className="sw-galeria" tabIndex={0} aria-label="Fotos de sesiones en planta">
            {GALERIA.map(([src, cap]) => <figure key={src}><img src={src} alt={cap} loading="lazy" /><figcaption>{cap}</figcaption></figure>)}
          </div>
        </section>

        {/* ── Calendario ── */}
        <section id="calendario" className="sw-sec sw-cal">
          <div className="sw-sec-cab sw-aparece">
            <p className="sw-etq">05 — Calendario</p>
            <h2>Próximas fechas: agenda tu lugar</h2>
            <p className="sw-lead">Sesiones en vivo con cupo limitado. Reserva y recibe la confirmación por WhatsApp.</p>
          </div>
          {cursos === null ? <div className="sw-cargando" aria-busy="true" />
            : !cursos.length ? (
              <div className="sw-vacio sw-aparece">
                <p>Estamos programando las próximas fechas. Escríbenos y te avisamos primero.</p>
                <a href={waTexto('Hola, quiero que me avisen de las próximas fechas de cursos.')} target="_blank" rel="noopener noreferrer" className="sw-btn sw-btn-guinda">Avisarme por WhatsApp</a>
              </div>
            ) : (
              <div className="sw-fechas">
                {cursos.map(c => {
                  const f = new Date(c.fecha + 'T12:00:00')
                  const lugares = c.cupo_maximo ? Math.max(0, c.cupo_maximo - (c.cupo_ocupado || 0)) : null
                  return (
                    <article key={c.id} className="sw-fecha sw-aparece">
                      <div className="sw-fecha-dia"><b>{f.getDate()}</b><span>{f.toLocaleDateString('es-MX', { month: 'short' }).replace('.', '')}</span></div>
                      <div className="sw-fecha-cuerpo">
                        <h3>{c.curso_nombre}</h3>
                        <p>{[c.hora, c.modalidad === 'zoom' ? 'En línea (Zoom)' : c.modalidad, c.tipo_costo === 'sin_costo' ? 'Sin costo' : c.precio ? dinero(c.precio) : null].filter(Boolean).join(' · ')}</p>
                        {lugares !== null && <small className={lugares <= 3 ? 'sw-pocos' : ''}>{lugares === 0 ? 'Cupo lleno' : `${lugares} lugar(es) disponibles`}</small>}
                      </div>
                      <a className="sw-btn sw-btn-guinda" target="_blank" rel="noopener noreferrer"
                        href={waTexto(`Hola, quiero reservar mi lugar en "${c.curso_nombre}" del ${f.toLocaleDateString('es-MX', { day: 'numeric', month: 'long' })}.`)}>Reservar</a>
                    </article>
                  )
                })}
              </div>
            )}
        </section>

        {/* ── Diagnóstico ── */}
        <section id="diagnostico" className="sw-diag-sec">
          <Diagnostico />
        </section>

        {/* ── Software ── */}
        <section id="software" className="sw-sec">
          <div className="sw-sec-cab sw-aparece">
            <p className="sw-etq">07 — Plataforma</p>
            <h2>Toda la capacitación de tu planta, en un solo lugar</h2>
            <p className="sw-lead">El portal de empresa de HCD hace lo que tu ERP no: demuestra la competencia de tu personal ante el auditor.</p>
          </div>
          <div className="sw-soft">
            {SOFTWARE.map(([t, d], i) => <article key={t} className="sw-soft-item sw-aparece"><span>{String.fromCharCode(65 + i)}</span><h3>{t}</h3><p>{d}</p></article>)}
          </div>
          <div className="sw-centro sw-aparece">
            <Link to="/empresa/acceso" className="sw-btn sw-btn-guinda sw-btn-g">Pruébalo gratis 30 días</Link>
          </div>
        </section>

        {/* ── Contacto ── */}
        <section id="contacto" className="sw-contacto">
          <img src="/sitio/3hcd.webp" alt="" aria-hidden="true" loading="lazy" />
          <div className="sw-contacto-int sw-aparece">
            <p className="sw-etq sw-etq-oro">08 — Contacto</p>
            <h2>Hablemos de la variabilidad de tus procesos.</h2>
            <p className="sw-lead sw-claro">Agenda una sesión técnica sin costo. Revisamos tus indicadores de calidad y trazamos la ruta hacia la certificación.</p>
            <div className="sw-hero-acc">
              <a href={waTexto('Hola, quiero agendar una sesión técnica.')} target="_blank" rel="noopener noreferrer" className="sw-btn sw-btn-oro sw-btn-g">WhatsApp · 222 354 9353</a>
              <button type="button" className="sw-btn sw-btn-vidrio sw-btn-g" onClick={() => abrirCotizar()}>Cotizar gratis</button>
              <a href={`mailto:${CORREO}`} className="sw-liga-clara">{CORREO}</a>
            </div>
          </div>
        </section>
      </main>
      <Pie />
      <WhatsAppFlotante />
      <CotizarPublico abierto={cotizar?.n} texto={cotizar?.texto} onCerrar={() => setCotizar(null)} />
    </div>
  )
}
