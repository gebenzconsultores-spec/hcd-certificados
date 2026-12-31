import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { obtenerPase } from '../../lib/sesion'
import { consumirPregunta } from '../../asistente/cuota.js'
import { crearSolicitud } from '../../asistente/datos.js'
import { Microfono } from '../campus-admin/AjusteIA.jsx'
import '../campus-admin/campus-admin.css'
import './empresa.css'

const GIROS = ['Automotriz (OEM)', 'Autopartes Tier 1-2', 'Metalmecánica', 'Plásticos e inyección', 'Electrónica', 'Alimentos y bebidas', 'Farmacéutica', 'Logística', 'Servicios']
const NORMAS = ['IATF 16949', 'ISO 9001', 'VDA 6.3', 'Requisitos de cliente (CSR)', 'ISO 14001', 'ISO 45001', 'TISAX', 'ISO 50001', 'Ninguna por ahora']
const OBJETIVOS = ['Pasar una auditoría próxima', 'Certificarnos por primera vez', 'Reducir defectos y scrap', 'Formar auditores internos', 'Capacitar personal de nuevo ingreso', 'Plan de carrera y ascensos']
const AREAS = ['Calidad', 'Producción', 'Ingeniería', 'Mantenimiento', 'Almacén y logística', 'Compras', 'Recursos humanos', 'Dirección']
const PASOS = ['giro', 'normas', 'objetivos', 'areas', 'detalle']

