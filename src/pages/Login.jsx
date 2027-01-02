import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { loginAdmin, supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { AccesoCristal, CampoClave } from '../components/Cristal.jsx'
import { AvisoSesionExpirada } from '../components/VigilanteSesion.jsx'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [aviso, setAviso] = useState('')
  const navigate = useNavigate()
  const { session } = useAuth()

  useEffect(() => { if (session) navigate('/admin') }, [session])

  const handleLogin = async (e) => {
    if (e) e.preventDefault()
    if (!email || !password) return
    setLoading(true); setError('')
    try {
      await loginAdmin(email, password)
      navigate('/admin')
    } catch (_) {
      setError('Credenciales incorrectas. Verifica tu correo y contraseña.')
    } finally { setLoading(false) }
  }

  async function recuperar() {
    setError(''); setAviso('')
    if (!email) { setError('Escribe tu correo y vuelve a presionar "¿Olvidaste tu contraseña?".'); return }
    try {
      const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin + '/restablecer' })
      if (err) throw err
      setAviso('Te enviamos un correo con el enlace para crear una nueva contraseña.')
    } catch (e) { setError('No se pudo enviar el correo: ' + (e.message || 'intenta de nuevo')) }
  }

  return (
    <AccesoCristal actual="/login">
      <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div>
          <h2 className="cr-titulo" style={{ fontSize: 26, margin: 0 }}>Panel administrador</h2>
          <p className="cr-suave" style={{ fontSize: 14, margin: '6px 0 0' }}>Entra con tu correo de Hablando con Datos.</p>
        </div>
        <AvisoSesionExpirada />
        {error && <div className="cr-aviso-error" role="alert">{error}</div>}
        {aviso && <div className="cr-chip" role="status" style={{ borderRadius: 12, padding: '10px 14px' }}>{aviso}</div>}
        <div>
          <label className="cr-label" htmlFor="admin-correo">Correo electrónico</label>
          <input id="admin-correo" type="email" className="cr-campo" autoComplete="username" value={email}
            onChange={e => setEmail(e.target.value)} placeholder="nombre@hablandocondatos.com" />
        </div>
        <div>
          <label className="cr-label" htmlFor="admin-clave">Contraseña</label>
          <CampoClave id="admin-clave" value={password} onChange={setPassword} />
        </div>
        <button type="submit" className="cr-btn" disabled={loading}>{loading ? 'Entrando…' : 'Entrar'}</button>
        <button type="button" onClick={recuperar} style={{ background: 'none', border: 'none', cursor: 'pointer', textAlign: 'center', fontSize: 14, color: 'var(--cr-suave)', textDecoration: 'underline', minHeight: 44 }}>¿Olvidaste tu contraseña?</button>
      </form>
    </AccesoCristal>
  )
}
