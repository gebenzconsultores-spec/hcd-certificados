// Marketing: campañas de correo (Resend), textos con IA para posts/correos/WhatsApp y bajas de la lista.
// Solo administradores con el permiso "marketing" (se revisa con su sesión de Supabase).
// Variables en Vercel: RESEND_API_KEY y MARKETING_REMITENTE (ej. "Hablando con Datos <ventas@hablandocondatos.com.mx>").
import crypto from 'node:crypto'
import { sb, urlSupabase, llavePublica } from './_sesion.js'

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const llaveBaja = () => crypto.createHmac('sha256', String(process.env.SESION_SECRETO || process.env.SUPABASE_JWT_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || 'hcd')).update('hcd-baja-v1').digest()
const firmaBaja = correo => crypto.createHmac('sha256', llaveBaja()).update(String(correo).toLowerCase()).digest('base64url').slice(0, 22)
const origen = req => `https://${req.headers['x-forwarded-host'] || req.headers.host || 'www.hablandocondatos.com'}`

async function adminCon(req, seccion) {
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  if (!token) return null
  const anon = llavePublica()
  const u = await fetch(`${urlSupabase()}/auth/v1/user`, { headers: { apikey: anon, authorization: `Bearer ${token}` } })
  if (!u.ok) return null
  const user = await u.json()
  const p = await fetch(`${urlSupabase()}/rest/v1/rpc/admin_puede`, { method: 'POST', headers: { apikey: anon, authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ p_seccion: seccion }) })
  if (p.status === 404) return { email: user.email, sinSQL: true }
  if (!p.ok || (await p.json()) !== true) return null
  return { email: user.email }
}

// Plantilla del correo con la marca y la liga para darse de baja
function plantilla({ cuerpoHtml, boton, liga, baja, sitio }) {
  return `<!doctype html><html lang="es"><body style="margin:0;background:#f6eef0;font-family:Arial,Helvetica,sans-serif;color:#1a1114">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6eef0;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:18px;overflow:hidden">
<tr><td style="background:#1a1114;background:linear-gradient(135deg,#1a1114,#8B1A1A);padding:22px 28px">
<img src="${sitio}/marca/logo-hcd-marca.webp" width="40" height="40" alt="" style="vertical-align:middle;border-radius:10px;background:#fff;padding:4px">
<span style="color:#fff;font-size:18px;font-weight:bold;vertical-align:middle;margin-left:10px">Hablando con Datos</span></td></tr>
<tr><td style="padding:28px;font-size:16px;line-height:1.6">${cuerpoHtml}
${boton && liga ? `<p style="margin:26px 0 6px"><a href="${esc(liga)}" style="display:inline-block;background:#8B1A1A;color:#fff;text-decoration:none;font-weight:bold;padding:14px 26px;border-radius:999px">${esc(boton)}</a></p>` : ''}
</td></tr>
<tr><td style="padding:18px 28px 26px;border-top:1px solid #f0e4e7;font-size:12px;color:#7a676d;line-height:1.5">
Hablando con Datos · Puebla, México · WhatsApp 222 354 9353 · <a href="${sitio}" style="color:#8B1A1A">hablandocondatos.com</a><br>
Recibes este correo porque eres alumno, cliente o pediste información a HCD. <a href="${esc(baja)}" style="color:#7a676d">Ya no quiero recibir correos</a>.
</td></tr></table></td></tr></table></body></html>`
}

// Texto plano con párrafos → HTML seguro (admite **negritas**)
const aHtml = t => esc(t).split(/\n{2,}/).map(p => `<p style="margin:0 0 14px">${p.replace(/\n/g, '<br>').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}</p>`).join('')

async function iaJSON({ sistema, pedido, esquema }) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: process.env.CAMPUS_IA_MODELO || process.env.ASISTENTE_MODELO || 'claude-haiku-5-5', max_tokens: 2000, system: sistema,
      tools: [{ name: 'texto', description: 'Devuelve el texto', input_schema: esquema }], tool_choice: { type: 'tool', name: 'texto' },
      messages: [{ role: 'user', content: pedido }] }),
  })
  const d = await r.json()
  if (!r.ok) throw new Error(d?.error?.message || `IA ${r.status}`)
  return (d.content || []).find(x => x.type === 'tool_use')?.input || null
}

