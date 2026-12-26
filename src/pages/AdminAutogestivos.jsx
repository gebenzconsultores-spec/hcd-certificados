import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../lib/supabase'
import { fuenteVideo, duracionTexto } from '../lib/autogestivos'
import { NIVELES_POR_DEFECTO } from '../lib/cintas'
import { Karateka } from '../components/Cinta.jsx'
import GeneradorIA from './campus-admin/GeneradorIA.jsx'
import AjusteIA from './campus-admin/AjusteIA.jsx'
import PortadaCurso, { ESTILOS_PORTADA } from '../components/campus/PortadaCurso.jsx'
import AvanceAlumnos from './campus-admin/AvanceAlumnos.jsx'
import RuletaAdmin from './campus-admin/RuletaAdmin.jsx'
import { EditorDiapositivas, EditorJuego, EditorOpciones } from './campus-admin/EditorInteractivo.jsx'
import { regenerarLeccion, limpiarDiapositiva, limpiarJuego } from '../lib/campusIA'
import './admin-autogestivos.css'
import './campus-admin/campus-admin.css'

const FALTA_SQL = 'Falta activar el Campus en la base de datos. Ejecuta sql_campus_autogestivos_cintas.sql y sql_campus_inscripciones.sql en Supabase (SQL Editor) y recarga.'
const esFaltaTabla = e => /does not exist|schema cache/i.test(e?.message || '')

const VISTAS = [['inscripciones', 'Inscripciones'], ['avance', 'Alumnos y avance'], ['cursos', 'Cursos'], ['ruleta', 'Ruleta y premios'], ['cupones', 'Cupones'], ['pago', 'Datos de pago'], ['cintas', 'Cintas']]

export default function AdminAutogestivos() {
  const [vista, setVista] = useState('inscripciones')
  return (
    <div className="aa">
      <header className="aa-cabeza">
        <div>
          <div className="cr-suave" style={{ fontSize: 14 }}>Capacitación · <a href="/campus" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--cr-guinda)', fontWeight: 600 }}>ver el Campus público</a></div>
          <h1 className="cr-titulo" style={{ fontSize: 'clamp(28px,4vw,38px)', margin: '4px 0 0' }}>Campus autogestivo</h1>
        </div>
        <div className="cr-segmentos aa-vistas" role="tablist" aria-label="Sección" style={{ background: 'rgba(255,255,255,.7)' }}>
          {VISTAS.map(([v, t]) => <button key={v} type="button" role="tab" className="cr-pestana" aria-selected={vista === v} style={{ padding: '0 14px' }} onClick={() => setVista(v)}>{t}</button>)}
        </div>
      </header>
      {vista === 'inscripciones' && <Inscripciones />}
      {vista === 'avance' && <AvanceAlumnos />}
      {vista === 'cursos' && <Cursos />}
      {vista === 'ruleta' && <RuletaAdmin />}
      {vista === 'cupones' && <Cupones />}
      {vista === 'pago' && <DatosPago />}
      {vista === 'cintas' && <Cintas />}
    </div>
  )
}

// ─────────────────────────────── Cursos ───────────────────────────────
const VACIO = { duracion_manual_min: '', dias_para_terminar: 30, titulo: '', subtitulo: '', descripcion: '', nivel: '', imagen_url: '', curso_id: '', solo_membresia: false, activo: false, precio: '', precio_antes: '', instructor: '', dirigido_a: '', requisitos: '', que_aprenderas: [], slug: '' }

