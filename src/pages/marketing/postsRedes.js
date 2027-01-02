// Generador de imágenes para redes (canvas): cuadrado 1080×1080, vertical 1080×1350 e historia/estado 1080×1920.
export const FORMATOS = {
  cuadrado: { w: 1080, h: 1080, label: 'Cuadrado 1:1 (feed)' },
  vertical: { w: 1080, h: 1350, label: 'Vertical 4:5 (Instagram/LinkedIn)' },
  historia: { w: 1080, h: 1920, label: 'Historia / Estado de WhatsApp 9:16' },
}
export const ESTILOS = {
  guinda: { label: 'Guinda', fondo: ['#1a1114', '#5c0f14', '#8B1A1A'], texto: '#ffffff', acento: '#f6d78b', suave: 'rgba(255,255,255,.78)' },
  claro: { label: 'Claro', fondo: ['#fbf7f6', '#f6eef0', '#efe0e4'], texto: '#1a1114', acento: '#8B1A1A', suave: '#6f5b61' },
  noche: { label: 'Noche', fondo: ['#0f0b0d', '#1a1114', '#2a1418'], texto: '#ffffff', acento: '#e0b45a', suave: 'rgba(255,255,255,.72)' },
}
export const FOTOS = ['/sitio/4hcd.webp', '/sitio/2hcd.webp', '/sitio/ihcd.webp', '/sitio/5hcd.webp', '/sitio/3hcd.webp', '/sitio/campo-1.webp', '/sitio/3.webp', '/sitio/5.webp', '/marca/equipo-hcd.webp']

const cargarImg = src => new Promise((ok, mal) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = mal; i.src = src })

function lineas(ctx, texto, ancho) {
  const palabras = String(texto || '').split(/\s+/).filter(Boolean)
  const out = []; let l = ''
  for (const p of palabras) { const prueba = l ? `${l} ${p}` : p; if (ctx.measureText(prueba).width > ancho && l) { out.push(l); l = p } else l = prueba }
  if (l) out.push(l)
  return out
}
function texto(ctx, t, x, y, ancho, tam, peso, color, alto = 1.12, maxLineas = 6) {
  ctx.font = `${peso} ${tam}px "Plus Jakarta Sans", "Inter", Arial, sans-serif`
  ctx.fillStyle = color
  const ls = lineas(ctx, t, ancho).slice(0, maxLineas)
  ls.forEach((l, i) => ctx.fillText(l, x, y + i * tam * alto))
  return y + ls.length * tam * alto
}
function redondo(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath() }

export async function dibujarPost(canvas, d) {
  const F = FORMATOS[d.formato] || FORMATOS.cuadrado
  const E = ESTILOS[d.estilo] || ESTILOS.guinda
  canvas.width = F.w; canvas.height = F.h
  const ctx = canvas.getContext('2d')
  try { await Promise.all(['800 60px "Plus Jakarta Sans"', '600 30px Inter'].map(f => document.fonts?.load(f))) } catch (_) {}
  const M = 84, W = F.w - M * 2
  // Fondo
  const g = ctx.createLinearGradient(0, 0, F.w, F.h)
  g.addColorStop(0, E.fondo[0]); g.addColorStop(0.6, E.fondo[1]); g.addColorStop(1, E.fondo[2])
  ctx.fillStyle = g; ctx.fillRect(0, 0, F.w, F.h)
  if (d.foto) {
    try {
      const img = await cargarImg(d.foto)
      const alto = d.formato === 'historia' ? F.h * 0.42 : d.formato === 'vertical' ? F.h * 0.4 : F.h * 0.32
      const esc = Math.max(F.w / img.width, alto / img.height)
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, F.w, alto); ctx.clip()
      ctx.drawImage(img, (F.w - img.width * esc) / 2, (alto - img.height * esc) / 2, img.width * esc, img.height * esc)
      const v = ctx.createLinearGradient(0, alto * 0.35, 0, alto)
      v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, E.fondo[1])
      ctx.fillStyle = v; ctx.fillRect(0, 0, F.w, alto)
      const arriba = ctx.createLinearGradient(0, 0, 0, 260)
      arriba.addColorStop(0, 'rgba(0,0,0,.55)'); arriba.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = arriba; ctx.fillRect(0, 0, F.w, 260); ctx.restore()
    } catch (_) {}
  } else {
    // Adorno: círculos de datos
    ctx.save(); ctx.globalAlpha = 0.12; ctx.strokeStyle = E.acento; ctx.lineWidth = 3
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(F.w - 120, 160, 90 + i * 70, 0, Math.PI * 2); ctx.stroke() }
    ctx.restore()
  }
  // Logo y marca
  try {
    const logo = await cargarImg('/marca/logo-hcd-marca.webp')
    ctx.fillStyle = '#ffffff'; redondo(ctx, M, M - 20, 96, 96, 24); ctx.fill()
    ctx.drawImage(logo, M + 12, M - 8, 72, 72)
  } catch (_) {}
  ctx.font = '800 34px "Plus Jakarta Sans", Inter, Arial, sans-serif'; ctx.fillStyle = d.foto ? '#ffffff' : E.texto
  ctx.fillText('Hablando con Datos', M + 118, M + 42)

  const pieY = F.h - M - 40
  const limite = pieY - (d.cta ? 140 : 40)
  let inicio = d.foto ? (d.formato === 'historia' ? F.h * 0.47 : d.formato === 'vertical' ? F.h * 0.44 : F.h * 0.37) : (d.formato === 'historia' ? 420 : 300)
  // Se reduce el tamaño del texto hasta que todo quepa arriba del botón
  let k = 1
  for (; k > 0.55; k -= 0.05) { if (bloque(ctx, d, E, F, M, W, inicio, k, false) <= limite) break }
  bloque(ctx, d, E, F, M, W, inicio, k, true)
  // Pie: llamado a la acción y contacto
  if (d.cta) {
    ctx.font = '800 38px Inter, Arial, sans-serif'
    const w = Math.min(W, ctx.measureText(d.cta).width + 80)
    ctx.fillStyle = E.acento; redondo(ctx, M, pieY - 110, w, 84, 42); ctx.fill()
    ctx.fillStyle = d.estilo === 'claro' ? '#ffffff' : '#1a1114'; ctx.fillText(d.cta, M + 40, pieY - 55)
  }
  ctx.font = '600 30px Inter, Arial, sans-serif'; ctx.fillStyle = E.suave
  ctx.fillText(d.contacto || 'WhatsApp 222 354 9353 · hablandocondatos.com', M, pieY + 14)
}

