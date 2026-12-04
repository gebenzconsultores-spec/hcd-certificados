// Muñequito con gi y la cinta del nivel. SVG con trazos planos, sin dependencias.
export function Karateka({ color = '#f4f1ea', tamano = 120, sinCinta = false }) {
  const oscuro = isOscuro(color)
  const borde = oscuro || color.toLowerCase() === '#f4f1ea' ? '#cdbfc3' : 'none'
  return (
    <svg width={tamano} height={tamano * 1.15} viewBox="0 0 120 138" role="img" aria-label={sinCinta ? 'Muñequito sin cinta todavía' : 'Muñequito con su cinta'}>
      {/* sombra */}
      <ellipse cx="60" cy="131" rx="30" ry="5" fill="rgba(31,20,24,.12)" />
      {/* piernas */}
      <path d="M46 96 L40 128 L52 128 L58 100 Z" fill="#ffffff" stroke="#d9ccd0" strokeWidth="1.5" />
      <path d="M74 96 L80 128 L68 128 L62 100 Z" fill="#ffffff" stroke="#d9ccd0" strokeWidth="1.5" />
      <rect x="38" y="125" width="15" height="6" rx="3" fill="#e9c9a8" />
      <rect x="67" y="125" width="15" height="6" rx="3" fill="#e9c9a8" />
      {/* brazos en guardia */}
      <path d="M38 50 Q22 62 28 80" fill="none" stroke="#ffffff" strokeWidth="12" strokeLinecap="round" />
      <path d="M38 50 Q22 62 28 80" fill="none" stroke="#d9ccd0" strokeWidth="1.5" strokeLinecap="round" opacity=".7" />
      <path d="M82 50 Q100 54 98 34" fill="none" stroke="#ffffff" strokeWidth="12" strokeLinecap="round" />
      <path d="M82 50 Q100 54 98 34" fill="none" stroke="#d9ccd0" strokeWidth="1.5" strokeLinecap="round" opacity=".7" />
      <circle cx="28" cy="82" r="6.5" fill="#e9c9a8" />
      <circle cx="98" cy="31" r="6.5" fill="#e9c9a8" />
      {/* torso (gi) */}
      <path d="M38 44 Q60 36 82 44 L80 100 Q60 104 40 100 Z" fill="#ffffff" stroke="#d9ccd0" strokeWidth="1.5" />
      {/* solapas */}
      <path d="M50 42 L62 74 L70 42" fill="none" stroke="#d9ccd0" strokeWidth="2" />
      {/* cinta */}
      {!sinCinta && (
        <g>
          <rect x="39" y="80" width="42" height="9" rx="2" fill={color} stroke={borde} strokeWidth="1" />
          <path d="M58 84 L52 102 L57 103 L61 88 Z" fill={color} stroke={borde} strokeWidth="1" />
          <path d="M62 84 L70 101 L74 99 L65 86 Z" fill={color} stroke={borde} strokeWidth="1" />
          <rect x="56" y="79" width="8" height="11" rx="2" fill={color} stroke={borde} strokeWidth="1" />
        </g>
      )}
      {/* cabeza */}
      <circle cx="60" cy="24" r="15" fill="#e9c9a8" />
      <path d="M45 22 Q47 8 60 8 Q74 8 75 22 Q68 15 60 16 Q51 15 45 22 Z" fill="#2b1d1f" />
      <circle cx="54.5" cy="25" r="1.8" fill="#2b1d1f" />
      <circle cx="65.5" cy="25" r="1.8" fill="#2b1d1f" />
      <path d="M55 31 Q60 34 65 31" fill="none" stroke="#2b1d1f" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

function isOscuro(hex) {
  const h = String(hex).replace('#', '')
  if (h.length !== 6) return false
  const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16)
  return (0.299 * r + 0.587 * g + 0.114 * b) < 70
}

// Tarjeta del nivel del alumno: muñequito + cinta + avance a la siguiente.
export function TarjetaCinta({ info, niveles }) {
  if (!info) return null
  const { actual, siguiente, falta, nCursos } = info
  const pct = Math.round((falta?.avance || (siguiente ? 0 : 1)) * 100)
  return (
    <section className="cinta-tarjeta cr-vidrio-fuerte" aria-label="Tu nivel">
      <div className="cinta-figura"><Karateka color={actual?.color || '#f4f1ea'} sinCinta={!actual} tamano={110} /></div>
      <div className="cinta-texto">
        <span className="cr-suave" style={{ fontSize: 13 }}>Tu nivel</span>
        <h2 className="cr-titulo" style={{ fontSize: 26, margin: '2px 0 4px' }}>{actual ? actual.nombre : 'Aún sin cinta'}</h2>
        <p className="cr-suave" style={{ margin: 0, fontSize: 14 }}>
          {actual ? actual.descripcion : 'Aprueba tu primer curso para obtener la cinta blanca.'} {nCursos ? `Llevas ${nCursos} ${nCursos === 1 ? 'curso aprobado' : 'cursos aprobados'}.` : ''}
        </p>
        {siguiente ? (
          <div style={{ marginTop: 12 }}>
            <div className="cinta-siguiente">
              <span>Siguiente: <strong>{siguiente.nombre}</strong></span>
              <span className="cr-suave">{textoFalta(falta)}</span>
            </div>
            <div className="cinta-pista" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={`Avance a ${siguiente.nombre}`}>
              <span style={{ width: `${pct}%`, background: siguiente.color === '#f4f1ea' ? '#cdbfc3' : siguiente.color }} />
            </div>
          </div>
        ) : <p style={{ margin: '12px 0 0', fontWeight: 700 }}>Alcanzaste el nivel más alto. ¡Felicidades!</p>}
        <ol className="cinta-escala" aria-label="Todas las cintas">
          {[...niveles].sort((a, b) => a.orden - b.orden).map(nv => (
            <li key={nv.orden} title={nv.nombre} className={actual && nv.orden <= actual.orden ? 'cinta-lograda' : ''}>
              <span style={{ background: nv.color }} />
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

function textoFalta(falta) {
  if (!falta) return ''
  const partes = []
  if (falta.cursos > 0) partes.push(`${falta.cursos} ${falta.cursos === 1 ? 'curso más' : 'cursos más'}`)
  if (falta.requisitos.length) partes.push(`te falta: ${falta.requisitos.join(', ')}`)
  return partes.join(' · ')
}
