import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../../lib/supabase'
import { cargarCumplimiento, evaluar, fechaCorta, NORMAS_MATRIZ } from '../../lib/cumplimiento'
import { crearSolicitud } from '../../asistente/datos.js'
import { AvisoSQL } from './MatrizHabilidades.jsx'
import './empresa.css'
import './cumplimiento.css'

const PASOS_8D = [
  ['D1', 'Equipo'], ['D2', 'Problema'], ['D3', 'Contención'], ['D4', 'Causa raíz'],
  ['D5', 'Acciones'], ['D6', 'Implementar'], ['D7', 'Prevenir'], ['D8', 'Cierre'],
]
const SEVERIDAD = {
  mayor: { t: 'No conformidad mayor', c: '#b42318', f: '#fde4e1' },
  menor: { t: 'No conformidad menor', c: '#8a5a00', f: '#fdf0d2' },
  observacion: { t: 'Observación', c: '#33507a', f: '#e6eefb' },
  oportunidad: { t: 'Oportunidad de mejora', c: '#0f7a63', f: '#e3f4ee' },
}
const TIPOS_AUD = ['Auditoría de certificación', 'Auditoría de vigilancia', 'Auditoría de cliente', 'Auditoría interna', 'Auditoría de proceso (VDA 6.3)']
const SIN_TABLA = /does not exist|schema cache|Could not find/i
const dias = f => Math.ceil((new Date(f) - new Date(new Date().toDateString())) / 86400000)

