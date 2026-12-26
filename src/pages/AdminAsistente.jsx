import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import './admin-autogestivos.css'
import './campus-admin/campus-admin.css'

const FALTA = 'Falta activar los límites del asistente: ejecuta sql_asistente_limites.sql en Supabase (SQL Editor) y recarga.'
const ROLES = { admin: 'Administrador', empresa: 'Empresa', estudiante: 'Alumno' }
const ACCESO_VACIO = { rol: 'empresa', sujeto: '', nombre: '', ilimitado: true, preguntas_extra: 0, vence: '', nota: '' }

// Configuración → Asistente HCD: quién lo usa, cuánto, y quién tiene acceso ilimitado.
export default function AdminAsistente() {
  const [yo, setYo] = useState('')
  const [principal, setPrincipal] = useState(null) // true / false
  const [hayPrincipal, setHayPrincipal] = useState(true)
  const [cfg, setCfg] = useState(null)
  const [accesos, setAccesos] = useState([])
  const [uso, setUso] = useState([])
  const [empresas, setEmpresas] = useState([])
  const [nombres, setNombres] = useState({})
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  const [f, setF] = useState(ACCESO_VACIO)
  const [busca, setBusca] = useState('')

  async function cargar() {
    const { data: ses } = await supabase.auth.getSession()
    setYo(ses.session?.user?.email || '')
    const [c, sup, acc, u, emp] = await Promise.all([
      supabase.from('asistente_config').select('*').eq('id', 1).maybeSingle(),
      supabase.from('asistente_superadmins').select('email'),
      supabase.from('asistente_accesos').select('*').order('created_at', { ascending: false }),
      supabase.from('asistente_uso').select('rol, sujeto, created_at').order('created_at', { ascending: false }).limit(10000),
      supabase.from('empresas').select('id, nombre, id_empresa').order('nombre').limit(2000),
    ])
    if (c.error) { setError(/does not exist|schema cache/i.test(c.error.message) ? FALTA : c.error.message); return }
    const correo = (ses.session?.user?.email || '').toLowerCase()
    setCfg(c.data || {}); setAccesos(acc.data || []); setUso(u.data || []); setEmpresas(emp.data || [])
    setHayPrincipal((sup.data || []).length > 0)
    setPrincipal((sup.data || []).some(x => x.email.toLowerCase() === correo))
    const idsAlumnos = [...new Set([...(u.data || []), ...(acc.data || [])].filter(x => x.rol === 'estudiante').map(x => x.sujeto))].slice(0, 500)
    const mapa = {}
    for (const e of emp.data || []) mapa[`empresa:${e.id}`] = e.nombre
    if (idsAlumnos.length) {
      const { data: ps } = await supabase.from('participantes').select('id, nombre, id_empleado').in('id', idsAlumnos)
      for (const p of ps || []) mapa[`estudiante:${p.id}`] = `${p.nombre}${p.id_empleado ? ` · ${p.id_empleado}` : ''}`
    }
    setNombres(mapa)
  }
  useEffect(() => { cargar() }, [])

  const resumen = useMemo(() => {
    const g = {}
    for (const r of uso) {
      const k = `${r.rol}:${r.sujeto}`
      if (!g[k]) g[k] = { rol: r.rol, sujeto: r.sujeto, total: 0, ultima: r.created_at }
      g[k].total++
    }
    const q = busca.trim().toLowerCase()
    return Object.values(g).sort((a, b) => b.total - a.total).filter(x => !q || `${x.sujeto} ${nombres[`${x.rol}:${x.sujeto}`] || ''}`.toLowerCase().includes(q))
  }, [uso, busca, nombres])

  const limiteDe = rol => Number(cfg?.[`limite_${rol}`]) || 0
  const nombreDe = (rol, sujeto) => nombres[`${rol}:${sujeto}`] || sujeto
  const accesoDe = (rol, sujeto) => accesos.find(a => a.rol === rol && a.sujeto.toLowerCase() === String(sujeto).toLowerCase())

  async function reclamar() {
    const { data, error: e } = await supabase.rpc('asistente_reclamar_superadmin')
    if (e) { alert(e.message); return }
    if (!data) alert('Ya hay un administrador principal registrado.')
    cargar()
  }
  async function guardarCfg() {
    const { error: e } = await supabase.from('asistente_config').update({ limite_admin: Number(cfg.limite_admin) || 0, limite_empresa: Number(cfg.limite_empresa) || 0, limite_estudiante: Number(cfg.limite_estudiante) || 0, limite_cursos_ia_mes: Math.max(0, Number(cfg.limite_cursos_ia_mes) || 0), mensaje_limite_empresa: cfg.mensaje_limite_empresa || null, updated_at: new Date().toISOString() }).eq('id', 1)
    if (e) { alert('No se pudo guardar: ' + e.message); return }
    setAviso('Límites guardados'); setTimeout(() => setAviso(''), 2000)
  }
  async function guardarAcceso(e) {
    e.preventDefault()
    const sujeto = f.rol === 'admin' ? f.sujeto.trim().toLowerCase() : f.sujeto.trim()
    if (!sujeto) { alert(f.rol === 'admin' ? 'Escribe el correo del administrador.' : f.rol === 'empresa' ? 'Elige la empresa.' : 'Escribe el ID del alumno.'); return }
    let nombre = f.nombre || null
    if (f.rol === 'empresa') nombre = empresas.find(x => x.id === sujeto)?.nombre || nombre
    let sujetoFinal = sujeto
    if (f.rol === 'estudiante' && !/^[0-9a-f-]{36}$/i.test(sujeto)) {
      const { data: p } = await supabase.from('participantes').select('id, nombre').or(`id_empleado.eq.${sujeto},correo.eq.${sujeto.toLowerCase()}`).limit(1).maybeSingle()
      if (!p) { alert('No encontré a ese alumno. Usa su ID (ALU-…) o su correo.'); return }
      sujetoFinal = p.id; nombre = p.nombre
    }
    const datos = { rol: f.rol, sujeto: sujetoFinal, nombre, ilimitado: !!f.ilimitado, preguntas_extra: Number(f.preguntas_extra) || 0, vence: f.vence || null, nota: f.nota || null }
    const r = f.id ? await supabase.from('asistente_accesos').update(datos).eq('id', f.id) : await supabase.from('asistente_accesos').upsert(datos, { onConflict: 'rol,sujeto' })
    if (r.error) { alert('No se pudo guardar: ' + r.error.message); return }
    setF(ACCESO_VACIO); cargar()
  }
  async function quitarAcceso(a) {
    if (!window.confirm(`¿Quitar el acceso especial de ${a.nombre || a.sujeto}?`)) return
    await supabase.from('asistente_accesos').delete().eq('id', a.id); cargar()
  }
  async function reiniciar(x) {
    if (!window.confirm(`¿Reiniciar el contador de ${nombreDe(x.rol, x.sujeto)}? Vuelve a tener sus preguntas de prueba.`)) return
    const { error: e } = await supabase.from('asistente_uso').delete().eq('rol', x.rol).eq('sujeto', x.sujeto)
    if (e) { alert(e.message); return }
    cargar()
  }

  if (error) return <div className="cr-aviso-error" role="alert">{error}</div>
  if (!cfg) return <div className="cr-suave">Cargando…</div>
  const soloLectura = !principal

  return (
    <div className="aa" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <header>
        <div className="cr-suave" style={{ fontSize: 14 }}>Configuración</div>
        <h1 className="cr-titulo" style={{ fontSize: 'clamp(28px,4vw,38px)', margin: '4px 0 0' }}>Asistente HCD</h1>
        <p className="cr-suave" style={{ margin: '6px 0 0', maxWidth: 760, lineHeight: 1.5 }}>Tú (administrador principal) y los alumnos con membresía activa usan el asistente sin límite. Las empresas lo usan cuando pagan su plan: aquí les das acceso ilimitado (con fecha de vencimiento si quieres). Los demás administradores tienen 10 preguntas. También controlas cuántos cursos se pueden crear con IA al mes.</p>
      </header>

      {!hayPrincipal && (
        <div className="aa-ia-banda" role="status">
          <div><strong>Aún no hay administrador principal</strong><span>Quien lo reclame ({yo}) tendrá el asistente ilimitado y será el único que cambie límites y accesos.</span></div>
          <button type="button" className="cr-btn" onClick={reclamar}>Ser el administrador principal</button>
        </div>
      )}
      {hayPrincipal && (
        <div className="cr-vidrio aa-vacio" style={{ padding: '12px 16px', textAlign: 'left' }}>
          {principal ? <>Eres el <strong>administrador principal</strong> ({yo}): tu uso es ilimitado y puedes cambiar todo aquí.</> : <>Estás como <strong>administrador con prueba</strong> ({yo}). Solo el administrador principal cambia límites y accesos.</>}
        </div>
      )}

      <div className="aa-contadores">
        {['admin', 'empresa', 'estudiante'].map(r => (
          <div key={r} className="cr-vidrio-fuerte"><strong>{uso.filter(x => x.rol === r).length}</strong><span>Preguntas de {ROLES[r].toLowerCase()}s</span></div>
        ))}
        <div className="cr-vidrio-fuerte"><strong>{accesos.filter(a => a.ilimitado).length}</strong><span>Accesos ilimitados</span></div>
      </div>

      <section className="cr-vidrio-fuerte aa-panel">
        <div className="aa-panel-cabeza"><h2 className="cr-titulo" style={{ fontSize: 22, margin: 0 }}>Límites</h2>{aviso && <span role="status" style={{ color: 'var(--cr-ok)', fontWeight: 600 }}>{aviso}</span>}</div>
        <fieldset disabled={soloLectura} style={{ border: 'none', padding: 0, margin: 0 }}>
          <div className="aa-form">
            <div className="aa-campo"><label className="cr-label" htmlFor="as-la">Otros administradores (en total)</label><input id="as-la" className="cr-campo" type="number" min="0" value={cfg.limite_admin ?? 10} onChange={e => setCfg(c => ({ ...c, limite_admin: e.target.value }))} /></div>
            <div className="aa-campo"><label className="cr-label" htmlFor="as-cia">Cursos creados con IA por mes</label><input id="as-cia" className="cr-campo" type="number" min="0" value={cfg.limite_cursos_ia_mes ?? 10} onChange={e => setCfg(c => ({ ...c, limite_cursos_ia_mes: e.target.value }))} /></div>
            <div className="aa-campo"><label className="cr-label" htmlFor="as-le">Empresas sin plan: preguntas de prueba (0 = solo con pago)</label><input id="as-le" className="cr-campo" type="number" min="0" value={cfg.limite_empresa ?? 0} onChange={e => setCfg(c => ({ ...c, limite_empresa: e.target.value }))} /></div>
            <div className="aa-campo"><label className="cr-label" htmlFor="as-ls">Alumnos sin membresía: preguntas de prueba (0 = solo miembros)</label><input id="as-ls" className="cr-campo" type="number" min="0" value={cfg.limite_estudiante ?? 0} onChange={e => setCfg(c => ({ ...c, limite_estudiante: e.target.value }))} /></div>
            <div className="aa-campo aa-ancho"><label className="cr-label" htmlFor="as-me">Mensaje para la empresa cuando se le acaban</label><textarea id="as-me" className="cr-campo aa-area" rows={2} value={cfg.mensaje_limite_empresa || ''} onChange={e => setCfg(c => ({ ...c, mensaje_limite_empresa: e.target.value }))} /></div>
          </div>
          {!soloLectura && <div className="aa-acciones"><button type="button" className="cr-btn" onClick={guardarCfg}>Guardar límites</button></div>}
        </fieldset>
      </section>

      <div className="aa-columnas" style={{ alignItems: 'start' }}>
        <form className="cr-vidrio-fuerte aa-panel" onSubmit={guardarAcceso}>
          <h2 className="cr-titulo" style={{ fontSize: 20, margin: '0 0 12px' }}>{f.id ? 'Editar acceso' : 'Dar acceso especial'}</h2>
          <fieldset disabled={soloLectura} style={{ border: 'none', padding: 0, margin: 0 }}>
            <div className="aa-form">
              <div className="aa-campo aa-ancho"><label className="cr-label" htmlFor="ac-rol">Para</label>
                <select id="ac-rol" className="cr-campo" value={f.rol} onChange={e => setF(p => ({ ...p, rol: e.target.value, sujeto: '' }))} disabled={!!f.id}>
                  <option value="empresa">Empresa</option><option value="estudiante">Alumno</option><option value="admin">Administrador</option>
                </select></div>
              <div className="aa-campo aa-ancho">
                {f.rol === 'empresa' ? <>
                  <label className="cr-label" htmlFor="ac-suj">Empresa</label>
                  <select id="ac-suj" className="cr-campo" value={f.sujeto} onChange={e => setF(p => ({ ...p, sujeto: e.target.value }))} disabled={!!f.id}>
                    <option value="">Elige…</option>{empresas.map(e => <option key={e.id} value={e.id}>{e.nombre}{e.id_empresa ? ` · ${e.id_empresa}` : ''}</option>)}
                  </select></> : <>
                  <label className="cr-label" htmlFor="ac-suj">{f.rol === 'admin' ? 'Correo del administrador' : 'ID o correo del alumno'}</label>
                  <input id="ac-suj" className="cr-campo" value={f.sujeto} onChange={e => setF(p => ({ ...p, sujeto: e.target.value }))} placeholder={f.rol === 'admin' ? 'nombre@hablandocondatos.com' : 'ALU-0148'} disabled={!!f.id} /></>}
              </div>
              <label className="aa-check aa-ancho"><input type="checkbox" checked={!!f.ilimitado} onChange={e => setF(p => ({ ...p, ilimitado: e.target.checked }))} /> Uso ilimitado</label>
              {!f.ilimitado && <div className="aa-campo"><label className="cr-label" htmlFor="ac-ex">Preguntas extra</label><input id="ac-ex" className="cr-campo" type="number" min="0" value={f.preguntas_extra} onChange={e => setF(p => ({ ...p, preguntas_extra: e.target.value }))} /></div>}
              <div className="aa-campo"><label className="cr-label" htmlFor="ac-ve">Vence (opcional)</label><input id="ac-ve" className="cr-campo" type="date" value={f.vence || ''} onChange={e => setF(p => ({ ...p, vence: e.target.value }))} /></div>
              <div className="aa-campo aa-ancho"><label className="cr-label" htmlFor="ac-no">Nota (pago, folio…)</label><input id="ac-no" className="cr-campo" value={f.nota || ''} onChange={e => setF(p => ({ ...p, nota: e.target.value }))} /></div>
            </div>
            {!soloLectura && <div className="aa-acciones"><button type="submit" className="cr-btn">{f.id ? 'Guardar' : 'Dar acceso'}</button>{f.id && <button type="button" className="cr-btn-sec" onClick={() => setF(ACCESO_VACIO)}>Cancelar</button>}</div>}
          </fieldset>
        </form>

        <div className="cr-vidrio-fuerte aa-panel" style={{ overflowX: 'auto' }}>
          <h2 className="cr-titulo" style={{ fontSize: 20, margin: '0 0 10px' }}>Accesos especiales</h2>
          {!accesos.length ? <p className="cr-suave" style={{ margin: 0 }}>Nadie tiene acceso especial todavía.</p> : (
            <table className="aa-tabla">
              <thead><tr><th scope="col">Quién</th><th scope="col">Acceso</th><th scope="col">Vence</th><th scope="col"><span className="campus-oculto">Acciones</span></th></tr></thead>
              <tbody>{accesos.map(a => (
                <tr key={a.id}>
                  <td><strong>{a.nombre || nombreDe(a.rol, a.sujeto)}</strong><br /><span className="cr-suave" style={{ fontSize: 12 }}>{ROLES[a.rol]}{a.nota ? ` · ${a.nota}` : ''}</span></td>
                  <td>{a.ilimitado ? 'Ilimitado' : `+${a.preguntas_extra} preguntas`}</td>
                  <td style={{ fontSize: 13 }}>{a.vence || '—'}</td>
                  <td>{!soloLectura && <div className="aa-leccion-btns"><button type="button" className="aa-mini" onClick={() => setF({ ...ACCESO_VACIO, ...a, vence: a.vence || '' })}>Editar</button><button type="button" className="aa-mini aa-mini-peligro" onClick={() => quitarAcceso(a)}>Quitar</button></div>}</td>
                </tr>))}</tbody>
            </table>
          )}
        </div>
      </div>

      <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <h2 className="cr-titulo" style={{ fontSize: 22, margin: 0 }}>Uso por persona</h2>
          <input className="cr-campo" style={{ maxWidth: 260 }} placeholder="Buscar" aria-label="Buscar en el uso" value={busca} onChange={e => setBusca(e.target.value)} />
        </div>
        {!resumen.length ? <div className="cr-vidrio aa-vacio">Todavía nadie ha usado el asistente.</div> : (
          <div className="cr-vidrio-fuerte aa-panel" style={{ overflowX: 'auto', padding: 8 }}>
            <table className="aa-tabla">
              <thead><tr><th scope="col">Quién</th><th scope="col">Tipo</th><th scope="col">Preguntas</th><th scope="col">Estado</th><th scope="col">Última</th><th scope="col"><span className="campus-oculto">Acciones</span></th></tr></thead>
              <tbody>{resumen.map(x => {
                const acc = accesoDe(x.rol, x.sujeto)
                const limite = limiteDe(x.rol) + (acc?.preguntas_extra || 0)
                const ilim = acc?.ilimitado || (x.rol === 'admin' && principal && x.sujeto === yo.toLowerCase())
                const agotado = !ilim && x.total >= limite
                return (
                  <tr key={`${x.rol}:${x.sujeto}`}>
                    <td><strong>{nombreDe(x.rol, x.sujeto)}</strong></td>
                    <td>{ROLES[x.rol]}</td>
                    <td>{x.total}{ilim ? '' : ` / ${limite}`}</td>
                    <td>{ilim ? <span className="rl-si">Ilimitado</span> : agotado ? <span className="rl-no">Sin preguntas</span> : `${limite - x.total} restantes`}</td>
                    <td style={{ fontSize: 13, whiteSpace: 'nowrap' }}>{new Date(x.ultima).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })}</td>
                    <td>{!soloLectura && <div className="aa-leccion-btns">
                      {x.rol !== 'admin' && !acc?.ilimitado && <button type="button" className="aa-mini aa-mini-ok" onClick={() => { setF({ ...ACCESO_VACIO, rol: x.rol, sujeto: x.sujeto, nombre: nombreDe(x.rol, x.sujeto) }); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>Dar ilimitado</button>}
                      <button type="button" className="aa-mini" onClick={() => reiniciar(x)}>Reiniciar</button>
                    </div>}</td>
                  </tr>
                )
              })}</tbody>
            </table>
            <p className="cr-suave" style={{ fontSize: 12, margin: '8px 8px 0' }}>Los alumnos con membresía activa siempre son ilimitados aunque aquí aparezca un límite.</p>
          </div>
        )}
      </section>
    </div>
  )
}
