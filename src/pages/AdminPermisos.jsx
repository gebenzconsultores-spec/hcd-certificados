import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { SECCIONES_ADMIN, cargarPermisos } from '../lib/permisos'
import './marketing/marketing.css'

const BASE = ['inicio', 'cursos', 'confirmados', 'participantes', 'certificados', 'autogestivos', 'evaluaciones', 'auditoria', 'empresas', 'solicitudes', 'cotizaciones', 'compras', 'seguimiento', 'candidatos', 'comunidad']

// Equipo y permisos: el administrador principal decide qué ve y qué puede hacer cada colaborador (ej. el director).
export default function AdminPermisos() {
  const [yo, setYo] = useState(null)
  const [lista, setLista] = useState(null)
  const [nuevo, setNuevo] = useState({ email: '', nombre: '' })
  const [error, setError] = useState('')

  async function cargar() {
    const { data, error: e } = await supabase.from('admin_permisos').select('*').order('email')
    if (e) { setError(/does not exist|schema cache/i.test(e.message) ? 'Falta correr sql_fase11_admin_marketing_comunidad.sql en Supabase.' : e.message); setLista([]); return }
    setLista((data || []).map(x => ({ ...x, secciones: x.secciones || [] })))
  }
  useEffect(() => { cargarPermisos().then(setYo); cargar() }, [])

  if (yo && yo.rol !== 'principal') return <div className="mk-aviso">Solo el administrador principal administra los permisos.</div>

  async function guardar(x) {
    const { error: e } = await supabase.from('admin_permisos').upsert({ email: x.email.toLowerCase(), nombre: x.nombre || null, secciones: x.secciones, activo: x.activo, updated_at: new Date().toISOString() })
    if (e) alert('No se pudo guardar: ' + e.message); else { alert('Permisos guardados. Se aplican en cuanto la persona recargue el panel.'); cargar() }
  }
  async function agregar(e) {
    e.preventDefault()
    const email = nuevo.email.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { alert('Escribe un correo válido.'); return }
    await guardar({ email, nombre: nuevo.nombre, secciones: BASE, activo: true })
    setNuevo({ email: '', nombre: '' })
  }
  async function crearCuenta(x) {
    if (!window.confirm(`¿Crear la cuenta de acceso al panel para ${x.email}? Te daré una contraseña temporal para compartirle.`)) return
    const { data: { session } } = await supabase.auth.getSession()
    const r = await fetch('/api/sesion', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` }, body: JSON.stringify({ accion: 'admin_crear_cuenta', email: x.email }) }).then(r => r.json()).catch(() => ({ error: 'Sin conexión' }))
    if (r.ok) window.prompt(`Cuenta creada. Comparte estos datos (que la cambie al entrar):\n\nPanel: ${window.location.origin}/login\nCorreo: ${r.email}\nContraseña temporal:`, r.clave)
    else alert(r.error)
  }
  const cambiar = (i, datos) => setLista(l => l.map((x, j) => j === i ? { ...x, ...datos } : x))

  return (
    <div className="mk">
      <header className="mk-cab"><div><h1 className="cr-titulo">Equipo y permisos</h1><p className="cr-suave">Tú eres el administrador principal y tienes todo el control. Los colaboradores (como el director) solo ven y hacen lo que marques aquí. Cada cuenta puede tener una sola sesión abierta y se cierra a las 2 horas.</p></div></header>
      {error && <div className="mk-aviso">{error}</div>}
      <section className="mk-caja">
        <h3>Administrador principal</h3>
        <p className="cr-suave" style={{ margin: 0 }}>Tu cuenta. Acceso total, incluida esta pantalla. (Se define en Configuración → Asistente HCD → "Ser el administrador principal").</p>
      </section>
      <form className="mk-caja" onSubmit={agregar}>
        <h3>Agregar colaborador</h3>
        <div className="mk-dos">
          <label>Correo con el que entra al panel<input className="cr-campo" value={nuevo.email} onChange={e => setNuevo({ ...nuevo, email: e.target.value })} placeholder="director@hablandocondatos.com.mx" /></label>
          <label>Nombre<input className="cr-campo" value={nuevo.nombre} onChange={e => setNuevo({ ...nuevo, nombre: e.target.value })} placeholder="Director" /></label>
        </div>
        <div className="mk-fila"><button className="mk-btn" type="submit">Agregar con permisos básicos</button></div>
      </form>
      {(lista || []).map((x, i) => (
        <section key={x.email} className="mk-caja">
          <div className="mk-fila" style={{ justifyContent: 'space-between' }}>
            <h3>{x.nombre || x.email} <small className="cr-suave" style={{ fontWeight: 500 }}>{x.email}</small></h3>
            <label className="mk-fila" style={{ gap: 6 }}><input type="checkbox" checked={x.activo} onChange={e => cambiar(i, { activo: e.target.checked })} /> Acceso activo</label>
          </div>
          <div className="mk-permisos">
            {SECCIONES_ADMIN.map(([k, t]) => (
              <label key={k} className={x.secciones.includes(k) ? 'mk-permiso mk-permiso-on' : 'mk-permiso'}>
                <input type="checkbox" checked={x.secciones.includes(k)} onChange={e => cambiar(i, { secciones: e.target.checked ? [...x.secciones, k] : x.secciones.filter(s => s !== k) })} />{t}
              </label>
            ))}
          </div>
          <div className="mk-fila">
            <button className="mk-btn" onClick={() => guardar(x)}>Guardar permisos</button>
            <button className="mk-btn mk-btn-sec" onClick={() => cambiar(i, { secciones: BASE })}>Permisos básicos</button>
            <button className="mk-btn mk-btn-sec" onClick={() => crearCuenta(x)}>Crear su cuenta de acceso</button>
          </div>
        </section>
      ))}
    </div>
  )
}