const MARCA = 'Eres el área de marketing de Hablando con Datos (HCD), consultoría mexicana de capacitación y calidad industrial (IATF 16949, ISO 9001, Core Tools, Lean Six Sigma), con Campus en línea, membresía para alumnos y portal para empresas. Escribes en español de México, claro, cercano y profesional, sin exagerar ni prometer lo que no está. Ortografía impecable. WhatsApp 222 354 9353.'

export default async function handler(req, res) {
  res.setHeader('cache-control', 'no-store')

  // Baja de la lista (liga del correo)
  if (req.method === 'GET' && req.query?.baja) {
    const correo = String(req.query.baja).toLowerCase().slice(0, 200)
    res.setHeader('content-type', 'text/html; charset=utf-8')
    if (firmaBaja(correo) !== String(req.query.t || '')) return res.status(400).send('<p style="font-family:sans-serif">Liga inválida.</p>')
    try { await sb('mk_bajas', { metodo: 'POST', cuerpo: { correo }, preferir: 'resolution=ignore-duplicates' }) } catch (_) {}
    return res.status(200).send(`<!doctype html><meta name="viewport" content="width=device-width"><div style="font-family:sans-serif;max-width:480px;margin:60px auto;padding:0 20px;text-align:center"><h2 style="color:#8B1A1A">Listo</h2><p>${esc(correo)} ya no recibirá correos de promoción de Hablando con Datos. Tus constancias y avisos de tus cursos siguen llegando.</p></div>`)
  }
  if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return res.status(405).json({ error: 'Método no permitido' }) }

  let b = req.body
  if (typeof b === 'string') { try { b = JSON.parse(b) } catch (_) { b = {} } }
  b = b || {}
  const admin = await adminCon(req, 'marketing').catch(() => null)
  if (!admin) return res.status(403).json({ error: 'No tienes permiso de Marketing.' })

  try {
    if (b.accion === 'estado') {
      return res.status(200).json({ ok: true, correo: !!process.env.RESEND_API_KEY, remitente: process.env.MARKETING_REMITENTE || null, ia: !!process.env.ANTHROPIC_API_KEY, sinSQL: !!admin.sinSQL })
    }

    if (b.accion === 'redactar') {
      if (!process.env.ANTHROPIC_API_KEY) return res.status(200).json({ error: 'Falta ANTHROPIC_API_KEY en Vercel.' })
      const tipo = ['correo', 'post', 'whatsapp'].includes(b.tipo) ? b.tipo : 'post'
      const tema = String(b.tema || '').slice(0, 800)
      const extra = `Tema o instrucción: ${tema}\nPúblico: ${String(b.publico || 'alumnos y empresas').slice(0, 200)}\nTono: ${String(b.tono || 'profesional y cercano').slice(0, 80)}`
      const esquemas = {
        correo: { type: 'object', properties: { asunto: { type: 'string', description: 'Máx. 60 caracteres, sin clickbait' }, cuerpo: { type: 'string', description: 'Correo de 90 a 170 palabras en párrafos separados por línea en blanco. Empieza con "Hola {{nombre}}," y termina invitando a la acción.' }, boton: { type: 'string', description: 'Texto del botón, 2 a 4 palabras' } }, required: ['asunto', 'cuerpo', 'boton'] },
        post: { type: 'object', properties: { titulo: { type: 'string', description: 'Máx. 48 caracteres, gancho fuerte' }, subtitulo: { type: 'string', description: 'Máx. 90 caracteres' }, puntos: { type: 'array', items: { type: 'string' }, description: '3 o 4 puntos breves (máx. 40 caracteres cada uno)' }, cta: { type: 'string', description: 'Llamado a la acción de 2 a 4 palabras' }, caption: { type: 'string', description: 'Texto para Facebook/LinkedIn/Instagram de 60 a 120 palabras con 4 a 6 hashtags al final' } }, required: ['titulo', 'subtitulo', 'puntos', 'cta', 'caption'] },
        whatsapp: { type: 'object', properties: { mensaje: { type: 'string', description: 'Mensaje de WhatsApp de 40 a 90 palabras, cercano, con 1 o 2 emojis, empieza con "Hola {{nombre}}"' } }, required: ['mensaje'] },
      }
      const r = await iaJSON({ sistema: MARCA, pedido: `Escribe un ${tipo === 'post' ? 'post para redes sociales' : tipo === 'correo' ? 'correo de campaña' : 'mensaje de WhatsApp'}.\n${extra}`, esquema: esquemas[tipo] })
      return res.status(200).json({ ok: true, resultado: r })
    }

    if (b.accion === 'enviar') {
      if (!process.env.RESEND_API_KEY) return res.status(200).json({ error: 'Falta configurar RESEND_API_KEY en Vercel para enviar correos.' })
      const remitente = process.env.MARKETING_REMITENTE || 'Hablando con Datos <ventas@hablandocondatos.com.mx>'
      const lista = (Array.isArray(b.destinatarios) ? b.destinatarios : []).slice(0, 100)
        .map(d => ({ correo: String(d.correo || '').trim().toLowerCase(), nombre: String(d.nombre || '').trim().split(/\s+/)[0] || '' }))
        .filter(d => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.correo) && !/@sin-correo\.hcd$/.test(d.correo))
      if (!lista.length) return res.status(200).json({ ok: true, enviados: 0, omitidos: 0 })
      const bajas = await sb(`mk_bajas?select=correo&correo=in.(${lista.map(d => `"${d.correo.replace(/"/g, '')}"`).join(',')})`).catch(() => [])
      const fuera = new Set((bajas || []).map(x => x.correo))
      const final = lista.filter(d => !fuera.has(d.correo))
      const sitio = origen(req)
      const asunto = String(b.asunto || '').slice(0, 140)
      const cuerpo = String(b.cuerpo || '').slice(0, 20000)
      const correos = final.map(d => {
        const baja = `${sitio}/api/marketing?baja=${encodeURIComponent(d.correo)}&t=${firmaBaja(d.correo)}`
        const personal = cuerpo.replace(/\{\{\s*nombre\s*\}\}/g, d.nombre || '')
        return {
          from: remitente, to: [d.correo], subject: asunto.replace(/\{\{\s*nombre\s*\}\}/g, d.nombre || ''),
          html: plantilla({ cuerpoHtml: aHtml(personal), boton: b.boton, liga: b.liga, baja, sitio }),
          text: `${personal}\n\n${b.liga ? `${b.boton || 'Ver más'}: ${b.liga}\n\n` : ''}Para no recibir más correos: ${baja}`,
          headers: { 'List-Unsubscribe': `<${baja}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
          reply_to: process.env.MARKETING_RESPONDER_A || 'ventas@hablandocondatos.com.mx',
        }
      })
      const r = await fetch('https://api.resend.com/emails/batch', { method: 'POST', headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify(correos) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) return res.status(200).json({ error: `El proveedor de correo respondió: ${j?.message || r.status}` })
      if (b.campana_id && /^[0-9a-f-]{36}$/i.test(b.campana_id)) {
        try {
          const [c] = await sb(`mk_campanas?select=enviados&id=eq.${b.campana_id}&limit=1`)
          await sb(`mk_campanas?id=eq.${b.campana_id}`, { metodo: 'PATCH', cuerpo: { enviados: (c?.enviados || 0) + correos.length, estado: b.ultimo ? 'enviada' : 'enviando', enviada_at: b.ultimo ? new Date().toISOString() : null } })
        } catch (_) {}
      }
      return res.status(200).json({ ok: true, enviados: correos.length, omitidos: lista.length - final.length })
    }
    return res.status(400).json({ error: 'Acción desconocida' })
  } catch (e) {
    console.error('marketing', b.accion, e.message)
    return res.status(500).json({ error: e.message || 'Error' })
  }
}

