import './cinta.css'
// Hámster karateca de HCD con la cinta (y la banda de la cabeza) del color del nivel.
// La imagen base trae la cinta en gris; encima se pinta el color con una máscara y se le devuelve el sombreado.
export function Karateka({ color = '#f4f1ea', tamano = 120, sinCinta = false, animado = false }) {
  const c = sinCinta ? '#d9d3d5' : color
  const blanca = !sinCinta && ['#f4f1ea', '#ffffff', '#fff', '#fafafa'].includes(String(color).toLowerCase())
  const mascara = { WebkitMaskImage: 'url(/marca/hamster-cinta-mascara.webp)', maskImage: 'url(/marca/hamster-cinta-mascara.webp)', WebkitMaskSize: '100% 100%', maskSize: '100% 100%' }
  return (
    <span className={`hamster${animado ? ' hamster-animado' : ''}`} style={{ width: tamano, height: tamano }} role="img"
      aria-label={sinCinta ? 'Hámster karateca, todavía sin cinta' : 'Hámster karateca con su cinta'}>
      <img src="/marca/hamster-base.webp" alt="" width={tamano} height={tamano} draggable="false" />
      <span className="hamster-cinta" style={{ ...mascara, background: blanca ? '#fbfaf6' : c }} />
      <img className="hamster-sombra" src="/marca/hamster-cinta-sombra.webp" alt="" width={tamano} height={tamano} draggable="false" style={{ opacity: blanca ? 0.55 : isOscuro(c) ? 0.35 : 0.9 }} />
    </span>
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
      <div className="cinta-figura"><Karateka color={actual?.color || '#f4f1ea'} sinCinta={!actual} tamano={132} animado /></div>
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
