import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom'
import Notificaciones from './Notificaciones.jsx'
import { useAuth } from '../hooks/useAuth.jsx'
import { logout } from '../lib/supabase'
import { useEffect, useMemo, useRef, useState, Suspense } from 'react'
import { LanzadorAsistente } from '../asistente/Asistente.jsx'
import './admin-layout.css'
import { cargarPermisos, puede, seccionDeRuta, esPrincipal } from '../lib/permisos'

// ── Íconos de trazo (uno por sección) ──
const trazo = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }
const I = {
  tablero: <svg {...trazo}><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></svg>,
  libro: <svg {...trazo}><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z" /><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" /></svg>,
  calendario: <svg {...trazo}><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></svg>,
  personas: <svg {...trazo}><path d="M17 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9.5" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8" /></svg>,
  constancia: <svg {...trazo}><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" /><path d="M14 3v6h6M8 13h8M8 17h5" /></svg>,
  campus: <svg {...trazo}><rect x="2" y="4" width="20" height="13" rx="2" /><path d="M10 8.5v5l4-2.5z" /><path d="M8 21h8" /></svg>,
  estrella: <svg {...trazo}><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z" /></svg>,
  caja: <svg {...trazo}><path d="M21 8l-9-5-9 5 9 5 9-5z" /><path d="M3 8v8l9 5 9-5V8M12 13v8" /></svg>,
  edificio: <svg {...trazo}><rect x="4" y="2" width="16" height="20" rx="1.5" /><path d="M9 22v-4h6v4M8 6h2M14 6h2M8 10h2M14 10h2M8 14h2M14 14h2" /></svg>,
  maletin: <svg {...trazo}><rect x="2" y="7" width="20" height="14" rx="2" /><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2M2 13h20" /></svg>,
  apreton: <svg {...trazo}><path d="M11 17l2 2a1.4 1.4 0 0 0 2-2l-3-3M14 14l2.5 2.5a1.4 1.4 0 0 0 2-2L15 11M8 14l-3-3 5-5 3 1 4-1 4 4-3 3" /><path d="M2 11l3 3M22 11l-3 3" /></svg>,
  moneda: <svg {...trazo}><circle cx="12" cy="12" r="9" /><path d="M15 9.5a3 3 0 0 0-3-1.5c-1.7 0-3 .9-3 2.2 0 3 6 1.6 6 4.6 0 1.3-1.3 2.2-3 2.2a3.2 3.2 0 0 1-3-1.5M12 6v2M12 16v2" /></svg>,
  etiqueta: <svg {...trazo}><path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z" /><circle cx="7.5" cy="7.5" r="1.5" /></svg>,
  documento: <svg {...trazo}><path d="M6 2h9l5 5v15H6z" /><path d="M15 2v5h5M9 13h6M9 17h6M9 9h2" /></svg>,
  ajustes: <svg {...trazo}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>,
  chat: <svg {...trazo}><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>,
  chispa: <svg {...trazo}><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" /></svg>,
  boleto: <svg {...trazo}><path d="M3 9a3 3 0 0 0 0 6v4h18v-4a3 3 0 0 0 0-6V5H3z" /><path d="M13 5v2M13 11v2M13 17v2" /></svg>,
  telescopio: <svg {...trazo}><path d="M10 10l-6 3 1 2 6-3M10 10l7-4 2 4-7 4M10 10l2 4M12 14l-2 7M12 14l3 7" /></svg>,
  regalo: <svg {...trazo}><rect x="3" y="8" width="18" height="4" rx="1" /><path d="M12 8v13M19 12v9H5v-9M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5" /></svg>,
  cartera: <svg {...trazo}><path d="M20 7H5a2 2 0 0 1 0-4h13v4" /><path d="M3 5v14a2 2 0 0 0 2 2h15V7" /><circle cx="16" cy="14" r="1.3" /></svg>,
  tarjeta: <svg {...trazo}><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20M6 15h4" /></svg>,
  candado: <svg {...trazo}><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>,
  buscar: <svg {...trazo}><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></svg>,
  flecha: <svg {...trazo} width="14" height="14"><path d="M9 6l6 6-6 6" /></svg>,
  menu: <svg {...trazo} width="20" height="20"><path d="M4 6h16M4 12h16M4 18h16" /></svg>,
  cerrar: <svg {...trazo} width="20" height="20"><path d="M18 6L6 18M6 6l12 12" /></svg>,
  llave: <svg {...trazo} width="16" height="16"><circle cx="7.5" cy="15.5" r="4.5" /><path d="M10.7 12.3L21 2M17 6l3 3M15 8l2 2" /></svg>,
  salir: <svg {...trazo} width="16" height="16"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" /></svg>,
  externo: <svg {...trazo} width="15" height="15"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3" /></svg>,
}

