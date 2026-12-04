import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { PantallaCristal } from '../components/Cristal.jsx'
import './campus.css'

const WA = '522223549353'
const MOD = { online: 'En línea', zoom: 'En línea', presencial: 'Presencial', hibrido: 'Híbrido' }
const dinero = n => '$' + Number(n || 0).toLocaleString('es-MX', { maximumFractionDigits: 0 })
const wa = texto => `https://wa.me/${WA}?text=${encodeURIComponent(texto)}`

export default function Campus() {
  const [proximos, setProximos] = useState(null)
  const [cursos, setCursos] = useState(null)
  const [busca, setBusca] = useState('')
  const [familia, setFamilia] = useState('todas')

  useEffect(() => {
    const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' })
    supabase.from('proximos_cursos').select('*').gte('fecha', hoy).order('fecha', { ascending: true }).then(({ data }) => {
      setProximos((data || []).filter(c => c.estado !== 'en_curso' && c.estado !== 'cerrado' && c.tipo_curso !== 'empresa' && c.mostrar_en !== 'empresa' && !c.empresa_id))
    })
    supabase.from('cursos').select('id, nombre, duracion, modalidad, descripcion, temario, dias, familia:familias(nombre, color)').eq('activo', true).eq('es_publico', true).order('nombre').then(({ data, error }) => {
      if (error) supabase.from('cursos').select('id, nombre, duracion, modalidad, descripcion, temario, dias').eq('activo', true).eq('es_publico', true).order('nombre').then(r => setCursos(r.data || []))
      else setCursos(data || [])
    })
  }, [])

  const familias = useMemo(() => [...new Set((cursos || []).map(c => c.familia?.nombre).filter(Boolean))].sort(), [cursos])
  const filtrados = useMemo(() => {
    const n = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    const q = n(busca.trim())
    return (cursos || []).filter(c => (familia === 'todas' || c.familia?.nombre === familia) && (!q || n(c.nombre + ' ' + (c.descripcion || '') + ' ' + (c.temario || '')).includes(q)))
  }, [cursos, busca, familia])

  return (
    <PantallaCristal subtitulo="Campus" extraDerecha={<a href="/estudiante/acceso" className="cr-btn-sec" style={{ borderRadius: 999 }}>Entrar</a>}>
      <div className="campus">
        <section className="campus-hero cr-vidrio">
          <div>
            <h1 className="cr-titulo" style={{ fontSize: 'clamp(34px,5vw,54px)', margin: 0 }}>Campus Hablando con Datos</h1>
            <p className="cr-suave" style={{ fontSize: 17, lineHeight: 1.55, margin: '12px 0 0', maxWidth: 620 }}>
              Cursos de calidad, Core Tools, auditoría y análisis de datos. Revisa las próximas fechas abiertas o explora el catálogo completo.
            </p>
          </div>
          <div className="campus-cifras">
            <div><strong>{proximos ? proximos.length : '—'}</strong><span>grupos abiertos</span></div>
            <div><strong>{cursos ? cursos.length : '—'}</strong><span>cursos en catálogo</span></div>
          </div>
        </section>

        <section aria-labelledby="campus-proximos">
          <div className="campus-cabeza">
            <h2 id="campus-proximos" className="cr-titulo" style={{ fontSize: 26, margin: 0 }}>Próximos grupos</h2>
            <span className="cr-suave" style={{ fontSize: 14 }}>Inscríbete o pide informes por WhatsApp.</span>
          </div>
          {proximos === null ? <div className="campus-esqueleto" /> : !proximos.length ? (
            <div className="cr-vidrio campus-vacio">Por ahora no hay grupos abiertos. Escríbenos y te avisamos de las siguientes fechas.
              <a className="cr-btn-sec" href={wa('Hola, me interesa saber las próximas fechas de sus cursos.')} target="_blank" rel="noopener noreferrer" style={{ marginTop: 12 }}>Avísenme por WhatsApp</a>
            </div>
          ) : (
            <div className="campus-proximos">
              {proximos.map(c => {
                const f = new Date(c.fecha + 'T12:00:00')
                const cupo = c.cupo_maximo ? Math.max(0, c.cupo_maximo - (c.cupo_ocupado || 0)) : null
                return (
                  <article key={c.id} className="campus-grupo cr-vidrio-fuerte">
                    <div className="campus-fecha" aria-hidden="true">
                      <span>{f.toLocaleDateString('es-MX', { month: 'short' }).replace('.', '')}</span>
                      <strong>{f.getDate()}</strong>
                    </div>
                    <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <h3 className="campus-grupo-titulo">{c.curso_nombre}</h3>
                      <div className="campus-meta">
                        <span>{f.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })}{c.hora ? ` · ${String(c.hora).slice(0, 5)} h` : ''}</span>
                        {c.modalidad && <span>{MOD[c.modalidad] || c.modalidad}</span>}
                        <span>{c.tipo_costo === 'sin_costo' ? 'Sin costo' : c.precio ? `${dinero(c.precio)} por persona` : 'Precio a consultar'}</span>
                        {cupo !== null && <span>{cupo ? `${cupo} lugares` : 'Cupo lleno'}</span>}
                      </div>
                      {c.codigo_promo && <span className="cr-chip" style={{ alignSelf: 'flex-start' }}>Código {c.codigo_promo}</span>}
                      <div className="campus-acciones">
                        <a className="cr-btn" href="/estudiante/acceso">Inscribirme</a>
                        <a className="cr-btn-sec" href={wa(`Hola, quiero informes del curso ${c.curso_nombre} del ${f.toLocaleDateString('es-MX', { day: 'numeric', month: 'long' })}.`)} target="_blank" rel="noopener noreferrer">Pedir informes</a>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </section>

        <section aria-labelledby="campus-catalogo">
          <div className="campus-cabeza">
            <h2 id="campus-catalogo" className="cr-titulo" style={{ fontSize: 26, margin: 0 }}>Catálogo de cursos</h2>
            <div className="campus-filtros">
              <label className="campus-oculto" htmlFor="campus-busca">Buscar curso</label>
              <input id="campus-busca" className="cr-campo" placeholder="Buscar: AMEF, ISO 9001, Excel…" value={busca} onChange={e => setBusca(e.target.value)} />
              {familias.length > 0 && (
                <select className="cr-campo" aria-label="Filtrar por área" value={familia} onChange={e => setFamilia(e.target.value)} style={{ maxWidth: 220 }}>
                  <option value="todas">Todas las áreas</option>
                  {familias.map(f => <option key={f} value={f}>{f}</option>)}
                </select>
              )}
            </div>
          </div>
          {cursos === null ? <div className="campus-esqueleto" /> : !filtrados.length ? (
            <div className="cr-vidrio campus-vacio">No encontramos cursos con “{busca}”. Prueba con otra palabra o escríbenos.</div>
          ) : (
            <div className="campus-catalogo">
              {filtrados.map(c => (
                <article key={c.id} className="campus-curso cr-vidrio-fuerte">
                  {c.familia?.nombre && <span className="campus-familia"><i style={{ background: c.familia.color || '#8B1A1A' }} />{c.familia.nombre}</span>}
                  <h3 className="campus-curso-titulo">{c.nombre}</h3>
                  <div className="campus-meta">
                    {c.duracion ? <span>{c.duracion} horas</span> : null}
                    {c.dias ? <span>{c.dias} {Number(c.dias) === 1 ? 'día' : 'días'}</span> : null}
                    {c.modalidad && <span>{MOD[c.modalidad] || c.modalidad}</span>}
                  </div>
                  {c.descripcion && <p className="cr-suave campus-desc">{c.descripcion}</p>}
                  {c.temario && (
                    <details className="campus-temario">
                      <summary>Ver temario</summary>
                      <p>{c.temario}</p>
                    </details>
                  )}
                  <a className="cr-btn-sec" style={{ marginTop: 'auto', alignSelf: 'flex-start' }} href={wa(`Hola, quiero informes del curso ${c.nombre}.`)} target="_blank" rel="noopener noreferrer">Pedir informes</a>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </PantallaCristal>
  )
}
