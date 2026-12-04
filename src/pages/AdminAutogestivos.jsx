import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fuenteVideo, duracionTexto } from '../lib/autogestivos'
import { NIVELES_POR_DEFECTO } from '../lib/cintas'
import { Karateka } from '../components/Cinta.jsx'
import './admin-autogestivos.css'

const FALTA_SQL = 'Falta activar las tablas del Campus. Ejecuta el archivo sql_campus_autogestivos_cintas.sql en Supabase (SQL Editor) y recarga.'
const esFaltaTabla = e => /does not exist|schema cache/i.test(e?.message || '')

export default function AdminAutogestivos() {
  const [vista, setVista] = useState('cursos')
  return (
    <div className="aa">
      <header className="aa-cabeza">
        <div>
          <div className="cr-suave" style={{ fontSize: 14 }}>Capacitación</div>
          <h1 className="cr-titulo" style={{ fontSize: 'clamp(28px,4vw,38px)', margin: '4px 0 0' }}>Cursos autogestivos y cintas</h1>
        </div>
        <div className="cr-segmentos" role="tablist" aria-label="Sección" style={{ background: 'rgba(255,255,255,.7)' }}>
          <button type="button" role="tab" className="cr-pestana" aria-selected={vista === 'cursos'} style={{ padding: '0 16px' }} onClick={() => setVista('cursos')}>Cursos en video</button>
          <button type="button" role="tab" className="cr-pestana" aria-selected={vista === 'cintas'} style={{ padding: '0 16px' }} onClick={() => setVista('cintas')}>Niveles (cintas)</button>
        </div>
      </header>
      {vista === 'cursos' ? <Cursos /> : <Cintas />}
    </div>
  )
}

// ─────────────────────────────── Cursos ───────────────────────────────
const VACIO = { titulo: '', descripcion: '', nivel: '', imagen_url: '', curso_id: '', solo_membresia: false, activo: false }

function Cursos() {
  const [lista, setLista] = useState(null)
  const [error, setError] = useState('')
  const [catalogo, setCatalogo] = useState([])
  const [selId, setSelId] = useState(null)

  async function cargar() {
    const { data, error: e } = await supabase.from('autogestivos').select('*, lecciones:autogestivo_lecciones(id, duracion_min)').order('orden').order('created_at')
    if (e) { setError(esFaltaTabla(e) ? FALTA_SQL : e.message); setLista([]); return }
    setLista(data || [])
  }
  useEffect(() => {
    cargar()
    supabase.from('cursos').select('id, nombre').eq('activo', true).order('nombre').then(({ data }) => setCatalogo(data || []))
  }, [])

  async function nuevo() {
    const { data, error: e } = await supabase.from('autogestivos').insert({ titulo: 'Nuevo curso', activo: false, orden: (lista?.length || 0) + 1 }).select().single()
    if (e) { alert('No se pudo crear: ' + e.message); return }
    await cargar(); setSelId(data.id)
  }

  if (error) return <div className="cr-aviso-error" role="alert">{error}</div>
  if (!lista) return <div className="cr-suave">Cargando…</div>
  const sel = lista.find(c => c.id === selId)

  return (
    <div className="aa-columnas">
      <aside className="aa-lista">
        <button type="button" className="cr-btn" onClick={nuevo} style={{ width: '100%' }}>+ Nuevo curso en video</button>
        {!lista.length && <p className="cr-suave" style={{ fontSize: 14 }}>Aún no hay cursos. Crea el primero y agrégale lecciones con video.</p>}
        {lista.map(c => (
          <button key={c.id} type="button" className="aa-item cr-vidrio-fuerte" aria-pressed={c.id === selId} onClick={() => setSelId(c.id)}>
            <span style={{ fontWeight: 700 }}>{c.titulo}</span>
            <span className="cr-suave" style={{ fontSize: 13 }}>{(c.lecciones || []).length} lecciones · <span className={c.activo ? 'aa-pub' : 'aa-borr'}>{c.activo ? 'Publicado' : 'Borrador'}</span></span>
          </button>
        ))}
      </aside>
      <div style={{ minWidth: 0 }}>
        {sel ? <EditorCurso key={sel.id} curso={sel} catalogo={catalogo} onCambio={cargar} onBorrado={() => { setSelId(null); cargar() }} />
          : <div className="cr-vidrio aa-vacio">Elige un curso de la lista o crea uno nuevo.</div>}
      </div>
    </div>
  )
}