const GRUPOS = [
  { id: 'inicio', titulo: null, items: [{ to: '/admin', label: 'Dashboard', icon: I.tablero, end: true }] },
  { id: 'capacitacion', titulo: 'Capacitación', items: [
    { to: '/admin/cursos', label: 'Catálogo de cursos', icon: I.libro },
    { to: '/admin/confirmados', label: 'Calendario de cursos', icon: I.calendario },
    { to: '/admin/participantes', label: 'Participantes', icon: I.personas },
    { to: '/admin/certificados', label: 'Certificados', icon: I.constancia },
    { to: '/admin/autogestivos', label: 'Campus autogestivo', icon: I.campus },
    { to: '/admin/comunidad', label: 'Comunidad de alumnos', icon: I.chat },
    { to: '/admin/evaluaciones', label: 'Evaluaciones', icon: I.estrella },
    { to: '/admin/auditoria', label: 'Auditoría / ZIP', icon: I.caja },
  ] },
  { id: 'comercial', titulo: 'Comercial', items: [
    { to: '/admin/empresas', label: 'Empresas', icon: I.edificio },
    { to: '/admin/solicitudes', label: 'Solicitudes del asistente', icon: I.chat },
    { to: '/admin/cotizador-especial', label: 'Cotizador especial', icon: I.chispa },
    { to: '/admin/cotizaciones', label: 'Cotizaciones', icon: I.documento },
    { to: '/admin/compras', label: 'Compras y solicitudes', icon: I.boleto },
    { to: '/admin/seguimiento', label: 'Seguimiento comercial', icon: I.telescopio },
    { to: '/admin/ventas', label: 'Ventas y cobranza', icon: I.moneda },
    { to: '/admin/candidatos', label: 'Candidatos', icon: I.maletin },
    { to: '/admin/marketing', label: 'Marketing', icon: I.chispa },
  ] },
  { id: 'membresias', titulo: 'Membresías y aliados', items: [
    { to: '/admin/recompensas', label: 'Recompensas y membresías', icon: I.regalo },
    { to: '/admin/vendedores', label: 'Vendedores', icon: I.apreton },
    { to: '/admin/comisiones', label: 'Comisiones', icon: I.cartera },
    { to: '/admin/renta', label: 'Renta de plataforma', icon: I.tarjeta },
  ] },
  { id: 'config', titulo: 'Configuración', items: [
    { to: '/admin/precios', label: 'Precios y catálogo', icon: I.etiqueta },
    { to: '/admin/cotizador-config', label: 'Config. cotizador', icon: I.ajustes },
    { to: '/admin/equipo', label: 'Equipo y permisos', icon: I.candado, soloPrincipal: true },
    { to: '/admin/asistente', label: 'Asistente HCD', icon: I.chispa },
  ] },
]
const TODAS = GRUPOS.flatMap(g => g.items.map(it => ({ ...it, grupo: g.titulo })))
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const CLAVE_GRUPOS = 'hcd_admin_grupos'

