// Paquete de evidencias para auditoría en un clic (ZIP):
// constancias en PDF, matriz de habilidades, lista de participantes por curso y resultados de examen.
import JSZip from 'jszip'
import * as XLSX from 'xlsx'
import { supabase } from './supabase'
import { construirHTMLCertificado, generarQRBase64 } from './certificado'
import { ESTADOS, fechaCorta } from './cumplimiento'

const limpio = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/_+/g, '_').slice(0, 70)
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

// Convierte el HTML de una constancia (A4 horizontal) en PDF dentro de un iframe oculto
async function htmlAPdf(html) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')])
  const marco = document.createElement('iframe')
  marco.setAttribute('aria-hidden', 'true')
  Object.assign(marco.style, { position: 'fixed', left: '-10000px', top: '0', width: '1123px', height: '794px', border: '0' })
  document.body.appendChild(marco)
  try {
    const doc = marco.contentDocument
    doc.open(); doc.write(html); doc.close()
    await new Promise(r => { if (doc.readyState === 'complete') r(); else marco.onload = r; setTimeout(r, 2500) })
    try { await doc.fonts?.ready } catch (_) {}
    await Promise.all([...doc.images].map(img => img.complete ? null : new Promise(r => { img.onload = img.onerror = r; setTimeout(r, 2500) })))
    const lienzo = await html2canvas(doc.body, { scale: 2, useCORS: true, backgroundColor: '#ffffff', width: 1123, height: 794, windowWidth: 1123, windowHeight: 794 })
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
    pdf.addImage(lienzo.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 297, 210)
    return pdf.output('blob')
  } finally { marco.remove() }
}

function hojaMatriz(evaluacion, idsAlcance) {
  const filas = []
  for (const f of evaluacion.filas) {
    if (idsAlcance && !idsAlcance.has(f.emp.id)) continue
    for (const c of f.celdas) {
      filas.push({
        'Nombre': f.emp.nombre, 'ID': f.emp.id_empleado || '', 'Puesto': f.puesto.nombre, 'Área': f.puesto.area || '',
        'Curso requerido': c.req.curso, 'Norma': c.req.norma || '', 'Estado': ESTADOS[c.estado].etiqueta,
        'Constancia': c.cert?.id_unico || '', 'Fecha de constancia': c.cert ? fechaCorta(c.cert.fecha_emision || c.cert.created_at) : '',
        'Vence': c.vence ? fechaCorta(c.vence) : (c.cert ? 'No vence' : ''),
      })
    }
  }
  return filas
}

/**
 * @param {object} p
 * @param {object} p.empresa
 * @param {string} p.alcance         Texto: "Todo el personal", "Puesto: Inspector", "Juan Pérez"
 * @param {Array}  p.empleados       Personas incluidas
 * @param {Array}  p.certs           Constancias de la empresa
 * @param {object} [p.evaluacion]    Resultado de evaluar() para incluir la matriz
 * @param {(msg:string)=>void} [p.progreso]
 */
