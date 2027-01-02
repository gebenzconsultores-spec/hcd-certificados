import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Encabezado, Pie, WhatsAppFlotante } from './SitioInicio.jsx'
import { AlumnoDelMes, RankingCampus } from './RankingCampus.jsx'
import './sitio.css'

export default function PaginaRanking() {
  useEffect(() => { document.title = 'Ranking del Campus · Hablando con Datos'; window.scrollTo(0, 0) }, [])
  let yo = null
  try { yo = JSON.parse(sessionStorage.getItem('estudiante_portal') || 'null')?.id || null } catch (_) {}
  return (
    <div className="sw">
      <Encabezado />
      <main className="sw-rk-pagina">
        <section className="sw-rk-cab">
          <p className="sw-etq sw-etq-oro">Campus en línea</p>
          <h1>Ranking de alumnos</h1>
          <p className="sw-lead sw-claro">10 puntos por cada lección terminada y 100 por cada constancia. El primero de cada mes es el Alumno del mes. Tu cinta sube con los cursos que apruebas.</p>
          <div className="sw-hero-acc"><Link to="/campus" className="sw-btn sw-btn-oro sw-btn-g">Sumar puntos en el Campus</Link>{!yo && <Link to="/estudiante/acceso" className="sw-liga-clara">Entrar a mi portal →</Link>}</div>
        </section>
        <section className="sw-rk-grid">
          <AlumnoDelMes />
          <div className="sw-rk-tabla"><RankingCampus limite={50} resaltar={yo} /></div>
        </section>
        <p className="sw-rk-nota">Solo se muestra tu nombre y la inicial de tu apellido. Si no quieres aparecer, desactívalo en tu portal (Mis datos).</p>
      </main>
      <Pie />
      <WhatsAppFlotante />
    </div>
  )
}
