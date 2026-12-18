import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { cargarNiveles, calcularCinta } from '../lib/cintas'
import { listarAutogestivos, progresoDe, duracionTexto } from '../lib/autogestivos'
import { misInscripciones, ESTADO_INSCRIPCION, dinero } from '../lib/campus'
import { PagoTransferencia } from '../components/Inscripcion.jsx'
import { TarjetaCinta } from '../components/Cinta.jsx'
import Ruleta from '../components/campus/Ruleta.jsx'
import './estudiante.css'

const hoyISO = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' })
const MOD = { online: 'En línea', zoom: 'En línea (Zoom)', presencial: 'Presencial', hibrido: 'Híbrido' }

// Parte superior del panel del estudiante: próximo curso, cinta y cursos autogestivos.
export default function PanelInicioEstudiante({ estudiante, certificados, conMembresia, onVerMembresia }) {
  const [proximo, setProximo] = useState(undefined) // undefined = cargando, null = no hay
  const [niveles, setNiveles] = useState(null)
  const [autos, setAutos] = useState(null)
  const [progreso, setProgreso] = useState({})
  const [inscripciones, setInscripciones] = useState(null)
  const [recarga, setRecarga] = useState(0)

  useEffect(() => {
    let vivo = true
    ;(async () => {
      const hoy = hoyISO()
      const [asig, insc] = await Promise.all([
        supabase.from('asignaciones').select('curso_id, curso_nombre, microcurso_titulo, fecha_programada, hora_programada, modalidad_asignacion, estado').eq('empleado_id', estudiante.id),
        supabase.from('inscripciones').select('curso_id, curso_nombre, fecha, estado, proximo_curso_id').eq('participante_id', estudiante.id),
      ])
      const aprobados = new Set((certificados || []).map(c => c.curso_id))
      const opciones = []
      for (const a of asig.data || []) {
        if (['completado', 'cancelado', 'baja'].includes(a.estado) || aprobados.has(a.curso_id)) continue
        opciones.push({ curso: a.curso_nombre || a.microcurso_titulo, cursoId: a.curso_id, fecha: a.fecha_programada || null, hora: a.hora_programada || null, modalidad: a.modalidad_asignacion })
      }
      const idsProx = (insc.data || []).map(i => i.proximo_curso_id).filter(Boolean)
      const prox = idsProx.length ? (await supabase.from('proximos_cursos').select('id, hora, modalidad, link_zoom').in('id', idsProx)).data || [] : []
      for (const i of insc.data || []) {
        if (['cancelada', 'cancelado'].includes(i.estado) || aprobados.has(i.curso_id)) continue
        const p = prox.find(x => x.id === i.proximo_curso_id)
        opciones.push({ curso: i.curso_nombre, cursoId: i.curso_id, fecha: i.fecha || null, hora: p?.hora || null, modalidad: p?.modalidad, zoom: p?.link_zoom })
      }
      const futuros = opciones.filter(o => o.fecha && String(o.fecha).slice(0, 10) >= hoy).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)))
      const sinFecha = opciones.filter(o => !o.fecha)
      if (vivo) setProximo(futuros[0] || sinFecha[0] || null)
    })().catch(() => vivo && setProximo(null))

    cargarNiveles().then(n => vivo && setNiveles(n))
    return () => { vivo = false }
  }, [estudiante.id, certificados])

  useEffect(() => {
    let vivo = true
    listarAutogestivos().then(r => vivo && setAutos(r.lista)).catch(() => vivo && setAutos([]))
    progresoDe(estudiante.id).then(p => vivo && setProgreso(p)).catch(() => {})
    misInscripciones(estudiante.id).then(l => vivo && setInscripciones(l))
    return () => { vivo = false }
  }, [estudiante.id, recarga])

  const cinta = niveles ? calcularCinta((certificados || []).map(c => c.nombre_curso), niveles) : null

  return (
    <div className="est-inicio">
      <Impulso conMembresia={conMembresia} cursos={autos} inscripciones={inscripciones} onVerMembresia={onVerMembresia} />
      <div className="est-inicio-fila">
        <ProximoCurso proximo={proximo} />
        {cinta ? <TarjetaCinta info={cinta} niveles={niveles} /> : <div className="cr-vidrio-fuerte est-hueco" />}
      </div>
      <CursosCampus cursos={autos} inscripciones={inscripciones} progreso={progreso} estudiante={estudiante} onCambio={() => setRecarga(n => n + 1)} />
      <Ruleta estudiante={estudiante} />
    </div>
  )
}

