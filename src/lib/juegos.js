// Generadores para los juegos de reforzamiento (crucigrama y sopa de letras).

export function barajar(arr, semilla = Math.random) {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(semilla() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
  return a
}

// ───────────── Crucigrama ─────────────
// Coloca las palabras cruzándolas por letras en común. Devuelve
// { filas, cols, celdas: Map 'f,c' -> letra, entradas: [{num, palabra, pista, f, c, dir}] }
export function armarCrucigrama(palabras) {
  const lista = [...palabras].filter(p => p.palabra).sort((a, b) => b.palabra.length - a.palabra.length)
  let mejor = null
  for (let intento = 0; intento < 12; intento++) {
    const orden = intento === 0 ? lista : [lista[0], ...barajar(lista.slice(1))]
    const r = intentarCrucigrama(orden)
    if (!mejor || r.colocadas.length > mejor.colocadas.length) mejor = r
    if (mejor.colocadas.length === lista.length) break
  }
  return normalizar(mejor)
}

function intentarCrucigrama(lista) {
  const celdas = new Map()
  const colocadas = []
  const k = (f, c) => `${f},${c}`
  const cabe = (w, f, c, dir) => {
    const df = dir === 'v' ? 1 : 0, dc = dir === 'h' ? 1 : 0
    // celda antes y después libres
    if (celdas.has(k(f - df, c - dc)) || celdas.has(k(f + df * w.length, c + dc * w.length))) return -1
    let cruces = 0
    for (let i = 0; i < w.length; i++) {
      const ff = f + df * i, cc = c + dc * i
      const actual = celdas.get(k(ff, cc))
      if (actual) { if (actual !== w[i]) return -1; cruces++; continue }
      // vecinos laterales libres para no formar palabras falsas
      if (celdas.has(k(ff + dc, cc + df)) || celdas.has(k(ff - dc, cc - df))) return -1
    }
    return cruces
  }
  const poner = (p, f, c, dir) => {
    const w = p.palabra
    for (let i = 0; i < w.length; i++) celdas.set(k(f + (dir === 'v' ? i : 0), c + (dir === 'h' ? i : 0)), w[i])
    colocadas.push({ ...p, f, c, dir })
  }
  if (!lista.length) return { celdas, colocadas }
  poner(lista[0], 0, 0, 'h')
  for (const p of lista.slice(1)) {
    const w = p.palabra
    let opcion = null
    for (const q of colocadas) {
      for (let i = 0; i < q.palabra.length; i++) {
        for (let j = 0; j < w.length; j++) {
          if (q.palabra[i] !== w[j]) continue
          const dir = q.dir === 'h' ? 'v' : 'h'
          const f = q.dir === 'h' ? q.f - j : q.f + i
          const c = q.dir === 'h' ? q.c + i : q.c - j
          const cruces = cabe(w, f, c, dir)
          if (cruces > 0 && (!opcion || cruces > opcion.cruces)) opcion = { f, c, dir, cruces }
        }
      }
    }
    if (opcion) poner(p, opcion.f, opcion.c, opcion.dir)
  }
  return { celdas, colocadas }
}

function normalizar({ celdas, colocadas }) {
  if (!colocadas.length) return { filas: 0, cols: 0, celdas: new Map(), entradas: [] }
  let minF = Infinity, minC = Infinity, maxF = -Infinity, maxC = -Infinity
  for (const key of celdas.keys()) { const [f, c] = key.split(',').map(Number); minF = Math.min(minF, f); minC = Math.min(minC, c); maxF = Math.max(maxF, f); maxC = Math.max(maxC, c) }
  const nuevas = new Map()
  for (const [key, v] of celdas) { const [f, c] = key.split(',').map(Number); nuevas.set(`${f - minF},${c - minC}`, v) }
  const ents = colocadas.map(p => ({ ...p, f: p.f - minF, c: p.c - minC })).sort((a, b) => a.f - b.f || a.c - b.c)
  const numeros = new Map(); let n = 0
  for (const e of ents) { const key = `${e.f},${e.c}`; if (!numeros.has(key)) numeros.set(key, ++n); e.num = numeros.get(key) }
  return { filas: maxF - minF + 1, cols: maxC - minC + 1, celdas: nuevas, entradas: ents }
}

// ───────────── Sopa de letras ─────────────
const DIRS = [[0, 1], [1, 0], [1, 1], [-1, 1], [0, -1], [1, -1]]
export function armarSopa(palabras, tam) {
  const ws = palabras.map(p => p.palabra).filter(Boolean)
  const n = Math.max(tam || 0, Math.min(14, Math.max(9, ...ws.map(w => w.length + 1))))
  for (let intento = 0; intento < 30; intento++) {
    const g = Array.from({ length: n }, () => Array(n).fill(''))
    const ubic = []
    let ok = true
    for (const w of [...ws].sort((a, b) => b.length - a.length)) {
      let puesto = false
      for (let t = 0; t < 200 && !puesto; t++) {
        const [df, dc] = DIRS[Math.floor(Math.random() * (intento < 15 ? 3 : DIRS.length))]
        const f = Math.floor(Math.random() * n), c = Math.floor(Math.random() * n)
        const ff = f + df * (w.length - 1), cc = c + dc * (w.length - 1)
        if (ff < 0 || ff >= n || cc < 0 || cc >= n) continue
        let cabe = true
        for (let i = 0; i < w.length; i++) { const x = g[f + df * i][c + dc * i]; if (x && x !== w[i]) { cabe = false; break } }
        if (!cabe) continue
        const celdas = []
        for (let i = 0; i < w.length; i++) { g[f + df * i][c + dc * i] = w[i]; celdas.push(`${f + df * i},${c + dc * i}`) }
        ubic.push({ palabra: w, celdas })
        puesto = true
      }
      if (!puesto) { ok = false; break }
    }
    if (!ok) continue
    const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
    for (let f = 0; f < n; f++) for (let c = 0; c < n; c++) if (!g[f][c]) g[f][c] = abc[Math.floor(Math.random() * abc.length)]
    return { n, grilla: g, ubicaciones: ubic }
  }
  return armarSopa(palabras.slice(0, Math.max(3, palabras.length - 1)), n + 1)
}

// Celdas en línea recta entre dos puntos (para seleccionar en la sopa)
export function linea(a, b) {
  const [f1, c1] = a, [f2, c2] = b
  const df = Math.sign(f2 - f1), dc = Math.sign(c2 - c1)
  const largo = Math.max(Math.abs(f2 - f1), Math.abs(c2 - c1))
  if (!(f1 === f2 || c1 === c2 || Math.abs(f2 - f1) === Math.abs(c2 - c1))) return null
  return Array.from({ length: largo + 1 }, (_, i) => `${f1 + df * i},${c1 + dc * i}`)
}
