import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import * as XLSX from 'xlsx'
import { supabase } from '../../lib/supabase'
import {
  cargarCumplimiento, evaluar, guardarPuesto, borrarPuesto, requisitosDePlantilla, ligaWhatsApp,
  ESTADOS, VIGENCIAS, NORMAS_MATRIZ, PLANTILLAS, fechaCorta, normalizar, DIAS_AVISO,
} from '../../lib/cumplimiento'
import { descargarPaqueteEvidencias } from '../../lib/evidencias'
import { crearSolicitud } from '../../asistente/datos.js'
import './empresa.css'
import './cumplimiento.css'

const AREAS = ['Calidad', 'Producción', 'Ingeniería', 'Mantenimiento', 'Almacén y logística', 'Compras', 'Recursos humanos', 'Dirección']

// Matriz de habilidades: quién está capacitado en qué, contra lo que pide cada puesto.
export default function MatrizHabilidades({ empresa, irA }) {
  const [datos, setDatos] = useState(null)
  const [vista, setVista] = useState('matriz')
  const [filtro, setFiltro] = useState('todos')
  const [editando, setEditando] = useState(null) // puesto en edición
  const [ocupado, setOcupado] = useState('')

  async function cargar() {
    try { setDatos(await cargarCumplimiento(empresa)) } catch (e) { setDatos({ error: e.message }) }
  }
  useEffect(() => { cargar() }, [empresa.id])

  const ev = useMemo(() => datos && !datos.error ? evaluar(datos) : null, [datos])

  if (!datos) return <div className="em-tarjeta mx-vacio">Cargando la matriz…</div>
  if (datos.error) return <div className="em-tarjeta mx-vacio">No se pudo cargar: {datos.error}</div>
  if (datos.sinTabla) return <AvisoSQL />

  const { puestos, empleados, certs, cursos } = datos
  const alertas = ev.alertas

  async function paquete(alcance, lista) {
    if (!lista.length) { alert('No hay personas en este alcance.'); return }
    setOcupado('Preparando…')
    try {
      const r = await descargarPaqueteEvidencias({ empresa, alcance, empleados: lista, certs, evaluacion: ev, progreso: setOcupado })
      if (!r.constancias) alert('Listo. Este alcance aún no tiene constancias: el paquete incluye la matriz y los registros.')
    } catch (e) { alert('No se pudo generar el paquete: ' + e.message) }
    setOcupado('')
  }

  async function cotizar(huecos, titulo) {
    const porCurso = {}
    huecos.forEach(h => { (porCurso[h.req.curso] ||= new Set()).add(h.emp?.id || h.empId) })
    const cursosPedidos = Object.entries(porCurso)
    if (!cursosPedidos.length) { alert('No hay huecos que cotizar. ¡Todo al día!'); return }
    const personas = new Set(huecos.map(h => h.emp?.id || h.empId)).size
    const detalle = cursosPedidos.map(([c, s]) => `• ${c}: ${s.size} persona(s)`).join('\n')
    if (!window.confirm(`Pedir cotización de ${cursosPedidos.length} curso(s) para ${personas} persona(s)?\n\n${detalle}`)) return
    try {
      const s = await crearSolicitud({
        origen_rol: 'empresa', empresa_id: empresa.id, empresa_nombre: empresa.nombre, contacto_nombre: empresa.contacto_nombre || null,
        contacto_correo: empresa.contacto_email || null, contacto_whatsapp: empresa.contacto_whatsapp || null,
        curso_nombre: cursosPedidos.length === 1 ? cursosPedidos[0][0] : `${titulo} (${cursosPedidos.length} cursos)`,
        num_personas: personas, notas: `Desde la Matriz de habilidades:\n${detalle}`.slice(0, 4000),
      })
      alert(`Listo, enviamos la solicitud${s?.folio ? ` ${s.folio}` : ''}. Te llega la cotización en Cotizaciones.`)
      irA?.('cotizaciones')
    } catch (e) { alert('No se pudo enviar: ' + e.message) }
  }

  function exportar() {
    const filas = ev.filas.flatMap(f => f.celdas.map(c => ({
      'Nombre': f.emp.nombre, 'ID': f.emp.id_empleado || '', 'Puesto': f.puesto.nombre, 'Curso requerido': c.req.curso, 'Norma': c.req.norma || '',
      'Estado': ESTADOS[c.estado].etiqueta, 'Constancia': c.cert?.id_unico || '', 'Vence': c.vence ? fechaCorta(c.vence) : '',
    })))
    const libro = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(filas.length ? filas : [{ Nombre: 'Sin datos' }]), 'Matriz')
    XLSX.writeFile(libro, `Matriz_habilidades_${empresa.nombre}.xlsx`)
  }

  async function asignarPuesto(emp, nombre) {
    const { error } = await supabase.from('participantes').update({ puesto: nombre }).eq('id', emp.id)
    if (error) { alert('No se pudo asignar: ' + error.message); return }
    cargar()
  }

  const huecosTodos = ev.porPuesto.flatMap(pp => pp.filas.flatMap(f => f.celdas.filter(c => c.estado === 'falta' || c.estado === 'vencido').map(c => ({ ...c, emp: f.emp }))))
  const puestosDetectados = [...new Set(empleados.map(e => String(e.puesto || '').trim()).filter(Boolean))]
    .filter(n => !puestos.some(p => normalizar(p.nombre) === normalizar(n)))

  return (
    <div className="mx">
      {ocupado && createPortal(<div className="mx-ocupado" role="status"><div><span className="mx-girador" />{ocupado}</div></div>, document.body)}

      <div className="mx-kpis">
        <Kpi titulo="Cumplimiento" valor={ev.pct == null ? '—' : `${ev.pct}%`} nota={puestos.length ? `${ev.filas.length} personas con puesto` : 'Define tus puestos'} tono={ev.pct >= 90 ? 'ok' : ev.pct >= 70 ? 'aviso' : 'mal'} grande />
        <Kpi titulo="Vigentes" valor={ev.totales.ok} tono="ok" />
        <Kpi titulo="Por vencer" valor={ev.totales.por_vencer} nota={`en ${DIAS_AVISO} días`} tono="aviso" />
        <Kpi titulo="Faltan o vencidas" valor={ev.totales.falta + ev.totales.vencido} tono="mal" />
        <Kpi titulo="Sin puesto" valor={ev.sinPuesto.length} nota="no se pueden evaluar" />
      </div>

      <div className="mx-barra">
        <div className="mx-seg" role="tablist" aria-label="Vista">
          {[['matriz', 'Matriz'], ['alertas', `Alertas${alertas.length ? ` (${alertas.length})` : ''}`], ['puestos', 'Puestos y requisitos']].map(([id, t]) => (
            <button key={id} role="tab" aria-selected={vista === id} className={vista === id ? 'mx-seg-on' : ''} onClick={() => setVista(id)}>{t}</button>
          ))}
        </div>
        <div className="mx-barra-acc">
          <button className="em-btn em-btn-sec" onClick={exportar}>Exportar Excel</button>
          <button className="em-btn" onClick={() => paquete('Todo el personal', ev.filas.map(f => f.emp).concat(ev.sinPuesto))}>Paquete de evidencias</button>
        </div>
      </div>

      {vista === 'matriz' && (
        !puestos.length ? (
          <div className="em-tarjeta mx-inicio">
            <h3>Empieza definiendo tus puestos</h3>
            <p>Para cada puesto eliges los cursos que exige la norma o tu cliente (IATF, VDA, ISO…). La matriz se llena sola con las constancias de HCD y te avisa qué falta y qué está por vencer.</p>
            <button className="em-btn" onClick={() => { setVista('puestos'); setEditando({ nombre: puestosDetectados[0] || '', area: '', critico: false, requisitos: [] }) }}>Crear mi primer puesto</button>
          </div>
        ) : (
          <>
            <div className="mx-filtro">
              <label htmlFor="mx-f">Ver</label>
              <select id="mx-f" className="cr-campo" value={filtro} onChange={e => setFiltro(e.target.value)}>
                <option value="todos">Todos los puestos</option>
                {puestos.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
              </select>
              {huecosTodos.length > 0 && <button className="em-btn em-btn-sec" onClick={() => cotizar(huecosTodos, 'Cerrar huecos de la matriz')}>Cotizar todos los huecos</button>}
            </div>
            {ev.porPuesto.filter(pp => filtro === 'todos' || pp.puesto.id === filtro).map(pp => (
              <TablaPuesto key={pp.puesto.id} pp={pp}
                onPaquete={() => paquete(`Puesto ${pp.puesto.nombre}`, pp.filas.map(f => f.emp))}
                onPaquetePersona={emp => paquete(emp.nombre, [emp])}
                onCotizar={() => cotizar(pp.huecos.map(h => ({ ...h, emp: pp.filas.find(f => f.celdas.includes(h))?.emp })), `Puesto ${pp.puesto.nombre}`)}
                onEditar={() => { setVista('puestos'); setEditando(pp.puesto) }} />
            ))}
            {ev.sinPuesto.length > 0 && (
              <section className="em-tarjeta mx-sinpuesto">
                <h3>Personas sin puesto en la matriz ({ev.sinPuesto.length})</h3>
                <p className="mx-suave">Asígnales un puesto para evaluar su capacitación. Si su puesto aún no existe, créalo en "Puestos y requisitos".</p>
                <ul>
                  {ev.sinPuesto.slice(0, 60).map(e => (
                    <li key={e.id}>
                      <span><b>{e.nombre}</b>{e.puesto ? <small> · dice "{e.puesto}"</small> : null}</span>
                      <select className="cr-campo" aria-label={`Puesto de ${e.nombre}`} defaultValue="" onChange={ev2 => ev2.target.value && asignarPuesto(e, ev2.target.value)}>
                        <option value="">Asignar puesto…</option>
                        {puestos.map(p => <option key={p.id} value={p.nombre}>{p.nombre}</option>)}
                      </select>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )
      )}

      {vista === 'alertas' && <Alertas alertas={alertas} empresa={empresa} onCotizar={l => cotizar(l, 'Recapacitación')} />}

      {vista === 'puestos' && (
        <Puestos puestos={puestos} cursos={cursos} empresa={empresa} detectados={puestosDetectados}
          editando={editando} setEditando={setEditando} onCambio={cargar} empleados={empleados} />
      )}
    </div>
  )
}

function Kpi({ titulo, valor, nota, tono, grande }) {
  return (
    <div className={`mx-kpi${grande ? ' mx-kpi-g' : ''}${tono ? ` mx-${tono}` : ''}`}>
      <span>{titulo}</span><strong>{valor}</strong>{nota && <small>{nota}</small>}
    </div>
  )
}

function TablaPuesto({ pp, onPaquete, onPaquetePersona, onCotizar, onEditar }) {
  const reqs = Array.isArray(pp.puesto.requisitos) ? pp.puesto.requisitos : []
  return (
    <section className="em-tarjeta mx-puesto">
      <header className="mx-puesto-cab">
        <div>
          <h3>{pp.puesto.nombre} {pp.puesto.critico && <span className="mx-etq-critico">Puesto crítico</span>}</h3>
          <p className="mx-suave">{pp.filas.length} persona(s) · {reqs.length} curso(s) requerido(s){pp.puesto.area ? ` · ${pp.puesto.area}` : ''}</p>
        </div>
        <div className="mx-puesto-pct" style={{ '--p': pp.pct ?? 0 }} aria-label={`Cumplimiento ${pp.pct ?? 0}%`}><span>{pp.pct == null ? '—' : `${pp.pct}%`}</span></div>
      </header>
      {!reqs.length ? <p className="mx-suave">Este puesto aún no tiene cursos requeridos. <button className="mx-liga" onClick={onEditar}>Agregar cursos</button></p>
        : !pp.filas.length ? <p className="mx-suave">Nadie tiene este puesto todavía. Asígnalo a tus empleados abajo o en Empleados.</p>
        : (
          <div className="mx-scroll" tabIndex={0} aria-label={`Matriz del puesto ${pp.puesto.nombre}`}>
            <table className="mx-tabla">
              <thead><tr><th scope="col">Persona</th>{reqs.map((r, i) => <th scope="col" key={i}><span>{r.curso}</span>{r.norma && <small>{r.norma}</small>}</th>)}<th scope="col">%</th><th scope="col"><span className="mx-oculto">Evidencias</span></th></tr></thead>
              <tbody>
                {pp.filas.map(f => (
                  <tr key={f.emp.id}>
                    <th scope="row">{f.emp.nombre}<small>{f.emp.id_empleado}</small></th>
                    {f.celdas.map((c, i) => {
                      const e = ESTADOS[c.estado]
                      const txt = c.estado === 'falta' ? 'Falta' : c.vence ? `${c.estado === 'vencido' ? 'Venció' : 'Vence'} ${fechaCorta(c.vence)}` : `Desde ${fechaCorta(c.cert.fecha_emision || c.cert.created_at)}`
                      return <td key={i}><span className="mx-celda" style={{ color: e.color, background: e.fondo }} title={`${e.etiqueta}${c.cert ? ` · folio ${c.cert.id_unico}` : ''}`}><b aria-hidden="true">{e.corto}</b>{txt}</span></td>
                    })}
                    <td className="mx-pct">{f.pct}%</td>
                    <td><button className="mx-liga" onClick={() => onPaquetePersona(f.emp)} aria-label={`Evidencias de ${f.emp.nombre}`}>Evidencias</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      <div className="mx-puesto-acc">
        {pp.huecos.length > 0 && <button className="em-btn" onClick={onCotizar}>Cotizar {pp.huecos.length} hueco(s)</button>}
        {pp.filas.length > 0 && <button className="em-btn em-btn-sec" onClick={onPaquete}>Evidencias del puesto</button>}
        <button className="em-btn em-btn-sec" onClick={onEditar}>Editar requisitos</button>
      </div>
    </section>
  )
}

function Alertas({ alertas, empresa, onCotizar }) {
  const grupos = [
    ['vencido', 'Constancias vencidas', 'Recapacita para no tener una no conformidad.'],
    ['nuevo', 'Nuevo ingreso en puesto crítico sin curso', 'Ingresaron hace menos de 90 días y aún no tienen un curso obligatorio.'],
    ['por_vencer', `Por vencer en ${DIAS_AVISO} días`, 'Agenda la recapacitación antes de que venzan.'],
  ]
  if (!alertas.length) return <div className="em-tarjeta mx-vacio"><h3>Sin alertas</h3><p>No hay constancias vencidas ni por vencer. Te avisamos aquí cuando algo cambie.</p></div>
  return (
    <div className="mx-alertas">
      {grupos.map(([tipo, titulo, nota]) => {
        const lista = alertas.filter(a => a.tipo === tipo)
        if (!lista.length) return null
        return (
          <section key={tipo} className={`em-tarjeta mx-alerta-grupo mx-ag-${tipo}`}>
            <header><div><h3>{titulo} ({lista.length})</h3><p className="mx-suave">{nota}</p></div>
              <button className="em-btn" onClick={() => onCotizar(lista)}>Cotizar recapacitación</button></header>
            <ul>
              {lista.map((a, i) => {
                const msj = tipo === 'nuevo'
                  ? `Hola ${a.emp.nombre.split(' ')[0]}, en ${empresa.nombre} te inscribiremos al curso "${a.req.curso}", obligatorio para tu puesto de ${a.puesto.nombre}. Te compartimos fecha pronto.`
                  : `Hola ${a.emp.nombre.split(' ')[0]}, tu constancia de "${a.req.curso}" ${tipo === 'vencido' ? 'ya venció' : `vence el ${fechaCorta(a.vence)}`}. En ${empresa.nombre} vamos a programar tu recapacitación.`
                const wa = ligaWhatsApp(a.emp.whatsapp, msj)
                return (
                  <li key={i}>
                    <div><b>{a.emp.nombre}</b><span>{a.req.curso} · {a.puesto.nombre}</span>
                      {a.vence && <small>{tipo === 'vencido' ? `Venció el ${fechaCorta(a.vence)}` : `Vence el ${fechaCorta(a.vence)} (${a.dias} días)`}</small>}</div>
                    {wa ? <a className="em-btn mx-wa" href={wa} target="_blank" rel="noopener noreferrer">Avisar por WhatsApp</a> : <small className="mx-suave">Sin WhatsApp registrado</small>}
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

function Puestos({ puestos, cursos, empresa, detectados, editando, setEditando, onCambio, empleados }) {
  return (
    <div className="mx-puestos">
      <div className="em-tarjeta mx-puestos-cab">
        <div>
          <h3>Puestos y cursos requeridos</h3>
          <p className="mx-suave">Cada puesto lleva los cursos que exige la norma o tu cliente y cada cuánto se renuevan. Usa una plantilla por norma para empezar rápido.</p>
        </div>
        <button className="em-btn" onClick={() => setEditando({ nombre: '', area: '', critico: false, requisitos: [] })}>Nuevo puesto</button>
      </div>
      {detectados.length > 0 && (
        <div className="em-tarjeta mx-detectados">
          <b>Puestos que ya escribiste en tus empleados:</b>
          <div className="ru2-chips">{detectados.slice(0, 20).map(n => <button key={n} className="ru2-chip" onClick={() => setEditando({ nombre: n, area: '', critico: false, requisitos: [] })}>+ {n}</button>)}</div>
        </div>
      )}
      <div className="mx-lista-puestos">
        {puestos.map(p => {
          const n = empleados.filter(e => normalizar(e.puesto) === normalizar(p.nombre)).length
          return (
            <button key={p.id} className="em-tarjeta mx-puesto-mini" onClick={() => setEditando(p)}>
              <strong>{p.nombre}</strong>
              <span>{(p.requisitos || []).length} curso(s) · {n} persona(s){p.critico ? ' · crítico' : ''}</span>
              <small>{[...new Set((p.requisitos || []).map(r => r.norma).filter(Boolean))].join(' · ') || 'Sin norma'}</small>
            </button>
          )
        })}
      </div>
      {editando && createPortal(
        <EditorPuesto inicial={editando} cursos={cursos} empresa={empresa} onCerrar={() => setEditando(null)} onGuardado={() => { setEditando(null); onCambio() }} />,
        document.body)}
    </div>
  )
}

function EditorPuesto({ inicial, cursos, empresa, onCerrar, onGuardado }) {
  const [p, setP] = useState({ ...inicial, requisitos: [...(inicial.requisitos || [])] })
  const [nuevo, setNuevo] = useState({ curso_id: '', curso: '', norma: 'IATF 16949', vigencia_meses: 24 })
  const [guardando, setGuardando] = useState(false)
  const set = (k, v) => setP(x => ({ ...x, [k]: v }))

  function agregar() {
    const c = cursos.find(x => x.id === nuevo.curso_id)
    const nombre = c ? c.nombre : nuevo.curso.trim()
    if (!nombre) return
    if (p.requisitos.some(r => normalizar(r.curso) === normalizar(nombre))) { alert('Ese curso ya está en el puesto.'); return }
    set('requisitos', [...p.requisitos, { curso: nombre, curso_id: c?.id || null, norma: nuevo.norma, vigencia_meses: Number(nuevo.vigencia_meses), obligatorio: true }])
    setNuevo(n => ({ ...n, curso_id: '', curso: '' }))
  }
  function plantilla(norma) {
    const extra = requisitosDePlantilla(norma, cursos, p.area).filter(r => !p.requisitos.some(x => normalizar(x.curso) === normalizar(r.curso)))
    set('requisitos', [...p.requisitos, ...extra])
  }
  const cambiarReq = (i, k, v) => set('requisitos', p.requisitos.map((r, j) => j === i ? { ...r, [k]: v } : r))

  async function guardar() {
    if (!p.nombre.trim()) { alert('Ponle nombre al puesto.'); return }
    setGuardando(true)
    try {
      await guardarPuesto({ id: p.id, empresa_id: empresa.id, nombre: p.nombre.trim(), area: p.area || null, critico: !!p.critico, requisitos: p.requisitos })
      onGuardado()
    } catch (e) { alert('No se pudo guardar: ' + e.message); setGuardando(false) }
  }
  async function borrar() {
    if (!window.confirm(`¿Borrar el puesto "${p.nombre}"? Las personas no se borran.`)) return
    try { await borrarPuesto(p.id); onGuardado() } catch (e) { alert('No se pudo borrar: ' + e.message) }
  }

  return (
    <div className="mx-modal-fondo" onMouseDown={e => e.target === e.currentTarget && onCerrar()}>
      <div className="mx-modal" role="dialog" aria-modal="true" aria-labelledby="mx-ed-t">
        <header><h2 id="mx-ed-t">{p.id ? 'Editar puesto' : 'Nuevo puesto'}</h2><button className="mx-x" onClick={onCerrar} aria-label="Cerrar">×</button></header>
        <div className="mx-modal-cuerpo">
          <div className="mx-campos">
            <label>Nombre del puesto<input className="cr-campo" value={p.nombre} onChange={e => set('nombre', e.target.value)} placeholder="Ej. Inspector de calidad" autoFocus /></label>
            <label>Área<select className="cr-campo" value={p.area || ''} onChange={e => set('area', e.target.value)}><option value="">—</option>{AREAS.map(a => <option key={a}>{a}</option>)}</select></label>
          </div>
          <label className="mx-check"><input type="checkbox" checked={!!p.critico} onChange={e => set('critico', e.target.checked)} /> Puesto crítico <small>(avisa si entra alguien nuevo sin sus cursos obligatorios)</small></label>

          <div className="mx-plantillas">
            <b>Plantilla por norma:</b>
            {Object.keys(PLANTILLAS).map(n => <button key={n} type="button" className="ru2-chip" onClick={() => plantilla(n)}>+ {n}</button>)}
          </div>

          <ul className="mx-reqs">
            {!p.requisitos.length && <li className="mx-suave">Aún no hay cursos. Usa una plantilla o agrégalos abajo.</li>}
            {p.requisitos.map((r, i) => (
              <li key={i}>
                <span className="mx-req-n">{r.curso}{!r.curso_id && <small> · fuera de catálogo</small>}</span>
                <select className="cr-campo" aria-label="Norma" value={r.norma || ''} onChange={e => cambiarReq(i, 'norma', e.target.value)}>{NORMAS_MATRIZ.map(n => <option key={n}>{n}</option>)}</select>
                <select className="cr-campo" aria-label="Vigencia" value={r.vigencia_meses || 0} onChange={e => cambiarReq(i, 'vigencia_meses', Number(e.target.value))}>{VIGENCIAS.map(v => <option key={v.meses} value={v.meses}>{v.etiqueta}</option>)}</select>
                <button className="mx-x" onClick={() => set('requisitos', p.requisitos.filter((_, j) => j !== i))} aria-label={`Quitar ${r.curso}`}>×</button>
              </li>
            ))}
          </ul>

          <div className="mx-agregar">
            <select className="cr-campo" aria-label="Curso del catálogo" value={nuevo.curso_id} onChange={e => setNuevo(n => ({ ...n, curso_id: e.target.value }))}>
              <option value="">Curso del catálogo HCD…</option>
              {cursos.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
            {!nuevo.curso_id && <input className="cr-campo" aria-label="O escribe otro curso" placeholder="…o escribe otro curso" value={nuevo.curso} onChange={e => setNuevo(n => ({ ...n, curso: e.target.value }))} />}
            <select className="cr-campo" aria-label="Vigencia del nuevo curso" value={nuevo.vigencia_meses} onChange={e => setNuevo(n => ({ ...n, vigencia_meses: e.target.value }))}>{VIGENCIAS.map(v => <option key={v.meses} value={v.meses}>{v.etiqueta}</option>)}</select>
            <button className="em-btn em-btn-sec" onClick={agregar}>Agregar</button>
          </div>
        </div>
        <footer>
          {p.id && <button className="mx-liga mx-peligro" onClick={borrar}>Borrar puesto</button>}
          <span style={{ flex: 1 }} />
          <button className="em-btn em-btn-sec" onClick={onCerrar}>Cancelar</button>
          <button className="em-btn" onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar puesto'}</button>
        </footer>
      </div>
    </div>
  )
}

export function AvisoSQL() {
  return (
    <div className="em-tarjeta mx-vacio">
      <h3>Falta activar esta sección</h3>
      <p>Tu asesor de HCD debe correr el archivo <code>sql_empresa_fase8.sql</code> en la base de datos. Después de eso esta sección aparece lista para usarse.</p>
    </div>
  )
}

// Tarjeta del Resumen: cumplimiento y alertas de un vistazo
export function TarjetaCumplimiento({ empresa, irA }) {
  const [ev, setEv] = useState(null)
  useEffect(() => {
    cargarCumplimiento(empresa).then(d => setEv(d.sinTabla ? { sinTabla: true } : { ...evaluar(d), hayPuestos: d.puestos.length > 0 })).catch(() => setEv({ error: true }))
  }, [empresa.id])
  if (!ev || ev.sinTabla || ev.error) return null
  const vencidas = ev.alertas.filter(a => a.tipo === 'vencido').length
  const porVencer = ev.alertas.filter(a => a.tipo === 'por_vencer').length
  return (
    <section className="em-cta-ia mx-resumen" aria-label="Cumplimiento de capacitación">
      <div className="mx-puesto-pct" style={{ '--p': ev.pct ?? 0 }}><span>{ev.pct == null ? '—' : `${ev.pct}%`}</span></div>
      <div>
        <h2>{ev.hayPuestos ? 'Cumplimiento de capacitación' : 'Arma tu matriz de habilidades'}</h2>
        <p>{ev.hayPuestos
          ? `${vencidas} vencida(s) · ${porVencer} por vencer · ${ev.totales.falta} curso(s) faltante(s). Es lo primero que revisa un auditor.`
          : 'Define qué cursos pide cada puesto según IATF, VDA o ISO y la matriz se llena sola con tus constancias HCD.'}</p>
      </div>
      <button className="em-btn-oro" onClick={() => irA('matriz')}>{ev.hayPuestos ? 'Ver matriz' : 'Empezar'}</button>
    </section>
  )
}