// Ruta de capacitación armada por el Asistente HCD: pregunta lo necesario y propone etapas con cursos.
export default function RutaIA({ empresa, empleados = [], irACotizaciones }) {
  const [paso, setPaso] = useState(0)
  const [r, setR] = useState({ giro: '', normas: [], objetivos: [], areas: [], personas: empleados.length || '', horizonte: '6 meses', modalidad: 'Mixta', notas: '' })
  const [catalogo, setCatalogo] = useState([])
  const [ruta, setRuta] = useState(null)
  const [cargando, setCargando] = useState(false)
  const [aviso, setAviso] = useState(null)
  const [guardadas, setGuardadas] = useState([])

  useEffect(() => {
    Promise.all([
      supabase.from('cursos').select('id, nombre').eq('activo', true).order('nombre').then(x => x.data || [], () => []),
      supabase.from('autogestivos').select('id, titulo, slug').eq('activo', true).then(x => x.data || [], () => []),
      supabase.from('empresa_rutas').select('*').eq('empresa_id', empresa.id).order('created_at', { ascending: false }).limit(5).then(x => x.error ? [] : x.data || [], () => []),
    ]).then(([cs, ag, gs]) => {
      setCatalogo([...cs.map(c => ({ nombre: c.nombre, origen: 'catalogo' })), ...ag.map(a => ({ nombre: a.titulo, origen: 'campus', slug: a.slug || a.id }))])
      setGuardadas(gs)
    })
  }, [empresa.id])

  const alternar = (k, v) => setR(p => ({ ...p, [k]: p[k].includes(v) ? p[k].filter(x => x !== v) : [...p[k], v] }))
  const listo = { giro: !!r.giro, normas: r.normas.length > 0, objetivos: r.objetivos.length > 0, areas: r.areas.length > 0, detalle: true }[PASOS[paso]]

  async function armar() {
    setCargando(true); setAviso(null)
    try {
      const cuota = await consumirPregunta('empresa', { empresa }).catch(() => null)
      if (cuota?.sesion_vencida) { alert(cuota.mensaje); return }
      if (cuota && cuota.permitido === false && !cuota.ilimitado) { setAviso({ tipo: 'pago' }); return }
      let resultado = null
      try {
        const resp = await fetch('/api/asistente', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accion: 'ruta', sujeto: String(empresa.id), pase: obtenerPase(), respuestas: r, catalogo }) })
        const j = await resp.json().catch(() => ({}))
        if (j.bloqueado) { setAviso({ tipo: 'pago' }); return }
        resultado = j.ruta || null
      } catch (_) {}
      if (!resultado) { resultado = rutaBasica(r, catalogo); setAviso({ tipo: 'basica' }) }
      setRuta(resultado)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } finally { setCargando(false) }
  }

  async function guardar() {
    const { error } = await supabase.from('empresa_rutas').insert({ empresa_id: empresa.id, respuestas: r, ruta })
    if (error) { alert(/does not exist|schema cache/i.test(error.message) ? 'Para guardar rutas falta activar la tabla en la base de datos (sql_empresa_fase7.sql). Mientras tanto puedes imprimirla o pedir la cotización.' : error.message); return }
    alert('Ruta guardada en tu portal.')
    setGuardadas(g => [{ id: Date.now(), respuestas: r, ruta, created_at: new Date().toISOString() }, ...g])
  }

  async function cotizarRuta() {
    const cursos = (ruta.fases || []).flatMap(f => f.cursos || [])
    const notas = (ruta.fases || []).map((f, i) => `Fase ${i + 1} · ${f.nombre} (${f.periodo}): ${(f.cursos || []).map(c => c.curso).join(', ')}`).join('\n')
    try {
      const s = await crearSolicitud({ origen_rol: 'empresa', empresa_id: empresa.id, empresa_nombre: empresa.nombre, contacto_nombre: empresa.contacto_nombre || null, contacto_correo: empresa.contacto_email || null,
        contacto_whatsapp: empresa.contacto_whatsapp || null, curso_nombre: `Ruta de capacitación (${cursos.length} cursos)`, num_personas: Number(r.personas) || null, modalidad: r.modalidad || null,
        fechas_deseadas: r.horizonte || null, notas: `${ruta.resumen || ''}\n${notas}`.slice(0, 4000) })
      alert(`Listo, enviamos la solicitud${s?.folio ? ` ${s.folio}` : ''}. Te mandamos la cotización de toda la ruta.`)
      irACotizaciones?.()
    } catch (e) { alert('No se pudo enviar: ' + e.message) }
  }

  if (ruta) return <VistaRuta ruta={ruta} r={r} empresa={empresa} aviso={aviso} catalogo={catalogo} onNueva={() => { setRuta(null); setPaso(0); setAviso(null) }} onGuardar={guardar} onCotizar={cotizarRuta} />

  const progreso = ((paso + 1) / PASOS.length) * 100
  return (
    <div className="ru2">
      <section className="em-cta-ia">
        <span className="em-cta-icono" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="6" cy="18" r="2.5" /><circle cx="18" cy="6" r="2.5" /><path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5" /></svg></span>
        <div><h2>Tu ruta de capacitación, armada por IA</h2><p>Contesta 5 preguntas y el Asistente HCD te propone qué capacitar, en qué orden, para quién y por qué. Tú decides si la cotizas.</p></div>
      </section>

      {guardadas.length > 0 && (
        <div className="em-tarjeta" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <strong style={{ fontSize: 14 }}>Rutas guardadas:</strong>
          {guardadas.map(g => <button key={g.id} type="button" className="ru2-chip" onClick={() => { setR(g.respuestas || r); setRuta(g.ruta) }}>{new Date(g.created_at).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })} · {(g.respuestas?.normas || []).slice(0, 2).join(', ') || 'ruta'}</button>)}
        </div>
      )}

      <div className="em-tarjeta ru2-preg">
        <div className="ru2-progreso" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progreso)} aria-label="Avance de las preguntas"><span style={{ width: `${progreso}%` }} /></div>
        <span className="cr-suave" style={{ fontSize: 13 }}>Pregunta {paso + 1} de {PASOS.length}</span>

        {PASOS[paso] === 'giro' && <>
          <strong>¿A qué se dedica tu empresa?</strong>
          <div className="ru2-chips">{GIROS.map(g => <button key={g} type="button" className="ru2-chip" aria-pressed={r.giro === g} onClick={() => setR(p => ({ ...p, giro: g }))}>{g}</button>)}</div>
          <input className="cr-campo" placeholder="O escríbelo: ej. estampado de piezas metálicas" value={GIROS.includes(r.giro) ? '' : r.giro} onChange={e => setR(p => ({ ...p, giro: e.target.value }))} />
        </>}
        {PASOS[paso] === 'normas' && <>
          <strong>¿Qué normas o clientes te auditan?</strong>
          <div className="ru2-chips">{NORMAS.map(g => <button key={g} type="button" className="ru2-chip" aria-pressed={r.normas.includes(g)} onClick={() => alternar('normas', g)}>{g}</button>)}</div>
        </>}
        {PASOS[paso] === 'objetivos' && <>
          <strong>¿Qué quieres lograr?</strong>
          <div className="ru2-chips">{OBJETIVOS.map(g => <button key={g} type="button" className="ru2-chip" aria-pressed={r.objetivos.includes(g)} onClick={() => alternar('objetivos', g)}>{g}</button>)}</div>
        </>}
        {PASOS[paso] === 'areas' && <>
          <strong>¿Qué áreas quieres capacitar?</strong>
          <div className="ru2-chips">{AREAS.map(g => <button key={g} type="button" className="ru2-chip" aria-pressed={r.areas.includes(g)} onClick={() => alternar('areas', g)}>{g}</button>)}</div>
        </>}
        {PASOS[paso] === 'detalle' && <>
          <strong>Últimos detalles</strong>
          <div className="ru2-fila">
            <div><label className="cr-label" htmlFor="ru-pers">¿Cuántas personas?</label><input id="ru-pers" className="cr-campo" type="number" min="1" value={r.personas} onChange={e => setR(p => ({ ...p, personas: e.target.value }))} /></div>
            <div><label className="cr-label" htmlFor="ru-hor">¿En cuánto tiempo?</label>
              <select id="ru-hor" className="cr-campo" value={r.horizonte} onChange={e => setR(p => ({ ...p, horizonte: e.target.value }))}><option>3 meses</option><option>6 meses</option><option>12 meses</option></select></div>
            <div><label className="cr-label" htmlFor="ru-mod">Modalidad</label>
              <select id="ru-mod" className="cr-campo" value={r.modalidad} onChange={e => setR(p => ({ ...p, modalidad: e.target.value }))}><option>Presencial</option><option>En línea</option><option>Mixta</option></select></div>
          </div>
          <label className="cr-label" htmlFor="ru-notas">¿Algo más que deba saber el asistente? (opcional)</label>
          <div className="ia-ajuste-fila" style={{ display: 'flex', gap: 10 }}>
            <textarea id="ru-notas" className="cr-campo" rows={3} style={{ flex: 1, padding: 12 }} value={r.notas} onChange={e => setR(p => ({ ...p, notas: e.target.value }))} placeholder="Ej. tenemos auditoría de cliente en abril y muchos supervisores nuevos." />
            <Microfono onTexto={t => setR(p => ({ ...p, notas: (p.notas ? p.notas.trimEnd() + ' ' : '') + t }))} />
          </div>
        </>}

        <div style={{ display: 'flex', gap: 10, justifyContent: 'space-between', flexWrap: 'wrap', marginTop: 6 }}>
          <button type="button" className="em-btn em-btn-sec" onClick={() => setPaso(p => p - 1)} disabled={paso === 0}>Anterior</button>
          {paso < PASOS.length - 1
            ? <button type="button" className="em-btn" onClick={() => setPaso(p => p + 1)} disabled={!listo}>Siguiente</button>
            : <button type="button" className="em-btn" onClick={armar} disabled={cargando}>{cargando ? 'El asistente está armando tu ruta…' : 'Armar mi ruta'}</button>}
        </div>
        {aviso?.tipo === 'pago' && <PlanPago empresa={empresa} />}
      </div>
    </div>
  )
}