// Título, subtítulo, puntos y fecha. Si dibujar es false solo mide hasta dónde llega.
function bloque(ctx, d, E, F, M, W, y, k, dibujar) {
  const t = (txt, x, yy, ancho, tam, peso, color, alto, max) => {
    ctx.font = `${peso} ${tam}px "Plus Jakarta Sans", "Inter", Arial, sans-serif`
    const ls = lineas(ctx, txt, ancho).slice(0, max)
    if (dibujar) { ctx.fillStyle = color; ls.forEach((l, i) => ctx.fillText(l, x, yy + i * tam * alto)) }
    return yy + ls.length * tam * alto
  }
  if (d.etiqueta) {
    ctx.font = `800 ${Math.round(30 * k)}px Inter, Arial, sans-serif`
    const w = ctx.measureText(d.etiqueta.toUpperCase()).width + 44
    if (dibujar) { ctx.fillStyle = E.acento; redondo(ctx, M, y - 44 * k, w, 60 * k, 30 * k); ctx.fill(); ctx.fillStyle = d.estilo === 'claro' ? '#ffffff' : '#1a1114'; ctx.fillText(d.etiqueta.toUpperCase(), M + 22, y - 3 * k) }
    y += 56 * k
  }
  const tamTitulo = Math.round((d.formato === 'historia' ? 104 : String(d.titulo || '').length > 36 ? 76 : 88) * k)
  y = t(d.titulo, M, y + tamTitulo * 0.7, W, tamTitulo, 800, E.texto, 1.06, 4)
  if (d.subtitulo) y = t(d.subtitulo, M, y + 26 * k, W, Math.round((d.formato === 'historia' ? 44 : 38) * k), 500, E.suave, 1.3, 4)
  const puntos = (d.puntos || []).filter(p => String(p).trim()).slice(0, 4)
  if (puntos.length) {
    y += 26 * k
    const tam = Math.round((d.formato === 'historia' ? 42 : 36) * k)
    for (const p of puntos) {
      if (dibujar) { ctx.fillStyle = E.acento; ctx.beginPath(); ctx.arc(M + 14, y + tam * 0.55, 10 * k, 0, Math.PI * 2); ctx.fill() }
      y = t(p, M + 44, y + tam, W - 44, tam, 600, E.texto, 1.25, 2) + 12 * k
    }
  }
  if (d.fecha) y = t(d.fecha, M, y + 44 * k, W, Math.round(38 * k), 700, E.acento, 1.2, 2)
  return y
}

export function descargarCanvas(canvas, nombre) {
  canvas.toBlob(b => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(b); a.download = `${nombre || 'post-hcd'}.png`; a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 3000)
  }, 'image/png')
}
