// Lectura de listas de empleados desde Excel o CSV, en el navegador.
import { normalizar, extraerCorreo, RE_CORREO } from './texto.js'

const ENCABEZADOS = {
  nombre: ['nombre completo', 'nombre', 'name', 'empleado', 'colaborador', 'participante'],
  apellidos: ['apellidos', 'apellido', 'apellido paterno', 'primer apellido'],
  apellido2: ['apellido materno', 'segundo apellido'],
  correo: ['correo electronico', 'correo', 'email', 'e-mail', 'mail'],
  whatsapp: ['whatsapp', 'celular', 'telefono', 'tel', 'movil', 'cel'],
  puesto: ['puesto', 'cargo', 'area', 'departamento', 'posicion'],
}

function detectarColumnas(fila) {
  const cols = {}
  fila.forEach((h, i) => {
    const n = normalizar(h)
    if (!n) return
    for (const [campo, opciones] of Object.entries(ENCABEZADOS)) {
      if (cols[campo] !== undefined) continue
      if (opciones.some(o => n === o || n.startsWith(o + ' ') || n.includes(o))) {
        // "apellido materno" no debe caer en "apellidos"
        if (campo === 'apellidos' && /materno|segundo/.test(n)) continue
        if (campo === 'nombre' && /apellido/.test(n)) continue
        cols[campo] = i
        break
      }
    }
  })
  return cols
}

// Devuelve { filas: [{fila, nombre, correo, whatsapp, puesto, problemas: []}], columnas, hoja }
export async function leerArchivoEmpleados(archivo) {
  const XLSX = await import('xlsx')
  const datos = await archivo.arrayBuffer()
  const libro = XLSX.read(datos, { type: 'array' })
  const hoja = libro.SheetNames[0]
  const tabla = XLSX.utils.sheet_to_json(libro.Sheets[hoja], { header: 1, defval: '', raw: false })
    .map(f => f.map(c => String(c ?? '').trim()))
    .filter(f => f.some(c => c))
  if (tabla.length < 2) throw new Error('El archivo no tiene filas con datos debajo de los encabezados.')

  // El encabezado puede no estar en la primera fila (títulos arriba): buscamos en las primeras 5
  let idxEnc = 0, cols = {}
  for (let i = 0; i < Math.min(5, tabla.length); i++) {
    const c = detectarColumnas(tabla[i])
    if (c.nombre !== undefined) { idxEnc = i; cols = c; break }
  }
  if (cols.nombre === undefined) throw new Error('No encontré una columna de "nombre". La primera fila debe tener encabezados como: nombre, correo, puesto, whatsapp.')

  const filas = tabla.slice(idxEnc + 1).map((f, i) => {
    const partes = [f[cols.nombre], cols.apellidos !== undefined ? f[cols.apellidos] : '', cols.apellido2 !== undefined ? f[cols.apellido2] : '']
    const nombre = partes.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim()
    const correoCrudo = cols.correo !== undefined ? f[cols.correo] : ''
    const correo = correoCrudo ? (extraerCorreo(correoCrudo) || '') : ''
    const tel = cols.whatsapp !== undefined ? String(f[cols.whatsapp] || '').replace(/\D/g, '') : ''
    const problemas = []
    if (!nombre) problemas.push('sin nombre')
    if (correoCrudo && !RE_CORREO.test(correoCrudo)) problemas.push('correo inválido')
    if (!correo && !tel) problemas.push('sin correo ni WhatsApp')
    return {
      fila: idxEnc + i + 2,
      nombre: tituloNombre(nombre),
      correo,
      whatsapp: tel ? tel.slice(-10) : '',
      puesto: cols.puesto !== undefined ? f[cols.puesto] : '',
      problemas,
    }
  }).filter(f => f.nombre || f.correo)

  return { filas, columnas: Object.keys(cols), hoja }
}

function tituloNombre(s) {
  if (!s) return ''
  // Respeta lo que ya viene con mayúsculas y minúsculas; solo arregla TODO EN MAYÚSCULAS o todo en minúsculas
  if (s !== s.toUpperCase() && s !== s.toLowerCase()) return s
  return s.toLowerCase().replace(/(^|\s)(\p{L})/gu, (m, a, b) => a + b.toUpperCase())
    .replace(/\b(De|Del|La|Las|Los|Y)\b/g, w => w.toLowerCase())
}

// Compara contra los empleados existentes: nuevo, actualizar (mismo correo o mismo nombre) o error.
export function compararConExistentes(filas, existentes) {
  const porCorreo = new Map()
  const porNombre = new Map()
  for (const e of existentes || []) {
    if (e.correo) porCorreo.set(String(e.correo).toLowerCase(), e)
    if (e.nombre) porNombre.set(normalizar(e.nombre), e)
  }
  const vistos = new Set()
  return filas.map(f => {
    const clave = f.correo || normalizar(f.nombre)
    if (vistos.has(clave)) return { ...f, accion: 'repetido' }
    vistos.add(clave)
    if (f.problemas.includes('sin nombre')) return { ...f, accion: 'error' }
    const existe = (f.correo && porCorreo.get(f.correo)) || porNombre.get(normalizar(f.nombre))
    if (existe) {
      const cambios = {}
      if (f.correo && f.correo !== (existe.correo || '').toLowerCase()) cambios.correo = f.correo
      if (f.whatsapp && f.whatsapp !== String(existe.whatsapp || '').replace(/\D/g, '').slice(-10)) cambios.whatsapp = f.whatsapp
      if (f.puesto && normalizar(f.puesto) !== normalizar(existe.puesto)) cambios.puesto = f.puesto
      return { ...f, accion: Object.keys(cambios).length ? 'actualizar' : 'sin_cambios', existente: existe, cambios }
    }
    return { ...f, accion: 'nuevo' }
  })
}

export const ETIQUETA_ACCION = {
  nuevo: 'Nuevo', actualizar: 'Actualizar', sin_cambios: 'Ya existe', repetido: 'Repetido en el archivo', error: 'Revisar',
}

export function descargarPlantillaEmpleados() {
  const csv = 'nombre,correo,puesto,whatsapp\nJuan Pérez López,juan.perez@empresa.com,Supervisor de calidad,2221234567\nMaría López Ruiz,maria.lopez@empresa.com,Ingeniera de procesos,2229876543'
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = 'plantilla_empleados_HCD.csv'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
