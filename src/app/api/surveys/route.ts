import { NextRequest, NextResponse } from 'next/server'
import { getSurveyForms, getSurveyForm, saveSurveyForm, deleteSurveyForm, getSurveyResponses, getBranches, getProducts, type SurveyForm } from '@/lib/db'
import { isOwner } from '@/lib/ownerAuth'
import { fableText } from '@/lib/fable'

export const dynamic = 'force-dynamic'

// Campaigns › Surveys (owner only). GET = every survey with its answer count, plus the
// businesses and products to assign it to. POST actions:
//   write  {prompt, branch_id, product_id} → the writer drafts a survey (saved as a draft)
//   save   {form}                          → save her edits (new or existing)
//   delete {id}                            → remove the survey (its answers are kept)
function guard(req: NextRequest) {
  return process.env.STATION_KEY && !isOwner(req) ? NextResponse.json({ error: 'unauthorized' }, { status: 401 }) : null
}

export async function GET(req: NextRequest) {
  const g = guard(req); if (g) return g
  const all = getSurveyResponses()
  const forms = getSurveyForms().map(f => ({ ...f, answers: all.filter(r => r.survey === f.id).length }))
  const products = getProducts().map(p => ({ id: p.id, name: p.name, branch_id: p.branch_id ?? (p.brand === 'wfh' ? 'wfh' : 'joyful_media') }))
  return NextResponse.json({ forms, branches: getBranches().map(b => ({ id: b.id, name: b.short || b.name })), products })
}

const WRITE_RULES = `You write short surveys for Mandi Beck, a mom of four who runs mindfulness and AI-for-moms businesses.
Write the survey she asks for. Rules:
- 3 to 7 questions. Short, warm, plain words a tired mom reads in two minutes. One idea per question.
- Talk to the reader ("you"), never about her. No jargon, no labels for her feelings.
- Mix the types where it fits: "scale" (1 to 5), "choice" (give 2 to 5 options), "text" (one line), "textarea" (longer).
- End with one open question that lets her say anything.
- No placeholders or [brackets]. Every line finished and ready to send.
Return JSON only: {"title": string, "intro": string (one or two sentences), "thanks": string (one or two sentences, in Mandi's voice), "questions": [{"label": string, "type": "scale"|"choice"|"text"|"textarea", "options"?: string[]}]}`

export async function POST(req: NextRequest) {
  const g = guard(req); if (g) return g
  let b: { action?: string; prompt?: string; branch_id?: string; product_id?: string; form?: Partial<SurveyForm> & { title: string }; id?: string }
  try { b = await req.json() } catch { return NextResponse.json({ error: 'bad request' }, { status: 400 }) }

  if (b.action === 'write') {
    const prompt = (b.prompt || '').trim()
    if (!prompt) return NextResponse.json({ error: 'Say what the survey is for first.' }, { status: 400 })
    const branch = getBranches().find(x => x.id === b.branch_id)
    const product = getProducts().find(x => x.id === b.product_id)
    const ctx = [branch && `Business: ${branch.name} (${branch.tagline})`, product && `Product: ${product.name} (${product.price ?? ''}). ${product.mission}`].filter(Boolean).join('\n')
    let draft: { title?: string; intro?: string; thanks?: string; questions?: SurveyForm['questions'] }
    try {
      const out = await fableText({ instructions: WRITE_RULES, input: `${ctx ? ctx + '\n\n' : ''}What Mandi wants: ${prompt}`, json: true, job: 'write_short', maxTokens: 3000 })
      draft = JSON.parse(out)
    } catch (e) {
      return NextResponse.json({ error: `The writer couldn't draft it: ${e instanceof Error ? e.message : 'try again'}` }, { status: 502 })
    }
    if (!draft.title || !draft.questions?.length) return NextResponse.json({ error: 'The writer came back empty. Try again.' }, { status: 502 })
    const f = saveSurveyForm({
      title: draft.title, intro: draft.intro ?? '', thanks: draft.thanks ?? '',
      questions: draft.questions.map((q, i) => ({ ...q, id: `q${i + 1}` })),
      branch_id: (branch?.id ?? '') as SurveyForm['branch_id'], product_id: product?.id ?? '', status: 'draft', prompt,
    })
    return NextResponse.json({ ok: true, form: f })
  }

  if (b.action === 'save') {
    if (!b.form?.title?.trim()) return NextResponse.json({ error: 'Give it a title.' }, { status: 400 })
    if (b.form.id && !getSurveyForm(b.form.id)) return NextResponse.json({ error: 'That survey is gone.' }, { status: 404 })
    return NextResponse.json({ ok: true, form: saveSurveyForm(b.form) })
  }

  if (b.action === 'delete') {
    if (!b.id) return NextResponse.json({ error: 'Which survey?' }, { status: 400 })
    return NextResponse.json({ ok: deleteSurveyForm(b.id) })
  }

  return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
}