// Tablero de preparación para auditoría: auditorías próximas, hallazgos con 8D y capacitación ligada.
export default function PreparacionAuditoria({ empresa, irA }) {
  const [auds, setAuds] = useState(null)
  const [hallazgos, setHallazgos] = useState([])
  const [cumpl, setCumpl] = useState(null)
  const [sinTabla, setSinTabla] = useState(false)
  const [modal, setModal] = useState(null) // { tipo: 'auditoria'|'hallazgo', datos }
  const [verCerrados, setVerCerrados] = useState(false)

  async function cargar() {
    const [a, h] = await Promise.all([
      supabase.from('auditorias_empresa').select('*').eq('empresa_id', empresa.id).order('fecha', { ascending: true }),
      supabase.from('hallazgos_auditoria').select('*').eq('empresa_id', empresa.id).order('created_at', { ascending: false }),
    ])
    if ((a.error && SIN_TABLA.test(a.error.message || '')) || (h.error && SIN_TABLA.test(h.error.message || ''))) { setSinTabla(true); return }
    setAuds(a.data || []); setHallazgos(h.data || [])
  }
  useEffect(() => {
    cargar()
    cargarCumplimiento(empresa).then(d => setCumpl(d.sinTabla ? { sinTabla: true } : evaluar(d))).catch(() => setCumpl({ error: true }))
  }, [empresa.id])

  const proxima = useMemo(() => (auds || []).find(a => a.fecha && dias(a.fecha) >= 0) || null, [auds])
  const abiertos = hallazgos.filter(h => h.estado !== 'cerrado')
  const vencidosCompromiso = abiertos.filter(h => h.fecha_compromiso && dias(h.fecha_compromiso) < 0)

  // Puntaje de preparación (0-100)
  const puntaje = useMemo(() => {
    const matriz = cumpl && cumpl.pct != null ? cumpl.pct : null
    const pesoAbierto = h => h.severidad === 'mayor' ? 3 : h.severidad === 'menor' ? 2 : 1
    const totalPeso = hallazgos.reduce((s, h) => s + pesoAbierto(h), 0)
    const cerradoPeso = hallazgos.filter(h => h.estado === 'cerrado').reduce((s, h) => s + pesoAbierto(h), 0)
    const avance8D = abiertos.reduce((s, h) => s + (Number(h.paso_8d || 0) / 8) * pesoAbierto(h), 0)
    const hall = totalPeso ? Math.round(((cerradoPeso + avance8D) / totalPeso) * 100) : 100
    const partes = [[hall, 0.5]]
    if (matriz != null) partes.push([matriz, 0.5])
    const suma = partes.reduce((s, [v, p]) => s + v * p, 0) / partes.reduce((s, [, p]) => s + p, 0)
    return { total: Math.round(suma), hallazgos: hall, matriz }
  }, [hallazgos, cumpl])

  if (sinTabla) return <AvisoSQL />
  if (!auds) return <div className="em-tarjeta mx-vacio">Cargando…</div>

  async function guardar(tabla, datos) {
    const { id, ...resto } = datos
    const q = id ? supabase.from(tabla).update(resto).eq('id', id) : supabase.from(tabla).insert({ ...resto, empresa_id: empresa.id })
    const { error } = await q
    if (error) { alert('No se pudo guardar: ' + error.message); return false }
    await cargar(); return true
  }

  async function moverPaso(h, n) {
    const paso = h.paso_8d === n ? n - 1 : n
    const cerrado = paso >= 8
    await guardar('hallazgos_auditoria', { id: h.id, paso_8d: paso, estado: cerrado ? 'cerrado' : 'abierto', cerrado_at: cerrado ? new Date().toISOString() : null })
  }

  async function pedirApoyo(h) {
    try {
      const s = await crearSolicitud({
        origen_rol: 'empresa', empresa_id: empresa.id, empresa_nombre: empresa.nombre, contacto_nombre: empresa.contacto_nombre || null,
        contacto_correo: empresa.contacto_email || null, contacto_whatsapp: empresa.contacto_whatsapp || null,
        curso_nombre: h.curso_ligado ? `${h.curso_ligado} (para cerrar hallazgo)` : 'Apoyo de consultor para cerrar hallazgo (8D)',
        notas: `Hallazgo ${SEVERIDAD[h.severidad]?.t || ''}: ${h.descripcion}\nRequisito: ${h.requisito || '—'} · Área: ${h.area || '—'}\nPaso 8D actual: D${h.paso_8d || 0}${h.fecha_compromiso ? `\nCompromiso: ${fechaCorta(h.fecha_compromiso)}` : ''}`.slice(0, 4000),
      })
      alert(`Listo, enviamos la solicitud${s?.folio ? ` ${s.folio}` : ''}. Un consultor de HCD te contacta.`)
    } catch (e) { alert('No se pudo enviar: ' + e.message) }
  }

  const lista = verCerrados ? hallazgos.filter(h => h.estado === 'cerrado') : abiertos
  const tono = puntaje.total >= 85 ? 'ok' : puntaje.total >= 65 ? 'aviso' : 'mal'

  return (
    <div className="mx">
      <div className="pa-cabeza">
        <section className={`em-tarjeta pa-puntaje mx-${tono}`}>
          <div className="pa-anillo" style={{ '--p': puntaje.total }}><strong>{puntaje.total}</strong><span>de 100</span></div>
          <div>
            <h3>Preparación para auditoría</h3>
            <p className="mx-suave">{tono === 'ok' ? 'Vas bien. Mantén cerrados los hallazgos y al día las constancias.' : tono === 'aviso' ? 'Hay pendientes que un auditor va a ver. Atiende primero lo rojo.' : 'Riesgo alto de no conformidades. Prioriza los hallazgos mayores y los cursos que faltan.'}</p>
            <ul className="pa-faltan">
              <li><b>{abiertos.length}</b> hallazgo(s) abierto(s){abiertos.filter(h => h.severidad === 'mayor').length ? `, ${abiertos.filter(h => h.severidad === 'mayor').length} mayor(es)` : ''}</li>
              {vencidosCompromiso.length > 0 && <li className="pa-rojo"><b>{vencidosCompromiso.length}</b> con fecha compromiso vencida</li>}
              {cumpl && !cumpl.sinTabla && !cumpl.error && <li><b>{cumpl.pct ?? '—'}%</b> de cumplimiento en la matriz · <b>{cumpl.totales.falta + cumpl.totales.vencido}</b> curso(s) faltante(s) o vencido(s) <button className="mx-liga" onClick={() => irA?.('matriz')}>ver matriz</button></li>}
            </ul>
          </div>
        </section>

        <section className="em-tarjeta pa-proxima">
          {proxima ? (
            <>
              <span className="pa-etq">Próxima auditoría</span>
              <h3>{proxima.nombre || proxima.tipo}</h3>
              <p className="mx-suave">{[proxima.tipo, proxima.norma, proxima.auditor].filter(Boolean).join(' · ')}</p>
              <div className="pa-cuenta"><strong>{dias(proxima.fecha)}</strong><span>días · {fechaCorta(proxima.fecha)}</span></div>
              <button className="mx-liga" onClick={() => setModal({ tipo: 'auditoria', datos: proxima })}>Editar</button>
            </>
          ) : (
            <>
              <span className="pa-etq">Próxima auditoría</span>
              <h3>Sin fecha registrada</h3>
              <p className="mx-suave">Registra tu siguiente auditoría para ver la cuenta regresiva y preparar a tu equipo.</p>
            </>
          )}
          <button className="em-btn em-btn-sec" onClick={() => setModal({ tipo: 'auditoria', datos: { nombre: '', tipo: TIPOS_AUD[0], norma: 'IATF 16949', fecha: '', auditor: '', notas: '' } })}>Registrar auditoría</button>
        </section>
      </div>

      <div className="mx-barra">
        <div className="mx-seg" role="tablist" aria-label="Hallazgos">
          <button role="tab" aria-selected={!verCerrados} className={!verCerrados ? 'mx-seg-on' : ''} onClick={() => setVerCerrados(false)}>Abiertos ({abiertos.length})</button>
          <button role="tab" aria-selected={verCerrados} className={verCerrados ? 'mx-seg-on' : ''} onClick={() => setVerCerrados(true)}>Cerrados ({hallazgos.length - abiertos.length})</button>
        </div>
        <div className="mx-barra-acc">
          <button className="em-btn em-btn-sec" onClick={() => window.print()}>Imprimir</button>
          <button className="em-btn" onClick={() => setModal({ tipo: 'hallazgo', datos: { descripcion: '', requisito: '', area: '', severidad: 'menor', responsable: '', fecha_compromiso: '', curso_ligado: '', auditoria_id: proxima?.id || auds[auds.length - 1]?.id || null, paso_8d: 0, estado: 'abierto' } })}>Nuevo hallazgo</button>
        </div>
      </div>

      {!lista.length ? (
        <div className="em-tarjeta mx-vacio">
          <h3>{verCerrados ? 'Aún no cierras hallazgos' : 'Sin hallazgos abiertos'}</h3>
          <p>{verCerrados ? 'Cuando completes el D8 de un hallazgo aparece aquí como evidencia del cierre.' : 'Registra los hallazgos de tu última auditoría (o de tu auditoría interna) y dales seguimiento con 8D.'}</p>
        </div>
      ) : (
        <div className="pa-hallazgos">
          {lista.map(h => {
            const s = SEVERIDAD[h.severidad] || SEVERIDAD.observacion
            const d = h.fecha_compromiso ? dias(h.fecha_compromiso) : null
            const aud = auds.find(a => a.id === h.auditoria_id)
            return (
              <article key={h.id} className="em-tarjeta pa-h">
                <header>
                  <span className="em-estado" style={{ color: s.c, background: s.f }}>{s.t}</span>
                  {h.requisito && <span className="pa-req">Req. {h.requisito}</span>}
                  {aud && <span className="mx-suave pa-aud">{aud.nombre || aud.tipo}</span>}
                  <button className="mx-liga" onClick={() => setModal({ tipo: 'hallazgo', datos: h })}>Editar</button>
                </header>
                <p className="pa-desc">{h.descripcion}</p>
                <div className="pa-meta">
                  {h.area && <span>Área: <b>{h.area}</b></span>}
                  {h.responsable && <span>Responsable: <b>{h.responsable}</b></span>}
                  {d != null && h.estado !== 'cerrado' && <span className={d < 0 ? 'pa-rojo' : d <= 7 ? 'pa-ambar' : ''}>Compromiso: <b>{fechaCorta(h.fecha_compromiso)}</b> {d < 0 ? `(vencido hace ${-d} días)` : `(${d} días)`}</span>}
                  {h.estado === 'cerrado' && h.cerrado_at && <span className="pa-verde">Cerrado el {fechaCorta(h.cerrado_at)}</span>}
                </div>
                <ol className="pa-8d" aria-label="Avance 8D">
                  {PASOS_8D.map(([k, t], i) => (
                    <li key={k}><button className={i < (h.paso_8d || 0) ? 'pa-8d-hecho' : i === (h.paso_8d || 0) ? 'pa-8d-actual' : ''}
                      onClick={() => moverPaso(h, i + 1)} aria-label={`${k} ${t}${i < (h.paso_8d || 0) ? ', hecho' : ''}`} title={t}><b>{k}</b><span>{t}</span></button></li>
                  ))}
                </ol>
                <div className="pa-acc">
                  {h.curso_ligado && <span className="pa-curso">Capacitación ligada: <b>{h.curso_ligado}</b></span>}
                  <span style={{ flex: 1 }} />
                  {h.estado !== 'cerrado' && <button className="em-btn em-btn-sec" onClick={() => pedirApoyo(h)}>{h.curso_ligado ? 'Cotizar el curso' : 'Pedir apoyo de HCD'}</button>}
                </div>
              </article>
            )
          })}
        </div>
      )}

      {modal && createPortal(
        <Formulario modal={modal} auditorias={auds} onCerrar={() => setModal(null)}
          onBorrar={async () => {
            const tabla = modal.tipo === 'auditoria' ? 'auditorias_empresa' : 'hallazgos_auditoria'
            if (!window.confirm('¿Borrar? No se puede deshacer.')) return
            const { error } = await supabase.from(tabla).delete().eq('id', modal.datos.id)
            if (error) { alert('No se pudo borrar: ' + error.message); return }
            setModal(null); cargar()
          }}
          onGuardar={async d => { if (await guardar(modal.tipo === 'auditoria' ? 'auditorias_empresa' : 'hallazgos_auditoria', d)) setModal(null) }} />,
        document.body)}
    </div>
  )
}

