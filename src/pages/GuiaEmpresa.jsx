import { useState } from 'react'

// Guía interactiva del portal de empresa: explica cada función y cómo usarla,
// con navegación por temas y acceso directo a la pestaña correspondiente.
const TEMAS = [
  {
    id: 'resumen', icon: '📊', titulo: 'Resumen', tab: 'resumen',
    resumen: 'Vista general del estado de la capacitación de tu personal.',
    pasos: [
      'Aquí ves de un vistazo cuántos empleados tienes registrados, cuántos certificados se han emitido y cómo van tus asignaciones.',
      'Úsalo como punto de partida cada vez que entres al portal, antes de ir a una sección específica.',
    ],
  },
  {
    id: 'empleados', icon: '👥', titulo: 'Empleados', tab: 'empleados',
    resumen: 'Da de alta, edita o elimina a tu personal y activa su acceso al portal de alumno.',
    pasos: [
      'Da clic en "+ Nuevo empleado" y captura nombre, correo y WhatsApp.',
      'Al guardar, el sistema genera automáticamente su acceso al portal de alumno (ahí ven sus cursos, certificados y exámenes).',
      'Desde la lista puedes editar los datos de cualquier empleado o eliminarlo si ya no trabaja contigo.',
      'Puedes reenviarle sus datos de acceso si los perdió.',
    ],
  },
  {
    id: 'cursos', icon: '📚', titulo: 'Catálogo de cursos', tab: 'cursos',
    resumen: 'Explora todos los cursos disponibles de Hablando con Datos y asígnalos a tu equipo.',
    pasos: [
      'Navega el catálogo por familia o categoría, o busca por nombre.',
      'Da clic en un curso para ver su temario, duración y precio.',
      'Usa "Asignar" para asignarlo a uno o varios empleados (el curso debe estar pagado o activo para tu empresa).',
    ],
  },
  {
    id: 'asignaciones', icon: '📋', titulo: 'Asignaciones', tab: 'asignaciones',
    resumen: 'Da seguimiento a qué curso tiene cada empleado y en qué estatus va.',
    pasos: [
      'Aquí ves cada asignación con su estatus: pendiente, en curso o aprobado.',
      'Puedes filtrar por empleado o por curso para revisar avances específicos.',
      'Si un empleado no ha iniciado, puedes recordarle desde aquí que active su curso en su portal.',
    ],
  },
  {
    id: 'promociones', icon: '🏷️', titulo: 'Promociones', tab: 'promociones',
    resumen: 'Consulta las promociones y descuentos vigentes de HCD para tu empresa.',
    pasos: [
      'Revisa esta sección periódicamente: aquí aparecen las promociones activas.',
      'Si una promoción te interesa, da clic para que te lleve directo a generar tu cotización con el descuento aplicado.',
    ],
  },
  {
    id: 'renta', icon: '💳', titulo: 'Mi plan', tab: 'renta',
    resumen: 'Información sobre rentar la plataforma HCD Certificados para uso interno de tu empresa.',
    pasos: [
      'Consulta los planes disponibles de renta de plataforma.',
      'Si te interesa, contáctanos por WhatsApp desde el botón de soporte para cotizarlo.',
    ],
  },
  {
    id: 'consultoria', icon: '🧩', titulo: 'Consultoría y auditoría', tab: 'consultoria',
    resumen: 'Solicita servicios de consultoría o auditoría especializados con HCD.',
    pasos: [
      'Describe la necesidad de tu empresa (auditoría de calidad, consultoría en procesos, etc.).',
      'Envía tu solicitud: nuestro equipo te contactará para armar una propuesta.',
    ],
  },
  {
    id: 'cotizaciones', icon: '💼', titulo: 'Cotizaciones', tab: 'cotizaciones',
    resumen: 'Pide tu cotización platicando con el Asistente HCD y síguela hasta confirmarla.',
    pasos: [
      'Da clic en "Pedir cotización" y dile al asistente qué curso, para cuántas personas y cuándo. Él arma la solicitud y se la envía a HCD.',
      'Verás cada solicitud avanzar: Solicitud enviada → Cotización lista → Confirmada.',
      'Cuando esté lista, confírmala con un clic (puedes adjuntar tu orden de compra en PDF si tu empresa la usa) o pide un ajuste.',
    ],
  },
  {
    id: 'auditoria', icon: '📦', titulo: 'Constancias y auditoría', tab: 'auditoria',
    resumen: 'Descarga en un solo ZIP las constancias y resultados de examen de tu personal.',
    pasos: [
      'Elige un curso específico en el selector, o deja "Todo mi historial" para traer todo.',
      'Da clic en "Ver" para previsualizar cuántos certificados y exámenes hay para esa selección.',
      'Da clic en "Descargar ZIP": incluye constancias en HTML (listas para guardar como PDF), un CSV de resultados de examen y otro de certificados con su link de verificación.',
    ],
  },
  {
    id: 'matriz', icon: '🧩', titulo: 'Matriz de habilidades y alertas', tab: 'matriz',
    resumen: 'Quién está capacitado en qué, contra lo que pide cada puesto según IATF, VDA o ISO. Se llena sola con tus constancias de HCD.',
    pasos: [
      'En "Puestos y requisitos" crea tus puestos (o tómalos de los que ya escribiste en tus empleados) y agrégales cursos; puedes usar una plantilla por norma.',
      'Elige cada cuánto vence cada curso (1, 2 o 3 años, o que no venza). Marca como "crítico" el puesto que no puede operar sin sus cursos.',
      'En "Matriz" ves el semáforo por persona: verde vigente, ámbar por vencer, rojo vencido o faltante. Asigna puesto a quien no lo tenga.',
      'En "Alertas" avisa por WhatsApp a quien se le vence un curso y pide la cotización de la recapacitación con un clic.',
      '"Paquete de evidencias" descarga un ZIP con las constancias en PDF, la matriz, la lista de participantes y los exámenes: listo para el auditor, de todo el personal, de un puesto o de una persona.',
    ],
  },
  {
    id: 'preparacion', icon: '🛡️', titulo: 'Preparación para auditoría', tab: 'preparacion',
    resumen: 'Tu puntaje de preparación, la cuenta regresiva a la siguiente auditoría y el seguimiento 8D de cada hallazgo.',
    pasos: [
      'Registra tu próxima auditoría (certificación, vigilancia, cliente o interna) con su fecha.',
      'Captura los hallazgos con su severidad, requisito, responsable y fecha compromiso.',
      'Avanza cada hallazgo por los pasos D1 a D8 con un clic; al llegar a D8 queda cerrado como evidencia.',
      'Si un hallazgo necesita un curso o un consultor, pídelo desde la misma tarjeta y llega como solicitud a HCD.',
    ],
  },
  {
    id: 'indicadores', icon: '📈', titulo: 'Indicadores: capacitación vs. resultados', tab: 'indicadores',
    resumen: 'Captura tu scrap, reclamos o PPM por mes y míralos junto a las horas de capacitación para presentarlo a dirección.',
    pasos: [
      'Escribe los datos de cada mes en la tabla y guarda. Las horas de capacitación se calculan solas con tus constancias.',
      'La gráfica compara los meses después de capacitar contra el resto; imprímela para tu junta de dirección.',
    ],
  },
  {
    id: 'ruta', icon: '🧭', titulo: 'Ruta de capacitación (IA)', tab: 'ruta',
    resumen: 'El Asistente HCD te arma un plan de capacitación por etapas según tu industria, tus clientes y tus puestos.',
    pasos: [
      'Responde las preguntas: giro de tu empresa, normas o clientes que te auditan, tu objetivo, las áreas y cuántas personas.',
      'Da clic en "Armar mi ruta": la IA propone etapas con cursos del catálogo de HCD y del Campus en línea, para qué puestos y por qué.',
      'Imprímela o guárdala en PDF, guárdala en tu portal y, si te convence, pide la cotización de toda la ruta con un clic.',
    ],
  },
  {
    id: 'bolsa', icon: '👔', titulo: 'Vacantes', tab: 'bolsa',
    resumen: 'Publica vacantes internas y recibe postulaciones de alumnos certificados por HCD.',
    pasos: [
      'Da clic en "+ Nueva vacante" y describe el puesto, requisitos y ubicación.',
      'Los alumnos que marcaron "disponible para oportunidades" en su portal podrán ver y postularse.',
      'Revisa las postulaciones recibidas directamente desde esta sección.',
    ],
  },
  {
    id: 'candidatos', icon: '🧑‍💼', titulo: 'Candidatos', tab: 'candidatos',
    resumen: 'Consulta el perfil de candidatos que HCD ha promovido para procesos de reclutamiento.',
    pasos: [
      'Explora los perfiles: incluyen resumen profesional, habilidades, experiencia, CV y LinkedIn (cuando el candidato lo compartió).',
      'Usa esta sección cuando tengas una vacante y quieras encontrar talento ya certificado con HCD.',
    ],
  },
]

