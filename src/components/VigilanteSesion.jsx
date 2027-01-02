import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { borrarPase, inicioSesionPortal, inicioAdmin, borrarInicioAdmin, vencida } from '../lib/sesion'
import { sesionAdminVigente, olvidarSesionAdmin } from '../lib/permisos'

// Cierra la sesión a las 2 horas de haber entrado: empresa, alumno y administrador.
export default function VigilanteSesion() {
  const navigate = useNavigate()
  const { pathname } = useLocation()

  useEffect(() => {
    let vivo = true
    async function revisar() {
      if (!vivo) return
      const hay = k => { try { return !!sessionStorage.getItem(k) } catch (_) { return false } }
      const portal = hay('empresa_portal') ? 'empresa' : hay('estudiante_portal') ? 'estudiante' : null
      if (portal && vencida(inicioSesionPortal())) {
        try { sessionStorage.removeItem('empresa_portal'); sessionStorage.removeItem('estudiante_portal') } catch (_) {}
        borrarPase()
        if (/^\/(empresa|estudiante|campus|examen)/.test(window.location.pathname)) navigate(`/${portal}/acceso?expirada=1`, { replace: true })
        return
      }
      if (pathname.startsWith('/admin')) {
        const { data } = await supabase.auth.getSession().catch(() => ({ data: {} }))
        if (data?.session && vencida(inicioAdmin())) {
          await supabase.auth.signOut().catch(() => {})
          borrarInicioAdmin()
          navigate('/login?expirada=1', { replace: true })
          return
        }
        if (data?.session && !(await sesionAdminVigente())) {
          await supabase.auth.signOut().catch(() => {})
          borrarInicioAdmin(); olvidarSesionAdmin()
          navigate('/login?otra=1', { replace: true })
        }
      }
    }
    revisar()
    const t = setInterval(revisar, 30000)
    const alVolver = () => document.visibilityState === 'visible' && revisar()
    document.addEventListener('visibilitychange', alVolver)
    return () => { vivo = false; clearInterval(t); document.removeEventListener('visibilitychange', alVolver) }
  }, [pathname])

  return null
}

// Aviso en las pantallas de acceso cuando la sesión se cerró por tiempo
export function AvisoSesionExpirada() {
  const q = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams()
  if (q.get('otra') === '1') return <div className="cr-aviso-info" role="status" style={{ fontSize: 14 }}>Tu cuenta se abrió en otro dispositivo o navegador, así que cerramos esta sesión. Solo puede haber una abierta a la vez.</div>
  if (q.get('expirada') !== '1') return null
  return <div className="cr-aviso-info" role="status" style={{ fontSize: 14 }}>Por seguridad tu sesión se cerró después de 2 horas. Vuelve a entrar.</div>
}
