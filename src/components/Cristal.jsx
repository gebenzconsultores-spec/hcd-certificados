import { useEffect, useState } from 'react'

// ── Tema claro / oscuro ─────────────────────────────────────────────
// Se guarda la preferencia de esta persona en el navegador (si se puede);
// si no hay preferencia, se respeta la del sistema operativo.
const CLAVE_TEMA = 'hcd_tema'

function temaInicial() {
  try {
    const guardado = localStorage.getItem(CLAVE_TEMA)
    if (guardado === 'oscuro' || guardado === 'claro') return guardado
  } catch (_) {}
  try {
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) return 'oscuro'
  } catch (_) {}
  return 'claro'
}

export function useTema() {
  const [tema, setTema] = useState(temaInicial)
  useEffect(() => {
    document.documentElement.dataset.tema = tema
    return () => { delete document.documentElement.dataset.tema }
  }, [tema])
  function alternar() {
    setTema(t => {
      const nuevo = t === 'oscuro' ? 'claro' : 'oscuro'
      try { localStorage.setItem(CLAVE_TEMA, nuevo) } catch (_) {}
      return nuevo
    })
  }
  return { tema, alternar }
}

export function BotonTema({ tema, alternar }) {
  const oscuro = tema === 'oscuro'
  return (
    <button type="button" onClick={alternar} className="cr-btn-sec cr-vidrio"
      aria-label={oscuro ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
      style={{ borderRadius: 999, minHeight: 44 }}>
      {oscuro ? <IconoSol /> : <IconoLuna />}
      <span>{oscuro ? 'Modo claro' : 'Modo oscuro'}</span>
    </button>
  )
}

export function Marca({ subtitulo, href = '/' }) {
  return (
    <a href={href} className="cr-marca">
      <span className="cr-marca-icono" aria-hidden="true"><img src="/marca/logo-hcd-marca.webp" alt="" width="26" height="26" /></span>
      <span style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.15 }}>
        <span>Hablando con Datos</span>
        {subtitulo && <span className="cr-suave" style={{ fontSize: 12, fontWeight: 500 }}>{subtitulo}</span>}
      </span>
    </a>
  )
}

// Pantalla pública con fondo de cristal, marca arriba a la izquierda y botón de tema.
export function PantallaCristal({ children, subtitulo, extraDerecha }) {
  const { tema, alternar } = useTema()
  return (
    <div className="cr-fondo" style={{ display: 'flex', flexDirection: 'column' }}>
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', padding: '20px clamp(16px,4vw,48px)' }}>
        <Marca subtitulo={subtitulo} />
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          {extraDerecha}
          <BotonTema tema={tema} alternar={alternar} />
        </div>
      </header>
      <main style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '12px clamp(16px,4vw,48px) 48px' }}>
        {children}
      </main>
    </div>
  )
}

// Campo de contraseña con botón para mostrarla
export function CampoClave({ id, value, onChange, onEnter, placeholder = '••••••••', autoComplete = 'current-password' }) {
  const [ver, setVer] = useState(false)
  return (
    <div style={{ position: 'relative' }}>
      <input id={id} type={ver ? 'text' : 'password'} className="cr-campo" value={value} autoComplete={autoComplete}
        onChange={e => onChange(e.target.value)} placeholder={placeholder} style={{ paddingRight: 52 }}
        onKeyDown={e => { if (e.key === 'Enter' && onEnter) onEnter() }} />
      <button type="button" onClick={() => setVer(v => !v)} aria-label={ver ? 'Ocultar contraseña' : 'Mostrar contraseña'}
        style={{ position: 'absolute', right: 4, top: '50%', transform: 'translateY(-50%)', width: 44, height: 44, border: 'none', background: 'none', color: 'var(--cr-suave)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {ver ? <IconoOjoCerrado /> : <IconoOjo />}
      </button>
    </div>
  )
}

// ── Íconos de trazo (sin emojis) ──
const trazo = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }
export const IconoSol = () => <svg {...trazo}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
export const IconoLuna = () => <svg {...trazo}><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
export const IconoOjo = () => <svg {...trazo}><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>
export const IconoOjoCerrado = () => <svg {...trazo}><path d="M17.9 17.9A10.1 10.1 0 0 1 12 20c-7 0-11-8-11-8a18.5 18.5 0 0 1 5.1-5.9M9.9 4.2A9.1 9.1 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.2 3.2M1 1l22 22" /><path d="M14.1 14.1a3 3 0 1 1-4.2-4.2" /></svg>
export const IconoClip = () => <svg {...trazo} width="20" height="20"><path d="M21 12.5l-8.5 8.5a5 5 0 0 1-7-7L14 5.5a3.5 3.5 0 0 1 5 5L10.5 19a2 2 0 0 1-3-3L15 8.5" /></svg>
export const IconoArchivo = () => <svg {...trazo}><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" /><path d="M14 3v6h6" /></svg>
export const IconoChispa = () => <svg {...trazo}><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" /><path d="M19 17l.8 2.2L22 20l-2.2.8L19 23l-.8-2.2L16 20l2.2-.8z" /></svg>
export const IconoCerrar = () => <svg {...trazo}><path d="M18 6L6 18M6 6l12 12" /></svg>
export const IconoEnviar = () => <svg {...trazo}><path d="M22 2L11 13" /><path d="M22 2l-7 20-4-9-9-4z" /></svg>

// ── Layout de acceso: tarjeta de bienvenida + tarjeta de formulario ──
const ACCESOS = [
  { ruta: '/estudiante/acceso', etiqueta: 'Estudiante' },
  { ruta: '/empresa/acceso', etiqueta: 'Empresa' },
  { ruta: '/login', etiqueta: 'Admin' },
]
export function AccesoCristal({ actual, children, ancho }) {
  return (
    <PantallaCristal subtitulo="Certificados">
      <div className="cr-acceso">
        <section className="cr-acceso-hero cr-vidrio" aria-label="Presentación">
          <h1 className="cr-titulo" style={{ fontSize: 'clamp(36px,4vw,48px)', margin: 0 }}>Tu capacitación, certificada y verificable.</h1>
          <p className="cr-suave" style={{ fontSize: 17, lineHeight: 1.55, margin: 0 }}>
            Consulta tus constancias, presenta exámenes y pídele al Asistente HCD lo que necesites: subir tu lista de empleados, descargar una constancia o solicitar la cotización de un curso.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <span className="cr-chip">Verificación por QR</span>
            <span className="cr-chip">Asistente HCD</span>
            <span className="cr-chip">Exámenes en línea</span>
          </div>
        </section>
        <section className="cr-acceso-form cr-vidrio-fuerte" style={ancho ? { maxWidth: ancho } : undefined}>
          <nav className="cr-segmentos" aria-label="Tipo de acceso">
            {ACCESOS.map(a => (
              <a key={a.ruta} href={a.ruta} className="cr-pestana" aria-current={a.ruta === actual ? 'page' : undefined}>{a.etiqueta}</a>
            ))}
          </nav>
          {children}
        </section>
      </div>
    </PantallaCristal>
  )
}

// Estilos en línea reutilizables que respetan el tema (para formularios heredados)
export const estiloCampo = { width: '100%', minHeight: 48, border: '1px solid var(--cr-input-borde)', borderRadius: 14, padding: '0 16px', fontSize: 16, outline: 'none', color: 'var(--cr-ink)', background: 'var(--cr-input)', fontFamily: 'Inter, system-ui, sans-serif' }
export const estiloLabel = { display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--cr-ink)', marginBottom: 6, marginTop: 12 }