function ProximoCurso({ proximo }) {
  if (proximo === undefined) return <div className="cr-vidrio-fuerte est-hueco" aria-busy="true" />
  if (!proximo) return (
    <section className="est-proximo est-proximo-vacio cr-vidrio-fuerte" aria-label="Tu próximo curso">
      <span className="cr-suave" style={{ fontSize: 13 }}>Tu próximo curso</span>
      <h2 className="cr-titulo" style={{ fontSize: 24, margin: '4px 0 6px' }}>No tienes un curso agendado</h2>
      <p className="cr-suave" style={{ margin: 0, fontSize: 14 }}>Mientras tanto, avanza con un curso autogestivo o revisa las próximas fechas en el Campus.</p>
      <a href="/campus" className="cr-btn-sec" style={{ marginTop: 14, alignSelf: 'flex-start' }}>Ver el Campus</a>
    </section>
  )
  const f = proximo.fecha ? new Date(String(proximo.fecha).slice(0, 10) + 'T12:00:00') : null
  const dias = f ? Math.round((new Date(String(proximo.fecha).slice(0, 10) + 'T00:00:00') - new Date(hoyISO() + 'T00:00:00')) / 86400000) : null
  const cuando = dias === null ? 'Fecha por confirmar' : dias === 0 ? 'Es hoy' : dias === 1 ? 'Es mañana' : `Faltan ${dias} días`
  return (
    <section className="est-proximo" aria-label="Tu próximo curso">
      <span className="est-proximo-etiqueta">Tu próximo curso · {cuando}</span>
      <h2 className="cr-titulo est-proximo-titulo">{proximo.curso}</h2>
      <div className="est-proximo-datos">
        {f && <span><strong>{f.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })}</strong></span>}
        {proximo.hora && <span>{String(proximo.hora).slice(0, 5)} h</span>}
        {proximo.modalidad && <span>{MOD[proximo.modalidad] || proximo.modalidad}</span>}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 'auto' }}>
        {proximo.zoom && <a className="est-proximo-btn" href={proximo.zoom} target="_blank" rel="noopener noreferrer">Entrar a la sesión</a>}
        {f && <button type="button" className="est-proximo-btn est-proximo-sec" onClick={() => descargarICS(proximo)}>Agregar a mi calendario</button>}
      </div>
    </section>
  )
}

function descargarICS(p) {
  const d = String(p.fecha).slice(0, 10).replace(/-/g, '')
  const hora = p.hora ? String(p.hora).slice(0, 5).replace(':', '') + '00' : null
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Hablando con Datos//Certificados//ES', 'BEGIN:VEVENT',
    `UID:${d}-${Math.random().toString(36).slice(2)}@hablandocondatos.com`,
    hora ? `DTSTART;TZID=America/Mexico_City:${d}T${hora}` : `DTSTART;VALUE=DATE:${d}`,
    `SUMMARY:${String(p.curso).replace(/[,;]/g, ' ')} · Hablando con Datos`,
    p.zoom ? `URL:${p.zoom}` : '', 'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }))
  a.download = 'curso-hcd.ics'
  document.body.appendChild(a); a.click(); a.remove()
}

