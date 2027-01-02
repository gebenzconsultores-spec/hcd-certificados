import { useEffect, useRef, useState } from 'react'
import { I } from '../empresa/NavEmpresa.jsx'
import { Avatar } from '../../sitio/RankingCampus.jsx'
import '../empresa/empresa.css'

export function seccionesAlumno({ esDeEmpresa }) {
  return [
    { titulo: null, items: [
      { id: 'inicio', label: 'Inicio', icon: I.tablero, nota: 'Tu lugar en el ranking' },
      { id: 'comunidad', label: 'Comunidad', icon: I.chat, nuevo: 'Nuevo' },
    ] },
    { titulo: 'Aprender', items: [
      { id: 'cursos', label: 'Mis cursos', icon: I.libro },
      { id: 'examenes', label: 'Mis exámenes', icon: I.examen },
      { id: 'certificados', label: 'Mis constancias', icon: I.constancia },
      ...(!esDeEmpresa ? [{ id: 'desbloquear', label: 'Activar curso pagado', icon: I.llave2 }] : []),
    ] },
    { titulo: 'Crecer', items: [
      { id: 'recompensas', label: 'Membresía y recompensas', icon: I.regalo },
      { id: 'vacantes', label: 'Vacantes', icon: I.maletin },
      ...(!esDeEmpresa ? [{ id: 'cotizaciones', label: 'Mis cotizaciones', icon: I.cotizacion }] : []),
    ] },
  ]
}

export const tituloAlumno = (id, op) => seccionesAlumno(op).flatMap(g => g.items).find(x => x.id === id)?.label || ''

export function CabeceraAlumno({ estudiante, onMenu, onDatos, onSalir }) {
  const [abierto, setAbierto] = useState(false)
  const caja = useRef(null)
  useEffect(() => {
    if (!abierto) return
    const fuera = e => { if (!caja.current?.contains(e.target)) setAbierto(false) }
    const esc = e => { if (e.key === 'Escape') setAbierto(false) }
    document.addEventListener('mousedown', fuera); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', fuera); document.removeEventListener('keydown', esc) }
  }, [abierto])
  return (
    <header className="em-cabeza">
      <div className="em-cabeza-int">
        <button type="button" className="em-menu" onClick={onMenu} aria-label="Abrir menú">{I.menu}</button>
        <a href="/" className="em-marca" aria-label="Hablando con Datos">
          <span className="em-marca-logo"><img src="/marca/logo-hcd-marca.webp" alt="" width="26" height="26" /></span>
          <span className="em-marca-txt"><strong>Hablando con Datos</strong><small>Portal de alumno</small></span>
        </a>
        <div className="em-cuenta" ref={caja}>
          <button type="button" className="em-cuenta-btn" aria-haspopup="menu" aria-expanded={abierto} onClick={() => setAbierto(a => !a)}>
            <Avatar nombre={estudiante.nombre} foto={estudiante.foto_url} tam={38} />
            <span className="em-cuenta-txt"><strong>{estudiante.nombre}</strong>{estudiante.id_empleado && <small>{estudiante.id_empleado}</small>}</span>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
          </button>
          {abierto && (
            <div className="em-cuenta-menu" role="menu">
              <button type="button" role="menuitem" onClick={() => { setAbierto(false); onDatos() }}>{I.personas}Mis datos</button>
              <button type="button" role="menuitem" className="em-salir" onClick={onSalir}>{I.salir}Cerrar sesión</button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
