import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { cargarCumplimiento } from '../../lib/cumplimiento'
import { AvisoSQL } from './MatrizHabilidades.jsx'
import './empresa.css'
import './cumplimiento.css'

const METRICAS = {
  scrap_pct: { t: 'Scrap', u: '%', ayuda: 'Porcentaje de piezas desechadas', menos: true },
  reclamos: { t: 'Reclamos de cliente', u: '', ayuda: 'Número de reclamos en el mes', menos: true },
  ppm: { t: 'PPM', u: '', ayuda: 'Partes por millón defectuosas', menos: true },
}
const SIN_TABLA = /does not exist|schema cache|Could not find/i
const claveMes = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
const nombreMes = k => new Date(k + 'T12:00:00').toLocaleDateString('es-MX', { month: 'short', year: '2-digit' })
const num = v => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v))
const prom = a => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null)
const fmt = (v, m) => (v == null ? '—' : `${Math.round(v * 100) / 100}${METRICAS[m].u}`)

// Indicador capacitación contra resultados: la empresa captura scrap/reclamos/PPM y lo ve junto a las horas de capacitación.
export default function IndicadoresEmpresa({ empresa }) {
  const [filas, setFilas] = useState(null)
  const [horas, setHoras] = useState({})
  const [sinTabla, setSinTabla] = useState(false)
  const [metrica, setMetrica] = useState('scrap_pct')
  const [cambios, setCambios] = useState({})
  const [guardando, setGuardando] = useState(false)

  const meses = useMemo(() => {
    const hoy = new Date(); const lista = []
    for (let i = 11; i >= 0; i--) lista.push(claveMes(new Date(hoy.getFullYear(), hoy.getMonth() - i, 1)))
    return lista
  }, [])

  async function cargar() {
    const { data, error } = await supabase.from('empresa_indicadores').select('*').eq('empresa_id', empresa.id).gte('mes', meses[0]).order('mes')
    if (error && SIN_TABLA.test(error.message || '')) { setSinTabla(true); return }
    setFilas(Object.fromEntries((data || []).map(f => [String(f.mes).slice(0, 10), f])))
  }
  useEffect(() => {
    cargar()
    // Horas de capacitación por mes: constancias emitidas × horas del curso
    cargarCumplimiento(empresa).then(d => {
      const h = {}
      d.certs.forEach(c => {
        const f = new Date(c.fecha_emision || c.created_at)
        const k = claveMes(new Date(f.getFullYear(), f.getMonth(), 1))
        h[k] = (h[k] || 0) + (Number(c.duracion) || 0)
      })
      setHoras(h)
    }).catch(() => {})
  }, [empresa.id])

  if (sinTabla) return <AvisoSQL />
  if (!filas) return <div className="em-tarjeta mx-vacio">Cargando…</div>

  const valor = (mes, k) => (cambios[mes] && k in cambios[mes] ? cambios[mes][k] : filas[mes]?.[k] ?? '')
  const serie = meses.map(m => ({ mes: m, horas: horas[m] || 0, v: num(valor(m, metrica)) }))
  const conDato = serie.filter(s => s.v != null)

  // Lectura sencilla: promedio de la métrica en los 3 meses siguientes a cada mes con capacitación vs. el resto
  let lectura = null
  if (conDato.length >= 4) {
    const despues = new Set()
    serie.forEach((s, i) => { if (s.horas > 0) for (let j = i + 1; j <= i + 3 && j < serie.length; j++) despues.add(j) })
    const a = serie.filter((s, i) => despues.has(i) && s.v != null).map(s => s.v)
    const b = serie.filter((s, i) => !despues.has(i) && s.v != null).map(s => s.v)
    const pa = prom(a), pb = prom(b)
    const primeros = prom(conDato.slice(0, 3).map(s => s.v)), ultimos = prom(conDato.slice(-3).map(s => s.v))
    lectura = { pa, pb, primeros, ultimos, mejora: pa != null && pb != null && pb !== 0 ? Math.round(((pb - pa) / Math.abs(pb)) * 100) : null }
  }

  async function guardar() {
    setGuardando(true)
    const filasNuevas = Object.entries(cambios).map(([mes, c]) => ({
      empresa_id: empresa.id, mes,
      scrap_pct: num(c.scrap_pct ?? filas[mes]?.scrap_pct), reclamos: num(c.reclamos ?? filas[mes]?.reclamos),
      ppm: num(c.ppm ?? filas[mes]?.ppm), notas: (c.notas ?? filas[mes]?.notas) || null, updated_at: new Date().toISOString(),
    }))
    const { error } = await supabase.from('empresa_indicadores').upsert(filasNuevas, { onConflict: 'empresa_id,mes' })
    setGuardando(false)
    if (error) { alert('No se pudo guardar: ' + error.message); return }
    setCambios({}); cargar()
  }
  const cambiar = (mes, k, v) => setCambios(c => ({ ...c, [mes]: { ...(c[mes] || {}), [k]: v } }))

  const totalHoras = serie.reduce((s, x) => s + x.horas, 0)
  const M = METRICAS[metrica]

  return (
    <div className="mx">
      <div className="mx-kpis mx-kpis-3">
        <div className="mx-kpi mx-kpi-g"><span>Horas de capacitación (12 meses)</span><strong>{totalHoras.toLocaleString('es-MX')}</strong><small>Constancias HCD × horas del curso</small></div>
        <div className="mx-kpi"><span>{M.t} al inicio</span><strong>{fmt(lectura?.primeros, metrica)}</strong><small>promedio 3 primeros meses</small></div>
        <div className={`mx-kpi ${lectura && lectura.ultimos != null && lectura.primeros != null ? (lectura.ultimos < lectura.primeros ? 'mx-ok' : 'mx-mal') : ''}`}><span>{M.t} reciente</span><strong>{fmt(lectura?.ultimos, metrica)}</strong><small>promedio 3 últimos meses</small></div>
      </div>

      <section className="em-tarjeta">
        <div className="mx-barra" style={{ marginBottom: 8 }}>
          <div className="mx-seg" role="tablist" aria-label="Indicador">
            {Object.entries(METRICAS).map(([k, m]) => <button key={k} role="tab" aria-selected={metrica === k} className={metrica === k ? 'mx-seg-on' : ''} onClick={() => setMetrica(k)}>{m.t}</button>)}
          </div>
          <button className="em-btn em-btn-sec" onClick={() => window.print()}>Imprimir para dirección</button>
        </div>
        <Grafica serie={serie} metrica={metrica} />
        <p className="in-leyenda"><span className="in-l-barra" /> Horas de capacitación <span className="in-l-linea" /> {M.t}</p>
        {lectura ? (
          <div className="in-lectura">
            {lectura.mejora != null && <p>En los 3 meses después de capacitar, tu {M.t.toLowerCase()} promedio fue <b>{fmt(lectura.pa, metrica)}</b> contra <b>{fmt(lectura.pb, metrica)}</b> en los demás meses{lectura.mejora > 0 ? <> — <b className="pa-verde">{lectura.mejora}% mejor</b>.</> : lectura.mejora < 0 ? <> — todavía no se nota mejora; revisa con tu consultor si la capacitación llegó a las áreas correctas.</> : '.'}</p>}
            <p className="mx-suave">Es una comparación sencilla para platicar con dirección; muchos factores mueven estos números, no solo la capacitación.</p>
          </div>
        ) : <p className="mx-suave">Captura al menos 4 meses para ver la comparación.</p>}
      </section>

      <section className="em-tarjeta">
        <div className="mx-barra" style={{ marginBottom: 8 }}>
          <div><h3 style={{ margin: 0 }}>Captura mensual</h3><p className="mx-suave" style={{ margin: '2px 0 0' }}>Escribe los datos de cada mes; las horas se calculan solas.</p></div>
          <button className="em-btn" onClick={guardar} disabled={guardando || !Object.keys(cambios).length}>{guardando ? 'Guardando…' : 'Guardar cambios'}</button>
        </div>
        <div className="mx-scroll" tabIndex={0} aria-label="Captura de indicadores por mes">
          <table className="mx-tabla in-tabla">
            <thead><tr><th scope="col">Mes</th><th scope="col">Horas de capacitación</th>{Object.entries(METRICAS).map(([k, m]) => <th scope="col" key={k}>{m.t}{m.u ? ` (${m.u})` : ''}</th>)}<th scope="col">Notas</th></tr></thead>
            <tbody>
              {[...meses].reverse().map(m => (
                <tr key={m}>
                  <th scope="row">{nombreMes(m)}</th>
                  <td>{(horas[m] || 0).toLocaleString('es-MX')}</td>
                  {Object.keys(METRICAS).map(k => <td key={k}><input className="cr-campo" inputMode="decimal" aria-label={`${METRICAS[k].t} ${nombreMes(m)}`} value={valor(m, k)} onChange={e => cambiar(m, k, e.target.value.replace(',', '.'))} /></td>)}
                  <td><input className="cr-campo" aria-label={`Notas ${nombreMes(m)}`} value={valor(m, 'notas') || ''} onChange={e => cambiar(m, 'notas', e.target.value)} placeholder="Ej. arranque de línea" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

function Grafica({ serie, metrica }) {
  const W = 720, H = 240, P = { l: 40, r: 44, t: 14, b: 28 }
  const iw = W - P.l - P.r, ih = H - P.t - P.b
  const maxH = Math.max(1, ...serie.map(s => s.horas))
  const vals = serie.map(s => s.v).filter(v => v != null)
  const maxV = Math.max(1, ...vals) * 1.15
  const x = i => P.l + (i + 0.5) * (iw / serie.length)
  const bw = Math.min(34, (iw / serie.length) * 0.55)
  const yH = h => P.t + ih - (h / maxH) * ih
  const yV = v => P.t + ih - (v / maxV) * ih
  const puntos = serie.map((s, i) => s.v != null ? [x(i), yV(s.v)] : null).filter(Boolean)
  return (
    <svg className="in-graf" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Horas de capacitación y ${METRICAS[metrica].t} por mes`}>
      {[0, 0.5, 1].map(f => <line key={f} x1={P.l} x2={W - P.r} y1={P.t + ih * f} y2={P.t + ih * f} className="in-rejilla" />)}
      <text x={P.l - 6} y={P.t + 4} className="in-eje" textAnchor="end">{maxH}h</text>
      <text x={W - P.r + 6} y={P.t + 4} className="in-eje">{Math.round(maxV * 10) / 10}{METRICAS[metrica].u}</text>
      {serie.map((s, i) => (
        <g key={s.mes}>
          {s.horas > 0 && <rect x={x(i) - bw / 2} y={yH(s.horas)} width={bw} height={P.t + ih - yH(s.horas)} rx="4" className="in-barra"><title>{`${nombreMes(s.mes)}: ${s.horas} h`}</title></rect>}
          <text x={x(i)} y={H - 8} className="in-eje" textAnchor="middle">{nombreMes(s.mes)}</text>
        </g>
      ))}
      {puntos.length > 1 && <polyline points={puntos.map(p => p.join(',')).join(' ')} className="in-linea" />}
      {serie.map((s, i) => s.v != null && <circle key={i} cx={x(i)} cy={yV(s.v)} r="4.5" className="in-punto"><title>{`${nombreMes(s.mes)}: ${fmt(s.v, metrica)}`}</title></circle>)}
    </svg>
  )
}