export async function descargarPaqueteEvidencias({ empresa, alcance, empleados, certs, evaluacion, progreso = () => {} }) {
  const ids = new Set(empleados.map(e => e.id))
  const mios = certs.filter(c => ids.has(c.participante_id))
  const zip = new JSZip()
  const raiz = zip.folder(`Evidencias_${limpio(empresa.nombre)}_${limpio(alcance)}`)
  const APP = window.location.origin

  // 1) Constancias en PDF
  const carpeta = raiz.folder('1_Constancias')
  let pdfs = 0
  for (let i = 0; i < mios.length; i++) {
    const c = mios[i]
    progreso(`Constancia ${i + 1} de ${mios.length}…`)
    const html = construirHTMLCertificado({ cert: c, qrBase64: await generarQRBase64(c.id_unico) })
    const base = `${limpio(c.nombre_participante)}_${limpio(c.nombre_curso)}_${c.id_unico}`
    try { carpeta.file(`${base}.pdf`, await htmlAPdf(html)); pdfs++ } catch (_) { carpeta.file(`${base}.html`, html) }
  }

  // 2) Matriz de habilidades
  progreso('Matriz de habilidades…')
  const libro = XLSX.utils.book_new()
  const filasMatriz = evaluacion ? hojaMatriz(evaluacion, ids) : []
  if (filasMatriz.length) XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(filasMatriz), 'Matriz')

  // 3) Lista de participantes por curso (evidencia de asistencia con constancia)
  const lista = mios.map(c => ({
    'Curso': c.nombre_curso, 'Participante': c.nombre_participante, 'Folio de constancia': c.id_unico,
    'Fecha': fechaCorta(c.fecha_emision || c.created_at), 'Horas': c.duracion || '', 'Modalidad': c.modalidad || '', 'Lugar': c.lugar || '',
    'Verificación en línea': `${APP}/verificar/${c.id_unico}`,
  })).sort((a, b) => a.Curso.localeCompare(b.Curso) || a.Participante.localeCompare(b.Participante))
  XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(lista.length ? lista : [{ 'Curso': 'Sin constancias en este alcance' }]), 'Participantes por curso')

  // 4) Resultados de examen
  progreso('Resultados de examen…')
  const resultados = []
  const lsIds = [...ids]
  for (let i = 0; i < lsIds.length; i += 150) {
    const { data } = await supabase.from('resultados_examen').select('participante_id, calificacion, aprobado, intento, created_at, curso:cursos(nombre)').in('participante_id', lsIds.slice(i, i + 150))
    resultados.push(...(data || []))
  }
  const nombre = Object.fromEntries(empleados.map(e => [e.id, e.nombre]))
  XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(resultados.length ? resultados.map(r => ({
    'Participante': nombre[r.participante_id] || '', 'Curso': r.curso?.nombre || '', 'Calificación': r.calificacion != null ? `${r.calificacion}%` : '',
    'Aprobado': r.aprobado ? 'Sí' : 'No', 'Intento': r.intento || 1, 'Fecha': fechaCorta(r.created_at),
  })) : [{ 'Participante': 'Sin exámenes en este alcance' }]), 'Exámenes')
  raiz.file('2_Matriz_y_registros.xlsx', XLSX.write(libro, { type: 'array', bookType: 'xlsx' }))

  // 5) Índice para el auditor
  const t = evaluacion ? evaluacion.filas.filter(f => ids.has(f.emp.id)) : []
  const filasIndice = t.map(f => `<tr><td>${esc(f.emp.nombre)}</td><td>${esc(f.puesto.nombre)}</td><td style="text-align:center">${f.pct}%</td><td>${f.celdas.filter(c => c.estado === 'falta' || c.estado === 'vencido').map(c => esc(c.req.curso)).join(', ') || '—'}</td></tr>`).join('')
  raiz.file('0_Indice.html', `<!doctype html><html lang="es"><meta charset="utf-8"><title>Evidencias de capacitación · ${esc(empresa.nombre)}</title>
<style>body{font:14px/1.5 system-ui,sans-serif;color:#1a1114;max-width:900px;margin:32px auto;padding:0 20px}h1{color:#8B1A1A;margin:0}table{border-collapse:collapse;width:100%;margin-top:12px}td,th{border:1px solid #e4d3d7;padding:6px 10px;text-align:left}th{background:#f6eef0}small{color:#7a676d}</style>
<h1>Evidencias de capacitación</h1><p><b>${esc(empresa.nombre)}</b> · ${esc(alcance)}<br><small>Generado el ${fechaCorta(new Date())} en el portal de Hablando con Datos.</small></p>
<ul><li><b>1_Constancias</b>: ${mios.length} constancias${pdfs < mios.length ? ` (${mios.length - pdfs} en HTML: ábrelas y guarda como PDF)` : ' en PDF'}. Cada una tiene un QR de verificación.</li>
<li><b>2_Matriz_y_registros.xlsx</b>: matriz de habilidades contra los requisitos de cada puesto, lista de participantes por curso y resultados de examen.</li></ul>
<p>Cualquier constancia se valida en línea en <b>${esc(APP)}/verificar/&lt;folio&gt;</b>.</p>
${filasIndice ? `<h2>Resumen por persona</h2><table><tr><th>Nombre</th><th>Puesto</th><th>Cumplimiento</th><th>Pendiente</th></tr>${filasIndice}</table>` : ''}
</html>`)

  progreso('Comprimiendo…')
  const blob = await zip.generateAsync({ type: 'blob' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `Evidencias_${limpio(empresa.nombre)}_${limpio(alcance)}_${new Date().toISOString().slice(0, 10)}.zip`
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
  return { constancias: mios.length, pdfs }
}
