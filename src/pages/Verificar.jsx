import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { getCertificadoPorCodigo } from '../lib/supabase'
import { PantallaCristal } from '../components/Cristal.jsx'

export default function Verificar() {
  const { idUnico } = useParams()
  const [cert, setCert] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    getCertificadoPorCodigo(idUnico)
      .then(setCert)
      .catch(() => setError(true))
      .finally(() => setLoading(false))
  }, [idUnico])

  const hoy = new Date().toLocaleDateString('es-MX', { day: '2-digit', month: 'long', year: 'numeric' })

  return (
    <PantallaCristal subtitulo="Verificación de constancias">
      <div style={{ width: '100%', maxWidth: 620, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <h1 className="cr-titulo" style={{ fontSize: 'clamp(30px,5vw,40px)', margin: 0 }}>Verificación de constancia</h1>

        {loading && <div className="cr-vidrio-fuerte cr-suave" style={{ padding: 32, textAlign: 'center' }}>Verificando…</div>}

        {error && (
          <div className="cr-vidrio-fuerte" role="alert" style={{ padding: 28, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <h2 className="cr-titulo" style={{ fontSize: 22, margin: 0, color: 'var(--cr-error)' }}>Constancia no encontrada</h2>
            <p className="cr-suave" style={{ margin: 0, fontSize: 15 }}>
              El folio <strong style={{ color: 'var(--cr-ink)', overflowWrap: 'anywhere' }}>{idUnico}</strong> no corresponde a ninguna constancia emitida por Hablando con Datos.
            </p>
          </div>
        )}

        {cert && (
          <div className="cr-vidrio-fuerte" style={{ overflow: 'hidden', padding: 0 }}>
            <div style={{ background: '#0f7a63', color: '#fff', padding: '16px 24px', display: 'flex', alignItems: 'center', gap: 12 }}>
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M7.5 12.5l3 3 6-6" /></svg>
              <div>
                <div style={{ fontWeight: 800, fontSize: 16 }}>Constancia válida y auténtica</div>
                <div style={{ fontSize: 13, opacity: .9 }}>Verificada en tiempo real el {hoy}</div>
              </div>
            </div>
            <div style={{ padding: '12px 24px 24px' }}>
              <Fila label="Folio" value={<strong style={{ color: 'var(--cr-guinda)', fontFamily: 'ui-monospace, monospace' }}>{cert.id_unico}</strong>} />
              <Fila label="Participante" value={<strong style={{ fontSize: 16 }}>{cert.nombre_participante}</strong>} />
              <Fila label="Curso" value={cert.nombre_curso} />
              <Fila label="Impartido en" value={cert.lugar} />
              <Fila label="Duración" value={`${cert.duracion} horas`} />
              <Fila label="Modalidad" value={cert.modalidad === 'presencial' ? 'Presencial' : 'En línea'} />
              {cert.empresa && <Fila label="Empresa" value={cert.empresa.nombre} />}
              <Fila label="Fecha de emisión" value={new Date(cert.fecha_emision).toLocaleDateString('es-MX', { day: '2-digit', month: 'long', year: 'numeric' })} />
              {cert.curso?.aval_institucion && cert.curso?.nombre_aval && (
                <div style={{ marginTop: 16, background: 'var(--cr-chip)', borderRadius: 14, padding: '14px 18px' }}>
                  <div className="cr-suave" style={{ fontSize: 13, fontWeight: 600 }}>Avalado por</div>
                  <div style={{ fontSize: 15, fontWeight: 700 }}>{cert.curso.nombre_aval}</div>
                </div>
              )}
            </div>
          </div>
        )}

        <p className="cr-suave" style={{ textAlign: 'center', fontSize: 13, margin: 0 }}>
          Sistema de verificación de Hablando con Datos · Consultoría y capacitación en sistemas de gestión
        </p>
      </div>
    </PantallaCristal>
  )
}

function Fila({ label, value }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, padding: '12px 0', borderBottom: '1px solid var(--cr-linea)' }}>
      <span className="cr-suave" style={{ fontSize: 14, flex: 'none' }}>{label}</span>
      <span style={{ fontSize: 15, textAlign: 'right', minWidth: 0, overflowWrap: 'anywhere' }}>{value}</span>
    </div>
  )
}
