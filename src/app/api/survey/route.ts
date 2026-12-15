import { NextRequest, NextResponse } from 'next/server'
import { saveSurveyResponse, getSurveyResponses, getSurveyForm, getProducts, logActivity } from '@/lib/db'
import { isOwner } from '@/lib/ownerAuth'

export const dynamic = 'force-dynamic'

// Public survey endpoint. POST = someone answers a live survey (from /survey?f=ID or
// /reset/survey); answers save to db.surveys and show on the People timeline by email.
// Surveys are made and read in Campaigns › Surveys (/api/surveys, private).
export async function POST(req: NextRequest) {
  let b: { survey?: string; email?: string; name?: string; answers?: Record<string, string> }
  try { b = await req.json() } catch { return NextResponse.json({ error: 'bad request' }, { status: 400 }) }

  const survey = (b.survey || '').trim() || 'reset'
  const form = getSurveyForm(survey)
  if (!form || (form.status !== 'live' && !isOwner(req))) return NextResponse.json({ error: 'This survey is closed.' }, { status: 404 })
  const answers = (b.answers && typeof b.answers === 'object') ? b.answers : {}
  if (!Object.keys(answers).length) return NextResponse.json({ error: 'No answers submitted.' }, { status: 400 })

  const saved = saveSurveyResponse({ survey, email: b.email, name: b.name, answers })
  logActivity({
    type: 'note',
    title: `📝 Survey response · ${form.title}`,
    detail: `${b.name || b.email || 'someone'} answered "${form.title}" (Campaigns › Surveys)`,
    icon: '📝',
    source: 'survey',
  })
  return NextResponse.json({ ok: true, id: saved?.id })
}

// GET /api/survey?form=ID → the survey itself (questions only), for the public page.
// GET /api/survey?survey=ID → the answers. Owner only: they hold names and emails.
export async function GET(req: NextRequest) {
  const q = new URL(req.url).searchParams
  const formId = q.get('form')
  if (formId) {
    const f = getSurveyForm(formId)
    if (!f || (f.status !== 'live' && !isOwner(req))) return NextResponse.json({ error: 'This survey is closed.' }, { status: 404 })
    const product = f.product_id ? getProducts().find(p => p.id === f.product_id) : null
    const eyebrow = (product?.name || 'Be There For Her').toUpperCase()
    return NextResponse.json({ form: { id: f.id, title: f.title, intro: f.intro, thanks: f.thanks, eyebrow, questions: f.questions, status: f.status } })
  }
  if (!isOwner(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  return NextResponse.json({ responses: getSurveyResponses(q.get('survey') || undefined) })
}