export default function GuiaEmpresa({ onIrATab }) {
  const [activo, setActivo] = useState(TEMAS[0].id)
  const [busqueda, setBusqueda] = useState('')

  const filtrados = TEMAS.filter(t =>
    !busqueda.trim() ||
    t.titulo.toLowerCase().includes(busqueda.toLowerCase()) ||
    t.resumen.toLowerCase().includes(busqueda.toLowerCase())
  )
  const temaActivo = TEMAS.find(t => t.id === activo) || TEMAS[0]

  return (
    <div>
      <div style={{ background: 'linear-gradient(135deg,#8B1A1A,#b91c1c)', borderRadius: 14, padding: '20px 24px', marginBottom: 20, color: '#fff' }}>
        <div style={{ fontSize: 17, fontWeight: 800, marginBottom: 4 }}>❓ Guía del Portal de gestión</div>
        <div style={{ fontSize: 13, opacity: .9 }}>Elige una función de la izquierda para ver cómo usarla, paso a paso. Puedes saltar directo a esa pestaña con el botón "Ir a esta sección".</div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(200px,260px) 1fr', gap: 18 }}>
        {/* Lista de temas */}
        <div>
          <input
            value={busqueda}
            onChange={e => setBusqueda(e.target.value)}
            placeholder="Buscar función..."
            style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 13, marginBottom: 10, boxSizing: 'border-box' }}
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 480, overflowY: 'auto' }}>
            {filtrados.map(t => (
              <button key={t.id} onClick={() => setActivo(t.id)}
                style={{
                  textAlign: 'left', display: 'flex', alignItems: 'center', gap: 8,
                  background: activo === t.id ? '#fef2f2' : '#fff',
                  border: `1px solid ${activo === t.id ? '#8B1A1A' : '#e2e8f0'}`,
                  borderRadius: 10, padding: '9px 12px', fontSize: 13,
                  fontWeight: activo === t.id ? 700 : 500,
                  color: activo === t.id ? '#8B1A1A' : '#475569',
                  cursor: 'pointer',
                }}>
                <span>{t.icon}</span> {t.titulo}
              </button>
            ))}
            {filtrados.length === 0 && (
              <div style={{ color: '#94a3b8', fontSize: 12, padding: '10px 4px' }}>Sin resultados para "{busqueda}".</div>
            )}
          </div>
        </div>

        {/* Detalle del tema */}
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: '22px 26px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 6 }}>
            <div style={{ fontSize: 18, fontWeight: 800, color: '#1e293b' }}>{temaActivo.icon} {temaActivo.titulo}</div>
            {onIrATab && (
              <button onClick={() => onIrATab(temaActivo.tab)}
                style={{ background: '#8B1A1A', color: '#fff', border: 'none', borderRadius: 8, padding: '8px 16px', fontSize: 12, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                Ir a esta sección →
              </button>
            )}
          </div>
          <p style={{ color: '#64748b', fontSize: 13, marginBottom: 16 }}>{temaActivo.resumen}</p>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#1e293b', marginBottom: 8 }}>Cómo usarlo:</div>
          <ol style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {temaActivo.pasos.map((paso, i) => (
              <li key={i} style={{ color: '#475569', fontSize: 13, lineHeight: 1.5 }}>{paso}</li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  )
}