async function subirArchivo(archivo, carpeta) {
  const limpio = archivo.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_')
  const ruta = `${carpeta}/${Date.now()}_${limpio}`
  const { error } = await supabase.storage.from('autogestivos').upload(ruta, archivo, { upsert: false, contentType: archivo.type || undefined })
  if (error) throw error
  return supabase.storage.from('autogestivos').getPublicUrl(ruta).data.publicUrl
}

function EditorCurso({ curso, catalogo, onCambio, onBorrado }) {
  const [f, setF] = useState({ ...VACIO, ...curso, curso_id: curso.curso_id || '' })
  const [lecciones, setLecciones] = useState(null)
  const [guardando, setGuardando] = useState(false)
  const [aviso, setAviso] = useState('')
  const [editando, setEditando] = useState(null)
  const c = k => v => setF(p => ({ ...p, [k]: v }))

  async function cargarLecciones() {
    const { data } = await supabase.from('autogestivo_lecciones').select('*').eq('autogestivo_id', curso.id).order('orden').order('created_at')
    setLecciones(data || [])
  }
  useEffect(() => { cargarLecciones() }, [])

  const minutos = (lecciones || []).reduce((s, l) => s + (Number(l.duracion_min) || 0), 0)

  async function guardar(extra = {}) {
    setGuardando(true); setAviso('')
    const datos = { titulo: f.titulo.trim() || 'Sin título', descripcion: f.descripcion || null, nivel: f.nivel || null, imagen_url: f.imagen_url || null, curso_id: f.curso_id || null, solo_membresia: !!f.solo_membresia, activo: !!f.activo, duracion_min: minutos || null, updated_at: new Date().toISOString(), ...extra }
    const { error } = await supabase.from('autogestivos').update(datos).eq('id', curso.id)
    setGuardando(false)
    if (error) { alert('No se pudo guardar: ' + error.message); return }
    setF(p => ({ ...p, ...extra }))
    setAviso('Guardado'); setTimeout(() => setAviso(''), 2000)
    onCambio()
  }

  async function borrar() {
    if (!window.confirm(`¿Borrar "${curso.titulo}" y todas sus lecciones? Se pierde el avance de los alumnos.`)) return
    const { error } = await supabase.from('autogestivos').delete().eq('id', curso.id)
    if (error) { alert('No se pudo borrar: ' + error.message); return }
    onBorrado()
  }

  async function subirPortada(e) {
    const a = e.target.files?.[0]; e.target.value = ''
    if (!a) return
    try { const url = await subirArchivo(a, 'portadas'); setF(p => ({ ...p, imagen_url: url })) } catch (err) { alert('No se pudo subir la imagen: ' + err.message) }
  }

  async function mover(l, dir) {
    const i = lecciones.findIndex(x => x.id === l.id), j = i + dir
    if (j < 0 || j >= lecciones.length) return
    const nueva = [...lecciones]; [nueva[i], nueva[j]] = [nueva[j], nueva[i]]
    setLecciones(nueva)
    await Promise.all(nueva.map((x, k) => supabase.from('autogestivo_lecciones').update({ orden: k + 1 }).eq('id', x.id)))
  }

  async function borrarLeccion(l) {
    if (!window.confirm(`¿Borrar la lección "${l.titulo}"?`)) return
    await supabase.from('autogestivo_lecciones').delete().eq('id', l.id)
    cargarLecciones(); onCambio()
  }

  return (
    <div className="aa-editor">
      <section className="cr-vidrio-fuerte aa-panel">
        <div className="aa-panel-cabeza">
          <h2 className="cr-titulo" style={{ fontSize: 22, margin: 0 }}>Datos del curso</h2>
          <div className="aa-publicar">
            <span className={f.activo ? 'aa-pub' : 'aa-borr'}>{f.activo ? 'Publicado: lo ven los alumnos' : 'Borrador: no lo ven los alumnos'}</span>
            <button type="button" className={f.activo ? 'cr-btn-sec' : 'cr-btn'} onClick={() => guardar({ activo: !f.activo })} disabled={guardando}>{f.activo ? 'Pasar a borrador' : 'Publicar'}</button>
          </div>
        </div>
        <div className="aa-form">
          <Campo id="ag-titulo" etiqueta="Título" ancho><input id="ag-titulo" className="cr-campo" value={f.titulo} onChange={e => c('titulo')(e.target.value)} /></Campo>
          <Campo id="ag-desc" etiqueta="Descripción" ancho><textarea id="ag-desc" className="cr-campo aa-area" rows={3} value={f.descripcion || ''} onChange={e => c('descripcion')(e.target.value)} placeholder="Qué aprenderá el alumno y para quién es." /></Campo>
          <Campo id="ag-nivel" etiqueta="Nivel">
            <select id="ag-nivel" className="cr-campo" value={f.nivel || ''} onChange={e => c('nivel')(e.target.value)}>
              <option value="">Sin indicar</option><option>Básico</option><option>Intermedio</option><option>Avanzado</option>
            </select>
          </Campo>
          <Campo id="ag-examen" etiqueta="Examen final (opcional)">
            <select id="ag-examen" className="cr-campo" value={f.curso_id || ''} onChange={e => c('curso_id')(e.target.value)}>
              <option value="">Sin examen</option>
              {catalogo.map(x => <option key={x.id} value={x.id}>{x.nombre}</option>)}
            </select>
          </Campo>
          <Campo id="ag-portada" etiqueta="Portada (imagen)" ancho>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <input id="ag-portada" className="cr-campo" style={{ flex: '1 1 260px' }} value={f.imagen_url || ''} onChange={e => c('imagen_url')(e.target.value)} placeholder="Pega una liga o sube una imagen" />
              <label className="cr-btn-sec" style={{ cursor: 'pointer' }}>Subir imagen<input type="file" accept="image/*" hidden onChange={subirPortada} /></label>
            </div>
          </Campo>
          <label className="aa-check"><input type="checkbox" checked={!!f.solo_membresia} onChange={e => c('solo_membresia')(e.target.checked)} /> Solo para alumnos con membresía activa</label>
        </div>
        <div className="aa-acciones">
          <button type="button" className="cr-btn" onClick={() => guardar()} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar cambios'}</button>
          {aviso && <span role="status" style={{ color: 'var(--cr-ok)', fontWeight: 600 }}>{aviso}</span>}
          <button type="button" className="aa-borrar" onClick={borrar}>Borrar curso</button>
        </div>
      </section>

      <section className="cr-vidrio-fuerte aa-panel">
        <div className="aa-panel-cabeza">
          <div>
            <h2 className="cr-titulo" style={{ fontSize: 22, margin: 0 }}>Lecciones</h2>
            <p className="cr-suave" style={{ margin: '4px 0 0', fontSize: 14 }}>{(lecciones || []).length} lecciones{minutos ? ` · ${duracionTexto(minutos)}` : ''}. Agrúpalas por módulo; el alumno las ve en este orden.</p>
          </div>
          <button type="button" className="cr-btn" onClick={() => setEditando({ autogestivo_id: curso.id, tipo: 'video', modulo: (lecciones || []).slice(-1)[0]?.modulo || 'Módulo 1', orden: (lecciones?.length || 0) + 1 })}>+ Agregar lección</button>
        </div>
        {lecciones === null ? <div className="cr-suave">Cargando…</div> : !lecciones.length ? <p className="cr-suave" style={{ margin: 0 }}>Sin lecciones todavía.</p> : (
          <ol className="aa-lecciones">
            {lecciones.map((l, i) => (
              <li key={l.id} className="aa-leccion">
                <span className="aa-num">{i + 1}</span>
                <span style={{ minWidth: 0 }}>
                  <strong>{l.titulo}</strong><br />
                  <span className="cr-suave" style={{ fontSize: 13 }}>{l.modulo || 'Sin módulo'} · {l.tipo === 'video' ? 'Video' : l.tipo === 'lectura' ? 'Lectura' : 'Material'}{l.duracion_min ? ` · ${l.duracion_min} min` : ''}{l.video_url && !fuenteVideo(l.video_url) ? ' · liga no válida' : ''}</span>
                </span>
                <span className="aa-leccion-btns">
                  <button type="button" className="aa-mini" onClick={() => mover(l, -1)} disabled={i === 0} aria-label="Subir">↑</button>
                  <button type="button" className="aa-mini" onClick={() => mover(l, 1)} disabled={i === lecciones.length - 1} aria-label="Bajar">↓</button>
                  <button type="button" className="aa-mini" onClick={() => setEditando(l)}>Editar</button>
                  <button type="button" className="aa-mini aa-mini-peligro" onClick={() => borrarLeccion(l)}>Borrar</button>
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      {editando && <EditorLeccion leccion={editando} onCerrar={() => setEditando(null)} onGuardado={() => { setEditando(null); cargarLecciones(); onCambio() }} />}
    </div>
  )
}

function EditorLeccion({ leccion, onCerrar, onGuardado }) {
  const [f, setF] = useState({ modulo: '', titulo: '', tipo: 'video', video_url: '', archivo_url: '', contenido: '', duracion_min: '', ...leccion })
  const [subiendo, setSubiendo] = useState('')
  const [guardando, setGuardando] = useState(false)
  const c = k => v => setF(p => ({ ...p, [k]: v }))
  const fuente = fuenteVideo(f.video_url)

  async function subir(e, campo, carpeta) {
    const a = e.target.files?.[0]; e.target.value = ''
    if (!a) return
    if (a.size > 200 * 1024 * 1024) { alert('El archivo pesa más de 200 MB. Para videos largos usa YouTube (no listado) o Vimeo y pega la liga.'); return }
    setSubiendo(campo)
    try { const url = await subirArchivo(a, carpeta); c(campo)(url) }
    catch (err) { alert('No se pudo subir: ' + err.message + '. Si el video es grande, súbelo a YouTube como "No listado" y pega la liga.') }
    finally { setSubiendo('') }
  }

  async function guardar(e) {
    e.preventDefault()
    if (!f.titulo.trim()) { alert('Escribe el título de la lección.'); return }
    setGuardando(true)
    const datos = { autogestivo_id: f.autogestivo_id, modulo: f.modulo || null, titulo: f.titulo.trim(), tipo: f.tipo, video_url: f.video_url || null, archivo_url: f.archivo_url || null, contenido: f.contenido || null, duracion_min: Number(f.duracion_min) || null, orden: f.orden || 0 }
    const r = f.id ? await supabase.from('autogestivo_lecciones').update(datos).eq('id', f.id) : await supabase.from('autogestivo_lecciones').insert(datos)
    setGuardando(false)
    if (r.error) { alert('No se pudo guardar: ' + r.error.message); return }
    onGuardado()
  }

  return (
    <div className="aa-modal" role="dialog" aria-modal="true" aria-label={f.id ? 'Editar lección' : 'Nueva lección'} onClick={onCerrar}>
      <form className="aa-modal-caja cr-claro" onClick={e => e.stopPropagation()} onSubmit={guardar}>
        <h2 className="cr-titulo" style={{ fontSize: 22, margin: 0 }}>{f.id ? 'Editar lección' : 'Nueva lección'}</h2>
        <div className="aa-form">
          <Campo id="lc-modulo" etiqueta="Módulo"><input id="lc-modulo" className="cr-campo" value={f.modulo || ''} onChange={e => c('modulo')(e.target.value)} placeholder="Módulo 1: Introducción" /></Campo>
          <Campo id="lc-min" etiqueta="Duración (min)"><input id="lc-min" className="cr-campo" type="number" min="0" value={f.duracion_min || ''} onChange={e => c('duracion_min')(e.target.value)} /></Campo>
          <Campo id="lc-titulo" etiqueta="Título" ancho><input id="lc-titulo" className="cr-campo" value={f.titulo} onChange={e => c('titulo')(e.target.value)} autoFocus /></Campo>
          <Campo id="lc-tipo" etiqueta="Tipo" ancho>
            <div className="cr-segmentos" role="radiogroup" aria-label="Tipo de lección">
              {[['video', 'Video'], ['lectura', 'Lectura'], ['archivo', 'Material']].map(([v, t]) => (
                <button key={v} type="button" role="radio" aria-checked={f.tipo === v} aria-selected={f.tipo === v} className="cr-pestana" onClick={() => c('tipo')(v)}>{t}</button>
              ))}
            </div>
          </Campo>
          {f.tipo === 'video' && (
            <Campo id="lc-video" etiqueta="Video: liga de YouTube, Vimeo o Drive, o sube el archivo" ancho>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <input id="lc-video" className="cr-campo" style={{ flex: '1 1 260px' }} value={f.video_url || ''} onChange={e => c('video_url')(e.target.value)} placeholder="https://youtu.be/…" />
                <label className="cr-btn-sec" style={{ cursor: 'pointer' }}>{subiendo === 'video_url' ? 'Subiendo…' : 'Subir video'}<input type="file" accept="video/*" hidden onChange={e => subir(e, 'video_url', 'videos')} disabled={!!subiendo} /></label>
              </div>
              {f.video_url && <span className="cr-suave" style={{ fontSize: 13 }}>{fuente ? (fuente.tipo === 'iframe' ? 'Se verá incrustado en la lección.' : fuente.tipo === 'archivo' ? 'Archivo de video: se reproduce en la plataforma.' : 'Se mostrará como botón para abrir el video.') : ''}</span>}
            </Campo>
          )}
          <Campo id="lc-texto" etiqueta={f.tipo === 'lectura' ? 'Contenido de la lectura' : 'Notas de la lección (opcional)'} ancho>
            <textarea id="lc-texto" className="cr-campo aa-area" rows={f.tipo === 'lectura' ? 8 : 3} value={f.contenido || ''} onChange={e => c('contenido')(e.target.value)} />
          </Campo>
          <Campo id="lc-arch" etiqueta="Material descargable (PDF, Excel…)" ancho>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <input id="lc-arch" className="cr-campo" style={{ flex: '1 1 260px' }} value={f.archivo_url || ''} onChange={e => c('archivo_url')(e.target.value)} placeholder="Liga o sube el archivo" />
              <label className="cr-btn-sec" style={{ cursor: 'pointer' }}>{subiendo === 'archivo_url' ? 'Subiendo…' : 'Subir archivo'}<input type="file" hidden onChange={e => subir(e, 'archivo_url', 'material')} disabled={!!subiendo} /></label>
            </div>
          </Campo>
        </div>
        <div className="aa-acciones">
          <button type="submit" className="cr-btn" disabled={guardando || !!subiendo}>{guardando ? 'Guardando…' : 'Guardar lección'}</button>
          <button type="button" className="cr-btn-sec" onClick={onCerrar}>Cancelar</button>
        </div>
      </form>
    </div>
  )
}

function Campo({ id, etiqueta, ancho, children }) {
  return <div className={ancho ? 'aa-campo aa-ancho' : 'aa-campo'}><label className="cr-label" htmlFor={id} style={{ marginBottom: 6 }}>{etiqueta}</label>{children}</div>
}

// ─────────────────────────────── Cintas ───────────────────────────────
function Cintas() {
  const [niveles, setNiveles] = useState(null)
  const [error, setError] = useState('')
  const [guardado, setGuardado] = useState('')

  async function cargar() {
    const { data, error: e } = await supabase.from('niveles_cinta').select('*').order('orden')
    if (e) { setError(esFaltaTabla(e) ? FALTA_SQL : e.message); setNiveles(NIVELES_POR_DEFECTO); return }
    setNiveles(data || [])
  }
  useEffect(() => { cargar() }, [])

  const cambiar = (i, k, v) => setNiveles(ns => ns.map((n, j) => j === i ? { ...n, [k]: v } : n))

  async function guardar(n) {
    const datos = { nombre: n.nombre, color: n.color, min_cursos: Number(n.min_cursos) || 0, descripcion: n.descripcion || null, requisitos: (Array.isArray(n.requisitos) ? n.requisitos : String(n.requisitos || '').split(',')).map(s => s.trim()).filter(Boolean) }
    const { error: e } = await supabase.from('niveles_cinta').update(datos).eq('id', n.id)
    if (e) { alert('No se pudo guardar: ' + e.message); return }
    setGuardado(n.nombre); setTimeout(() => setGuardado(''), 2000)
  }

  async function crearPorDefecto() {
    const { error: e } = await supabase.from('niveles_cinta').insert(NIVELES_POR_DEFECTO)
    if (e) { alert('No se pudieron crear: ' + e.message); return }
    cargar()
  }

  if (!niveles) return <div className="cr-suave">Cargando…</div>
  if (!niveles.length) return (
    <div className="cr-vidrio aa-vacio" style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'flex-start' }}>
      No hay niveles configurados todavía.
      <button type="button" className="cr-btn" onClick={crearPorDefecto}>Crear las 7 cintas sugeridas</button>
    </div>
  )
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {error && <div className="cr-aviso-error" role="alert">{error}</div>}
      <p className="cr-suave" style={{ margin: 0, fontSize: 14, maxWidth: 760 }}>
        El alumno sube de cinta según los cursos que tiene aprobados (con constancia). Una cinta con cursos obligatorios exige todos ellos: escribe palabras del nombre del curso separadas por coma, por ejemplo "Core Tools, AMEF, MSA".
      </p>
      {guardado && <div role="status" className="cr-chip" style={{ alignSelf: 'flex-start' }}>Guardado: {guardado}</div>}
      <div className="aa-cintas">
        {niveles.map((n, i) => (
          <article key={n.id || n.orden} className="aa-cinta cr-vidrio-fuerte">
            <Karateka color={n.color} tamano={74} />
            <div className="aa-form" style={{ flex: 1 }}>
              <Campo id={`nv-nom-${i}`} etiqueta="Nombre"><input id={`nv-nom-${i}`} className="cr-campo" value={n.nombre} onChange={e => cambiar(i, 'nombre', e.target.value)} /></Campo>
              <Campo id={`nv-col-${i}`} etiqueta="Color"><input id={`nv-col-${i}`} type="color" className="cr-campo" style={{ padding: 4 }} value={n.color} onChange={e => cambiar(i, 'color', e.target.value)} /></Campo>
              <Campo id={`nv-min-${i}`} etiqueta="Cursos aprobados mínimos"><input id={`nv-min-${i}`} type="number" min="0" className="cr-campo" value={n.min_cursos} onChange={e => cambiar(i, 'min_cursos', e.target.value)} /></Campo>
              <Campo id={`nv-req-${i}`} etiqueta="Cursos obligatorios (opcional)"><input id={`nv-req-${i}`} className="cr-campo" value={Array.isArray(n.requisitos) ? n.requisitos.join(', ') : n.requisitos || ''} onChange={e => cambiar(i, 'requisitos', e.target.value)} placeholder="Core Tools, AMEF, MSA" /></Campo>
              <Campo id={`nv-des-${i}`} etiqueta="Mensaje para el alumno" ancho><input id={`nv-des-${i}`} className="cr-campo" value={n.descripcion || ''} onChange={e => cambiar(i, 'descripcion', e.target.value)} /></Campo>
            </div>
            {n.id && <button type="button" className="cr-btn-sec" onClick={() => guardar(n)} style={{ alignSelf: 'flex-end' }}>Guardar</button>}
          </article>
        ))}
      </div>
    </div>
  )
}
