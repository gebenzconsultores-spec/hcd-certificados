import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { TIPO_PREMIO } from '../../lib/ruleta'

const FALTA = 'Falta activar la ruleta en la base de datos: ejecuta sql_campus_ia_ruleta.sql en Supabase (SQL Editor) y recarga.'
const VACIO = { nombre: '', descripcion: '', tipo: 'fisico', peso: 10, stock: '', color: '#8B1A1A', activo: true }

// Pestaña "Ruleta y premios": reglas, catálogo de premios y premios ganados por cobrar.
export default function RuletaAdmin() {
  const [cfg, setCfg] = useState(null)
  const [premios, setPremios] = useState([])
  const [ganados, setGanados] = useState([])
  const [error, setError] = useState('')
  const [f, setF] = useState(VACIO)
  const [filtro, setFiltro] = useState('listos')
  const [aviso, setAviso] = useState('')

  async function cargar() {
    const [c, p, g] = await Promise.all([
      supabase.from('ruleta_config').select('*').eq('id', 1).maybeSingle(),
      supabase.from('ruleta_premios').select('*').order('orden').order('created_at'),
      supabase.from('ruleta_ganados_v').select('*').neq('premio_tipo', 'nada').order('created_at', { ascending: false }).limit(1000),
    ])
    if (c.error) { setError(/does not exist|schema cache/i.test(c.error.message) ? FALTA : c.error.message); return }
    setCfg(c.data || {}); setPremios(p.data || []); setGanados(g.data || [])
  }
  useEffect(() => { cargar() }, [])

  async function guardarCfg() {
    const { error: e } = await supabase.from('ruleta_config').update({ activa: !!cfg.activa, fichas_por_leccion: Number(cfg.fichas_por_leccion) || 1, costo_giro: Number(cfg.costo_giro) || 1, mensaje: cfg.mensaje || null, updated_at: new Date().toISOString(), ...('segundos_giro' in cfg ? { segundos_giro: Math.min(20, Math.max(3, Number(cfg.segundos_giro) || 8)) } : {}) }).eq('id', 1)
    if (e) { alert('No se pudo guardar: ' + e.message); return }
    setAviso('Reglas guardadas'); setTimeout(() => setAviso(''), 2000)
  }
  async function guardarPremio(e) {
    e.preventDefault()
    if (!f.nombre.trim()) { alert('Escribe el nombre del premio.'); return }
    const datos = { nombre: f.nombre.trim(), descripcion: f.descripcion || null, tipo: f.tipo, peso: Math.max(0, Number(f.peso) || 0), stock: f.stock === '' || f.stock === null ? null : Number(f.stock), color: f.color, activo: !!f.activo, orden: f.orden ?? premios.length + 1 }
    const r = f.id ? await supabase.from('ruleta_premios').update(datos).eq('id', f.id) : await supabase.from('ruleta_premios').insert(datos)
    if (r.error) { alert('No se pudo guardar: ' + r.error.message); return }
    setF(VACIO); cargar()
  }
  async function borrarPremio(p) {
    if (!window.confirm(`¿Borrar "${p.nombre}"? Los premios ya ganados se conservan.`)) return
    await supabase.from('ruleta_premios').delete().eq('id', p.id); cargar()
  }
  async function marcar(g, estado) {
    const notas = estado === 'enviado' ? window.prompt('Nota del envío (guía, código de la tarjeta, fecha de entrega…):', g.notas_admin || '') : window.prompt('Motivo de la cancelación:', '')
    if (notas === null) return
    const { error: e } = await supabase.from('ruleta_ganados').update({ estado, notas_admin: notas || null, enviado_at: estado === 'enviado' ? new Date().toISOString() : null }).eq('id', g.id)
    if (e) { alert('No se pudo actualizar: ' + e.message); return }
    cargar()
  }

  if (error) return <div className="cr-aviso-error" role="alert">{error}</div>
  if (!cfg) return <div className="cr-suave">Cargando…</div>
  const pesoTotal = premios.filter(p => p.activo).reduce((s, p) => s + (Number(p.peso) || 0), 0)
  const listos = ganados.filter(g => g.estado === 'bloqueado' && g.curso_ok && g.referido_ok)
  const visibles = ganados.filter(g => filtro === 'todos' || (filtro === 'listos' ? g.estado === 'bloqueado' && g.curso_ok && g.referido_ok : filtro === 'bloqueados' ? g.estado === 'bloqueado' && !(g.curso_ok && g.referido_ok) : g.estado === filtro))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="aa-contadores">
        <div className="cr-vidrio-fuerte"><strong>{ganados.length}</strong><span>Premios ganados</span></div>
        <div className={`cr-vidrio-fuerte${listos.length ? ' aa-alerta' : ''}`}><strong>{listos.length}</strong><span>Listos para enviar</span></div>
        <div className="cr-vidrio-fuerte"><strong>{ganados.filter(g => g.estado === 'bloqueado' && !(g.curso_ok && g.referido_ok)).length}</strong><span>Esperando condiciones</span></div>
        <div className="cr-vidrio-fuerte"><strong>{ganados.filter(g => g.estado === 'enviado').length}</strong><span>Enviados</span></div>
      </div>

      <section className="cr-vidrio-fuerte aa-panel">
        <div className="aa-panel-cabeza"><h2 className="cr-titulo" style={{ fontSize: 22, margin: 0 }}>Reglas</h2>{aviso && <span role="status" style={{ color: 'var(--cr-ok)', fontWeight: 600 }}>{aviso}</span>}</div>
        <div className="aa-form">
          <label className="aa-check"><input type="checkbox" checked={!!cfg.activa} onChange={e => setCfg(c => ({ ...c, activa: e.target.checked }))} /> Ruleta activa en el portal del alumno</label>
          <div className="aa-campo"><label className="cr-label" htmlFor="rl-fl">Fichas por lección terminada a tiempo</label><input id="rl-fl" className="cr-campo" type="number" min="0" value={cfg.fichas_por_leccion ?? 1} onChange={e => setCfg(c => ({ ...c, fichas_por_leccion: e.target.value }))} /></div>
          <div className="aa-campo"><label className="cr-label" htmlFor="rl-cg">Fichas por giro</label><input id="rl-cg" className="cr-campo" type="number" min="1" value={cfg.costo_giro ?? 3} onChange={e => setCfg(c => ({ ...c, costo_giro: e.target.value }))} /></div>
          <div className="aa-campo"><label className="cr-label" htmlFor="rl-sg">Duración del giro (segundos, 3 a 20)</label>
            {'segundos_giro' in cfg ? <input id="rl-sg" className="cr-campo" type="number" min="3" max="20" value={cfg.segundos_giro ?? 8} onChange={e => setCfg(c => ({ ...c, segundos_giro: e.target.value }))} />
              : <span className="cr-suave" style={{ fontSize: 13 }}>Ejecuta sql_campus_fase6.sql para poder cambiarla (hoy: 8 s).</span>}</div>
          <div className="aa-campo aa-ancho"><label className="cr-label" htmlFor="rl-ms">Mensaje para el alumno</label><textarea id="rl-ms" className="cr-campo aa-area" rows={2} value={cfg.mensaje || ''} onChange={e => setCfg(c => ({ ...c, mensaje: e.target.value }))} /></div>
          <p className="cr-suave aa-ancho" style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>El plazo para ganar fichas se define en cada curso ("Días para terminar", contados desde el pago). Un premio se puede cobrar cuando el alumno terminó un curso dentro de su plazo y alguien a quien recomendó compró un curso después de que ganó el premio.</p>
        </div>
        <div className="aa-acciones"><button type="button" className="cr-btn" onClick={guardarCfg}>Guardar reglas</button></div>
      </section>

      <div className="aa-columnas" style={{ alignItems: 'start' }}>
        <form className="cr-vidrio-fuerte aa-panel" onSubmit={guardarPremio}>
          <h2 className="cr-titulo" style={{ fontSize: 20, margin: '0 0 12px' }}>{f.id ? 'Editar premio' : 'Nuevo premio'}</h2>
          <div className="aa-form">
            <div className="aa-campo aa-ancho"><label className="cr-label" htmlFor="rp-n">Premio</label><input id="rp-n" className="cr-campo" value={f.nombre} onChange={e => setF(p => ({ ...p, nombre: e.target.value }))} placeholder="Termo HCD" /></div>
            <div className="aa-campo aa-ancho"><label className="cr-label" htmlFor="rp-d">Descripción</label><input id="rp-d" className="cr-campo" value={f.descripcion || ''} onChange={e => setF(p => ({ ...p, descripcion: e.target.value }))} /></div>
            <div className="aa-campo"><label className="cr-label" htmlFor="rp-t">Tipo</label><select id="rp-t" className="cr-campo" value={f.tipo} onChange={e => setF(p => ({ ...p, tipo: e.target.value }))}>{Object.entries(TIPO_PREMIO).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></div>
            <div className="aa-campo"><label className="cr-label" htmlFor="rp-c">Color en la ruleta</label><input id="rp-c" className="cr-campo" type="color" style={{ padding: 4 }} value={f.color} onChange={e => setF(p => ({ ...p, color: e.target.value }))} /></div>
            <div className="aa-campo"><label className="cr-label" htmlFor="rp-p">Probabilidad (peso)</label><input id="rp-p" className="cr-campo" type="number" min="0" value={f.peso} onChange={e => setF(p => ({ ...p, peso: e.target.value }))} /></div>
            <div className="aa-campo"><label className="cr-label" htmlFor="rp-s">Existencias (vacío = sin límite)</label><input id="rp-s" className="cr-campo" type="number" min="0" value={f.stock ?? ''} onChange={e => setF(p => ({ ...p, stock: e.target.value }))} /></div>
            <label className="aa-check aa-ancho"><input type="checkbox" checked={!!f.activo} onChange={e => setF(p => ({ ...p, activo: e.target.checked }))} /> Activo en la ruleta</label>
          </div>
          <div className="aa-acciones"><button type="submit" className="cr-btn">{f.id ? 'Guardar cambios' : 'Agregar premio'}</button>{f.id && <button type="button" className="cr-btn-sec" onClick={() => setF(VACIO)}>Cancelar</button>}</div>
        </form>
        <div className="cr-vidrio-fuerte aa-panel" style={{ overflowX: 'auto' }}>
          <table className="aa-tabla">
            <thead><tr><th scope="col">Premio</th><th scope="col">Probabilidad</th><th scope="col">Existencias</th><th scope="col"><span className="campus-oculto">Acciones</span></th></tr></thead>
            <tbody>
              {premios.map(p => (
                <tr key={p.id} style={p.activo ? undefined : { opacity: .5 }}>
                  <td><span className="rl-color" style={{ background: p.color }} aria-hidden="true" /> <strong>{p.nombre}</strong><br /><span className="cr-suave" style={{ fontSize: 12 }}>{TIPO_PREMIO[p.tipo]}{p.activo ? '' : ' · inactivo'}</span></td>
                  <td>{p.activo && pesoTotal ? `${((p.peso / pesoTotal) * 100).toFixed(1)}%` : '—'}</td>
                  <td>{p.stock ?? 'Sin límite'}</td>
                  <td><div className="aa-leccion-btns"><button type="button" className="aa-mini" onClick={() => setF({ ...VACIO, ...p, stock: p.stock ?? '' })}>Editar</button><button type="button" className="aa-mini aa-mini-peligro" onClick={() => borrarPremio(p)}>Borrar</button></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
          <h2 className="cr-titulo" style={{ fontSize: 22, margin: 0 }}>Premios ganados</h2>
          <div className="cr-segmentos" role="tablist" aria-label="Estado del premio" style={{ background: 'rgba(255,255,255,.7)', flexWrap: 'wrap', height: 'auto' }}>
            {[['listos', 'Listos para enviar'], ['bloqueados', 'Esperando condiciones'], ['enviado', 'Enviados'], ['cancelado', 'Cancelados'], ['todos', 'Todos']].map(([v, t]) => (
              <button key={v} type="button" role="tab" className="cr-pestana" aria-selected={filtro === v} style={{ padding: '0 12px' }} onClick={() => setFiltro(v)}>{t}</button>
            ))}
          </div>
        </div>
        {!visibles.length ? <div className="cr-vidrio aa-vacio">No hay premios en esta vista.</div> : (
          <div className="cr-vidrio-fuerte aa-panel" style={{ overflowX: 'auto', padding: 8 }}>
            <table className="aa-tabla">
              <thead><tr><th scope="col">Alumno</th><th scope="col">Premio</th><th scope="col">Ganado</th><th scope="col">Terminó a tiempo</th><th scope="col">Referido compró</th><th scope="col"><span className="campus-oculto">Acciones</span></th></tr></thead>
              <tbody>
                {visibles.map(g => (
                  <tr key={g.id}>
                    <td><strong>{g.participante_nombre}</strong><br /><span className="cr-suave" style={{ fontSize: 13 }}>{g.participante_correo}{g.participante_whatsapp ? ` · ${g.participante_whatsapp}` : ''}</span></td>
                    <td><strong>{g.premio_nombre}</strong>{g.notas_admin && <><br /><span className="cr-suave" style={{ fontSize: 12 }}>{g.notas_admin}</span></>}</td>
                    <td style={{ whiteSpace: 'nowrap', fontSize: 13 }}>{new Date(g.created_at).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })}</td>
                    <td>{g.curso_ok ? <span className="rl-si">Sí</span> : <span className="rl-no">Aún no</span>}</td>
                    <td>{g.referido_ok ? <span className="rl-si">Sí</span> : <span className="rl-no">Aún no</span>}</td>
                    <td><div className="aa-leccion-btns">
                      {g.estado === 'bloqueado' && <button type="button" className={`aa-mini${g.curso_ok && g.referido_ok ? ' aa-mini-ok' : ''}`} onClick={() => marcar(g, 'enviado')}>Marcar enviado</button>}
                      {g.estado === 'bloqueado' && <button type="button" className="aa-mini aa-mini-peligro" onClick={() => marcar(g, 'cancelado')}>Cancelar</button>}
                      {g.estado !== 'bloqueado' && <span className="cr-suave" style={{ fontSize: 13 }}>{g.estado === 'enviado' ? `Enviado ${g.enviado_at ? new Date(g.enviado_at).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }) : ''}` : 'Cancelado'}</span>}
                    </div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
