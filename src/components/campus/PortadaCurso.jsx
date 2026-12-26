import './portada.css'

// Portada con la imagen corporativa de HCD. Si el curso no tiene imagen, se arma sola con
// el estilo elegido; si tiene, se le pone el mismo marco de marca para que todo el catálogo combine.
export const ESTILOS_PORTADA = [
  ['guinda', 'Guinda'],
  ['tinta', 'Tinta y oro'],
  ['claro', 'Claro'],
  ['equipo', 'Foto del equipo HCD'],
]

export function tamanoTitulo(titulo = '') {
  const n = String(titulo).length
  return n <= 16 ? 'pc-t-xl' : n <= 32 ? 'pc-t-l' : n <= 56 ? 'pc-t-m' : 'pc-t-s'
}

export default function PortadaCurso({ curso, nivel = true, titulo = true, className = '' }) {
  const estilo = curso?.imagen_url ? 'imagen' : (curso?.portada_estilo || 'guinda')
  const fondo = curso?.imagen_url ? { backgroundImage: `url("${encodeURI(curso.imagen_url)}")` } : undefined
  return (
    <div className={`pc pc-${estilo} ${className}`} style={fondo}>
      {estilo !== 'imagen' && <span className="pc-deco" aria-hidden="true"><i /><i /><i /></span>}
      <span className="pc-marca"><img src="/marca/logo-hcd-marca.webp" alt="" width="18" height="18" />Campus HCD</span>
      {nivel && curso?.nivel && <span className="pc-nivel">{curso.nivel}</span>}
      {titulo && <span className={`pc-titulo ${tamanoTitulo(curso?.titulo)}`} aria-hidden="true">{curso?.titulo}</span>}
    </div>
  )
}