function VistaRuta({ ruta, r, empresa, aviso, catalogo, onNueva, onGuardar, onCotizar }) {
  const total = (ruta.fases || []).reduce((s, f) => s + (f.cursos || []).length, 0)
  const enCampus = new Map(catalogo.filter(c => c.origen === 'campus').map(c => [c.nombre.toLowerCase(), c.slug]))
  return (
    <div className="ru2">
      <section className="em-tarjeta">
        <span className="em-estado" style={{ background: '#f6eef0', color: '#5c0f14' }}>Ruta para {empresa.nombre}</span>
        <h2 className="cr-titulo" style={{ fontSize: 24, margin: '8px 0 6px' }}>{total} cursos en {(ruta.fases || []).length} etapas · {r.horizonte}</h2>
        <p style={{ margin: 0, color: '#4a3b40', lineHeight: 1.55 }}>{ruta.resumen}</p>
        {aviso?.tipo === 'basica' && <p className="cr-suave" style={{ fontSize: 12.5, margin: '8px 0 0' }}>Ruta sugerida con las reglas básicas de HCD (la IA no estaba disponible). Un consultor la afina contigo al cotizar.</p>}
        <div className="ru2-no-imprimir" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
          <button type="button" className="em-btn" onClick={onCotizar}>Cotizar toda la ruta</button>
          <button type="button" className="em-btn em-btn-sec" onClick={onGuardar}>Guardar</button>
          <button type="button" className="em-btn em-btn-sec" onClick={() => window.print()}>Imprimir o guardar PDF</button>
          <button type="button" className="em-btn em-btn-sec" onClick={onNueva}>Armar otra</button>
        </div>
      </section>
      <ol className="ru2-fases">
        {(ruta.fases || []).map((f, i) => (
          <li key={i} className="ru2-fase">
            <h3>{f.nombre} <span className="cr-suave" style={{ fontSize: 13, fontWeight: 600 }}>· {f.periodo}</span></h3>
            <p>{f.objetivo}</p>
            <div className="ru2-cursos">
              {(f.cursos || []).map((c, k) => {
                const slug = enCampus.get(String(c.curso).toLowerCase())
                return (
                  <div key={k} className="ru2-curso">
                    <strong>{c.curso}</strong>
                    <span className={`ru2-etq${c.origen === 'campus' ? ' ru2-etq-campus' : ''}`}>{c.origen === 'campus' ? 'Campus en línea' : c.origen === 'nuevo' ? 'A la medida' : 'Catálogo HCD'}{c.horas ? ` · ${c.horas} h` : ''}</span>
                    {(c.para || []).length > 0 && <span className="ru2-para">Para: {c.para.join(', ')}</span>}
                    <small>{c.por_que}{slug ? <> · <a href={`/campus/${slug}`} target="_blank" rel="noopener noreferrer">ver en el Campus</a></> : null}</small>
                  </div>
                )
              })}
            </div>
          </li>
        ))}
      </ol>
      {(ruta.indicadores || []).length > 0 && (
        <section className="em-tarjeta">
          <strong style={{ fontSize: 15 }}>Cómo medir que funcionó</strong>
          <ul style={{ margin: '8px 0 0', paddingLeft: 20, lineHeight: 1.6, color: '#4a3b40' }}>{ruta.indicadores.map((x, i) => <li key={i}>{x}</li>)}</ul>
        </section>
      )}
    </div>
  )
}

