'use client'
import { useState, useEffect, useCallback } from 'react'
import { Loader2, Sparkles, Plus, Trash2, Copy, ChevronLeft, ArrowUp, ArrowDown, X } from 'lucide-react'

// Campaigns › Surveys. Write a survey from a prompt, edit it, assign it to a business +
// product, open it to the public, and read every answer. Public link: /survey?f=ID.
type QType = 'scale' | 'choice' | 'text' | 'textarea'
type Q = { id: string; label: string; type: QType; options?: string[] }
type Form = {
  id: string; title: string; intro: string; thanks: string; branch_id: string; product_id: string
  status: 'draft' | 'live'; prompt?: string; questions: Q[]; created_at: string; updated_at: string; answers?: number
}
type Resp = { id: string; at: string; survey: string; email: string; name: string; answers: Record<string, string> }
type Opt = { id: string; name: string; branch_id?: string }

const label = { fontSize: '10.5px', fontWeight: 800, textTransform: 'uppercase' as const, letterSpacing: '0.05em', color: 'var(--text-subtle)' }
const input = { width: '100%', border: '1px solid var(--border)', borderRadius: '9px', padding: '7px 10px', fontSize: '13px', background: 'var(--bg)', color: 'var(--text)', fontFamily: 'inherit' as const }
const card = { border: '1px solid var(--border)', borderRadius: '12px', background: 'var(--bg)', padding: '14px 16px', marginBottom: '14px' }
const btn = (primary = false) => ({ display: 'inline-flex', alignItems: 'center', gap: '6px', border: primary ? 0 : '1px solid var(--border)', borderRadius: '9px', padding: '7px 13px', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', background: primary ? 'var(--accent, #5A4FCF)' : 'transparent', color: primary ? '#fff' : 'var(--text)' })
const TYPE_TEXT: Record<QType, string> = { scale: '1 to 5', choice: 'Pick one', text: 'Short answer', textarea: 'Long answer' }
const linkFor = (id: string) => `${typeof window !== 'undefined' ? window.location.origin : ''}${id === 'reset' ? '/reset/survey' : `/survey?f=${id}`}`
const when = (at: string) => { const d = new Date(at); return isNaN(+d) ? at : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) }

async function post(body: unknown) {
  const r = await fetch('/api/surveys', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return r.json().catch(() => ({ error: 'No answer.' }))
}

export default function SurveysPanel() {
  const [forms, setForms] = useState<Form[] | null>(null)
  const [branches, setBranches] = useState<Opt[]>([])
  const [products, setProducts] = useState<Opt[]>([])
  const [open, setOpen] = useState<string | null>(null)
  const [err, setErr] = useState('')

  const load = useCallback(async () => {
    const d = await fetch('/api/surveys').then(r => r.json()).catch(() => ({ error: 'Could not load surveys.' }))
    if (d.error) { setErr(d.error); return }
    setForms(d.forms); setBranches(d.branches); setProducts(d.products)
  }, [])
  useEffect(() => { load() }, [load])

  const current = forms?.find(f => f.id === open)
  if (current) return <SurveyEditor key={current.id} form={current} branches={branches} products={products} onBack={() => { setOpen(null); load() }} onSaved={load} />

  return (
    <div>
      <NewSurvey branches={branches} products={products} onMade={f => { load(); setOpen(f.id) }} />
      {err && <p style={{ color: '#b23b3b', fontSize: 12.5 }}>{err}</p>}
      <div style={card}>
        <p style={{ ...label, margin: '0 0 8px' }}>Your surveys{forms ? ` · ${forms.length}` : ''}</p>
        {!forms && !err && <p style={{ fontSize: 12.5, color: 'var(--text-subtle)' }}><Loader2 size={12} className="animate-spin" /> Loading…</p>}
        {forms?.length === 0 && <p style={{ fontSize: 12.5, color: 'var(--text-subtle)' }}>No surveys yet. Write one above.</p>}
        {forms?.map(f => (
          <button key={f.id} onClick={() => setOpen(f.id)} style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 10, textAlign: 'left', border: 0, borderTop: '1px solid var(--border)', background: 'transparent', padding: '10px 2px', cursor: 'pointer', fontFamily: 'inherit', color: 'var(--text)' }}>
            <span style={{ flex: 1 }}>
              <strong style={{ fontSize: 13.5 }}>{f.title}</strong>
              <span style={{ display: 'block', fontSize: 11.5, color: 'var(--text-subtle)' }}>
                {branches.find(b => b.id === f.branch_id)?.name || 'No business'} · {products.find(p => p.id === f.product_id)?.name || 'No product'} · {f.questions.length} questions
              </span>
            </span>
            <span style={{ fontSize: 11.5, fontWeight: 700, color: f.status === 'live' ? '#2D6E3E' : 'var(--text-subtle)' }}>{f.status === 'live' ? '● Open' : 'Draft'}</span>
            <span style={{ fontSize: 12, fontWeight: 700, minWidth: 74, textAlign: 'right' }}>{f.answers ?? 0} answer{f.answers === 1 ? '' : 's'}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

function BizProduct({ branch, product, branches, products, onChange }: { branch: string; product: string; branches: Opt[]; products: Opt[]; onChange: (b: string, p: string) => void }) {
  const list = products.filter(p => !branch || p.branch_id === branch)
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      <select value={branch} onChange={e => { const b = e.target.value; onChange(b, products.find(p => p.id === product)?.branch_id === b ? product : '') }} style={{ ...input, width: 'auto' }}>
        <option value="">Business…</option>
        {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
      </select>
      <select value={product} onChange={e => { const p = e.target.value; onChange(products.find(x => x.id === p)?.branch_id || branch, p) }} style={{ ...input, width: 'auto' }}>
        <option value="">Product…</option>
        {list.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    </div>
  )
}

function NewSurvey({ branches, products, onMade }: { branches: Opt[]; products: Opt[]; onMade: (f: Form) => void }) {
  const [prompt, setPrompt] = useState('')
  const [branch, setBranch] = useState('')
  const [product, setProduct] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const write = async () => {
    setBusy(true); setErr('')
    const r = await post({ action: 'write', prompt, branch_id: branch, product_id: product })
    setBusy(false)
    if (r.error) setErr(r.error); else { setPrompt(''); onMade(r.form) }
  }
  const blank = async () => {
    const r = await post({ action: 'save', form: { title: 'New survey', branch_id: branch, product_id: product, status: 'draft', questions: [{ id: 'q1', label: 'What would you like Mandi to know?', type: 'textarea' }] } })
    if (r.error) setErr(r.error); else onMade(r.form)
  }
  return (
    <div style={card}>
      <p style={{ ...label, margin: '0 0 8px' }}>New survey · say what it&rsquo;s for</p>
      <textarea rows={3} value={prompt} onChange={e => setPrompt(e.target.value)} placeholder="e.g. Ask Wellspring members what they want more of, and what almost made them cancel." style={{ ...input, resize: 'vertical' }} />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
        <BizProduct branch={branch} product={product} branches={branches} products={products} onChange={(b, p) => { setBranch(b); setProduct(p) }} />
        <span style={{ flex: 1 }} />
        <button style={btn()} onClick={blank}><Plus size={13} /> Start blank</button>
        <button style={btn(true)} disabled={busy || !prompt.trim()} onClick={write}>{busy ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />} {busy ? 'Writing…' : 'Write it'}</button>
      </div>
      {err && <p style={{ color: '#b23b3b', fontSize: 12.5, margin: '8px 0 0' }}>{err}</p>}
      <p style={{ fontSize: 11.5, color: 'var(--text-subtle)', margin: '8px 0 0' }}>It comes back as a draft. Nobody can open it until you switch it to Open.</p>
    </div>
  )
}

function SurveyEditor({ form, branches, products, onBack, onSaved }: { form: Form; branches: Opt[]; products: Opt[]; onBack: () => void; onSaved: () => void }) {
  const [f, setF] = useState(form)
  const [view, setView] = useState<'edit' | 'answers'>(form.answers ? 'answers' : 'edit')
  const [msg, setMsg] = useState('')
  const [dirty, setDirty] = useState(false)
  const up = (patch: Partial<Form>) => { setF(x => ({ ...x, ...patch })); setDirty(true) }
  const upQ = (i: number, patch: Partial<Q>) => up({ questions: f.questions.map((q, n) => n === i ? { ...q, ...patch } : q) })
  const move = (i: number, d: number) => { const qs = [...f.questions]; const j = i + d; if (j < 0 || j >= qs.length) return; [qs[i], qs[j]] = [qs[j], qs[i]]; up({ questions: qs }) }

  const save = async (patch: Partial<Form> = {}) => {
    const r = await post({ action: 'save', form: { ...f, ...patch } })
    if (r.error) { setMsg(r.error); return }
    setF(x => ({ ...x, ...r.form })); setDirty(false); setMsg('Saved.'); onSaved()
  }
  const del = async () => {
    if (!confirm(`Delete "${f.title}"? Its link stops working. Answers already sent are kept.`)) return
    await post({ action: 'delete', id: f.id }); onBack()
  }
  const link = linkFor(f.id)

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
        <button style={btn()} onClick={() => { if (!dirty || confirm('Leave without saving your edits?')) onBack() }}><ChevronLeft size={13} /> All surveys</button>
        <span style={{ flex: 1 }} />
        {(['edit', 'answers'] as const).map(v => (
          <button key={v} style={{ ...btn(view === v) }} onClick={() => setView(v)}>{v === 'edit' ? 'Edit' : `Answers · ${form.answers ?? 0}`}</button>
        ))}
      </div>

      <div style={card}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <strong style={{ fontSize: 15, flex: 1 }}>{f.title}</strong>
          <span style={{ fontSize: 12, fontWeight: 700, color: f.status === 'live' ? '#2D6E3E' : 'var(--text-subtle)' }}>{f.status === 'live' ? '● Open to the public' : 'Draft · closed'}</span>
          <button style={btn(f.status !== 'live')} onClick={() => save({ status: f.status === 'live' ? 'draft' : 'live' })}>{f.status === 'live' ? 'Close it' : 'Open it'}</button>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10, flexWrap: 'wrap' }}>
          <code style={{ fontSize: 12, background: 'rgba(90,79,207,0.06)', padding: '5px 8px', borderRadius: 7, wordBreak: 'break-all' }}>{link}</code>
          <button style={btn()} onClick={() => { navigator.clipboard?.writeText(link); setMsg('Link copied.') }}><Copy size={13} /> Copy link</button>
          {f.status !== 'live' && <span style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>The link shows &ldquo;closed&rdquo; until you open it.</span>}
        </div>
        {msg && <p style={{ fontSize: 12.5, margin: '8px 0 0' }}>{msg} <button onClick={() => setMsg('')} style={{ border: 0, background: 'transparent', cursor: 'pointer', color: 'var(--text-subtle)' }}><X size={11} /></button></p>}
      </div>

      {view === 'answers' ? <Answers form={f} /> : (
        <>
          <div style={card}>
            <p style={{ ...label, margin: '0 0 6px' }}>Business and product</p>
            <BizProduct branch={f.branch_id} product={f.product_id} branches={branches} products={products} onChange={(b, p) => up({ branch_id: b, product_id: p })} />
            <p style={{ ...label, margin: '14px 0 6px' }}>Title</p>
            <input value={f.title} onChange={e => up({ title: e.target.value })} style={input} />
            <p style={{ ...label, margin: '12px 0 6px' }}>Under the title</p>
            <textarea rows={2} value={f.intro} onChange={e => up({ intro: e.target.value })} style={{ ...input, resize: 'vertical' }} />
            <p style={{ ...label, margin: '12px 0 6px' }}>Thank-you message (after they send it)</p>
            <textarea rows={2} value={f.thanks} onChange={e => up({ thanks: e.target.value })} style={{ ...input, resize: 'vertical' }} />
          </div>

          <div style={card}>
            <p style={{ ...label, margin: '0 0 8px' }}>Questions · name and email are always asked first (both optional)</p>
            {f.questions.map((q, i) => (
              <div key={i} style={{ borderTop: '1px solid var(--border)', padding: '10px 0' }}>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text-subtle)', width: 18 }}>{i + 1}</span>
                  <input value={q.label} onChange={e => upQ(i, { label: e.target.value })} style={{ ...input, flex: 1 }} />
                  <select value={q.type} onChange={e => { const t = e.target.value as QType; upQ(i, { type: t, options: t === 'choice' ? (q.options?.length ? q.options : ['Yes', 'No']) : undefined }) }} style={{ ...input, width: 'auto' }}>
                    {(Object.keys(TYPE_TEXT) as QType[]).map(t => <option key={t} value={t}>{TYPE_TEXT[t]}</option>)}
                  </select>
                  <button title="Move up" style={{ ...btn(), padding: '6px' }} onClick={() => move(i, -1)}><ArrowUp size={12} /></button>
                  <button title="Move down" style={{ ...btn(), padding: '6px' }} onClick={() => move(i, 1)}><ArrowDown size={12} /></button>
                  <button title="Remove" style={{ ...btn(), padding: '6px', color: '#b23b3b' }} onClick={() => up({ questions: f.questions.filter((_, n) => n !== i) })}><Trash2 size={12} /></button>
                </div>
                {q.type === 'choice' && (
                  <div style={{ marginLeft: 24, marginTop: 6 }}>
                    <input value={(q.options ?? []).join(', ')} onChange={e => upQ(i, { options: e.target.value.split(',').map(o => o.trimStart()) })} style={input} placeholder="Options, split by commas" />
                    <span style={{ fontSize: 11, color: 'var(--text-subtle)' }}>Options, split by commas</span>
                  </div>
                )}
              </div>
            ))}
            <button style={{ ...btn(), marginTop: 8 }} onClick={() => up({ questions: [...f.questions, { id: `q${Date.now().toString(36)}`, label: '', type: 'text' }] })}><Plus size={13} /> Add a question</button>
          </div>

          <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
            <button style={btn(true)} disabled={!dirty} onClick={() => save()}>{dirty ? 'Save changes' : 'Saved'}</button>
            <span style={{ flex: 1 }} />
            <button style={{ ...btn(), color: '#b23b3b', borderColor: '#b23b3b' }} onClick={del}><Trash2 size={13} /> Delete survey</button>
          </div>
          {f.prompt && <p style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>You asked for: &ldquo;{f.prompt}&rdquo;</p>}
        </>
      )}
    </div>
  )
}

function Answers({ form }: { form: Form }) {
  const [rows, setRows] = useState<Resp[] | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    fetch(`/api/survey?survey=${encodeURIComponent(form.id)}`).then(r => r.json())
      .then(d => { if (d.error) setErr(d.error); else setRows([...(d.responses || [])].reverse()) })
      .catch(() => setErr('Could not load the answers.'))
  }, [form.id])
  const q = (id: string) => form.questions.find(x => x.id === id)
  return (
    <div style={card}>
      <p style={{ ...label, margin: '0 0 8px' }}>Answers{rows ? ` · ${rows.length}` : ''}</p>
      {err && <p style={{ color: '#b23b3b', fontSize: 12.5, margin: 0 }}>{err}</p>}
      {!rows && !err && <p style={{ fontSize: 12.5, color: 'var(--text-subtle)', margin: 0 }}><Loader2 size={12} className="animate-spin" /> Loading…</p>}
      {rows?.length === 0 && <p style={{ fontSize: 12.5, color: 'var(--text-subtle)', margin: 0 }}>No one has filled this out yet. Answers show up here as soon as someone sends one.</p>}
      {rows?.map(r => (
        <details key={r.id} style={{ borderTop: '1px solid var(--border)', padding: '8px 0' }}>
          <summary style={{ cursor: 'pointer', fontSize: 13 }}>
            <strong>{r.name || r.email || 'No name given'}</strong>{r.name && r.email ? <span style={{ color: 'var(--text-subtle)' }}> · {r.email}</span> : null}<span style={{ color: 'var(--text-subtle)' }}> · {when(r.at)}</span>
          </summary>
          {Object.entries(r.answers).filter(([, v]) => String(v).trim()).map(([k, v]) => (
            <div key={k} style={{ margin: '6px 0 0' }}>
              <p style={{ fontSize: 11.5, color: 'var(--text-subtle)', margin: 0 }}>{q(k)?.label || 'A question you have since removed'}</p>
              <p style={{ fontSize: 13, margin: '1px 0 0', whiteSpace: 'pre-wrap' }}>{q(k)?.type === 'scale' ? `${v} out of 5` : v}</p>
            </div>
          ))}
        </details>
      ))}
    </div>
  )
}
