// Utilidades de texto en español para el Asistente HCD (sin dependencias).

export function normalizar(s) {
  return String(s || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9@._+\-\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const VACIAS = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'e', 'en', 'para', 'con', 'a', 'al', 'un', 'una', 'por', 'curso', 'taller'])

export function palabras(s) {
  return normalizar(s).split(' ').filter(p => p.length > 1 && !VACIAS.has(p))
}

// Parecido entre 0 y 1: proporción de palabras de la consulta presentes en el texto
// (acepta prefijos, para que "excel avanz" encuentre "Excel avanzado").
export function parecido(consulta, texto) {
  const q = palabras(consulta)
  const t = palabras(texto)
  if (!q.length || !t.length) return 0
  let hits = 0
  for (const p of q) {
    if (t.some(w => w === p || (p.length >= 4 && (w.startsWith(p) || p.startsWith(w))))) hits++
  }
  return hits / q.length
}

// Busca en una lista los elementos que mejor coinciden con la consulta.
export function buscarParecidos(consulta, lista, obtenerTexto, minimo = 0.6) {
  return lista
    .map(item => ({ item, puntos: parecido(consulta, obtenerTexto(item)) }))
    .filter(x => x.puntos >= minimo)
    .sort((a, b) => b.puntos - a.puntos)
}

// Encuentra cuál elemento de la lista aparece mencionado dentro de un texto largo
// (p. ej. el nombre de un curso dentro de "quiero excel avanzado para 15").
export function mencionado(texto, lista, obtenerTexto, minimo = 0.75) {
  const t = palabras(texto)
  let mejor = null
  for (const item of lista) {
    const w = palabras(obtenerTexto(item))
    if (!w.length) continue
    let hits = 0
    for (const p of w) if (t.some(x => x === p || (x.length >= 4 && (x.startsWith(p) || p.startsWith(x))))) hits++
    const puntos = hits / w.length
    // Basta con que aparezcan 2 palabras clave del nombre (o la única, si solo tiene una)
    const suficiente = puntos >= minimo || (hits >= Math.min(2, w.length) && puntos >= 0.34)
    if (suficiente && (!mejor || hits > mejor.hits || (hits === mejor.hits && puntos > mejor.puntos))) {
      mejor = { item, puntos, hits }
    }
  }
  return mejor ? mejor.item : null
}

export const RE_CORREO = /[^\s@<>()"',;]+@[^\s@<>()"',;]+\.[a-z]{2,}/i
export const RE_TELEFONO = /(?:\+?52[\s-]?)?(?:\d[\s-]?){10}/

export function extraerCorreo(s) { const m = String(s || '').match(RE_CORREO); return m ? m[0].toLowerCase() : null }
export function extraerTelefono(s) {
  const m = String(s || '').match(RE_TELEFONO)
  if (!m) return null
  const d = m[0].replace(/\D/g, '')
  return d.length >= 10 ? d.slice(-10) : null
}

const NUMEROS = { un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, quince: 15, veinte: 20, treinta: 30, cuarenta: 40, cincuenta: 50, cien: 100 }

// "para 15 personas", "somos quince", "12 empleados"
export function extraerPersonas(s, soloNumero = false) {
  const n = normalizar(s)
  const m = n.match(/(\d{1,4})\s*(personas|participantes|empleados|alumnos|asistentes|colaboradores|trabajadores|gente|pax)/)
  if (m) return parseInt(m[1], 10)
  const w = n.match(/\b(un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|quince|veinte|treinta|cuarenta|cincuenta|cien)\s+(personas|participantes|empleados|alumnos|asistentes|colaboradores|trabajadores)/)
  if (w) return NUMEROS[w[1]]
  if (soloNumero) {
    const solo = n.match(/^(?:son|somos|seran|seriamos|para)?\s*(\d{1,4})\b/)
    if (solo) return parseInt(solo[1], 10)
    const palabra = n.match(/^(?:son|somos|seran|para)?\s*(un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|quince|veinte|treinta|cuarenta|cincuenta|cien)\b/)
    if (palabra) return NUMEROS[palabra[1]]
  }
  return null
}

export function extraerModalidad(s) {
  const n = normalizar(s)
  if (/\bhibrid/.test(n)) return 'hibrido'
  if (/\b(en linea|online|on line|virtual|zoom|meet|teams|remoto|a distancia)\b/.test(n)) return 'online'
  if (/\b(presencial|en sitio|en planta|en nuestras instalaciones|en la empresa|en sus instalaciones)\b/.test(n)) return 'presencial'
  return null
}

const MESES = 'enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre'
export function pareceFecha(s) {
  const n = normalizar(s)
  return new RegExp(`\\b(${MESES}|semana|quincena|mes|lo antes posible|cuanto antes|urgente|proxim[oa]|\\d{1,2}[/-]\\d{1,2})\\b`).test(n)
}

export const MODALIDAD_TEXTO = { online: 'En línea', presencial: 'Presencial', hibrido: 'Híbrido' }

export function esAfirmacion(s) { return /^(si|sí|claro|ok|okay|va|vale|de acuerdo|correcto|confirmo|adelante|listo|perfecto|exacto)\b/.test(normalizar(s)) }
export function esNegacion(s) { return /^(no|nel|cancela|cancelar|olvidalo|mejor no|detente|alto)\b/.test(normalizar(s)) }

export function plural(n, uno, varios) { return `${n} ${n === 1 ? uno : varios}` }
