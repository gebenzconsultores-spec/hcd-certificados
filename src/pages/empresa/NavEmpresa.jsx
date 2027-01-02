import { useEffect, useRef, useState } from 'react'
import './empresa.css'

const t = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }
export const I = {
  chispa: <svg {...t}><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z" /><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" /></svg>,
  tablero: <svg {...t}><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></svg>,
  personas: <svg {...t}><circle cx="9" cy="8" r="3.2" /><path d="M3 20a6 6 0 0 1 12 0" /><path d="M16 4.5a3 3 0 0 1 0 6M21 20a5.5 5.5 0 0 0-4-5.3" /></svg>,
  calendario: <svg {...t}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /><path d="M8 14h3v3H8z" /></svg>,
  constancia: <svg {...t}><path d="M7 3h7l5 5v13H7z" /><path d="M14 3v5h5" /><circle cx="12" cy="14" r="2.5" /><path d="M10.5 16.3 10 20l2-1 2 1-.5-3.7" /></svg>,
  libro: <svg {...t}><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z" /><path d="M4 19V5M8 7h7" /></svg>,
  ruta: <svg {...t}><circle cx="6" cy="18" r="2.5" /><circle cx="18" cy="6" r="2.5" /><path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5" /></svg>,
  cotizacion: <svg {...t}><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 12h6M9 16h3" /></svg>,
  maletin: <svg {...t}><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18" /></svg>,
  candidato: <svg {...t}><circle cx="12" cy="8" r="3.5" /><path d="M5 21a7 7 0 0 1 14 0" /><path d="M17 4l2 2 3-3" /></svg>,
  consultoria: <svg {...t}><path d="M9 11l3 3 8-8" /><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" /></svg>,
  etiqueta: <svg {...t}><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z" /><circle cx="7.5" cy="7.5" r="1.5" /></svg>,
  tarjeta: <svg {...t}><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20M6 15h4" /></svg>,
  ayuda: <svg {...t}><circle cx="12" cy="12" r="9" /><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5V14M12 17h.01" /></svg>,
  menu: <svg {...t} width="22" height="22"><path d="M4 6h16M4 12h16M4 18h16" /></svg>,
  cerrar: <svg {...t} width="22" height="22"><path d="M18 6 6 18M6 6l12 12" /></svg>,
  llave: <svg {...t} width="18" height="18"><circle cx="7.5" cy="15.5" r="4.5" /><path d="M10.7 12.3 21 2M17 6l3 3M15 8l2 2" /></svg>,
  estrella: <svg {...t} width="18" height="18"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z" /></svg>,
  matriz: <svg {...t}><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 9h18M3 15h18M9 3v18M15 3v18" /></svg>,
  escudo: <svg {...t}><path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6z" /><path d="m8.5 12 2.5 2.5 4.5-5" /></svg>,
  grafica: <svg {...t}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>,
  chat: <svg {...t}><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1.1-4.6A8 8 0 1 1 21 12z" /><path d="M8.5 11h7M8.5 14.5h4" /></svg>,
  trofeo: <svg {...t}><path d="M8 4h8v5a4 4 0 0 1-8 0z" /><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 21h8M9 17h6" /></svg>,
  examen: <svg {...t}><path d="M9 3h6l1 2h3v16H5V5h3z" /><path d="m9 12 2 2 4-4" /></svg>,
  regalo: <svg {...t}><rect x="3" y="8" width="18" height="5" rx="1" /><path d="M5 13v8h14v-8M12 8v13M12 8S10.5 3 8 4s-1 4 4 4c5 0 6.5-3 4-4s-4 4-4 4" /></svg>,
  llave2: <svg {...t}><circle cx="8" cy="15" r="4" /><path d="m11 12 9-9M17 6l3 3" /></svg>,
  salir: <svg {...t} width="18" height="18"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" /></svg>,
}

export const SECCIONES_EMPRESA = [
  { titulo: null, items: [
    { id: 'asistente', label: 'Asistente HCD', icon: I.chispa, nota: 'Pídele lo que necesites' },
    { id: 'resumen', label: 'Resumen', icon: I.tablero },
  ] },
  { titulo: 'Mi personal', items: [
    { id: 'empleados', label: 'Empleados', icon: I.personas },
    { id: 'asignaciones', label: 'Cursos asignados', icon: I.calendario },
  ] },
  { titulo: 'Cumplimiento', items: [
    { id: 'matriz', label: 'Matriz de habilidades', icon: I.matriz, nuevo: 'Nuevo' },
    { id: 'preparacion', label: 'Preparación para auditoría', icon: I.escudo, nuevo: 'Nuevo' },
    { id: 'auditoria', label: 'Constancias y evidencias', icon: I.constancia },
    { id: 'indicadores', label: 'Indicadores', icon: I.grafica, nuevo: 'Nuevo' },
  ] },
  { titulo: 'Capacitación', items: [
    { id: 'ruta', label: 'Ruta de capacitación', icon: I.ruta, nuevo: true },
    { id: 'cursos', label: 'Catálogo de cursos', icon: I.libro },
    { id: 'cotizaciones', label: 'Cotizaciones', icon: I.cotizacion },
  ] },
  { titulo: 'Talento', items: [
    { id: 'bolsa', label: 'Vacantes', icon: I.maletin },
    { id: 'candidatos', label: 'Candidatos', icon: I.candidato },
  ] },
  { titulo: 'Servicios HCD', items: [
    { id: 'consultoria', label: 'Consultoría y auditoría', icon: I.consultoria },
    { id: 'promociones', label: 'Promociones', icon: I.etiqueta },
    { id: 'renta', label: 'Mi plan', icon: I.tarjeta },
    { id: 'guia', label: 'Guía de uso', icon: I.ayuda },
  ] },
]

