import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { entrarAlumno } from '../lib/sesion'
import { AvisoSesionExpirada } from '../components/VigilanteSesion.jsx'
import { AccesoCristal, CampoClave } from '../components/Cristal.jsx'

// WhatsApp de HCD para "¿No recuerdas tu ID?"
const WHATSAPP_HCD = '522223549353'

export default function EstudianteAcceso() {
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [idEmpleado, setIdEmpleado] = useState('')
  const [password, setPassword] = useState('')
  const [crear, setCrear] = useState(null) // primera vez: crear contraseña
  const [nueva, setNueva] = useState('')
  const [nueva2, setNueva2] = useState('')

  // Acceso precargado desde la página del grupo (hablandocondatos.com/acceso/...):
  // llega como #u=ID&p=CONTRASEÑA. Va en el fragmento, así que no se envía a ningún servidor.
  // Solo rellena los campos; la persona sigue pulsando "Entrar". Después se borra de la barra de direcciones.
  useEffect(() => {
    if (!window.location.hash || window.location.hash.length < 3) return
    const datos = new URLSearchParams(window.location.hash.slice(1))
    const u = datos.get('u')
    const p = datos.get('p')
    if (u) setIdEmpleado(u.slice(0, 60))
    if (p) setPassword(p.slice(0, 80))
    if (u || p) window.history.replaceState(null, '', window.location.pathname + window.location.search)
  }, [])

  async function loginConID() {
    if (!idEmpleado) return
    if (crear && (nueva.trim().length < 6 || nueva !== nueva2)) {
      setError(nueva.trim().length < 6 ? 'La contraseña debe tener al menos 6 caracteres.' : 'Las dos contraseñas no coinciden.')
      return
    }
    setLoading(true); setError('')
    try {
      const r = await entrarAlumno(idEmpleado.trim(), password, crear ? nueva : undefined)
      if (r.crear_clave) { setCrear({ nombre: r.nombre }); setLoading(false); return }
      if (!r.ok) { setError(r.error || 'No pudimos entrar. Intenta de nuevo.'); setLoading(false); return }
      // Entrar al portal siempre. (Presentar un examen sí requiere estar asignado a un curso.)
      sessionStorage.setItem('estudiante_portal', JSON.stringify(r.perfil))
      const siguiente = new URLSearchParams(window.location.search).get('siguiente') || ''
      navigate(/^\/(estudiante|campus)\//.test(siguiente) ? siguiente : '/estudiante/dashboard')
    } catch (e) {
      setError('Error al entrar: ' + (e.message || 'intenta de nuevo'))
    } finally { setLoading(false) }
  }

  return (
    <AccesoCristal actual="/estudiante/acceso">
      <form onSubmit={e => { e.preventDefault(); loginConID() }} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div>
          <h2 className="cr-titulo" style={{ fontSize: 26, margin: 0 }}>Portal de estudiante</h2>
          <p className="cr-suave" style={{ fontSize: 14, margin: '6px 0 0' }}>Entra con tu ID o con el correo de tu cuenta del Campus.</p>
        </div>
        <AvisoSesionExpirada />
        {error && <div className="cr-aviso-error" role="alert">{error}</div>}
        <div>
          <label className="cr-label" htmlFor="est-id">Tu ID o correo</label>
          <input id="est-id" className="cr-campo" autoComplete="username" value={idEmpleado}
            onChange={e => { setIdEmpleado(e.target.value); setCrear(null) }} placeholder="Ej. ALU-0001 o tu@correo.com" />
        </div>
        {crear ? (
          <>
            <div className="cr-aviso-info" style={{ fontSize: 14, lineHeight: 1.5 }}>
              <b>Hola{crear.nombre ? `, ${crear.nombre}` : ''}.</b> Es tu primera vez: crea tu contraseña para cuidar tu cuenta, tus constancias y tus premios.
            </div>
            <div>
              <label className="cr-label" htmlFor="est-nueva">Nueva contraseña</label>
              <CampoClave id="est-nueva" value={nueva} onChange={setNueva} placeholder="Mínimo 6 caracteres" />
            </div>
            <div>
              <label className="cr-label" htmlFor="est-nueva2">Repítela</label>
              <CampoClave id="est-nueva2" value={nueva2} onChange={setNueva2} placeholder="Otra vez" />
            </div>
          </>
        ) : (
          <div>
            <label className="cr-label" htmlFor="est-clave">Contraseña</label>
            <CampoClave id="est-clave" value={password} onChange={setPassword} placeholder="Tu contraseña" />
          </div>
        )}
        <button type="submit" className="cr-btn" disabled={loading}>{loading ? 'Entrando…' : crear ? 'Guardar y entrar' : 'Entrar'}</button>
        <div style={{ textAlign: 'center', borderTop: '1px solid var(--cr-linea)', paddingTop: 16 }}>
          <p className="cr-suave" style={{ fontSize: 14, margin: '0 0 8px' }}>¿No recuerdas tu ID?</p>
          <a className="cr-btn-sec" target="_blank" rel="noopener noreferrer"
            href={`https://wa.me/${WHATSAPP_HCD}?text=${encodeURIComponent('Hola, no recuerdo mi ID de acceso al portal de estudiante de Hablando con Datos. Me lo pueden compartir?')}`}>
            Solicítalo por WhatsApp
          </a>
        </div>
      </form>
    </AccesoCristal>
  )
}