function PlanPago({ empresa }) {
  return (
    <div className="em-tarjeta" style={{ background: '#fff8e6', marginTop: 8 }}>
      <strong>La ruta con IA es parte del plan con Asistente HCD.</strong>
      <p style={{ margin: '4px 0 10px', fontSize: 14, color: '#4a3b40' }}>Actívalo para tu empresa y úsalo sin límite: rutas de capacitación, carga de empleados por Excel, constancias al instante y cotizaciones.</p>
      <a className="em-btn" target="_blank" rel="noopener noreferrer" href={`https://wa.me/522223549353?text=${encodeURIComponent(`Hola, soy ${empresa.nombre} (${empresa.id_empresa || ''}) y quiero activar el Asistente HCD.`)}`}>Quiero activarlo</a>
    </div>
  )
}

// Respaldo sin IA: reglas básicas de HCD según normas y áreas
function rutaBasica(r, catalogo) {
  const usados = new Set()
  const pick = (claves, por, para) => { const c = catalogo.find(x => !usados.has(x.nombre) && claves.some(k => x.nombre.toLowerCase().includes(k))); if (!c) return null; usados.add(c.nombre); return { curso: c.nombre, origen: c.origen, para, por_que: por } }
  const normas = r.normas.join(' ').toLowerCase()
  const areas = r.areas.length ? r.areas : ['Calidad', 'Producción']
  const f1 = [pick(['iatf', '9001', 'interpret'], 'Base común: entender los requisitos que te auditan.', areas)].filter(Boolean)
  const f2 = [
    /iatf|csr|vda/.test(normas) && pick(['core tools', 'core'], 'Las herramientas que pide la industria automotriz (APQP, PPAP, AMEF, MSA, SPC).', ['Calidad', 'Ingeniería']),
    pick(['amef', 'fmea'], 'Prevenir fallas antes de que lleguen al cliente.', ['Ingeniería', 'Producción']),
    pick(['msa', 'r&r', 'repetibilidad'], 'Confiar en lo que mides.', ['Calidad', 'Producción']),
  ].filter(Boolean)
  const f3 = [
    r.objetivos.some(o => /auditor/i.test(o)) && pick(['auditor', '19011'], 'Formar a tu equipo de auditores internos.', ['Calidad']),
    /vda/.test(normas) && pick(['vda 6.3', 'auditoría de proceso', 'auditoria de proceso'], 'Preparación para auditoría de proceso VDA 6.3.', ['Calidad', 'Producción']),
    /tisax/.test(normas) && pick(['tisax'], 'Seguridad de la información que te piden tus clientes alemanes.', ['Dirección', 'Calidad']),
    /14001/.test(normas) && pick(['14001', 'ambient'], 'Requisitos ambientales y aspectos significativos.', areas),
    /45001/.test(normas) && pick(['45001', 'seguridad'], 'Seguridad y salud en el trabajo.', areas),
  ].filter(Boolean)
  const fases = [
    { nombre: 'Fundamentos', periodo: 'Mes 1', objetivo: 'Que todos hablen el mismo idioma de calidad.', cursos: f1 },
    { nombre: 'Herramientas', periodo: 'Mes 2-3', objetivo: 'Aplicar las herramientas en su proceso.', cursos: f2 },
    { nombre: 'Especialización', periodo: 'Mes 4-6', objetivo: 'Cerrar las brechas de su norma y objetivo.', cursos: f3 },
  ].filter(f => f.cursos.length)
  return {
    resumen: `Ruta para ${r.giro || 'tu empresa'} enfocada en ${r.objetivos.join(', ').toLowerCase() || 'fortalecer la calidad'}.`,
    fases: fases.length ? fases : [{ nombre: 'Diagnóstico', periodo: 'Mes 1', objetivo: 'Un consultor de HCD revisa tus necesidades.', cursos: [{ curso: 'Diagnóstico de necesidades de capacitación', origen: 'nuevo', para: areas, por_que: 'Definir la ruta exacta con tu equipo.' }] }],
    indicadores: ['Personas capacitadas vs. plan', 'Calificación promedio de exámenes', 'Hallazgos de auditoría cerrados', 'Reclamos de cliente y scrap'],
  }
}
