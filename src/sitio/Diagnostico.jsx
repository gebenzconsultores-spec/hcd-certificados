import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { PREGUNTAS } from './diagnostico.js'
import './sitio.css'

const WA = 'https://wa.me/522223549353'
const nivel = p => p >= 85 ? ['Lista para auditoría', '#1f8a6e'] : p >= 65 ? ['Preparación parcial', '#c9a24a'] : p >= 45 ? ['Riesgo moderado', '#e0702c'] : ['Riesgo alto', '#d23b22']

function calcular(resp) {
  let suma = 0, n = 0; const alertas = []
  PREGUNTAS.forEach((q, i) => { const o = resp[i] != null ? q.opts[resp[i]] : null; if (o && o.s != null) { suma += o.s; n++ } if (o && o.f) alertas.push(o) })
  return { puntaje: n ? Math.round(suma / n) : 0, n, alertas }
}

// Diagnóstico pre-auditoría: 11 preguntas → índice de preparación y alertas. El resultado se libera con los datos de contacto,
// que llegan al administrador como solicitud (Solicitudes del asistente).
export default function Diagnostico() {
  const [i, setI] = useState(0)
  const [resp, setResp] = useState([])
  const [etapa, setEtapa] = useState('quiz')
  const [f, setF] = useState({ empresa: '', tel: '', correo: '' })
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const r = calcular(resp)
  const q = PREGUNTAS[i]

  function elegir(k) {
    const n = resp.slice(); n[i] = k; setResp(n)
    setTimeout(() => { if (i >= PREGUNTAS.length - 1) setEtapa('datos'); else setI(i + 1) }, 260)
  }

  async function enviar(e) {
    e.preventDefault()
    if (!f.empresa.trim()) return setError('Escribe el nombre de tu empresa.')
    if (f.tel.replace(/\D/g, '').length < 10) return setError('Escribe un número de contacto de 10 dígitos.')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.correo.trim())) return setError('Escribe un correo válido.')
    setError(''); setEnviando(true)
    const mayores = r.alertas.filter(a => a.f === 'M').length
    const detalle = PREGUNTAS.map((p, k) => `${k + 1}. ${p.title}\n   → ${resp[k] != null ? p.opts[resp[k]].t : '—'}`).join('\n')
    try {
      await supabase.from('solicitudes_asistente').insert({
        origen_rol: 'publico', estado: 'nueva', empresa_nombre: f.empresa.trim(), contacto_nombre: f.empresa.trim(),
        contacto_correo: f.correo.trim(), contacto_whatsapp: f.tel.replace(/\D/g, '').slice(-10), curso_nombre: 'Diagnóstico pre-auditoría',
        resumen: `Diagnóstico pre-auditoría · índice ${r.puntaje}% · ${mayores} alerta(s) NC mayor · ${r.alertas.length - mayores} menor`,
        notas: `Índice de preparación: ${r.puntaje}% (${nivel(r.puntaje)[0]})\nAlertas:\n${r.alertas.map(a => `- [${a.f === 'M' ? 'Mayor' : 'Menor'}] ${a.a}`).join('\n') || 'Sin alertas'}\n\nRespuestas:\n${detalle}`.slice(0, 8000),
      })
    } catch (_) { /* el resultado se muestra aunque falle el registro */ }
    setEnviando(false); setEtapa('resultado')
  }

  const [nv, color] = nivel(r.puntaje)
  const mayores = r.alertas.filter(a => a.f === 'M').length
  return (
    <div className="dg">
      <div className="dg-texto">
        <p className="sw-etq sw-etq-oro">06 — Diagnóstico pre-auditoría</p>
        <h2>¿Qué tan lista está tu empresa para una auditoría?</h2>
        <p className="sw-lead sw-claro">Once preguntas sobre auditoría interna, personal capacitado, no conformidades, gestión de casos y evidencia documental. Al terminar verás tu índice de preparación, el riesgo de no conformidades y qué corregir.</p>
        <div className="dg-vivo" aria-live="polite">
          <span>Índice en vivo</span>
          <b style={{ filter: etapa === 'resultado' ? 'none' : 'blur(8px)' }}>{r.n ? `${r.puntaje}%` : '—'}</b>
          <small>{etapa === 'resultado' ? 'Liberado' : 'Se libera al dejar tus datos'}</small>
        </div>
      </div>

      <div className="dg-caja">
        {etapa === 'quiz' && (
          <>
            <div className="dg-prog"><span style={{ width: `${(i / PREGUNTAS.length) * 100}%` }} /></div>
            <p className="dg-meta">Pregunta {i + 1} de {PREGUNTAS.length} · <b>{q.cat}</b> · {q.tag}</p>
            <h3>{q.title}</h3>
            <div className="dg-ops" role="radiogroup" aria-label={q.title}>
              {q.opts.map((o, k) => (
                <button key={k} type="button" role="radio" aria-checked={resp[i] === k} className={resp[i] === k ? 'dg-op dg-op-on' : 'dg-op'} onClick={() => elegir(k)}>
                  <span>{'ABCD'[k]}</span>{o.t}
                </button>
              ))}
            </div>
            {i > 0 && <button type="button" className="dg-atras" onClick={() => setI(i - 1)}>← Pregunta anterior</button>}
          </>
        )}
        {etapa === 'datos' && (
          <form onSubmit={enviar} className="dg-form">
            <p className="dg-meta">Último paso</p>
            <h3>Déjanos tus datos para ver tu diagnóstico</h3>
            <label>Empresa *<input className="cr-campo" value={f.empresa} onChange={e => setF({ ...f, empresa: e.target.value })} autoComplete="organization" /></label>
            <label>Número de contacto *<input className="cr-campo" value={f.tel} onChange={e => setF({ ...f, tel: e.target.value })} inputMode="tel" autoComplete="tel" /></label>
            <label>Correo *<input className="cr-campo" value={f.correo} onChange={e => setF({ ...f, correo: e.target.value })} type="email" autoComplete="email" /></label>
            {error && <p className="dg-error" role="alert">{error}</p>}
            <button type="submit" className="sw-btn sw-btn-oro sw-btn-g" disabled={enviando}>{enviando ? 'Calculando…' : 'Ver mi diagnóstico →'}</button>
            <button type="button" className="dg-atras" onClick={() => { setEtapa('quiz'); setI(PREGUNTAS.length - 1) }}>← Volver</button>
            <small className="dg-suave">Tus datos se tratan conforme a nuestro Aviso de Privacidad.</small>
          </form>
        )}
        {etapa === 'resultado' && (
          <div className="dg-res">
            <div className="dg-anillo" style={{ '--p': r.puntaje, '--c': color }}><b>{r.puntaje}%</b></div>
            <h3 style={{ color }}>{nv}</h3>
            <p className="dg-suave">{f.empresa} · {mayores} alerta(s) de NC mayor · {r.alertas.length - mayores} de NC menor</p>
            {r.alertas.length ? (
              <ul className="dg-alertas">{r.alertas.map((a, k) => <li key={k} className={a.f === 'M' ? 'dg-mayor' : ''}><b>{a.f === 'M' ? 'NC mayor' : 'NC menor'}</b>{a.a}</li>)}</ul>
            ) : <p>Sin alertas de no conformidad en tus respuestas. ¡Bien!</p>}
            <div className="sw-hero-acc">
              <a className="sw-btn sw-btn-oro" target="_blank" rel="noopener noreferrer" href={`${WA}?text=${encodeURIComponent(`Hola, hice el diagnóstico pre-auditoría (${r.puntaje}%, ${mayores} alertas mayores) y quiero revisarlo con un consultor.`)}`}>Revisar con un consultor →</a>
              <button type="button" className="dg-atras" onClick={() => { setI(0); setResp([]); setEtapa('quiz') }}>Repetir</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
