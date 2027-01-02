import { useEffect, useState } from 'react'
import { ranking, NOMBRE_MES, iniciales } from '../lib/ranking'
import './sitio.css'

export function Avatar({ nombre, foto, tam = 44 }) {
  return foto
    ? <img className="rk-avatar" src={foto} alt="" width={tam} height={tam} style={{ width: tam, height: tam }} loading="lazy" />
    : <span className="rk-avatar rk-avatar-ini" style={{ width: tam, height: tam, fontSize: tam * 0.38 }} aria-hidden="true">{iniciales(nombre)}</span>
}

export function Cinta({ cinta }) {
  if (!cinta) return <span className="rk-cinta rk-cinta-nada">Sin cinta aún</span>
  return <span className="rk-cinta"><i style={{ background: cinta.color }} aria-hidden="true" />{cinta.nombre}</span>
}

// Alumno del mes: el primero del mes pasado; si aún no hay, el líder de este mes
export function AlumnoDelMes({ oscuro = false }) {
  const [d, setD] = useState(null)
  useEffect(() => {
    (async () => {
      const previo = await ranking('mes_anterior', 1)
      if (previo.lista[0]) return setD({ a: previo.lista[0], mes: NOMBRE_MES(-1), cerrado: true })
      const actual = await ranking('mes', 1)
      setD(actual.lista[0] ? { a: actual.lista[0], mes: NOMBRE_MES(0), cerrado: false } : { vacio: true, sinSQL: actual.sinSQL })
    })()
  }, [])
  if (!d) return <div className={`rk-mes${oscuro ? ' rk-oscuro' : ''}`} aria-busy="true"><div className="rk-mes-cargando" /></div>
  if (d.vacio) return (
    <div className={`rk-mes${oscuro ? ' rk-oscuro' : ''}`}>
      <span className="rk-etq">Alumno del mes</span>
      <h3>¿Serás el primero?</h3>
      <p>Termina lecciones del Campus y gana constancias: cada lección da 10 puntos y cada constancia 100.</p>
    </div>
  )
  return (
    <div className={`rk-mes${oscuro ? ' rk-oscuro' : ''}`}>
      <span className="rk-etq">{d.cerrado ? `Alumno del mes · ${d.mes}` : `Va ganando ${d.mes}`}</span>
      <div className="rk-mes-cuerpo">
        <div className="rk-corona"><Avatar nombre={d.a.nombre} foto={d.a.foto_url} tam={84} /><span className="rk-corona-icono" aria-hidden="true">👑</span></div>
        <div>
          <h3>{d.a.nombre}</h3>
          <Cinta cinta={d.a.cinta} />
          <p><b>{d.a.puntos.toLocaleString('es-MX')}</b> puntos · {d.a.lecciones} lecciones · {d.a.constancias} constancia(s)</p>
        </div>
      </div>
    </div>
  )
}

export function TablaRanking({ lista, resaltar, compacto = false }) {
  if (!lista.length) return <p className="rk-vacio">Aún no hay alumnos en el ranking de este periodo. ¡Empieza una lección y aparece aquí!</p>
  return (
    <ol className={`rk-lista${compacto ? ' rk-compacto' : ''}`}>
      {lista.map(r => (
        <li key={r.participante_id} className={`${r.posicion <= 3 ? `rk-top rk-top${r.posicion}` : ''}${resaltar === r.participante_id ? ' rk-yo' : ''}`}>
          <span className="rk-pos" aria-label={`Lugar ${r.posicion}`}>{r.posicion <= 3 ? ['🥇', '🥈', '🥉'][r.posicion - 1] : r.posicion}</span>
          <Avatar nombre={r.nombre} foto={r.foto_url} tam={compacto ? 36 : 44} />
          <span className="rk-nombre"><b>{r.nombre}{resaltar === r.participante_id ? ' (tú)' : ''}</b>{!compacto && <Cinta cinta={r.cinta} />}</span>
          <span className="rk-pts"><b>{r.puntos.toLocaleString('es-MX')}</b><small>pts</small></span>
        </li>
      ))}
    </ol>
  )
}

// Bloque completo con selector de periodo (lo usan el sitio, la página de ranking y el portal del alumno)
export function RankingCampus({ limite = 10, resaltar, compacto = false, titulo = true }) {
  const [periodo, setPeriodo] = useState('mes')
  const [r, setR] = useState(null)
  useEffect(() => { setR(null); ranking(periodo, limite).then(setR) }, [periodo, limite])
  return (
    <div className="rk">
      <div className="rk-cab">
        {titulo && <h3>Ranking del Campus</h3>}
        <div className="rk-seg" role="tablist" aria-label="Periodo">
          {[['mes', `${NOMBRE_MES(0).replace(/^./, c => c.toUpperCase())}`], ['total', 'Histórico']].map(([k, t]) => (
            <button key={k} role="tab" aria-selected={periodo === k} className={periodo === k ? 'rk-seg-on' : ''} onClick={() => setPeriodo(k)}>{t}</button>
          ))}
        </div>
      </div>
      {!r ? <div className="rk-cargando" aria-busy="true" /> : <TablaRanking lista={r.lista} resaltar={resaltar} compacto={compacto} />}
    </div>
  )
}