function Cursos() {
  const [lista, setLista] = useState(null)
  const [error, setError] = useState('')
  const [catalogo, setCatalogo] = useState([])
  const [selId, setSelId] = useState(null)
  const [generador, setGenerador] = useState(false)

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
        <button type="button" className="aa-ia-btn" onClick={() => setGenerador(true)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z" /><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" /></svg>
          Crear curso con IA
        </button>
        <button type="button" className="cr-btn-sec" onClick={nuevo} style={{ width: '100%' }}>+ Curso en blanco</button>
        {!lista.length && <p className="cr-suave" style={{ fontSize: 14 }}>Aún no hay cursos. Crea el primero y agrégale lecciones con video.</p>}
        {lista.map(c => (
          <button key={c.id} type="button" className="aa-item cr-vidrio-fuerte" aria-pressed={c.id === selId} onClick={() => setSelId(c.id)}>
            <span style={{ fontWeight: 700 }}>{c.titulo}</span>
            <span className="cr-suave" style={{ fontSize: 13 }}>{(c.lecciones || []).length} lecciones · {c.precio === null || c.precio === undefined ? 'sin precio' : '$' + Number(c.precio).toLocaleString('es-MX')} · <span className={c.activo ? 'aa-pub' : 'aa-borr'}>{c.activo ? 'Publicado' : 'Borrador'}</span>{c.revision_ia === 'pendiente' ? <> · <span className="aa-ia-pend">Revisión IA</span></> : null}</span>
          </button>
        ))}
      </aside>
      <div style={{ minWidth: 0 }}>
        {sel ? <EditorCurso key={sel.id} curso={sel} catalogo={catalogo} onCambio={cargar} onBorrado={() => { setSelId(null); cargar() }} />
          : <div className="cr-vidrio aa-vacio">Elige un curso de la lista, o presiona "Crear curso con IA" y sube tus documentos.</div>}
      </div>
      {generador && <GeneradorIA onCerrar={() => setGenerador(false)} onCreado={async id => { setGenerador(false); await cargar(); setSelId(id) }} />}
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
  const [f, setF] = useState({ ...VACIO, ...curso, curso_id: curso.curso_id || '', precio: curso.precio ?? '', precio_antes: curso.precio_antes ?? '', horas: curso.duracion_manual_min ? String(Math.round(curso.duracion_manual_min / 6) / 10) : '', dias_para_terminar: curso.dias_para_terminar ?? 30, aprender: (curso.que_aprenderas || []).join('\n') })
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
    const num = v => (v === '' || v === null || v === undefined) ? null : Number(v)
    const titulo = f.titulo.trim() || 'Sin título'
    const slug = (f.slug || titulo).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)
    const datos = { titulo, slug, subtitulo: f.subtitulo || null, descripcion: f.descripcion || null, nivel: f.nivel || null, imagen_url: f.imagen_url || null, curso_id: f.curso_id || null,
      solo_membresia: !!f.solo_membresia, activo: !!f.activo, duracion_manual_min: num(f.horas) ? Math.round(num(f.horas) * 60) : null, duracion_min: (num(f.horas) ? Math.round(num(f.horas) * 60) : null) || minutos || null, dias_para_terminar: Math.max(1, Number(f.dias_para_terminar) || 30), precio: num(f.precio), precio_antes: num(f.precio_antes),
      instructor: f.instructor || null, dirigido_a: f.dirigido_a || null, requisitos: f.requisitos || null,
      que_aprenderas: String(f.aprender || '').split('\n').map(x => x.trim()).filter(Boolean), updated_at: new Date().toISOString(),
      ...('portada_estilo' in curso ? { portada_estilo: f.portada_estilo || 'guinda' } : {}), ...extra }
    const { error } = await supabase.from('autogestivos').update(datos).eq('id', curso.id)
    setGuardando(false)
    if (error) { alert('No se pudo guardar: ' + error.message); return }
    setF(p => ({ ...p, ...extra, slug }))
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
      {f.revision_ia === 'pendiente' && (
        <div className="aa-ia-banda" role="status">
          <div>
            <strong>Curso diseñado con IA · revisión pendiente</strong>
            <span>Revisa cada lección (diapositivas, narración, juego y caso), corrige lo necesario y aprueba. {curso.fuente_ia?.archivos?.length ? `Fuente: ${curso.fuente_ia.archivos.join(', ')}${curso.fuente_ia.web ? ' + búsqueda web' : ''}.` : ''}</span>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="cr-btn-sec" onClick={() => guardar({ revision_ia: 'aprobado' })} disabled={guardando}>Aprobar</button>
            <button type="button" className="cr-btn" onClick={() => guardar({ revision_ia: 'aprobado', activo: true })} disabled={guardando}>Aprobar y publicar</button>
          </div>
        </div>
      )}
      <section className="cr-vidrio-fuerte aa-panel">
        <div className="aa-panel-cabeza">
          <h2 className="cr-titulo" style={{ fontSize: 22, margin: 0 }}>Datos del curso</h2>
          <div className="aa-publicar">
            <span className={f.activo ? 'aa-pub' : 'aa-borr'}>{f.activo ? 'Publicado en el Campus' : 'Borrador: no aparece en el Campus'}</span>
            {f.activo && <a href={`/campus/${f.slug || curso.id}`} target="_blank" rel="noopener noreferrer" style={{ fontSize: 14 }}>Ver ficha</a>}
            <button type="button" className={f.activo ? 'cr-btn-sec' : 'cr-btn'} onClick={() => guardar({ activo: !f.activo })} disabled={guardando}>{f.activo ? 'Pasar a borrador' : 'Publicar'}</button>
          </div>
        </div>
        <div className="aa-form">
          <Campo id="ag-titulo" etiqueta="Título" ancho><input id="ag-titulo" className="cr-campo" value={f.titulo} onChange={e => c('titulo')(e.target.value)} /></Campo>
          <Campo id="ag-sub" etiqueta="Subtítulo (una línea)" ancho><input id="ag-sub" className="cr-campo" value={f.subtitulo || ''} onChange={e => c('subtitulo')(e.target.value)} /></Campo>
          <Campo id="ag-precio" etiqueta="Precio (MXN)"><input id="ag-precio" className="cr-campo" type="number" min="0" step="1" value={f.precio} onChange={e => c('precio')(e.target.value)} placeholder="Vacío = Próximamente" /></Campo>
          <Campo id="ag-antes" etiqueta="Precio anterior (tachado, opcional)"><input id="ag-antes" className="cr-campo" type="number" min="0" step="1" value={f.precio_antes} onChange={e => c('precio_antes')(e.target.value)} /></Campo>
          <Campo id="ag-horas" etiqueta={`Duración del curso (horas)${minutos ? ` · lecciones suman ${duracionTexto(minutos)}` : ''}`}><input id="ag-horas" className="cr-campo" type="number" min="0" step="0.5" value={f.horas} onChange={e => c('horas')(e.target.value)} placeholder="Vacío = suma de lecciones" /></Campo>
          <Campo id="ag-dias" etiqueta="Días para terminar (fichas y premios)"><input id="ag-dias" className="cr-campo" type="number" min="1" value={f.dias_para_terminar} onChange={e => c('dias_para_terminar')(e.target.value)} /></Campo>
          <Campo id="ag-desc" etiqueta="Descripción" ancho><textarea id="ag-desc" className="cr-campo aa-area" rows={3} value={f.descripcion || ''} onChange={e => c('descripcion')(e.target.value)} placeholder="De qué trata el curso." /></Campo>
          <Campo id="ag-apr" etiqueta="Lo que aprenderás (una idea por renglón)" ancho><textarea id="ag-apr" className="cr-campo aa-area" rows={4} value={f.aprender || ''} onChange={e => c('aprender')(e.target.value)} /></Campo>
          <Campo id="ag-para" etiqueta="¿Para quién es?"><textarea id="ag-para" className="cr-campo aa-area" rows={2} value={f.dirigido_a || ''} onChange={e => c('dirigido_a')(e.target.value)} /></Campo>
          <Campo id="ag-req" etiqueta="Requisitos"><textarea id="ag-req" className="cr-campo aa-area" rows={2} value={f.requisitos || ''} onChange={e => c('requisitos')(e.target.value)} /></Campo>
          <Campo id="ag-inst" etiqueta="Instructor"><input id="ag-inst" className="cr-campo" value={f.instructor || ''} onChange={e => c('instructor')(e.target.value)} /></Campo>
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
          <div className="aa-campo aa-ancho aa-portada">
            <span className="cr-label">Portada con imagen corporativa</span>
            <div className="aa-portada-fila">
              <div className="aa-portada-previa"><PortadaCurso curso={{ ...f, titulo: f.titulo || 'Título del curso' }} /></div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
                <span className="cr-suave" style={{ fontSize: 13 }}>Así se verá en el Campus. Si no subes imagen se arma sola con el estilo de la marca; el título se ajusta de tamaño solo.</span>
                {'portada_estilo' in curso ? (
                  <div className="cr-segmentos" role="radiogroup" aria-label="Estilo de portada" style={{ flexWrap: 'wrap', height: 'auto' }}>
                    {ESTILOS_PORTADA.map(([v, t]) => <button key={v} type="button" role="radio" aria-checked={(f.portada_estilo || 'guinda') === v} aria-selected={(f.portada_estilo || 'guinda') === v} className="cr-pestana" disabled={!!f.imagen_url} onClick={() => c('portada_estilo')(v)}>{t}</button>)}
                  </div>
                ) : <span className="cr-suave" style={{ fontSize: 12 }}>Para elegir estilo ejecuta sql_campus_fase6.sql.</span>}
                {f.imagen_url && <button type="button" className="aa-mini" style={{ alignSelf: 'flex-start' }} onClick={() => c('imagen_url')('')}>Quitar imagen y usar portada de marca</button>}
              </div>
            </div>
          </div>
          <Campo id="ag-portada" etiqueta="Imagen propia (opcional)" ancho>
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
          <button type="button" className="cr-btn" onClick={() => setEditando({ autogestivo_id: curso.id, tipo: 'presentacion', modulo: (lecciones || []).slice(-1)[0]?.modulo || 'Módulo 1', orden: (lecciones?.length || 0) + 1 })}>+ Agregar lección</button>
        </div>
        {lecciones === null ? <div className="cr-suave">Cargando…</div> : !lecciones.length ? <p className="cr-suave" style={{ margin: 0 }}>Sin lecciones todavía.</p> : (
          <ol className="aa-lecciones">
            {lecciones.map((l, i) => (
              <li key={l.id} className="aa-leccion">
                <span className="aa-num">{i + 1}</span>
                <span style={{ minWidth: 0 }}>
                  <strong>{l.titulo}</strong><br />
                  <span className="cr-suave" style={{ fontSize: 13 }}>{l.modulo || 'Sin módulo'} · {({ presentacion: 'Presentación', video: 'Video', lectura: 'Lectura', archivo: 'Manual', actividad: 'Actividad', caso: 'Caso', examen: 'Examen' })[l.tipo] || l.tipo}{l.tipo === 'presentacion' ? ` · ${(l.diapositivas || []).length} diapositivas` : ''}{l.juego?.tipo ? ' · con juego' : ''}{l.tipo === 'caso' && l.opciones?.length ? ' · con decisiones' : ''}{l.vista_previa ? ' · muestra gratis' : ''}{l.duracion_min ? ` · ${l.duracion_min} min` : ''}{l.video_url && !fuenteVideo(l.video_url) ? ' · liga no válida' : ''}</span>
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

      {editando && <EditorLeccion leccion={editando} curso={curso} onCerrar={() => setEditando(null)} onGuardado={() => { setEditando(null); cargarLecciones(); onCambio() }} />}
    </div>
  )
}

function EditorLeccion({ leccion, curso, onCerrar, onGuardado }) {
  const [f, setF] = useState({ modulo: '', titulo: '', tipo: 'presentacion', video_url: '', archivo_url: '', contenido: '', resolucion: '', vista_previa: false, duracion_min: '', diapositivas: [], juego: null, opciones: [], audio_url: '', ...leccion })
  const [regenerando, setRegenerando] = useState(false)
  const [version, setVersion] = useState(0)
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

  async function regenerar() {
    if (f.diapositivas?.length && !window.confirm('Se reemplazarán las diapositivas y el juego de esta lección. ¿Continuar?')) return
    setRegenerando(true)
    try {
      const r = await regenerarLeccion({ cursoTitulo: curso?.titulo, nivel: curso?.nivel, leccion: f, juego: f.juego?.tipo || 'quiz' })
      setF(p => ({ ...p, diapositivas: (r.diapositivas || []).map(limpiarDiapositiva), juego: limpiarJuego(r.juego) || p.juego }))
      setVersion(v => v + 1)
    } catch (err) { alert(err.message) }
    finally { setRegenerando(false) }
  }

  async function guardar(e) {
    e.preventDefault()
    if (!f.titulo.trim()) { alert('Escribe el título de la lección.'); return }
    setGuardando(true)
    const datos = { autogestivo_id: f.autogestivo_id, modulo: f.modulo || null, titulo: f.titulo.trim(), tipo: f.tipo, video_url: f.video_url || null, archivo_url: f.archivo_url || null, contenido: f.contenido || null, resolucion: f.tipo === 'caso' ? (f.resolucion || null) : null, vista_previa: !!f.vista_previa, duracion_min: Number(f.duracion_min) || null, orden: f.orden || 0,
      diapositivas: f.tipo === 'presentacion' ? (f.diapositivas || []).map(d => ({ ...d, puntos: (d.puntos || []).map(x => String(x).trim()).filter(Boolean) })) : (f.diapositivas?.length ? f.diapositivas : null),
      juego: f.tipo !== 'examen' && f.juego?.tipo ? f.juego : null, opciones: f.tipo === 'caso' && f.opciones?.length ? f.opciones.filter(o => o.texto?.trim()) : null, audio_url: f.audio_url || null }
    const r = f.id ? await supabase.from('autogestivo_lecciones').update(datos).eq('id', f.id) : await supabase.from('autogestivo_lecciones').insert(datos)
    setGuardando(false)
    if (r.error) { alert('No se pudo guardar: ' + r.error.message); return }
    onGuardado()
  }

  return createPortal(
    <div className="aa-modal cr-claro" role="dialog" aria-modal="true" aria-label={f.id ? 'Editar lección' : 'Nueva lección'} onClick={onCerrar}>
      <form className="aa-modal-caja cr-claro" onClick={e => e.stopPropagation()} onSubmit={guardar}>
        <h2 className="cr-titulo" style={{ fontSize: 22, margin: 0 }}>{f.id ? 'Editar lección' : 'Nueva lección'}</h2>
        <div className="aa-form">
          <Campo id="lc-modulo" etiqueta="Módulo"><input id="lc-modulo" className="cr-campo" value={f.modulo || ''} onChange={e => c('modulo')(e.target.value)} placeholder="Módulo 1: Introducción" /></Campo>
          <Campo id="lc-min" etiqueta="Duración (min)"><input id="lc-min" className="cr-campo" type="number" min="0" value={f.duracion_min || ''} onChange={e => c('duracion_min')(e.target.value)} /></Campo>
          <Campo id="lc-titulo" etiqueta="Título" ancho><input id="lc-titulo" className="cr-campo" value={f.titulo} onChange={e => c('titulo')(e.target.value)} autoFocus /></Campo>
          <Campo id="lc-tipo" etiqueta="Tipo" ancho>
            <div className="cr-segmentos" role="radiogroup" aria-label="Tipo de lección">
              {[['presentacion', 'Presentación'], ['video', 'Video'], ['lectura', 'Lectura'], ['archivo', 'Manual'], ['actividad', 'Actividad'], ['caso', 'Caso'], ['examen', 'Examen']].map(([v, t]) => (
                <button key={v} type="button" role="radio" aria-checked={f.tipo === v} aria-selected={f.tipo === v} className="cr-pestana" onClick={() => c('tipo')(v)}>{t}</button>
              ))}
            </div>
          </Campo>
          {f.tipo === 'presentacion' && (
            <div className="aa-ancho" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <EditorDiapositivas key={'d' + version} valor={f.diapositivas} onChange={c('diapositivas')} subirAudio={a => subirArchivo(a, 'audios')} />
              <AjusteIA curso={curso} leccion={f} onAplicado={r => { setF(p => ({ ...p, diapositivas: r.diapositivas.length ? r.diapositivas : p.diapositivas, juego: r.juego || p.juego })); setVersion(v => v + 1) }} />
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <button type="button" className="aa-mini" disabled={regenerando || !f.titulo.trim()} onClick={regenerar}>{regenerando ? 'La IA está rehaciendo la lección…' : 'Rehacer la lección desde cero'}</button>
                <span className="cr-suave" style={{ fontSize: 12 }}>Propone una versión totalmente nueva (reemplaza diapositivas y juego).</span>
              </div>
              <Campo id="lc-audio" etiqueta="Narración completa en un solo audio (opcional; si la subes, reemplaza las voces por diapositiva)" ancho>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                  {f.audio_url && <><audio src={f.audio_url} controls preload="none" style={{ height: 36, maxWidth: '100%' }} /><button type="button" className="aa-mini" onClick={() => c('audio_url')('')}>Quitar</button></>}
                  <label className="cr-btn-sec" style={{ cursor: 'pointer' }}>{subiendo === 'audio_url' ? 'Subiendo…' : f.audio_url ? 'Cambiar audio' : 'Subir audio'}<input type="file" accept="audio/*" hidden onChange={e => subir(e, 'audio_url', 'audios')} disabled={!!subiendo} /></label>
                </div>
              </Campo>
            </div>
          )}
          {f.tipo !== 'examen' && (
            <Campo id="lc-video" etiqueta={f.tipo === 'video' ? 'Video: liga de YouTube, Vimeo o Drive, o sube el archivo' : 'Video (opcional)'} ancho>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <input id="lc-video" className="cr-campo" style={{ flex: '1 1 260px' }} value={f.video_url || ''} onChange={e => c('video_url')(e.target.value)} placeholder="https://youtu.be/…" />
                <label className="cr-btn-sec" style={{ cursor: 'pointer' }}>{subiendo === 'video_url' ? 'Subiendo…' : 'Subir video'}<input type="file" accept="video/*" hidden onChange={e => subir(e, 'video_url', 'videos')} disabled={!!subiendo} /></label>
              </div>
              {f.video_url && <span className="cr-suave" style={{ fontSize: 13 }}>{fuente ? (fuente.tipo === 'iframe' ? 'Se verá incrustado en la lección.' : fuente.tipo === 'archivo' ? 'Archivo de video: se reproduce en la plataforma.' : 'Se mostrará como botón para abrir el video.') : ''}</span>}
            </Campo>
          )}
          <Campo id="lc-texto" etiqueta={{ lectura: 'Contenido de la lectura', actividad: 'Instrucciones de la actividad', caso: 'Planteamiento del caso', examen: 'Indicaciones del examen' }[f.tipo] || 'Notas de la lección (opcional)'} ancho>
            <textarea id="lc-texto" className="cr-campo aa-area" rows={['lectura', 'caso'].includes(f.tipo) ? 8 : 3} value={f.contenido || ''} onChange={e => c('contenido')(e.target.value)} />
          </Campo>
          {f.tipo === 'caso' && <div className="aa-ancho"><EditorOpciones valor={f.opciones} onChange={c('opciones')} /></div>}
          {f.tipo === 'caso' && (
            <Campo id="lc-resol" etiqueta="Resolución del caso (el alumno la ve después de enviar su solución)" ancho>
              <textarea id="lc-resol" className="cr-campo aa-area" rows={6} value={f.resolucion || ''} onChange={e => c('resolucion')(e.target.value)} />
            </Campo>
          )}
          {f.tipo !== 'examen' && f.tipo !== 'caso' && <div className="aa-ancho"><EditorJuego key={version} valor={f.juego} onChange={c('juego')} /></div>}
          {f.tipo === 'examen' && <p className="cr-suave aa-ancho" style={{ margin: 0, fontSize: 14 }}>El examen es el del curso elegido en "Examen final" (datos del curso). Al aprobarlo se emite la constancia igual que en el admin.</p>}
          <label className="aa-check"><input type="checkbox" checked={!!f.vista_previa} onChange={e => c('vista_previa')(e.target.checked)} /> Clase de muestra: se puede ver gratis en la ficha pública</label>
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
    </div>,
    document.body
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

// ─────────────────────────── Inscripciones ───────────────────────────
const ESTADOS_INS = {
  pendiente_pago: ['Pendiente de pago', '#fdf0d5', '#7a4a00'],
  comprobante_enviado: ['Por validar', '#e4ecfb', '#1d4689'],
  pagado: ['Pagado', '#d5efe8', '#0f5c4b'],
  rechazado: ['Rechazado', '#fbe0dd', '#8f1d14'],
  cancelado: ['Cancelado', '#ece6e8', '#5e4c52'],
}
const pesos = n => '$' + Number(n || 0).toLocaleString('es-MX', { maximumFractionDigits: 2 })

function Inscripciones() {
  const [lista, setLista] = useState(null)
  const [cursos, setCursos] = useState([])
  const [error, setError] = useState('')
  const [filtro, setFiltro] = useState('por_validar')
  const [curso, setCurso] = useState('todos')

  async function cargar() {
    const [ins, cs] = await Promise.all([
      supabase.from('campus_inscripciones').select('*, participante:participantes(id_empleado)').order('created_at', { ascending: false }).limit(2000),
      supabase.from('autogestivos').select('id, titulo').order('orden'),
    ])
    if (ins.error) { setError(esFaltaTabla(ins.error) ? FALTA_SQL : ins.error.message); setLista([]); return }
    setLista(ins.data || []); setCursos(cs.data || [])
  }
  useEffect(() => { cargar() }, [])

  async function cambiar(i, estado, extra = {}) {
    const { error: e } = await supabase.from('campus_inscripciones').update({ estado, ...extra }).eq('id', i.id)
    if (e) { alert('No se pudo actualizar: ' + e.message); return }
    cargar()
  }
  async function verComprobante(i) {
    const { data, error: e } = await supabase.storage.from('campus-comprobantes').createSignedUrl(i.comprobante_ruta, 600)
    if (e) { alert('No se pudo abrir el comprobante: ' + e.message); return }
    window.open(data.signedUrl, '_blank', 'noopener')
  }
  function rechazar(i) {
    const motivo = window.prompt('Motivo del rechazo (lo verá el alumno):', 'El monto o la referencia no coinciden.')
    if (motivo === null) return
    cambiar(i, 'rechazado', { notas_admin: motivo })
  }

  if (error) return <div className="cr-aviso-error" role="alert">{error}</div>
  if (!lista) return <div className="cr-suave">Cargando…</div>
  const deCurso = curso === 'todos' ? lista : lista.filter(i => i.autogestivo_id === curso)
  const activas = deCurso.filter(i => i.estado !== 'cancelado')
  const pagadas = activas.filter(i => i.estado === 'pagado')
  const porValidar = activas.filter(i => i.estado === 'comprobante_enviado')
  const pendientes = activas.filter(i => i.estado === 'pendiente_pago')
  const cobrado = pagadas.reduce((s, i) => s + Number(i.monto || 0), 0)
  const visibles = deCurso.filter(i => filtro === 'todas' || (filtro === 'por_validar' ? i.estado === 'comprobante_enviado' : i.estado === filtro))
  const nombreCurso = id => cursos.find(c => c.id === id)?.titulo || '—'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="aa-contadores">
        <div className="cr-vidrio-fuerte"><strong>{activas.length}</strong><span>Inscritos</span></div>
        <div className="cr-vidrio-fuerte"><strong>{pagadas.length}</strong><span>Pagados (con acceso)</span></div>
        <div className={`cr-vidrio-fuerte${porValidar.length ? ' aa-alerta' : ''}`}><strong>{porValidar.length}</strong><span>Comprobantes por validar</span></div>
        <div className="cr-vidrio-fuerte"><strong>{pendientes.length}</strong><span>Pendientes de pago</span></div>
        <div className="cr-vidrio-fuerte"><strong>{pesos(cobrado)}</strong><span>Cobrado</span></div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
        <div className="cr-segmentos" role="tablist" aria-label="Estado" style={{ background: 'rgba(255,255,255,.7)' }}>
          {[['por_validar', 'Por validar'], ['pendiente_pago', 'Pendientes'], ['pagado', 'Pagados'], ['rechazado', 'Rechazados'], ['todas', 'Todas']].map(([v, t]) => (
            <button key={v} type="button" role="tab" className="cr-pestana" aria-selected={filtro === v} style={{ padding: '0 12px' }} onClick={() => setFiltro(v)}>{t}</button>
          ))}
        </div>
        <select className="cr-campo" style={{ maxWidth: 280 }} aria-label="Filtrar por curso" value={curso} onChange={e => setCurso(e.target.value)}>
          <option value="todos">Todos los cursos</option>
          {cursos.map(c => <option key={c.id} value={c.id}>{c.titulo}</option>)}
        </select>
      </div>
      {!visibles.length ? <div className="cr-vidrio aa-vacio">No hay inscripciones en esta vista.</div> : (
        <div className="cr-vidrio-fuerte aa-panel" style={{ overflowX: 'auto', padding: 8 }}>
          <table className="aa-tabla">
            <thead><tr><th scope="col">Folio</th><th scope="col">Alumno</th><th scope="col">Curso</th><th scope="col" style={{ textAlign: 'right' }}>Monto</th><th scope="col">Estado</th><th scope="col">Fecha</th><th scope="col"><span className="campus-oculto">Acciones</span></th></tr></thead>
            <tbody>
              {visibles.map(i => {
                const [et, fondo, color] = ESTADOS_INS[i.estado] || [i.estado, '#eee', '#333']
                return (
                  <tr key={i.id}>
                    <td style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{i.folio}</td>
                    <td><strong>{i.nombre}</strong><br /><span className="cr-suave" style={{ fontSize: 13 }}>{i.correo}{i.participante?.id_empleado ? ` · ${i.participante.id_empleado}` : ''}{i.whatsapp ? ` · ${i.whatsapp}` : ''}</span></td>
                    <td>{nombreCurso(i.autogestivo_id)}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{pesos(i.monto)}{i.cupon_codigo ? <><br /><span className="cr-suave" style={{ fontSize: 12 }}>cupón {i.cupon_codigo}</span></> : null}</td>
                    <td><span className="aa-estado" style={{ background: fondo, color }}>{et}</span>{i.referencia && <><br /><span className="cr-suave" style={{ fontSize: 12 }}>Ref. {i.referencia}</span></>}</td>
                    <td style={{ whiteSpace: 'nowrap', fontSize: 13 }}>{new Date(i.created_at).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })}</td>
                    <td>
                      <div className="aa-leccion-btns">
                        {i.comprobante_ruta && <button type="button" className="aa-mini" onClick={() => verComprobante(i)}>Comprobante</button>}
                        {i.estado !== 'pagado' && <button type="button" className="aa-mini aa-mini-ok" onClick={() => { if (window.confirm(`¿Confirmas el pago de ${i.nombre}? Se le abrirá el curso.`)) cambiar(i, 'pagado', { metodo: i.metodo === 'transferencia' || i.metodo === 'mercadopago' ? i.metodo : 'cortesia' }) }}>{i.estado === 'comprobante_enviado' ? 'Aprobar pago' : 'Dar acceso'}</button>}
                        {i.estado === 'comprobante_enviado' && <button type="button" className="aa-mini aa-mini-peligro" onClick={() => rechazar(i)}>Rechazar</button>}
                        {i.estado === 'pagado' && <button type="button" className="aa-mini" onClick={() => { if (window.confirm('¿Quitar el acceso a este alumno?')) cambiar(i, 'cancelado') }}>Quitar acceso</button>}
                      </div>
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

// ─────────────────────────────── Cupones ───────────────────────────────
const CUPON_VACIO = { codigo: '', descripcion: '', tipo: 'porcentaje', valor: '', autogestivo_id: '', usos_max: '', vigente_hasta: '', activo: true }

function Cupones() {
  const [lista, setLista] = useState(null)
  const [cursos, setCursos] = useState([])
  const [error, setError] = useState('')
  const [f, setF] = useState(CUPON_VACIO)
  const [guardando, setGuardando] = useState(false)
  const c = k => e => setF(p => ({ ...p, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))

  async function cargar() {
    const [cu, cs] = await Promise.all([
      supabase.from('campus_cupones').select('*').order('created_at', { ascending: false }),
      supabase.from('autogestivos').select('id, titulo').order('orden'),
    ])
    if (cu.error) { setError(esFaltaTabla(cu.error) ? FALTA_SQL : cu.error.message); setLista([]); return }
    setLista(cu.data || []); setCursos(cs.data || [])
  }
  useEffect(() => { cargar() }, [])

  async function guardar(e) {
    e.preventDefault()
    const codigo = f.codigo.trim().toUpperCase().replace(/\s+/g, '')
    if (!codigo || !Number(f.valor)) { alert('Escribe el código y el valor del descuento.'); return }
    if (f.tipo === 'porcentaje' && Number(f.valor) > 100) { alert('El porcentaje no puede ser mayor a 100.'); return }
    setGuardando(true)
    const datos = { codigo, descripcion: f.descripcion || null, tipo: f.tipo, valor: Number(f.valor), autogestivo_id: f.autogestivo_id || null, usos_max: f.usos_max ? Number(f.usos_max) : null, vigente_hasta: f.vigente_hasta || null, activo: !!f.activo }
    const r = f.id ? await supabase.from('campus_cupones').update(datos).eq('id', f.id) : await supabase.from('campus_cupones').insert(datos)
    setGuardando(false)
    if (r.error) { alert(/duplicate|unique/i.test(r.error.message) ? 'Ese código ya existe.' : 'No se pudo guardar: ' + r.error.message); return }
    setF(CUPON_VACIO); cargar()
  }
  async function alternar(cu) { await supabase.from('campus_cupones').update({ activo: !cu.activo }).eq('id', cu.id); cargar() }
  async function borrar(cu) { if (!window.confirm(`¿Borrar el cupón ${cu.codigo}?`)) return; await supabase.from('campus_cupones').delete().eq('id', cu.id); cargar() }

  if (error) return <div className="cr-aviso-error" role="alert">{error}</div>
  if (!lista) return <div className="cr-suave">Cargando…</div>
  return (
    <div className="aa-columnas" style={{ gridTemplateColumns: 'minmax(260px, 380px) minmax(0, 1fr)' }}>
      <form className="cr-vidrio-fuerte aa-panel" onSubmit={guardar}>
        <h2 className="cr-titulo" style={{ fontSize: 20, margin: '0 0 14px' }}>{f.id ? 'Editar cupón' : 'Nuevo cupón'}</h2>
        <div className="aa-form" style={{ gridTemplateColumns: '1fr' }}>
          <Campo id="cu-cod" etiqueta="Código"><input id="cu-cod" className="cr-campo" style={{ textTransform: 'uppercase' }} value={f.codigo} onChange={c('codigo')} placeholder="BIENVENIDA20" /></Campo>
          <Campo id="cu-tipo" etiqueta="Tipo de descuento">
            <select id="cu-tipo" className="cr-campo" value={f.tipo} onChange={c('tipo')}><option value="porcentaje">Porcentaje (%)</option><option value="monto">Monto fijo ($)</option></select>
          </Campo>
          <Campo id="cu-val" etiqueta={f.tipo === 'porcentaje' ? 'Porcentaje (100 = gratis)' : 'Monto en pesos'}><input id="cu-val" className="cr-campo" type="number" min="1" value={f.valor} onChange={c('valor')} /></Campo>
          <Campo id="cu-curso" etiqueta="Aplica a">
            <select id="cu-curso" className="cr-campo" value={f.autogestivo_id || ''} onChange={c('autogestivo_id')}><option value="">Todos los cursos</option>{cursos.map(x => <option key={x.id} value={x.id}>{x.titulo}</option>)}</select>
          </Campo>
          <Campo id="cu-max" etiqueta="Usos máximos (vacío = sin límite)"><input id="cu-max" className="cr-campo" type="number" min="1" value={f.usos_max || ''} onChange={c('usos_max')} /></Campo>
          <Campo id="cu-fin" etiqueta="Vigente hasta (opcional)"><input id="cu-fin" className="cr-campo" type="date" value={f.vigente_hasta || ''} onChange={c('vigente_hasta')} /></Campo>
          <Campo id="cu-desc" etiqueta="Nota interna (opcional)"><input id="cu-desc" className="cr-campo" value={f.descripcion || ''} onChange={c('descripcion')} placeholder="Promoción de lanzamiento" /></Campo>
          <label className="aa-check"><input type="checkbox" checked={!!f.activo} onChange={c('activo')} /> Activo</label>
        </div>
        <div className="aa-acciones">
          <button type="submit" className="cr-btn" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar cupón'}</button>
          {f.id && <button type="button" className="cr-btn-sec" onClick={() => setF(CUPON_VACIO)}>Cancelar</button>}
        </div>
      </form>
      <div style={{ minWidth: 0 }}>
        {!lista.length ? <div className="cr-vidrio aa-vacio">Aún no hay cupones. Crea el primero a la izquierda.</div> : (
          <div className="cr-vidrio-fuerte aa-panel" style={{ overflowX: 'auto', padding: 8 }}>
            <table className="aa-tabla">
              <thead><tr><th scope="col">Código</th><th scope="col">Descuento</th><th scope="col">Curso</th><th scope="col">Usos</th><th scope="col">Vigencia</th><th scope="col"><span className="campus-oculto">Acciones</span></th></tr></thead>
              <tbody>{lista.map(cu => (
                <tr key={cu.id} style={{ opacity: cu.activo ? 1 : .55 }}>
                  <td style={{ fontWeight: 700 }}>{cu.codigo}{cu.descripcion && <><br /><span className="cr-suave" style={{ fontSize: 12, fontWeight: 400 }}>{cu.descripcion}</span></>}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{cu.tipo === 'porcentaje' ? `${Number(cu.valor)} %` : pesos(cu.valor)}</td>
                  <td>{cu.autogestivo_id ? (cursos.find(x => x.id === cu.autogestivo_id)?.titulo || '—') : 'Todos'}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{cu.usos}{cu.usos_max ? ` / ${cu.usos_max}` : ''}</td>
                  <td style={{ whiteSpace: 'nowrap', fontSize: 13 }}>{cu.vigente_hasta ? new Date(cu.vigente_hasta + 'T12:00:00').toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Sin fecha'}</td>
                  <td><div className="aa-leccion-btns">
                    <button type="button" className="aa-mini" onClick={() => setF({ ...CUPON_VACIO, ...cu, autogestivo_id: cu.autogestivo_id || '', usos_max: cu.usos_max || '', vigente_hasta: cu.vigente_hasta || '' })}>Editar</button>
                    <button type="button" className="aa-mini" onClick={() => alternar(cu)}>{cu.activo ? 'Pausar' : 'Activar'}</button>
                    <button type="button" className="aa-mini aa-mini-peligro" onClick={() => borrar(cu)}>Borrar</button>
                  </div></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

// ─────────────────────────── Datos de pago ───────────────────────────
function DatosPago() {
  const [f, setF] = useState(null)
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  const c = k => e => setF(p => ({ ...p, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))
  useEffect(() => {
    supabase.from('campus_config').select('*').eq('id', 1).maybeSingle().then(({ data, error: e }) => {
      if (e) { setError(esFaltaTabla(e) ? FALTA_SQL : e.message); return }
      setF(data || { id: 1 })
    })
  }, [])
  async function guardar(e) {
    e.preventDefault()
    const datos = { id: 1, banco: f.banco || null, titular: f.titular || null, clabe: (f.clabe || '').replace(/\s/g, '') || null, cuenta: f.cuenta || null, instrucciones: f.instrucciones || null, whatsapp: (f.whatsapp || '').replace(/\D/g, '') || null, correo: f.correo || null, mercadopago_activo: !!f.mercadopago_activo, mercadopago_link: f.mercadopago_link || null, updated_at: new Date().toISOString() }
    if (datos.clabe && !/^\d{18}$/.test(datos.clabe)) { alert('La CLABE debe tener 18 dígitos.'); return }
    const { error: er } = await supabase.from('campus_config').upsert(datos)
    if (er) { alert('No se pudo guardar: ' + er.message); return }
    setAviso('Datos guardados'); setTimeout(() => setAviso(''), 2500)
  }
  if (error) return <div className="cr-aviso-error" role="alert">{error}</div>
  if (!f) return <div className="cr-suave">Cargando…</div>
  return (
    <form className="cr-vidrio-fuerte aa-panel" onSubmit={guardar} style={{ maxWidth: 760 }}>
      <h2 className="cr-titulo" style={{ fontSize: 22, margin: '0 0 4px' }}>Pago por transferencia</h2>
      <p className="cr-suave" style={{ margin: '0 0 16px', fontSize: 14 }}>Estos datos los ve el alumno al inscribirse, junto con el monto y su folio como referencia.</p>
      <div className="aa-form">
        <Campo id="dp-banco" etiqueta="Banco"><input id="dp-banco" className="cr-campo" value={f.banco || ''} onChange={c('banco')} /></Campo>
        <Campo id="dp-titular" etiqueta="Titular de la cuenta"><input id="dp-titular" className="cr-campo" value={f.titular || ''} onChange={c('titular')} /></Campo>
        <Campo id="dp-clabe" etiqueta="CLABE (18 dígitos)"><input id="dp-clabe" className="cr-campo" inputMode="numeric" value={f.clabe || ''} onChange={c('clabe')} /></Campo>
        <Campo id="dp-cuenta" etiqueta="Número de cuenta o tarjeta (opcional)"><input id="dp-cuenta" className="cr-campo" value={f.cuenta || ''} onChange={c('cuenta')} /></Campo>
        <Campo id="dp-instr" etiqueta="Instrucciones para el alumno" ancho><textarea id="dp-instr" className="cr-campo aa-area" rows={3} value={f.instrucciones || ''} onChange={c('instrucciones')} /></Campo>
        <Campo id="dp-wa" etiqueta="WhatsApp de pagos"><input id="dp-wa" className="cr-campo" value={f.whatsapp || ''} onChange={c('whatsapp')} /></Campo>
        <Campo id="dp-correo" etiqueta="Correo de pagos"><input id="dp-correo" type="email" className="cr-campo" value={f.correo || ''} onChange={c('correo')} /></Campo>
      </div>
      <h3 className="cr-titulo" style={{ fontSize: 18, margin: '22px 0 6px' }}>Mercado Pago</h3>
      <p className="cr-suave" style={{ margin: '0 0 12px', fontSize: 14 }}>Por ahora puedes pegar una liga de cobro de Mercado Pago. Cuando conectemos tu cuenta, el pago y el acceso serán automáticos.</p>
      <div className="aa-form">
        <Campo id="dp-mp" etiqueta="Liga de cobro (opcional)" ancho><input id="dp-mp" className="cr-campo" value={f.mercadopago_link || ''} onChange={c('mercadopago_link')} placeholder="https://mpago.la/…" /></Campo>
        <label className="aa-check"><input type="checkbox" checked={!!f.mercadopago_activo} onChange={c('mercadopago_activo')} /> Mostrar el botón de Mercado Pago</label>
      </div>
      <div className="aa-acciones">
        <button type="submit" className="cr-btn">Guardar datos de pago</button>
        {aviso && <span role="status" style={{ color: 'var(--cr-ok)', fontWeight: 600 }}>{aviso}</span>}
      </div>
    </form>
  )
}
