import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import './dashboard.css'

// Dashboard con métricas reales.
// Un "grupo" es un curso impartido a un grupo en una fecha (y empresa, si aplica).
// Se arma de las constancias emitidas y se completa con el calendario (cursos agendados).
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const hoyISO = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' })
const num = n => Number(n || 0).toLocaleString('es-MX')
const fechaCorta = iso => iso ? new Date(iso + 'T12:00:00').toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'

function armarGrupos(certs, confirmados, empresas) {
  const nombreEmp = new Map(empresas.map(e => [e.id, e.nombre]))
  const grupos = new Map()
  for (const c of certs) {
    const fecha = c.fecha_curso || (c.fecha_emision || '').slice(0, 10)
    const k = `${c.nombre_curso}|${fecha}|${c.empresa_id || '-'}`
    if (!grupos.has(k)) grupos.set(k, { curso: c.nombre_curso, fecha, empresaId: c.empresa_id || null, empresa: nombreEmp.get(c.empresa_id) || 'Público abierto', personas: 0, constancias: 0 })
    const g = grupos.get(k)
    g.personas++; g.constancias++
  }
  for (const c of confirmados) {
    const fecha = c.fecha_inicio
    if (!fecha || c.estado === 'cancelado') continue
    const k = `${c.curso_nombre}|${fecha}|${c.empresa_id || '-'}`
    if (grupos.has(k)) continue
    grupos.set(k, { curso: c.curso_nombre, fecha, empresaId: c.empresa_id || null, empresa: c.empresa_nombre || nombreEmp.get(c.empresa_id) || 'Público abierto', personas: Number(c.num_participantes) || 0, constancias: 0 })
  }
  const hoy = hoyISO()
  return [...grupos.values()].map(g => ({ ...g, futuro: g.fecha > hoy }))
}

function ranking(lista, clave, medida, top = 8) {
  const m = new Map()
  for (const g of lista) {
    const k = g[clave]
    if (!k) continue
    const v = medida === 'personas' ? g.personas : 1
    m.set(k, (m.get(k) || 0) + v)
  }
  return [...m.entries()].map(([nombre, valor]) => ({ nombre, valor })).sort((a, b) => b.valor - a.valor).slice(0, top)
}

function porMes(lista, medida, meses = 12) {
  const fin = new Date()
  const filas = []
  for (let i = meses - 1; i >= 0; i--) {
    const d = new Date(fin.getFullYear(), fin.getMonth() - i, 1)
    filas.push({ clave: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, etiqueta: MESES[d.getMonth()], largo: `${MESES_LARGOS[d.getMonth()]} ${d.getFullYear()}`, valor: 0 })
  }
  const idx = new Map(filas.map((f, i) => [f.clave, i]))
  for (const g of lista) {
    const i = idx.get((g.fecha || '').slice(0, 7))
    if (i !== undefined) filas[i].valor += medida === 'personas' ? g.personas : 1
  }
  return filas
}

