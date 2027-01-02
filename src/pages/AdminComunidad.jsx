import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { hace } from '../lib/comunidad'
import './estudiante/comunidad.css'

// Moderación de la Comunidad: responder como consultor HCD, fijar, ocultar.
export default function AdminComunidad() {
  const [temas, setTemas] = useState(null)
  const [ver, setVer] = useState('abiertos')
  const [abierto, setAbierto] = useState(null)
  const [error, setError] = useState('')

  async function cargar() {
    let q = supabase.from('com_temas').select('*, autor:participantes(nombre, correo)').order('fijado', { ascending: false }).order('ultima_actividad', { ascending: false }).limit(100)
    if (ver === 'sin_responder') q = q.eq('respuestas', 0).eq('oculto', false)
    else if (ver === 'ocultos') q = q.eq('oculto', true)
    else q = q.eq('oculto', false)
    const { data, error: e } = await q
    if (e) { setError(/does not exist|schema cache/i.test(e.message) ? 'Falta correr sql_fase11_admin_marketing_comunidad.sql.' : e.message); setTemas([]); return }
    setTemas(data || [])
  }
  useEffect(() => { cargar() }, [ver])

  async function cambiar(t, datos) { await supabase.from('com_temas').update(datos).eq('id', t.id); cargar() }

  if (abierto) return <DetalleAdmin tema={abierto} onVolver={() => { setAbierto(null); cargar() }} />
  return (
    <div className="co">
      <div className="co-barra">
        <div><h1 className="cr-titulo" style={{ fontSize: 26, margin: 0 }}>Comunidad de alumnos</h1><p className="cr-suave" style={{ margin: '4px 0 0', fontSize: 14 }}>Responde como consultor HCD, fija las mejores preguntas y oculta lo que no debe estar.</p></div>
        <div className="co-chips">{[['abiertos', 'Publicadas'], ['sin_responder', 'Sin responder'], ['ocultos', 'Ocultas']].map(([k, t]) => <button key={k} className={ver === k ? 'co-chip co-chip-on' : 'co-chip'} onClick={() => setVer(k)}>{t}</button>)}</div>
      </div>
      {error && <div className="co-vacio">{error}</div>}
      {!temas ? <div className="co-cargando" /> : !temas.length && !error ? <div className="co-vacio">No hay temas aquí.</div> : (
        <ul className="co-lista">
          {temas.map(t => (
            <li key={t.id} className="co-tema" style={{ cursor: 'default' }}>
              <div className="co-votos"><b>{t.votos}</b><small>me sirvió</small></div>
              <div className="co-tema-cuerpo">
                <div className="co-meta">{t.fijado && <span className="co-pill co-pill-fijo">Fijado</span>}{t.resuelto && <span className="co-pill co-pill-ok">Resuelta</span>}<span className="co-pill">{t.etiqueta}</span></div>
                <h3>{t.titulo}</h3>
                <p>{t.cuerpo}</p>
                <div className="co-autor"><span>{t.autor?.nombre} · {t.autor?.correo} · {hace(t.created_at)}</span></div>
                <div className="co-acc-izq">
                  <button className="co-btn" onClick={() => setAbierto(t)}>Ver y responder ({t.respuestas})</button>
                  <button className="co-liga" onClick={() => cambiar(t, { fijado: !t.fijado })}>{t.fijado ? 'Desfijar' : 'Fijar arriba'}</button>
                  <button className="co-liga co-peligro" onClick={() => cambiar(t, { oculto: !t.oculto })}>{t.oculto ? 'Volver a publicar' : 'Ocultar'}</button>
                </div>
              </div>
              <div className={`co-resp${t.respuestas ? '' : ' co-resp-cero'}`}><b>{t.respuestas}</b><small>resp.</small></div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function DetalleAdmin({ tema, onVolver }) {
  const [resps, setResps] = useState([])
  const [texto, setTexto] = useState('')
  const [firma, setFirma] = useState(() => localStorage.getItem('hcd_firma_comunidad') || 'Consultor HCD')
  async function cargar() {
    const { data } = await supabase.from('com_respuestas').select('*, autor:participantes(nombre)').eq('tema_id', tema.id).order('created_at')
    setResps(data || [])
  }
  useEffect(() => { cargar() }, [tema.id])
  async function responder(e) {
    e.preventDefault(); if (!texto.trim()) return
    localStorage.setItem('hcd_firma_comunidad', firma)
    const { error } = await supabase.from('com_respuestas').insert({ tema_id: tema.id, autor_hcd: firma.trim() || 'Consultor HCD', cuerpo: texto.trim() })
    if (error) { alert(error.message); return }
    setTexto(''); cargar()
  }
  async function ocultar(r) { await supabase.from('com_respuestas').update({ oculto: !r.oculto }).eq('id', r.id); cargar() }
  return (
    <div className="co">
      <button className="co-volver" onClick={onVolver}>← Comunidad</button>
      <article className="co-detalle"><h2>{tema.titulo}</h2><div className="co-autor">{tema.autor?.nombre} · {hace(tema.created_at)}</div><p className="co-texto">{tema.cuerpo}</p></article>
      <ul className="co-respuestas">
        {resps.map(r => (
          <li key={r.id} className={`${r.autor_hcd ? 'co-hcd' : ''}${r.id === tema.mejor_respuesta_id ? ' co-mejor' : ''}`} style={r.oculto ? { opacity: .5 } : undefined}>
            <div className="co-autor"><b>{r.autor_hcd || r.autor?.nombre}</b>{r.autor_hcd && <span className="co-pill co-pill-hcd">Consultor HCD</span>} · {hace(r.created_at)} · 👍 {r.votos}</div>
            <p className="co-texto">{r.cuerpo}</p>
            <div className="co-acc-izq"><button className="co-liga co-peligro" onClick={() => ocultar(r)}>{r.oculto ? 'Volver a publicar' : 'Ocultar'}</button></div>
          </li>
        ))}
      </ul>
      <form className="co-responder" onSubmit={responder}>
        <label>Firmar como<input className="cr-campo" value={firma} onChange={e => setFirma(e.target.value)} maxLength={60} /></label>
        <label>Respuesta oficial<textarea className="cr-campo" rows={4} value={texto} onChange={e => setTexto(e.target.value)} /></label>
        <div className="co-acc"><button className="co-btn" type="submit">Responder como HCD</button></div>
      </form>
    </div>
  )
}
