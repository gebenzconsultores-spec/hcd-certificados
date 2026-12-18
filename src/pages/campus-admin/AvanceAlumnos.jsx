import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { diasRestantes } from '../../lib/ruleta'

const ESTADOS = {
  sin_iniciar: ['Sin iniciar', '#ece6e8', '#5e4c52'],
  atrasado: ['Atrasado', '#fdf0d5', '#7a4a00'],
  al_dia: ['Al día', '#e4ecfb', '#1d4689'],
  terminado: ['Terminado', '#d5efe8', '#0f5c4b'],
  vencido: ['Plazo vencido', '#fbe0dd', '#8f1d14'],
}
const PLANTILLA = 'Hola {nombre}, vas en {avance}% de tu curso {curso} en el Campus HCD. Te quedan {dias} días para terminarlo a tiempo: cada lección te da fichas para la ruleta de premios (termos, tarjetas de regalo, descuentos y más). Ya llevas {fichas} fichas. Continúa aquí: {liga}'

const telefono = t => { const d = String(t || '').replace(/\D/g, ''); return d.length === 10 ? '52' + d : d.length >= 11 ? d : '' }
const fecha = f => f ? new Date(f).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }) : '—'

// Pestaña "Alumnos y avance": quién va al día, quién se atrasó y recordatorios por WhatsApp.
export default function AvanceAlumnos() {
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')
  const [curso, setCurso] = useState('todos')
  const [filtro, setFiltro] = useState('recordar')
  const [busca, setBusca] = useState('')
  const [plantilla, setPlantilla] = useState(PLANTILLA)
  const [editarPlantilla, setEditarPlantilla] = useState(false)

  async function cargar() {
    const [ins, cs, lecs, cfg] = await Promise.all([
      supabase.from('campus_inscripciones').select('id, autogestivo_id, participante_id, nombre, correo, whatsapp, pagado_at, created_at, participante:participantes(whatsapp, id_empleado)').eq('estado', 'pagado').order('pagado_at', { ascending: false }).limit(2000),
      supabase.from('autogestivos').select('id, titulo, slug, dias_para_terminar').order('orden'),
      supabase.from('autogestivo_lecciones').select('id, autogestivo_id, tipo'),
      supabase.from('ruleta_config').select('plantilla_recordatorio').eq('id', 1).maybeSingle(),
    ])
    if (ins.error) { setError(ins.error.message); setDatos({ filas: [], cursos: [] }); return }
    const parts = [...new Set((ins.data || []).map(i => i.participante_id))]
    const lotes = []
    for (let k = 0; k < parts.length; k += 200) lotes.push(parts.slice(k, k + 200))
    const [prog, fichas, rec] = await Promise.all([
      Promise.all(lotes.map(l => supabase.from('autogestivo_progreso').select('participante_id, autogestivo_id, leccion_id, completada_at').in('participante_id', l))).then(rs => rs.flatMap(r => r.data || [])),
      Promise.all(lotes.map(l => supabase.from('ruleta_movimientos').select('participante_id, delta').in('participante_id', l))).then(rs => rs.flatMap(r => r.data || [])).catch(() => []),
      supabase.from('campus_recordatorios').select('inscripcion_id, created_at').order('created_at', { ascending: false }).limit(5000).then(r => r.data || [], () => []),
    ])
    if (cfg.data?.plantilla_recordatorio) setPlantilla(cfg.data.plantilla_recordatorio)
    const cursos = cs.data || []
    const requeridas = {}
    for (const l of lecs.data || []) if (l.tipo !== 'examen') (requeridas[l.autogestivo_id] = requeridas[l.autogestivo_id] || new Set()).add(l.id)
    const saldo = {}
    for (const m of fichas) saldo[m.participante_id] = (saldo[m.participante_id] || 0) + m.delta
    const ultimoRec = {}
    for (const r of rec) if (!ultimoRec[r.inscripcion_id]) ultimoRec[r.inscripcion_id] = r.created_at
    const filas = (ins.data || []).map(i => {
      const c = cursos.find(x => x.id === i.autogestivo_id) || {}
      const req = requeridas[i.autogestivo_id] || new Set()
      const mias = prog.filter(p => p.participante_id === i.participante_id && p.autogestivo_id === i.autogestivo_id && req.has(p.leccion_id))
      const hechas = mias.length
      const pct = req.size ? Math.round((hechas / req.size) * 100) : 0
      const ultima = mias.reduce((m, p) => (!m || p.completada_at > m ? p.completada_at : m), null)
      const plazo = c.dias_para_terminar || 30
      const dias = diasRestantes(i.pagado_at || i.created_at, plazo)
      const transcurrido = Math.min(1, Math.max(0, (plazo - dias) / plazo))
      const estado = pct >= 100 ? 'terminado' : dias !== null && dias < 0 ? 'vencido' : hechas === 0 ? 'sin_iniciar' : pct + 15 < transcurrido * 100 ? 'atrasado' : 'al_dia'
      return { ...i, curso: c, total: req.size, hechas, pct, ultima, dias, estado, fichas: saldo[i.participante_id] || 0, recordado: ultimoRec[i.id] || null, tel: telefono(i.whatsapp || i.participante?.whatsapp) }
    })
    setDatos({ filas, cursos })
  }
  useEffect(() => { cargar() }, [])

  const visibles = useMemo(() => {
    if (!datos) return []
    const q = busca.trim().toLowerCase()
    return datos.filas.filter(f => (curso === 'todos' || f.autogestivo_id === curso)
      && (filtro === 'todos' || (filtro === 'recordar' ? ['sin_iniciar', 'atrasado'].includes(f.estado) : f.estado === filtro))
      && (!q || `${f.nombre} ${f.correo}`.toLowerCase().includes(q)))
  }, [datos, curso, filtro, busca])

  if (error) return <div className="cr-aviso-error" role="alert">{error}</div>
  if (!datos) return <div className="cr-suave">Cargando…</div>

  const delCurso = datos.filas.filter(f => curso === 'todos' || f.autogestivo_id === curso)
  const cuenta = k => delCurso.filter(f => f.estado === k).length
  const promedio = delCurso.length ? Math.round(delCurso.reduce((s, f) => s + f.pct, 0) / delCurso.length) : 0

  function mensajePara(f) {
    return plantilla.replace(/\{nombre\}/g, (f.nombre || '').split(' ')[0]).replace(/\{avance\}/g, f.pct).replace(/\{curso\}/g, f.curso.titulo || '')
      .replace(/\{dias\}/g, Math.max(0, f.dias ?? 0)).replace(/\{fichas\}/g, f.fichas).replace(/\{liga\}/g, `${window.location.origin}/estudiante/curso/${f.autogestivo_id}`)
  }
  async function recordar(f) {
    const msg = mensajePara(f)
    window.open(`https://wa.me/${f.tel}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener')
    await supabase.from('campus_recordatorios').insert({ inscripcion_id: f.id, participante_id: f.participante_id, canal: 'whatsapp', mensaje: msg })
    setDatos(d => ({ ...d, filas: d.filas.map(x => x.id === f.id ? { ...x, recordado: new Date().toISOString() } : x) }))
  }
  async function guardarPlantilla() {
    const { error: e } = await supabase.from('ruleta_config').update({ plantilla_recordatorio: plantilla }).eq('id', 1)
    if (e) { alert('No se pudo guardar: ' + e.message); return }
    setEditarPlantilla(false)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="aa-contadores">
        <div className="cr-vidrio-fuerte"><strong>{delCurso.length}</strong><span>Alumnos con acceso</span></div>
        <div className="cr-vidrio-fuerte"><strong>{promedio}%</strong><span>Avance promedio</span></div>
        <div className="cr-vidrio-fuerte"><strong>{cuenta('terminado')}</strong><span>Terminaron</span></div>
        <div className={`cr-vidrio-fuerte${cuenta('atrasado') + cuenta('sin_iniciar') ? ' aa-alerta' : ''}`}><strong>{cuenta('atrasado') + cuenta('sin_iniciar')}</strong><span>Necesitan recordatorio</span></div>
        <div className="cr-vidrio-fuerte"><strong>{cuenta('vencido')}</strong><span>Plazo vencido</span></div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
        <div className="cr-segmentos" role="tablist" aria-label="Estado" style={{ background: 'rgba(255,255,255,.7)', flexWrap: 'wrap', height: 'auto' }}>
          {[['recordar', 'Por recordar'], ['al_dia', 'Al día'], ['terminado', 'Terminados'], ['vencido', 'Vencidos'], ['todos', 'Todos']].map(([v, t]) => (
            <button key={v} type="button" role="tab" className="cr-pestana" aria-selected={filtro === v} style={{ padding: '0 12px' }} onClick={() => setFiltro(v)}>{t}</button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <input className="cr-campo" style={{ maxWidth: 220 }} placeholder="Buscar alumno" aria-label="Buscar alumno" value={busca} onChange={e => setBusca(e.target.value)} />
          <select className="cr-campo" style={{ maxWidth: 260 }} aria-label="Filtrar por curso" value={curso} onChange={e => setCurso(e.target.value)}>
            <option value="todos">Todos los cursos</option>
            {datos.cursos.map(c => <option key={c.id} value={c.id}>{c.titulo}</option>)}
          </select>
          <button type="button" className="cr-btn-sec" onClick={() => setEditarPlantilla(v => !v)}>Mensaje de recordatorio</button>
        </div>
      </div>

      {editarPlantilla && (
        <div className="cr-vidrio-fuerte aa-panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <label className="cr-label" htmlFor="av-pl">Mensaje de WhatsApp. Variables: {'{nombre} {curso} {avance} {dias} {fichas} {liga}'}</label>
          <textarea id="av-pl" className="cr-campo aa-area" rows={4} value={plantilla} onChange={e => setPlantilla(e.target.value)} />
          <div className="aa-acciones"><button type="button" className="cr-btn" onClick={guardarPlantilla}>Guardar mensaje</button><button type="button" className="cr-btn-sec" onClick={() => setPlantilla(PLANTILLA)}>Restaurar sugerido</button></div>
        </div>
      )}

      {!visibles.length ? <div className="cr-vidrio aa-vacio">{filtro === 'recordar' ? 'Nadie necesita recordatorio en este momento.' : 'No hay alumnos en esta vista.'}</div> : (
        <div className="cr-vidrio-fuerte aa-panel" style={{ overflowX: 'auto', padding: 8 }}>
          <table className="aa-tabla">
            <thead><tr><th scope="col">Alumno</th><th scope="col">Curso</th><th scope="col">Avance</th><th scope="col">Estado</th><th scope="col">Plazo</th><th scope="col">Fichas</th><th scope="col">Recordatorio</th><th scope="col"><span className="campus-oculto">Acciones</span></th></tr></thead>
            <tbody>
              {visibles.map(f => {
                const [et, fondo, color] = ESTADOS[f.estado]
                return (
                  <tr key={f.id}>
                    <td><strong>{f.nombre}</strong><br /><span className="cr-suave" style={{ fontSize: 13 }}>{f.correo}{f.participante?.id_empleado ? ` · ${f.participante.id_empleado}` : ''}</span></td>
                    <td>{f.curso.titulo || '—'}</td>
                    <td style={{ minWidth: 140 }}>
                      <div className="av-barra" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={f.pct} aria-label={`Avance de ${f.nombre}`}><span style={{ width: `${f.pct}%` }} /></div>
                      <span className="cr-suave" style={{ fontSize: 12 }}>{f.hechas}/{f.total} lecciones · última {fecha(f.ultima)}</span>
                    </td>
                    <td><span className="aa-estado" style={{ background: fondo, color }}>{et}</span></td>
                    <td style={{ whiteSpace: 'nowrap', fontSize: 13 }}>{f.estado === 'terminado' ? '—' : f.dias === null ? '—' : f.dias >= 0 ? `${f.dias} días` : `vencido hace ${-f.dias} d`}</td>
                    <td style={{ textAlign: 'center' }}>{f.fichas}</td>
                    <td style={{ whiteSpace: 'nowrap', fontSize: 13 }}>{f.recordado ? fecha(f.recordado) : 'Nunca'}</td>
                    <td>
                      {f.estado !== 'terminado' && (f.tel
                        ? <button type="button" className="aa-mini aa-mini-ok" onClick={() => recordar(f)}>Recordar por WhatsApp</button>
                        : <button type="button" className="aa-mini" onClick={() => { navigator.clipboard?.writeText(mensajePara(f)); alert('No tiene WhatsApp registrado. Copié el mensaje para que lo envíes por otro medio.') }}>Copiar mensaje</button>)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