export const tituloSeccion = id => SECCIONES_EMPRESA.flatMap(s => s.items).find(x => x.id === id)?.label || ''

// Encabezado del portal de empresa: marca, empresa y menú de cuenta
export function CabeceraEmpresa({ empresa, onMenu, onPassword, onEvaluar, onSalir }) {
  const [abierto, setAbierto] = useState(false)
  const caja = useRef(null)
  useEffect(() => {
    if (!abierto) return
    const fuera = e => { if (!caja.current?.contains(e.target)) setAbierto(false) }
    const esc = e => { if (e.key === 'Escape') setAbierto(false) }
    document.addEventListener('mousedown', fuera); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', fuera); document.removeEventListener('keydown', esc) }
  }, [abierto])
  const iniciales = String(empresa.nombre || 'E').split(/\s+/).slice(0, 2).map(p => p[0]).join('').toUpperCase()
  return (
    <header className="em-cabeza">
      <div className="em-cabeza-int">
        <button type="button" className="em-menu" onClick={onMenu} aria-label="Abrir menú">{I.menu}</button>
        <a href="/" className="em-marca" aria-label="Hablando con Datos">
          <span className="em-marca-logo"><img src="/marca/logo-hcd-marca.webp" alt="" width="26" height="26" /></span>
          <span className="em-marca-txt"><strong>Hablando con Datos</strong><small>Portal de empresa</small></span>
        </a>
        <div className="em-cuenta" ref={caja}>
          <button type="button" className="em-cuenta-btn" aria-haspopup="menu" aria-expanded={abierto} onClick={() => setAbierto(a => !a)}>
            <span className="em-avatar" aria-hidden="true">{iniciales}</span>
            <span className="em-cuenta-txt"><strong>{empresa.nombre}</strong>{empresa.id_empresa && <small>{empresa.id_empresa}</small>}</span>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
          </button>
          {abierto && (
            <div className="em-cuenta-menu" role="menu">
              <button type="button" role="menuitem" onClick={() => { setAbierto(false); onPassword() }}>{I.llave}Cambiar contraseña</button>
              <button type="button" role="menuitem" onClick={() => { setAbierto(false); onEvaluar() }}>{I.estrella}Evaluar a HCD</button>
              <button type="button" role="menuitem" className="em-salir" onClick={onSalir}>{I.salir}Cerrar sesión</button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}

// Menú lateral agrupado (escritorio) y cajón (celular)
export function NavEmpresa({ tab, onCambiar, abierto, onCerrar, secciones = SECCIONES_EMPRESA }) {
  useEffect(() => {
    if (!abierto) return
    const esc = e => { if (e.key === 'Escape') onCerrar() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [abierto, onCerrar])
  const lista = (
    <nav className="em-nav" aria-label="Secciones del portal">
      {secciones.map((g, i) => (
        <div key={i} className="em-grupo">
          {g.titulo && <span className="em-grupo-titulo">{g.titulo}</span>}
          {g.items.map(it => (
            <button key={it.id} type="button" className={`em-item${tab === it.id ? ' em-item-activo' : ''}`} aria-current={tab === it.id ? 'page' : undefined}
              onClick={() => { onCambiar(it.id); onCerrar?.() }}>
              <span className="em-item-icono">{it.icon}</span>
              <span className="em-item-txt">{it.label}{it.nota && <small>{it.nota}</small>}</span>
              {it.nuevo && <span className="em-nuevo">{it.nuevo === true ? 'IA' : it.nuevo}</span>}
            </button>
          ))}
        </div>
      ))}
    </nav>
  )
  return (
    <>
      <aside className="em-lateral">{lista}</aside>
      {abierto && (
        <div className="em-capa" role="dialog" aria-modal="true" aria-label="Menú">
          <div className="em-velo" onClick={onCerrar} />
          <div className="em-cajon">
            <button type="button" className="em-cerrar" onClick={onCerrar} aria-label="Cerrar menú">{I.cerrar}</button>
            {lista}
          </div>
        </div>
      )}
    </>
  )
}