export default function AdminLayout() {
  const { session, loading, tardando, sesionLocal } = useAuth()
  // Si ya hay sesión guardada en este navegador, mostramos el panel de inmediato
  // mientras Supabase confirma/renueva el acceso en segundo plano.
  const ses = session || (loading ? sesionLocal : null)
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [cajonAbierto, setCajonAbierto] = useState(false)
  const [permisos, setPermisos] = useState(null)
  useEffect(() => { if (ses?.user?.email) cargarPermisos().then(setPermisos) }, [ses?.user?.email])
  const permitido = it => {
    if (!permisos) return true
    if (it.soloPrincipal) return esPrincipal(permisos)
    return puede(permisos, seccionDeRuta(it.to))
  }
  const grupos = GRUPOS.map(g => ({ ...g, items: g.items.filter(permitido) })).filter(g => g.items.length)

  useEffect(() => { if (!loading && !session) navigate('/login') }, [session, loading])
  useEffect(() => { setCajonAbierto(false); window.scrollTo(0, 0) }, [pathname])
  useEffect(() => {
    if (!cajonAbierto) return
    const esc = e => { if (e.key === 'Escape') setCajonAbierto(false) }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [cajonAbierto])

  const actual = TODAS.filter(it => it.end ? pathname === it.to : pathname.startsWith(it.to)).sort((a, b) => b.to.length - a.to.length)[0]

  if (loading && !ses) return (
    <div className="adm-carga">
      <BarraCarga />
      <div style={{ textAlign: 'center' }}>
        <div className="adm-giro" />
        <div style={{ color: '#5e4c52', fontSize: 14 }}>Cargando panel…</div>
        {tardando && <AvisoLento />}
      </div>
    </div>
  )
  if (!ses) return null

  const seccion = seccionDeRuta(pathname)
  const sinPermiso = permisos && !(seccion === 'equipo' ? esPrincipal(permisos) : puede(permisos, seccion))
  const ctxAsistente = { irA: destino => navigate(destino), permisos }

  return (
    <div className="adm cr-fondo cr-claro">
      <aside className="adm-lateral" aria-label="Menú del panel">
        <Lateral grupos={grupos} rol={permisos?.rol} email={ses.user?.email} onIr={() => setCajonAbierto(false)} onCambiarClave={() => navigate('/restablecer')} onSalir={() => { logout(); navigate('/login') }} />
      </aside>

      {cajonAbierto && (
        <div className="adm-capa" role="dialog" aria-modal="true" aria-label="Menú del panel">
          <div className="adm-velo" onClick={() => setCajonAbierto(false)} aria-hidden="true" />
          <aside className="adm-lateral adm-cajon">
            <button type="button" className="adm-cerrar" onClick={() => setCajonAbierto(false)} aria-label="Cerrar menú">{I.cerrar}</button>
            <Lateral grupos={grupos} rol={permisos?.rol} email={ses.user?.email} enfocar onIr={() => setCajonAbierto(false)} onCambiarClave={() => navigate('/restablecer')} onSalir={() => { logout(); navigate('/login') }} />
          </aside>
        </div>
      )}

      <div className="adm-cuerpo">
        <header className="adm-barra">
          <div className="adm-barra-izq">
            <button type="button" className="adm-menu" onClick={() => setCajonAbierto(true)} aria-label="Abrir menú">{I.menu}</button>
            <nav aria-label="Ubicación" className="adm-migas">
              <span>Panel</span>
              {actual?.grupo && <><span className="adm-migas-sep">{I.flecha}</span><span>{actual.grupo}</span></>}
              <span className="adm-migas-sep">{I.flecha}</span>
              <strong>{actual?.label || 'Panel'}</strong>
            </nav>
          </div>
          <div className="adm-barra-der">
            <a href="/campus" target="_blank" rel="noopener noreferrer" className="adm-enlace">{I.externo}<span>Campus</span></a>
            <Notificaciones />
          </div>
        </header>

        <main className="adm-contenido cr-legado">
          {loading && <BarraCarga />}
          {loading && tardando && <AvisoLento enLinea />}
          <Suspense fallback={<div className="adm-seccion-cargando">Cargando sección…</div>}>
            <div key={pathname} className="adm-entra">{sinPermiso
              ? <div className="cr-vidrio-fuerte" style={{ borderRadius: 20, padding: 28, textAlign: 'center' }}><h2 className="cr-titulo" style={{ margin: 0 }}>Sin acceso a esta sección</h2><p className="cr-suave">El administrador principal puede darte acceso desde Equipo y permisos.</p></div>
              : <Outlet />}</div>
          </Suspense>
        </main>
      </div>

      <LanzadorAsistente rol="admin" ctx={ctxAsistente} />
    </div>
  )
}

function Lateral({ grupos = GRUPOS, rol, email, onIr, onCambiarClave, onSalir, enfocar }) {
  const [busca, setBusca] = useState('')
  const [cerrados, setCerrados] = useState(() => { try { return JSON.parse(localStorage.getItem(CLAVE_GRUPOS) || '[]') } catch (_) { return [] } })
  const entrada = useRef(null)
  const navigate = useNavigate()

  useEffect(() => { if (enfocar) entrada.current?.focus() }, [enfocar])
  useEffect(() => {
    // Atajo: Ctrl/⌘ + K enfoca el buscador de secciones
    const atajo = e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); entrada.current?.focus() } }
    window.addEventListener('keydown', atajo)
    return () => window.removeEventListener('keydown', atajo)
  }, [])

  function alternar(id) {
    setCerrados(c => {
      const n = c.includes(id) ? c.filter(x => x !== id) : [...c, id]
      try { localStorage.setItem(CLAVE_GRUPOS, JSON.stringify(n)) } catch (_) {}
      return n
    })
  }

  const permitidas = useMemo(() => new Set(grupos.flatMap(g => g.items.map(i => i.to))), [grupos])
  const resultados = useMemo(() => busca.trim() ? TODAS.filter(it => permitidas.has(it.to)).filter(it => norm(it.label + ' ' + (it.grupo || '')).includes(norm(busca.trim()))) : null, [busca])
  const iniciales = (email || 'A').split('@')[0].split(/[._-]/).map(x => x[0]).join('').slice(0, 2).toUpperCase()

  return (
    <div className="adm-lateral-int">
      <div className="adm-marca">
        <span className="adm-marca-icono" aria-hidden="true" />
        <span><strong>Hablando con Datos</strong><small>Panel administrador</small></span>
      </div>

      <form className="adm-busca" role="search" onSubmit={e => { e.preventDefault(); if (resultados?.[0]) { navigate(resultados[0].to); setBusca(''); onIr?.() } }}>
        {I.buscar}
        <label htmlFor={`adm-busca-${enfocar ? 'm' : 'd'}`} className="adm-oculto">Buscar sección</label>
        <input id={`adm-busca-${enfocar ? 'm' : 'd'}`} ref={entrada} value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar sección" autoComplete="off" />
        <kbd>Ctrl K</kbd>
      </form>

      <nav className="adm-nav">
        {resultados ? (
          resultados.length ? resultados.map(it => <Item key={it.to} it={it} onIr={() => { setBusca(''); onIr?.() }} detalle={it.grupo} />)
            : <p className="adm-vacio">Sin resultados para “{busca}”.</p>
        ) : grupos.map(g => (
          <div key={g.id} className="adm-grupo">
            {g.titulo && (
              <button type="button" className="adm-grupo-titulo" aria-expanded={!cerrados.includes(g.id)} onClick={() => alternar(g.id)}>
                <span>{g.titulo}</span><span className="adm-chevron" aria-hidden="true">{I.flecha}</span>
              </button>
            )}
            {!cerrados.includes(g.id) && <div className="adm-grupo-items">{g.items.map(it => <Item key={it.to} it={it} onIr={onIr} />)}</div>}
          </div>
        ))}
      </nav>

      <div className="adm-usuario">
        <span className="adm-avatar" aria-hidden="true">{iniciales}</span>
        <span className="adm-usuario-texto"><strong>{rol === 'colaborador' ? 'Colaborador' : 'Administrador principal'}</strong><small title={email}>{email}</small></span>
        <button type="button" className="adm-icono" onClick={onCambiarClave} aria-label="Cambiar contraseña" title="Cambiar contraseña">{I.llave}</button>
        <button type="button" className="adm-icono" onClick={onSalir} aria-label="Cerrar sesión" title="Cerrar sesión">{I.salir}</button>
      </div>
    </div>
  )
}

function Item({ it, onIr, detalle }) {
  return (
    <NavLink to={it.to} end={it.end} onClick={onIr} className={({ isActive }) => `adm-item${isActive ? ' adm-item-activo' : ''}`}>
      <span className="adm-item-icono">{it.icon}</span>
      <span className="adm-item-texto">{it.label}{detalle && <small>{detalle}</small>}</span>
    </NavLink>
  )
}

// Barra animada arriba de la pantalla mientras se conecta con el servidor
function BarraCarga() {
  return <div className="adm-barra-carga" aria-hidden="true"><span /></div>
}

// Aviso cuando la conexión tarda: invita a recargar (F5)
function AvisoLento({ enLinea }) {
  return (
    <div className={enLinea ? 'adm-aviso adm-aviso-linea' : 'adm-aviso'} role="status">
      <span>La conexión con el servidor está lenta. Si no termina de cargar, presiona <strong>F5</strong> o el botón de recargar.</span>
      <button type="button" className="cr-btn" onClick={() => window.location.reload()} style={{ minHeight: 40 }}>Recargar (F5)</button>
    </div>
  )
}