function Formulario({ modal, auditorias, onCerrar, onGuardar, onBorrar }) {
  const [d, setD] = useState({ ...modal.datos })
  const set = (k, v) => setD(x => ({ ...x, [k]: v }))
  const esAud = modal.tipo === 'auditoria'
  const limpiar = o => Object.fromEntries(Object.entries(o).filter(([k]) => !['created_at', 'empresa_id'].includes(k)).map(([k, v]) => [k, v === '' ? null : v]))
  function enviar(e) {
    e.preventDefault()
    if (esAud && !d.fecha) { alert('Pon la fecha de la auditoría.'); return }
    if (!esAud && !String(d.descripcion || '').trim()) { alert('Describe el hallazgo.'); return }
    onGuardar(limpiar(d))
  }
  return (
    <div className="mx-modal-fondo" onMouseDown={e => e.target === e.currentTarget && onCerrar()}>
      <form className="mx-modal" role="dialog" aria-modal="true" aria-labelledby="pa-f-t" onSubmit={enviar}>
        <header><h2 id="pa-f-t">{esAud ? (d.id ? 'Editar auditoría' : 'Registrar auditoría') : (d.id ? 'Editar hallazgo' : 'Nuevo hallazgo')}</h2><button type="button" className="mx-x" onClick={onCerrar} aria-label="Cerrar">×</button></header>
        <div className="mx-modal-cuerpo">
          {esAud ? (
            <div className="mx-campos">
              <label>Nombre<input className="cr-campo" value={d.nombre || ''} onChange={e => set('nombre', e.target.value)} placeholder="Ej. Vigilancia IATF 2027" autoFocus /></label>
              <label>Fecha<input type="date" className="cr-campo" value={d.fecha || ''} onChange={e => set('fecha', e.target.value)} /></label>
              <label>Tipo<select className="cr-campo" value={d.tipo || ''} onChange={e => set('tipo', e.target.value)}>{TIPOS_AUD.map(t => <option key={t}>{t}</option>)}</select></label>
              <label>Norma<select className="cr-campo" value={d.norma || ''} onChange={e => set('norma', e.target.value)}>{NORMAS_MATRIZ.map(n => <option key={n}>{n}</option>)}</select></label>
              <label className="mx-ancho">Organismo o cliente que audita<input className="cr-campo" value={d.auditor || ''} onChange={e => set('auditor', e.target.value)} placeholder="Ej. TÜV, BSI, cliente OEM" /></label>
              <label className="mx-ancho">Notas<textarea className="cr-campo" rows={3} value={d.notas || ''} onChange={e => set('notas', e.target.value)} /></label>
            </div>
          ) : (
            <div className="mx-campos">
              <label className="mx-ancho">¿Qué encontró el auditor?<textarea className="cr-campo" rows={3} value={d.descripcion || ''} onChange={e => set('descripcion', e.target.value)} placeholder="Ej. No hay evidencia de competencia del personal de inspección final" autoFocus /></label>
              <label>Severidad<select className="cr-campo" value={d.severidad} onChange={e => set('severidad', e.target.value)}>{Object.entries(SEVERIDAD).map(([k, v]) => <option key={k} value={k}>{v.t}</option>)}</select></label>
              <label>Requisito o cláusula<input className="cr-campo" value={d.requisito || ''} onChange={e => set('requisito', e.target.value)} placeholder="Ej. 7.2" /></label>
              <label>Área<input className="cr-campo" value={d.area || ''} onChange={e => set('area', e.target.value)} placeholder="Ej. Calidad" /></label>
              <label>Responsable<input className="cr-campo" value={d.responsable || ''} onChange={e => set('responsable', e.target.value)} /></label>
              <label>Fecha compromiso<input type="date" className="cr-campo" value={d.fecha_compromiso || ''} onChange={e => set('fecha_compromiso', e.target.value)} /></label>
              <label>Auditoría<select className="cr-campo" value={d.auditoria_id || ''} onChange={e => set('auditoria_id', e.target.value || null)}><option value="">—</option>{auditorias.map(a => <option key={a.id} value={a.id}>{a.nombre || a.tipo} · {fechaCorta(a.fecha)}</option>)}</select></label>
              <label className="mx-ancho">Curso que ayuda a cerrarlo (opcional)<input className="cr-campo" value={d.curso_ligado || ''} onChange={e => set('curso_ligado', e.target.value)} placeholder="Ej. MSA, AMEF, Auditor interno" /></label>
              <label className="mx-ancho">Causa raíz y acciones (opcional)<textarea className="cr-campo" rows={3} value={d.notas || ''} onChange={e => set('notas', e.target.value)} placeholder="Lo que vayan definiendo en el D4 y D5" /></label>
            </div>
          )}
        </div>
        <footer>
          {d.id && <button type="button" className="mx-liga mx-peligro" onClick={onBorrar}>Borrar</button>}
          <span style={{ flex: 1 }} />
          <button type="button" className="em-btn em-btn-sec" onClick={onCerrar}>Cancelar</button>
          <button type="submit" className="em-btn">Guardar</button>
        </footer>
      </form>
    </div>
  )
}