function CursosCampus({ cursos, inscripciones, progreso, estudiante, onCambio }) {
  const [pagando, setPagando] = useState(null)
  if (cursos === null || inscripciones === null) return null
  const porId = new Map((cursos || []).map(c => [c.id, c]))
  const mias = (inscripciones || []).filter(i => porId.has(i.autogestivo_id) && i.estado !== 'cancelado')
  return (
    <section aria-label="Mis cursos del Campus">
      <div className="est-seccion-cabeza">
        <h2 className="cr-titulo" style={{ fontSize: 22, margin: 0 }}>Mis cursos del Campus</h2>
        <a href="/campus" className="cr-btn-sec" style={{ minHeight: 40 }}>Explorar el Campus</a>
      </div>
      {!mias.length ? (
        <div className="cr-vidrio est-vacio">Aún no te inscribes a ningún curso en línea. En el Campus encuentras Core Tools, AMEF, MSA, R&R y TISAX para estudiar a tu ritmo.</div>
      ) : (
        <div className="est-autos">
          {mias.map(i => {
            const c = porId.get(i.autogestivo_id)
            const total = (c.lecciones || []).length
            const hechas = progreso[c.id]?.size || 0
            const pct = total ? Math.round((hechas / total) * 100) : 0
            const est = ESTADO_INSCRIPCION[i.estado] || {}
            const acceso = i.estado === 'pagado'
            const Contenedor = acceso ? 'a' : 'div'
            return (
              <Contenedor key={i.id} {...(acceso ? { href: `/estudiante/curso/${c.id}` } : {})} className="est-auto cr-vidrio-fuerte">
                <div className="est-auto-portada" style={c.imagen_url ? { backgroundImage: `url("${encodeURI(c.imagen_url)}")` } : undefined}>
                  {!c.imagen_url && <span aria-hidden="true">{(c.titulo || '?').slice(0, 1)}</span>}
                  {c.nivel && <span className="est-auto-nivel">{c.nivel}</span>}
                </div>
                <div className="est-auto-cuerpo">
                  <strong className="est-auto-titulo">{c.titulo}</strong>
                  <span className="cr-suave" style={{ fontSize: 13 }}>{total} {total === 1 ? 'lección' : 'lecciones'}{c.duracion_min ? ` · ${duracionTexto(c.duracion_min)}` : ''}</span>
                  {acceso ? <>
                      <span className="est-progreso-mini" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={`Avance de ${c.titulo}`}><span style={{ width: `${pct}%` }} /></span>
                      <span className="est-auto-estado">{pct === 100 ? 'Terminado' : pct ? `${pct}% · Continuar` : 'Empezar'}</span>
                    </> : <>
                      <span className="est-ins-estado" style={{ background: est.fondo, color: est.color, alignSelf: 'flex-start' }}>{est.etiqueta}</span>
                      {(i.estado === 'pendiente_pago' || i.estado === 'rechazado') && (
                        <button type="button" className="cr-btn" style={{ minHeight: 40, fontSize: 14 }} onClick={() => setPagando(i)}>Pagar {dinero(i.monto)} y subir comprobante</button>
                      )}
                      {i.estado === 'rechazado' && i.notas_admin && <span className="cr-suave" style={{ fontSize: 13 }}>Motivo: {i.notas_admin}</span>}
                      {i.estado === 'comprobante_enviado' && <span className="cr-suave" style={{ fontSize: 13 }}>Estamos validando tu pago; el curso se abrirá solo.</span>}
                    </>}
                </div>
              </Contenedor>
            )
          })}
        </div>
      )}
      {pagando && (
        <div className="est-modal" role="dialog" aria-modal="true" aria-label="Pago del curso" onClick={() => setPagando(null)}>
          <div className="est-modal-caja cr-claro" style={{ width: 'min(520px,100%)' }} onClick={e => e.stopPropagation()}>
            <h2 className="cr-titulo" style={{ fontSize: 22, margin: '0 0 14px' }}>{porId.get(pagando.autogestivo_id)?.titulo}</h2>
            <PagoTransferencia inscripcion={pagando} participanteId={estudiante.id} onEnviado={() => { setPagando(null); onCambio() }} />
            <button type="button" className="cr-btn-sec" style={{ marginTop: 12 }} onClick={() => setPagando(null)}>Cerrar</button>
          </div>
        </div>
      )}
    </section>
  )
}

// Lo que más le conviene al alumno: hacerse miembro (incluye el Asistente HCD) o tomar un curso del Campus.
function Impulso({ conMembresia, cursos, inscripciones, onVerMembresia }) {
  const inscritos = new Set((inscripciones || []).map(i => i.autogestivo_id))
  const recomendado = (cursos || []).find(c => !inscritos.has(c.id) && c.precio !== null && c.precio !== undefined) || (cursos || []).find(c => !inscritos.has(c.id))
  return (
    <section className="imp" aria-label="Recomendado para ti">
      {!conMembresia && (
        <article className="imp-miembro">
          <span className="imp-etiqueta">Membresía HCD</span>
          <h2 className="imp-titulo">Hazte miembro y aprende con tu propio asistente</h2>
          <ul className="imp-lista">
            <li>Asistente HCD con IA sin límite: te recuerda exámenes, descarga tus constancias y resuelve tus dudas</li>
            <li>Descarga ilimitada de tus constancias en PDF</li>
            <li>Tokens de regalo cada mes para canjear</li>
          </ul>
          <button type="button" className="imp-btn" onClick={onVerMembresia}>Conoce los planes</button>
        </article>
      )}
      <article className={`imp-campus cr-vidrio-fuerte${conMembresia ? ' imp-ancho' : ''}`}>
        <span className="imp-etiqueta imp-etiqueta-clara">Campus en línea</span>
        <h2 className="cr-titulo" style={{ fontSize: 22, margin: 0 }}>{recomendado ? `Te recomendamos: ${recomendado.titulo}` : 'Toma un curso a tu ritmo'}</h2>
        <p className="cr-suave" style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>
          {recomendado?.subtitulo || 'Videos, manuales, actividades, un caso resuelto y constancia con QR al aprobar el examen.'}
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 'auto' }}>
          {recomendado && <a className="cr-btn" href={`/campus/${recomendado.slug || recomendado.id}`}>Ver el curso</a>}
          <a className="cr-btn-sec" href="/campus">Todos los cursos</a>
        </div>
      </article>
    </section>
  )
}
