import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { miPosicion, NOMBRE_MES } from '../../lib/ranking'
import { subirFotoPerfil, verseEnRanking } from '../../lib/sesion'
import { Avatar, RankingCampus } from '../../sitio/RankingCampus.jsx'
import '../../sitio/sitio.css'
import './perfil.css'

// Tarjeta del alumno: su foto, su lugar en el ranking del mes y el top 5. Hace sentir que compite.
export default function PerfilCompetencia({ estudiante, onActualizado }) {
  const [pos, setPos] = useState(undefined)
  const [subiendo, setSubiendo] = useState(false)
  const [visible, setVisible] = useState(estudiante.ranking_visible !== false)
  const archivo = useRef(null)

  useEffect(() => {
    miPosicion(estudiante.id, 'mes').then(setPos)
    // foto y preferencia actuales
    supabase.from('participantes').select('foto_url, ranking_visible').eq('id', estudiante.id).maybeSingle()
      .then(({ data }) => { if (data) { setVisible(data.ranking_visible !== false); if (data.foto_url !== estudiante.foto_url) onActualizado?.({ foto_url: data.foto_url }) } })
      .catch(() => {})
  }, [estudiante.id]) // eslint-disable-line react-hooks/exhaustive-deps

  async function elegir(e) {
    const f = e.target.files?.[0]; e.target.value = ''
    if (!f) return
    setSubiendo(true)
    const r = await subirFotoPerfil(f)
    setSubiendo(false)
    if (r.ok) onActualizado?.({ foto_url: r.foto_url })
    else alert(r.error || 'No se pudo subir la foto.')
  }
  async function alternar() {
    const n = !visible; setVisible(n)
    const r = await verseEnRanking(n)
    if (!r.ok) { setVisible(!n); alert(r.error || 'No se pudo guardar.') }
  }

  const mes = NOMBRE_MES(0)
  return (
    <section className="pcx" aria-label="Tu lugar en el Campus">
      <div className="pcx-yo">
        <button type="button" className="pcx-foto" onClick={() => archivo.current?.click()} aria-label="Cambiar mi foto de perfil" disabled={subiendo}>
          <Avatar nombre={estudiante.nombre} foto={estudiante.foto_url} tam={92} />
          <span>{subiendo ? 'Subiendo…' : estudiante.foto_url ? 'Cambiar foto' : 'Subir foto'}</span>
        </button>
        <input ref={archivo} type="file" accept="image/*" hidden onChange={elegir} />
        <div className="pcx-datos">
          <span className="rk-etq">Ranking de {mes}</span>
          {pos === undefined ? <strong className="pcx-pos">…</strong>
            : pos?.posicion ? <strong className="pcx-pos">Lugar #{pos.posicion}<small> de {pos.total}</small></strong>
            : <strong className="pcx-pos pcx-pos-sin">Aún sin lugar</strong>}
          <p>{pos?.posicion
            ? pos.posicion === 1 ? `¡Vas en primer lugar con ${pos.puntos} puntos! Sigue así para ser el Alumno del mes.` : `Llevas ${pos.puntos} puntos. Cada lección suma 10 y cada constancia 100.`
            : 'Termina una lección del Campus y entra al ranking: 10 puntos por lección y 100 por constancia.'}</p>
          <div className="pcx-acc">
            <Link to="/campus" className="pcx-btn">Sumar puntos</Link>
            <Link to="/ranking" className="pcx-liga">Ver ranking completo →</Link>
          </div>
          <label className="pcx-check"><input type="checkbox" checked={visible} onChange={alternar} /> Aparecer en el ranking público</label>
        </div>
      </div>
      <div className="pcx-top"><RankingCampus limite={5} compacto resaltar={estudiante.id} /></div>
    </section>
  )
}
