import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { AccesoCristal, CampoClave } from '../components/Cristal.jsx'

// WhatsApp de HCD para "¿No recuerdas tu ID?"
const WHATSAPP_HCD = '522223549353'

export default function EstudianteAcceso() {
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [idEmpleado, setIdEmpleado] = useState('')
  const [password, setPassword] = useState('')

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
    setLoading(true); setError('')
    try {
      const valor = idEmpleado.trim()
      let part = null
      if (valor.includes('@')) {
        // También se puede entrar con el correo (cuentas creadas en el Campus)
        const { data } = await supabase.from('participantes').select('*')
          .ilike('correo', valor.replace(/[%_\\]/g, '\\$&')).order('created_at', { ascending: true }).limit(1)
        part = data && data[0]
      } else {
        const { data } = await supabase.from('participantes').select('*').eq('id_empleado', valor.toUpperCase()).maybeSingle()
        part = data
      }

      if (!part) {
        setError(valor.includes('@') ? 'No encontramos una cuenta con ese correo.' : 'ID no encontrado. Si no recuerdas tu ID, solicítalo a Hablando con Datos.')
        setLoading(false)
        return
      }
      // Si tiene contraseña asignada, verificarla
      if (part.portal_password) {
        if (!password) { setError('Escribe tu contraseña.'); setLoading(false); return }
        if (password !== part.portal_password) { setError('Contraseña incorrecta.'); setLoading(false); return }
      }
      // Entrar al portal siempre. (Presentar un examen sí requiere estar asignado a un curso.)
      sessionStorage.setItem('estudiante_portal', JSON.stringify(part))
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
        {error && <div className="cr-aviso-error" role="alert">{error}</div>}
        <div>
          <label className="cr-label" htmlFor="est-id">Tu ID o correo</label>
          <input id="est-id" className="cr-campo" autoComplete="username" value={idEmpleado}
            onChange={e => setIdEmpleado(e.target.value)} placeholder="Ej. ALU-0001 o tu@correo.com" />
        </div>
        <div>
          <label className="cr-label" htmlFor="est-clave">Contraseña</label>
          <CampoClave id="est-clave" value={password} onChange={setPassword} placeholder="Tu contraseña" />
        </div>
        <button type="submit" className="cr-btn" disabled={loading}>{loading ? 'Entrando…' : 'Entrar'}</button>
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