export default function Dashboard() {
  const navigate = useNavigate()
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')
  const [medida, setMedida] = useState('grupos') // grupos | personas
  const [anio, setAnio] = useState('todos')
  const [empresaSel, setEmpresaSel] = useState('')

  useEffect(() => {
    let vivo = true
    ;(async () => {
      try {
        const [certs, conf, emps, parts, sols, recientes] = await Promise.all([
          supabase.from('certificados').select('nombre_curso, empresa_id, fecha_curso, fecha_emision').limit(20000),
          supabase.from('cursos_confirmados').select('curso_nombre, empresa_id, empresa_nombre, fecha_inicio, num_participantes, estado').limit(5000),
          supabase.from('empresas').select('id, nombre, id_empresa').limit(5000),
          supabase.from('participantes').select('id', { count: 'exact', head: true }),
          supabase.from('solicitudes_asistente').select('id', { count: 'exact', head: true }).eq('estado', 'nueva'),
          supabase.from('certificados').select('id_unico, nombre_participante, nombre_curso, created_at').order('created_at', { ascending: false }).limit(6),
        ])
        if (certs.error) throw certs.error
        if (!vivo) return
        setDatos({
          grupos: armarGrupos(certs.data || [], conf.data || [], emps.data || []),
          empresas: emps.data || [],
          participantes: parts.count || 0,
          solicitudes: sols.error ? null : (sols.count || 0),
          recientes: recientes.data || [],
        })
      } catch (e) { if (vivo) setError(e.message || 'No se pudieron cargar las métricas') }
    })()
    return () => { vivo = false }
  }, [])

  const anios = useMemo(() => datos ? [...new Set(datos.grupos.map(g => (g.fecha || '').slice(0, 4)).filter(Boolean))].sort().reverse() : [], [datos])
  const grupos = useMemo(() => {
    if (!datos) return []
    return anio === 'todos' ? datos.grupos : datos.grupos.filter(g => (g.fecha || '').startsWith(anio))
  }, [datos, anio])
  const impartidos = grupos.filter(g => !g.futuro)
  const proximos = grupos.filter(g => g.futuro).sort((a, b) => a.fecha.localeCompare(b.fecha))

  const topCursos = ranking(impartidos, 'curso', medida)
  const topEmpresas = ranking(impartidos.filter(g => g.empresaId), 'empresa', medida)
  const meses = porMes(grupos, medida)
  const mesMax = meses.reduce((a, b) => (b.valor > a.valor ? b : a), meses[0] || { valor: 0 })
  const etiquetaMedida = medida === 'personas' ? 'personas' : 'grupos'

  const empresasConActividad = useMemo(() => {
    if (!datos) return []
    const cuenta = new Map()
    for (const g of datos.grupos) if (g.empresaId) cuenta.set(g.empresaId, (cuenta.get(g.empresaId) || 0) + 1)
    return datos.empresas.filter(e => cuenta.has(e.id)).sort((a, b) => cuenta.get(b.id) - cuenta.get(a.id))
  }, [datos])

  if (error) return <div className="cr-aviso-error" role="alert">{error}</div>
  if (!datos) return <EsqueletoDashboard />

  const totalPersonas = impartidos.reduce((s, g) => s + g.personas, 0)
  const empresasAtendidas = new Set(impartidos.filter(g => g.empresaId).map(g => g.empresaId)).size
  const titular = topCursos[0] ? `${topCursos[0].nombre} es el curso más impartido` : 'Aún no hay cursos impartidos en este periodo'

  return (
    <div className="dash">
      <header className="dash-cabeza">
        <div style={{ minWidth: 0 }}>
          <div className="cr-suave" style={{ fontSize: 14 }}>Dashboard · {anio === 'todos' ? 'todo el historial' : anio}</div>
          <h1 className="cr-titulo dash-titulo">{titular}</h1>
        </div>
        <div className="dash-filtros">
          <label className="dash-select">
            <span className="cr-suave">Año</span>
            <select value={anio} onChange={e => setAnio(e.target.value)} aria-label="Filtrar por año">
              <option value="todos">Todos</option>
              {anios.map(a => <option key={a} value={a}>{a}</option>)}
            </select>
          </label>
          <div className="cr-segmentos" role="radiogroup" aria-label="Medir por" style={{ background: 'rgba(255,255,255,.7)' }}>
            {[['grupos', 'Grupos'], ['personas', 'Personas']].map(([v, t]) => (
              <button key={v} type="button" role="radio" aria-checked={medida === v} aria-selected={medida === v} className="cr-pestana" style={{ padding: '0 16px' }} onClick={() => setMedida(v)}>{t}</button>
            ))}
          </div>
        </div>
      </header>

      <section className="dash-kpis" aria-label="Indicadores">
        <Kpi valor={impartidos.length} etiqueta="Grupos impartidos" />
        <Kpi valor={totalPersonas} etiqueta="Personas capacitadas" />
        <Kpi valor={empresasAtendidas} etiqueta="Empresas atendidas" />
        <Kpi valor={proximos.length} etiqueta="Cursos agendados próximos" accion={proximos.length ? () => navigate('/admin/confirmados') : null} />
        {datos.solicitudes !== null && <Kpi valor={datos.solicitudes} etiqueta="Solicitudes nuevas del asistente" accion={() => navigate('/admin/solicitudes')} destacado={datos.solicitudes > 0} />}
      </section>

      <section className="dash-hechos" aria-label="Lo más destacado">
        <Hecho etiqueta="Curso más impartido" valor={topCursos[0]?.nombre} detalle={topCursos[0] && `${num(topCursos[0].valor)} ${etiquetaMedida}`} />
        <Hecho etiqueta="Empresa con más cursos" valor={topEmpresas[0]?.nombre} detalle={topEmpresas[0] && `${num(topEmpresas[0].valor)} ${etiquetaMedida}`}
          accion={topEmpresas[0] ? () => { const e = datos.empresas.find(x => x.nombre === topEmpresas[0].nombre); if (e) setEmpresaSel(e.id) } : null} />
        <Hecho etiqueta="Mes con más cursos" valor={mesMax?.valor ? mesMax.largo : null} detalle={mesMax?.valor ? `${num(mesMax.valor)} ${etiquetaMedida}` : null} />
      </section>

      <div className="dash-rejilla">
        <Panel titulo="Cursos más impartidos" subtitulo={`Por ${etiquetaMedida}`}>
          <Barras filas={topCursos} vacio="Sin cursos impartidos en este periodo." />
        </Panel>
        <Panel titulo="Empresas con más cursos" subtitulo="Toca una empresa para ver su detalle">
          <Barras filas={topEmpresas} vacio="Sin cursos para empresas en este periodo."
            onElegir={nombre => { const e = datos.empresas.find(x => x.nombre === nombre); if (e) { setEmpresaSel(e.id); setTimeout(() => document.getElementById('dash-empresa')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50) } }} />
        </Panel>
      </div>

      <Panel titulo="Cursos por mes" subtitulo={`Últimos 12 meses · ${etiquetaMedida}. Incluye los agendados a futuro.`}>
        <Columnas filas={meses} resaltar={mesMax?.clave} unidad={etiquetaMedida} />
      </Panel>

      <section id="dash-empresa" className="dash-panel cr-vidrio-fuerte" aria-label="Consulta por empresa">
        <div className="dash-panel-cabeza">
          <div>
            <h2 className="cr-titulo" style={{ fontSize: 22, margin: 0 }}>Consulta una empresa</h2>
            <p className="cr-suave" style={{ fontSize: 14, margin: '4px 0 0' }}>Elige la empresa y ve sus cursos, personas y meses de actividad.</p>
          </div>
          <label className="dash-select" style={{ minWidth: 0, flex: '0 1 340px' }}>
            <span className="cr-suave">Empresa</span>
            <select value={empresaSel} onChange={e => setEmpresaSel(e.target.value)} aria-label="Elegir empresa">
              <option value="">Selecciona…</option>
              {empresasConActividad.map(e => <option key={e.id} value={e.id}>{e.nombre}{e.id_empresa ? ` · ${e.id_empresa}` : ''}</option>)}
            </select>
          </label>
        </div>
        {empresaSel ? <DetalleEmpresa key={empresaSel} grupos={grupos.filter(g => g.empresaId === empresaSel)} medida={medida} etiquetaMedida={etiquetaMedida} /> :
          <p className="cr-suave" style={{ margin: 0, fontSize: 14 }}>{empresasConActividad.length} empresas con cursos registrados.</p>}
      </section>

      <div className="dash-rejilla">
        <Panel titulo="Próximos cursos agendados">
          {proximos.length ? (
            <ul className="dash-lista">
              {proximos.slice(0, 6).map((g, i) => (
                <li key={i}><span className="dash-fecha">{fechaCorta(g.fecha)}</span><span style={{ minWidth: 0 }}><strong>{g.curso}</strong><br /><span className="cr-suave">{g.empresa}{g.personas ? ` · ${g.personas} personas` : ''}</span></span></li>
              ))}
            </ul>
          ) : <p className="cr-suave" style={{ margin: 0 }}>No hay cursos agendados a futuro.</p>}
        </Panel>
        <Panel titulo="Constancias recientes">
          <ul className="dash-lista">
            {datos.recientes.map(c => (
              <li key={c.id_unico}><span className="dash-fecha">{new Date(c.created_at).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })}</span><span style={{ minWidth: 0 }}><strong>{c.nombre_participante}</strong><br /><span className="cr-suave">{c.nombre_curso} · {c.id_unico}</span></span></li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  )
}

function Kpi({ valor, etiqueta, accion, destacado }) {
  const Contenido = <><span className="dash-kpi-valor">{num(valor)}</span><span className="dash-kpi-etiqueta">{etiqueta}</span></>
  return accion
    ? <button type="button" className={`dash-kpi cr-vidrio-fuerte${destacado ? ' dash-kpi-alerta' : ''}`} onClick={accion}>{Contenido}</button>
    : <div className="dash-kpi cr-vidrio-fuerte">{Contenido}</div>
}

function Hecho({ etiqueta, valor, detalle, accion }) {
  return (
    <div className="dash-hecho">
      <span className="dash-hecho-etiqueta">{etiqueta}</span>
      <span className="dash-hecho-valor">{valor || 'Sin datos'}</span>
      {detalle && <span className="dash-hecho-detalle">{detalle}</span>}
      {accion && <button type="button" className="dash-enlace" onClick={accion}>Ver detalle</button>}
    </div>
  )
}

function Panel({ titulo, subtitulo, children }) {
  return (
    <section className="dash-panel cr-vidrio-fuerte">
      <div style={{ marginBottom: 14 }}>
        <h2 className="cr-titulo" style={{ fontSize: 19, margin: 0 }}>{titulo}</h2>
        {subtitulo && <p className="cr-suave" style={{ fontSize: 13, margin: '4px 0 0' }}>{subtitulo}</p>}
      </div>
      {children}
    </section>
  )
}

// Barras horizontales ordenadas, un solo color (la marca), valor en su propia columna.
function Barras({ filas, vacio, onElegir }) {
  if (!filas.length) return <p className="cr-suave" style={{ margin: 0 }}>{vacio}</p>
  const max = Math.max(...filas.map(f => f.valor), 1)
  return (
    <ol className="dash-barras">
      {filas.map((f, i) => {
        const Fila = onElegir ? 'button' : 'div'
        return (
          <li key={f.nombre}>
            <Fila className="dash-barra-fila" {...(onElegir ? { type: 'button', onClick: () => onElegir(f.nombre), 'aria-label': `${f.nombre}: ${f.valor}` } : {})}>
              <span className="dash-barra-nombre" title={f.nombre}>{f.nombre}</span>
              <span className="dash-barra-pista"><span className="dash-barra" style={{ width: `${(f.valor / max) * 100}%`, animationDelay: `${i * 30}ms`, opacity: i === 0 ? 1 : 0.78 }} /></span>
              <span className="dash-barra-valor">{num(f.valor)}</span>
            </Fila>
          </li>
        )
      })}
    </ol>
  )
}

// Columnas por mes con globo informativo al pasar el cursor o al enfocar.
function Columnas({ filas, resaltar, unidad }) {
  const [activo, setActivo] = useState(null)
  const max = Math.max(...filas.map(f => f.valor), 1)
  const total = filas.reduce((s, f) => s + f.valor, 0)
  if (!total) return <p className="cr-suave" style={{ margin: 0 }}>Sin cursos en los últimos 12 meses.</p>
  return (
    <div className="dash-columnas" role="list" onMouseLeave={() => setActivo(null)}>
      {filas.map((f, i) => (
        <div key={f.clave} role="listitem" className="dash-col" tabIndex={0} aria-label={`${f.largo}: ${f.valor} ${unidad}`}
          onMouseEnter={() => setActivo(f.clave)} onFocus={() => setActivo(f.clave)} onBlur={() => setActivo(null)}>
          {activo === f.clave && <span className="dash-globo" role="tooltip">{f.largo}<strong>{num(f.valor)} {unidad}</strong></span>}
          <span className="dash-col-valor">{f.valor && (f.clave === resaltar || activo === f.clave) ? num(f.valor) : ''}</span>
          <span className="dash-col-pista">
            <span className={`dash-col-barra${f.clave === resaltar ? ' dash-col-max' : ''}`} style={{ height: `${(f.valor / max) * 100}%`, animationDelay: `${i * 30}ms` }} />
          </span>
          <span className="dash-col-mes">{f.etiqueta}</span>
        </div>
      ))}
    </div>
  )
}

function DetalleEmpresa({ grupos, medida, etiquetaMedida }) {
  const impartidos = grupos.filter(g => !g.futuro)
  const personas = impartidos.reduce((s, g) => s + g.personas, 0)
  const cursos = ranking(impartidos, 'curso', medida, 10)
  const meses = porMes(grupos, medida)
  const ultimo = [...impartidos].sort((a, b) => b.fecha.localeCompare(a.fecha))[0]
  const proximo = grupos.filter(g => g.futuro).sort((a, b) => a.fecha.localeCompare(b.fecha))[0]
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="dash-kpis">
        <Kpi valor={impartidos.length} etiqueta="Grupos impartidos" />
        <Kpi valor={personas} etiqueta="Personas capacitadas" />
        <Kpi valor={new Set(impartidos.map(g => g.curso)).size} etiqueta="Cursos distintos" />
      </div>
      <div className="dash-hechos">
        <Hecho etiqueta="Su curso más tomado" valor={cursos[0]?.nombre} detalle={cursos[0] && `${num(cursos[0].valor)} ${etiquetaMedida}`} />
        <Hecho etiqueta="Último curso" valor={ultimo?.curso} detalle={ultimo && fechaCorta(ultimo.fecha)} />
        <Hecho etiqueta="Próximo curso" valor={proximo?.curso || 'Ninguno agendado'} detalle={proximo && fechaCorta(proximo.fecha)} />
      </div>
      <div className="dash-rejilla">
        <div><h3 className="dash-subtitulo">Cursos</h3><Barras filas={cursos} vacio="Sin cursos en este periodo." /></div>
        <div><h3 className="dash-subtitulo">Por mes</h3><Columnas filas={meses} unidad={etiquetaMedida} resaltar={null} /></div>
      </div>
      <details className="dash-detalles">
        <summary>Ver los {grupos.length} grupos de esta empresa</summary>
        <div style={{ overflowX: 'auto' }}>
          <table className="dash-tabla">
            <thead><tr><th scope="col">Fecha</th><th scope="col">Curso</th><th scope="col" style={{ textAlign: 'right' }}>Personas</th></tr></thead>
            <tbody>{[...grupos].sort((a, b) => b.fecha.localeCompare(a.fecha)).map((g, i) => (
              <tr key={i}><td style={{ whiteSpace: 'nowrap' }}>{fechaCorta(g.fecha)}{g.futuro ? ' · agendado' : ''}</td><td>{g.curso}</td><td style={{ textAlign: 'right' }}>{g.personas}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </details>
    </div>
  )
}

function EsqueletoDashboard() {
  return (
    <div className="dash" aria-busy="true" aria-label="Cargando métricas">
      <div className="dash-esqueleto" style={{ height: 70, width: '60%' }} />
      <div className="dash-kpis">{[0, 1, 2, 3].map(i => <div key={i} className="dash-esqueleto" style={{ height: 96 }} />)}</div>
      <div className="dash-rejilla"><div className="dash-esqueleto" style={{ height: 320 }} /><div className="dash-esqueleto" style={{ height: 320 }} /></div>
    </div>
  )
}
