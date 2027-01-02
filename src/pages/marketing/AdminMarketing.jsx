import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { AUDIENCIAS, cargarAudiencia, descargarCSV } from './audiencias'
import { FORMATOS, ESTILOS, FOTOS, dibujarPost, descargarCanvas } from './postsRedes'
import './marketing.css'

async function api(accion, datos = {}) {
  const { data: { session } } = await supabase.auth.getSession()
  const r = await fetch('/api/marketing', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` }, body: JSON.stringify({ ...datos, accion }) })
  if (r.status === 404) return { error: 'La función de marketing aún no está publicada.' }
  return r.json().catch(() => ({ error: `Error ${r.status}` }))
}

const copiar = async (t, aviso = 'Copiado') => { try { await navigator.clipboard.writeText(t); alert(aviso) } catch (_) { window.prompt('Copia el texto:', t) } }

export default function AdminMarketing() {
  const [vista, setVista] = useState('posts')
  const [estado, setEstado] = useState(null)
  useEffect(() => { api('estado').then(setEstado) }, [])
  return (
    <div className="mk">
      <header className="mk-cab">
        <div><h1 className="cr-titulo">Marketing</h1><p className="cr-suave">Posts para redes, campañas de correo y WhatsApp, y tus listas de contactos. Todo desde la plataforma.</p></div>
        <div className="mk-seg" role="tablist">
          {[['posts', 'Posts para redes'], ['correo', 'Campaña de correo'], ['whatsapp', 'WhatsApp'], ['listas', 'Listas y correos']].map(([k, t]) => (
            <button key={k} role="tab" aria-selected={vista === k} className={vista === k ? 'mk-seg-on' : ''} onClick={() => setVista(k)}>{t}</button>
          ))}
        </div>
      </header>
      {estado?.error && <div className="mk-aviso">{estado.error}</div>}
      {vista === 'posts' && <Posts ia={estado?.ia} />}
      {vista === 'correo' && <Correo estado={estado} />}
      {vista === 'whatsapp' && <WhatsApp ia={estado?.ia} />}
      {vista === 'listas' && <Listas />}
    </div>
  )
}

// ── Posts para redes ──
function Posts({ ia }) {
  const lienzo = useRef(null)
  const [d, setD] = useState({ formato: 'cuadrado', estilo: 'guinda', etiqueta: 'Nuevo curso', titulo: 'Core Tools en tu planta', subtitulo: 'Aprende APQP, PPAP, AMEF, MSA y SPC con tus propios documentos.', puntos: ['Casos reales de tu proceso', 'Constancia con validez y QR', 'Presencial o en línea'], fecha: '', cta: 'Reserva tu lugar', foto: '/sitio/4hcd.webp', contacto: '' })
  const [tema, setTema] = useState('')
  const [caption, setCaption] = useState('')
  const [pensando, setPensando] = useState(false)
  const [cursos, setCursos] = useState([])
  const set = (k, v) => setD(x => ({ ...x, [k]: v }))

  useEffect(() => { if (lienzo.current) dibujarPost(lienzo.current, d) }, [d])
  useEffect(() => {
    const hoy = new Date().toISOString().slice(0, 10)
    supabase.from('proximos_cursos').select('curso_nombre, fecha, hora, tipo_costo').gte('fecha', hoy).order('fecha').limit(20).then(({ data }) => setCursos(data || []))
  }, [])

  function usarCurso(i) {
    const c = cursos[i]; if (!c) return
    const f = new Date(c.fecha + 'T12:00:00').toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })
    setD(x => ({ ...x, etiqueta: c.tipo_costo === 'sin_costo' ? 'Sin costo' : 'Próximo curso', titulo: c.curso_nombre, fecha: `${f}${c.hora ? ` · ${c.hora} h` : ''}`, cta: 'Inscríbete' }))
  }
  async function redactar() {
    if (!tema.trim()) { alert('Escribe el tema del post (puede ser cualquier cosa: un consejo de AMEF, la membresía, una vacante…).'); return }
    setPensando(true)
    const r = await api('redactar', { tipo: 'post', tema })
    setPensando(false)
    if (!r.ok) { alert(r.error || 'La IA no respondió.'); return }
    const x = r.resultado
    setD(v => ({ ...v, titulo: x.titulo, subtitulo: x.subtitulo, puntos: x.puntos || [], cta: x.cta, etiqueta: v.etiqueta }))
    setCaption(x.caption || '')
  }
  function subirFoto(e) {
    const f = e.target.files?.[0]; e.target.value = ''
    if (f) set('foto', URL.createObjectURL(f))
  }

  return (
    <div className="mk-posts">
      <div className="mk-panel">
        <section className="mk-caja">
          <h3>1. ¿De qué trata?</h3>
          <textarea className="cr-campo" rows={3} value={tema} onChange={e => setTema(e.target.value)} placeholder="Tema libre: '3 errores comunes en el AMEF', 'Lanza la membresía con 20% de descuento', 'Buscamos inspector de calidad'…" />
          <div className="mk-fila">
            <button className="mk-btn mk-btn-oro" onClick={redactar} disabled={pensando || ia === false}>{pensando ? 'Escribiendo…' : '✦ Redactar con IA'}</button>
            {cursos.length > 0 && <select className="cr-campo" defaultValue="" onChange={e => usarCurso(Number(e.target.value))}><option value="" disabled>…o usa un próximo curso</option>{cursos.map((c, i) => <option key={i} value={i}>{c.curso_nombre} · {c.fecha}</option>)}</select>}
          </div>
        </section>
        <section className="mk-caja">
          <h3>2. Textos</h3>
          <label>Etiqueta<input className="cr-campo" value={d.etiqueta} onChange={e => set('etiqueta', e.target.value)} maxLength={28} /></label>
          <label>Título<input className="cr-campo" value={d.titulo} onChange={e => set('titulo', e.target.value)} maxLength={70} /></label>
          <label>Subtítulo<textarea className="cr-campo" rows={2} value={d.subtitulo} onChange={e => set('subtitulo', e.target.value)} maxLength={140} /></label>
          <label>Puntos (uno por renglón)<textarea className="cr-campo" rows={3} value={d.puntos.join('\n')} onChange={e => set('puntos', e.target.value.split('\n'))} /></label>
          <div className="mk-dos">
            <label>Fecha (opcional)<input className="cr-campo" value={d.fecha} onChange={e => set('fecha', e.target.value)} placeholder="sábado 14 de febrero · 9:00 h" /></label>
            <label>Botón<input className="cr-campo" value={d.cta} onChange={e => set('cta', e.target.value)} maxLength={30} /></label>
          </div>
        </section>
        <section className="mk-caja">
          <h3>3. Diseño</h3>
          <div className="mk-chips">{Object.entries(FORMATOS).map(([k, f]) => <button key={k} className={d.formato === k ? 'mk-chip mk-chip-on' : 'mk-chip'} onClick={() => set('formato', k)}>{f.label}</button>)}</div>
          <div className="mk-chips">{Object.entries(ESTILOS).map(([k, f]) => <button key={k} className={d.estilo === k ? 'mk-chip mk-chip-on' : 'mk-chip'} onClick={() => set('estilo', k)}>{f.label}</button>)}</div>
          <div className="mk-fotos">
            <button className={!d.foto ? 'mk-foto mk-foto-on' : 'mk-foto'} onClick={() => set('foto', '')}>Sin foto</button>
            {FOTOS.map(f => <button key={f} className={d.foto === f ? 'mk-foto mk-foto-on' : 'mk-foto'} onClick={() => set('foto', f)} style={{ backgroundImage: `url(${f})` }} aria-label="Usar esta foto" />)}
            <label className="mk-foto mk-foto-subir">Subir<input type="file" accept="image/*" hidden onChange={subirFoto} /></label>
          </div>
        </section>
      </div>
      <div className="mk-vista">
        <canvas ref={lienzo} className={`mk-lienzo mk-lienzo-${d.formato}`} aria-label="Vista previa del post" />
        <div className="mk-fila">
          <button className="mk-btn" onClick={() => descargarCanvas(lienzo.current, `hcd-${d.formato}-${d.titulo.slice(0, 30).replace(/\W+/g, '-')}`)}>Descargar imagen</button>
          {caption && <button className="mk-btn mk-btn-sec" onClick={() => copiar(caption, 'Texto copiado. Pégalo en Facebook, Instagram o LinkedIn.')}>Copiar texto para redes</button>}
        </div>
        {caption && <textarea className="cr-campo mk-caption" rows={6} value={caption} onChange={e => setCaption(e.target.value)} />}
        <p className="cr-suave mk-nota">Publica desde Meta Business Suite o LinkedIn con la imagen y el texto. Para publicar y programar automáticamente se necesita conectar las cuentas de Meta/LinkedIn (siguiente fase).</p>
      </div>
    </div>
  )
}

// ── Selector de audiencia (correo, WhatsApp y listas) ──
function Audiencia({ onLista, requiere }) {
  const [tipo, setTipo] = useState('no_miembros')
  const [curso, setCurso] = useState('')
  const [pegado, setPegado] = useState('')
  const [cargando, setCargando] = useState(false)
  const [lista, setLista] = useState(null)
  const meta = AUDIENCIAS.find(a => a.id === tipo)
  async function cargar() {
    setCargando(true)
    try { const l = await cargarAudiencia(tipo, { curso, pegado }); setLista(l); onLista?.(l) } catch (e) { alert('No se pudo cargar: ' + e.message) }
    setCargando(false)
  }
  const con = lista ? lista.filter(x => (requiere === 'whatsapp' ? x.whatsapp : x.correo)).length : 0
  return (
    <section className="mk-caja">
      <h3>¿A quién?</h3>
      <select className="cr-campo" value={tipo} onChange={e => { setTipo(e.target.value); setLista(null); onLista?.(null) }}>{AUDIENCIAS.map(a => <option key={a.id} value={a.id}>{a.label}</option>)}</select>
      {meta?.conCurso && <input className="cr-campo" value={curso} onChange={e => setCurso(e.target.value)} placeholder="Nombre del curso, ej. AMEF" />}
      {tipo === 'manual' && <textarea className="cr-campo" rows={4} value={pegado} onChange={e => setPegado(e.target.value)} placeholder="Pega desde Excel: nombre, correo, teléfono (un contacto por renglón)" />}
      <button className="mk-btn mk-btn-sec" onClick={cargar} disabled={cargando}>{cargando ? 'Buscando…' : 'Ver contactos'}</button>
      {lista && <p className="mk-conteo"><b>{con}</b> contacto(s) con {requiere === 'whatsapp' ? 'WhatsApp' : 'correo'}{lista.some(x => x.baja) ? ` · ${lista.filter(x => x.baja).length} pidieron no recibir correos (se omiten)` : ''}</p>}
    </section>
  )
}

// ── Campaña de correo ──
function Correo({ estado }) {
  const [lista, setLista] = useState(null)
  const [f, setF] = useState({ nombre: '', asunto: '', cuerpo: 'Hola {{nombre}},\n\n', boton: 'Conocer más', liga: 'https://www.hablandocondatos.com/#campus' })
  const [tema, setTema] = useState('')
  const [pensando, setPensando] = useState(false)
  const [envio, setEnvio] = useState(null)
  const set = (k, v) => setF(x => ({ ...x, [k]: v }))
  const destinos = (lista || []).filter(x => x.correo)

  async function redactar() {
    if (!tema.trim()) { alert('Escribe qué quieres promover (ej. la membresía anual, el curso de AMEF, la consultoría para IATF).'); return }
    setPensando(true)
    const r = await api('redactar', { tipo: 'correo', tema })
    setPensando(false)
    if (!r.ok) { alert(r.error || 'La IA no respondió.'); return }
    setF(x => ({ ...x, asunto: r.resultado.asunto, cuerpo: r.resultado.cuerpo, boton: r.resultado.boton, nombre: x.nombre || r.resultado.asunto }))
  }
  async function prueba() {
    const { data: { session } } = await supabase.auth.getSession()
    const yo = session?.user?.email
    if (!yo) return
    const r = await api('enviar', { ...f, destinatarios: [{ correo: yo, nombre: 'Prueba' }] })
    alert(r.ok ? `Te enviamos la prueba a ${yo}.` : r.error)
  }
  async function enviar() {
    if (!f.asunto.trim() || f.cuerpo.trim().length < 20) { alert('Escribe el asunto y el cuerpo del correo.'); return }
    if (!destinos.length) { alert('Elige primero a quién enviarlo.'); return }
    if (!window.confirm(`¿Enviar "${f.asunto}" a ${destinos.length} persona(s)? No se puede deshacer.`)) return
    const { data: { session } } = await supabase.auth.getSession()
    const { data: camp } = await supabase.from('mk_campanas').insert({ canal: 'correo', nombre: f.nombre || f.asunto, asunto: f.asunto, mensaje: f.cuerpo, destinatarios: destinos.length, estado: 'enviando', creado_por: session?.user?.email }).select().single()
    let enviados = 0, omitidos = 0
    setEnvio({ enviados: 0, total: destinos.length })
    for (let i = 0; i < destinos.length; i += 100) {
      const lote = destinos.slice(i, i + 100)
      const r = await api('enviar', { ...f, destinatarios: lote, campana_id: camp?.id, ultimo: i + 100 >= destinos.length })
      if (!r.ok) { alert(`Se detuvo el envío: ${r.error}`); break }
      enviados += r.enviados; omitidos += r.omitidos
      setEnvio({ enviados, total: destinos.length })
    }
    setEnvio({ enviados, total: destinos.length, listo: true, omitidos })
  }

  return (
    <div className="mk-correo">
      {estado && !estado.correo && (
        <div className="mk-aviso">Para enviar correos falta conectar el proveedor: crea una cuenta en <b>resend.com</b>, verifica el dominio <b>hablandocondatos.com.mx</b> y pon <code>RESEND_API_KEY</code> en Vercel. Mientras tanto puedes copiar los correos en "Listas y correos".</div>
      )}
      <div className="mk-dos-col">
        <div className="mk-panel">
          <Audiencia onLista={setLista} requiere="correo" />
          <section className="mk-caja">
            <h3>Mensaje</h3>
            <div className="mk-fila"><input className="cr-campo" value={tema} onChange={e => setTema(e.target.value)} placeholder="¿Qué promueves? Ej. membresía anual con 20% de descuento" /><button className="mk-btn mk-btn-oro" onClick={redactar} disabled={pensando || estado?.ia === false}>{pensando ? '…' : '✦ IA'}</button></div>
            <label>Asunto<input className="cr-campo" value={f.asunto} onChange={e => set('asunto', e.target.value)} maxLength={120} /></label>
            <label>Cuerpo <small>({'{{nombre}}'} se cambia por el nombre de cada persona; **texto** va en negritas)</small><textarea className="cr-campo" rows={9} value={f.cuerpo} onChange={e => set('cuerpo', e.target.value)} /></label>
            <div className="mk-dos">
              <label>Botón<input className="cr-campo" value={f.boton} onChange={e => set('boton', e.target.value)} /></label>
              <label>Liga del botón<input className="cr-campo" value={f.liga} onChange={e => set('liga', e.target.value)} /></label>
            </div>
          </section>
        </div>
        <div className="mk-vista">
          <div className="mk-correo-vista">
            <div className="mk-correo-cab"><b>Hablando con Datos</b><small>{f.asunto || 'Asunto del correo'}</small></div>
            <div className="mk-correo-cuerpo">{f.cuerpo.replace(/\{\{\s*nombre\s*\}\}/g, 'Ana').split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)}{f.boton && <span className="mk-correo-btn">{f.boton}</span>}</div>
            <div className="mk-correo-pie">Incluye la liga "Ya no quiero recibir correos" (obligatoria y automática).</div>
          </div>
          <div className="mk-fila">
            <button className="mk-btn mk-btn-sec" onClick={prueba} disabled={!estado?.correo}>Enviarme una prueba</button>
            <button className="mk-btn" onClick={enviar} disabled={!estado?.correo || !destinos.length || (envio && !envio.listo)}>Enviar a {destinos.length || 0}</button>
          </div>
          {envio && <div className="mk-progreso"><span style={{ width: `${Math.round((envio.enviados / Math.max(1, envio.total)) * 100)}%` }} /><p>{envio.listo ? `Listo: ${envio.enviados} enviados${envio.omitidos ? `, ${envio.omitidos} omitidos por baja` : ''}.` : `Enviando ${envio.enviados} de ${envio.total}…`}</p></div>}
        </div>
      </div>
    </div>
  )
}

// ── WhatsApp ──
function WhatsApp({ ia }) {
  const [lista, setLista] = useState(null)
  const [msj, setMsj] = useState('Hola {{nombre}} 👋, en Hablando con Datos abrimos inscripciones para el próximo curso. ¿Te comparto los detalles?')
  const [tema, setTema] = useState('')
  const [hechos, setHechos] = useState(new Set())
  const [pensando, setPensando] = useState(false)
  const destinos = (lista || []).filter(x => x.whatsapp)
  async function redactar() {
    if (!tema.trim()) return
    setPensando(true)
    const r = await api('redactar', { tipo: 'whatsapp', tema })
    setPensando(false)
    if (r.ok) setMsj(r.resultado.mensaje); else alert(r.error)
  }
  const liga = x => `https://wa.me/${x.whatsapp}?text=${encodeURIComponent(msj.replace(/\{\{\s*nombre\s*\}\}/g, (x.nombre || '').split(' ')[0]))}`
  return (
    <div className="mk-dos-col">
      <div className="mk-panel">
        <Audiencia onLista={l => { setLista(l); setHechos(new Set()) }} requiere="whatsapp" />
        <section className="mk-caja">
          <h3>Mensaje</h3>
          <div className="mk-fila"><input className="cr-campo" value={tema} onChange={e => setTema(e.target.value)} placeholder="¿Qué quieres decir? Ej. recordar el curso del sábado" /><button className="mk-btn mk-btn-oro" onClick={redactar} disabled={pensando || ia === false}>{pensando ? '…' : '✦ IA'}</button></div>
          <textarea className="cr-campo" rows={5} value={msj} onChange={e => setMsj(e.target.value)} />
          <p className="cr-suave mk-nota">Se abre WhatsApp con el mensaje listo para cada persona; tú das enviar. (El envío masivo automático requiere la API oficial de WhatsApp Business de Meta.)</p>
        </section>
      </div>
      <div className="mk-vista">
        <div className="mk-fila">
          <b>{destinos.length} contacto(s)</b>
          {destinos.length > 0 && <button className="mk-btn mk-btn-sec" onClick={() => copiar(destinos.map(x => `+${x.whatsapp}`).join('\n'), 'Números copiados (uno por renglón). Puedes pegarlos en una lista de difusión.')}>Copiar números</button>}
        </div>
        <ul className="mk-wa">
          {destinos.slice(0, 300).map(x => (
            <li key={x.whatsapp} className={hechos.has(x.whatsapp) ? 'mk-wa-hecho' : ''}>
              <span><b>{x.nombre || 'Sin nombre'}</b><small>+{x.whatsapp}{x.extra ? ` · ${x.extra}` : ''}</small></span>
              <a className="mk-btn mk-btn-wa" href={liga(x)} target="_blank" rel="noopener noreferrer" onClick={() => setHechos(h => new Set(h).add(x.whatsapp))}>{hechos.has(x.whatsapp) ? 'Enviado ✓' : 'Enviar'}</a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

// ── Listas: copiar todos los correos ──
function Listas() {
  const [lista, setLista] = useState(null)
  const correos = (lista || []).filter(x => x.correo).map(x => x.correo)
  return (
    <div className="mk-dos-col">
      <div className="mk-panel"><Audiencia onLista={setLista} requiere="correo" /></div>
      <div className="mk-vista">
        {!lista ? <p className="cr-suave">Elige una audiencia y da "Ver contactos".</p> : (
          <>
            <div className="mk-fila">
              <button className="mk-btn" onClick={() => copiar(correos.join(', '), `${correos.length} correos copiados. Pégalos en el campo CCO (copia oculta) de tu correo.`)}>Copiar {correos.length} correos</button>
              <button className="mk-btn mk-btn-sec" onClick={() => descargarCSV(lista, 'contactos-hcd')}>Descargar Excel (CSV)</button>
            </div>
            <p className="cr-suave mk-nota">Si los pegas en tu correo, usa siempre <b>CCO (copia oculta)</b> para no exponer los correos de tus clientes.</p>
            <table className="mk-tabla"><thead><tr><th>Nombre</th><th>Correo</th><th>WhatsApp</th></tr></thead>
              <tbody>{lista.slice(0, 200).map((x, i) => <tr key={i}><td>{x.nombre}</td><td>{x.correo || (x.baja ? 'dado de baja' : '—')}</td><td>{x.whatsapp ? `+${x.whatsapp}` : '—'}</td></tr>)}</tbody>
            </table>
            {lista.length > 200 && <p className="cr-suave">Mostrando 200 de {lista.length}. El CSV trae todos.</p>}
          </>
        )}
      </div>
    </div>
  )
}
