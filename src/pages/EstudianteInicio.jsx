import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { cargarNiveles, calcularCinta } from '../lib/cintas'
import { listarAutogestivos, progresoDe, duracionTexto } from '../lib/autogestivos'
import { TarjetaCinta } from '../components/Cinta.jsx'
import './estudiante.css'

const hoyISO = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' })
const MOD = { online: 'En línea', zoom: 'En línea (Zoom)', presencial: 'Presencial', hibrido: 'Híbrido' }

// Parte superior del panel del estudiante: próximo curso, cinta y cursos autogestivos.
export default function PanelInicioEstudiante({ estudiante, certificados, conMembresia }) {
  const [proximo, setProximo] = useState(undefined) // undefined = cargando, null = no hay
  const [niveles, setNiveles] = useState(null)
  const [autos, setAutos] = useState(null)
  const [progreso, setProgreso] = useState({})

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
    listarAutogestivos().then(r => vivo && setAutos(r.lista)).catch(() => vivo && setAutos([]))
    progresoDe(estudiante.id).then(p => vivo && setProgreso(p)).catch(() => {})
    return () => { vivo = false }
  }, [estudiante.id, certificados])

  const cinta = niveles ? calcularCinta((certificados || []).map(c => c.nombre_curso), niveles) : null

  return (
    <div className="est-inicio">
      <div className="est-inicio-fila">
        <ProximoCurso proximo={proximo} />
        {cinta ? <TarjetaCinta info={cinta} niveles={niveles} /> : <div className="cr-vidrio-fuerte est-hueco" />}
      </div>
      <Autogestivos lista={autos} progreso={progreso} conMembresia={conMembresia} />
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

function Autogestivos({ lista, progreso, conMembresia }) {
  if (lista === null) return null
  return (
    <section aria-label="Cursos autogestivos">
      <div className="est-seccion-cabeza">
        <h2 className="cr-titulo" style={{ fontSize: 22, margin: 0 }}>Cursos autogestivos</h2>
        <span className="cr-suave" style={{ fontSize: 14 }}>Aprende a tu ritmo, con videos y examen final.</span>
      </div>
      {!lista.length ? (
        <div className="cr-vidrio est-vacio">Muy pronto tendrás aquí cursos en video para avanzar a tu ritmo.</div>
      ) : (
        <div className="est-autos">
          {lista.map(c => {
            const total = (c.lecciones || []).length
            const hechas = progreso[c.id]?.size || 0
            const pct = total ? Math.round((hechas / total) * 100) : 0
            const bloqueado = c.solo_membresia && !conMembresia
            return (
              <a key={c.id} href={bloqueado ? undefined : `/estudiante/curso/${c.id}`} className={`est-auto cr-vidrio-fuerte${bloqueado ? ' est-auto-bloq' : ''}`} aria-disabled={bloqueado || undefined}>
                <div className="est-auto-portada" style={c.imagen_url ? { backgroundImage: `url("${encodeURI(c.imagen_url)}")` } : undefined}>
                  {!c.imagen_url && <span aria-hidden="true">{(c.titulo || '?').slice(0, 1)}</span>}
                  {c.nivel && <span className="est-auto-nivel">{c.nivel}</span>}
                </div>
                <div className="est-auto-cuerpo">
                  <strong className="est-auto-titulo">{c.titulo}</strong>
                  <span className="cr-suave" style={{ fontSize: 13 }}>{total} {total === 1 ? 'lección' : 'lecciones'}{c.duracion_min ? ` · ${duracionTexto(c.duracion_min)}` : ''}</span>
                  {bloqueado
                    ? <span className="est-auto-estado">Incluido con membresía</span>
                    : <>
                        <span className="est-progreso-mini" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={`Avance de ${c.titulo}`}><span style={{ width: `${pct}%` }} /></span>
                        <span className="est-auto-estado">{pct === 100 ? 'Terminado' : pct ? `${pct}% · Continuar` : 'Empezar'}</span>
                      </>}
                </div>
              </a>
            )
          })}
        </div>
      )}
    </section>
  )
}
