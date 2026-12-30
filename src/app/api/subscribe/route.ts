import { NextRequest, NextResponse, after } from 'next/server'
import { addWaitlistEntry, logActivity, logSend, setUnsubscribed } from '@/lib/db'
import { recordSignup } from '@/lib/productHistory'
import { resendSend, resendAddContact } from '@/lib/resend'
import { renderBrandEmail } from '@/lib/emailTemplate'
import { unsubscribeUrl, unsubscribeApiUrl } from '@/lib/unsubscribe'

export const dynamic = 'force-dynamic'

// SUBSCRIBE (bethereforher.com/subscribe). POST {name?, email} → saved in RISE as a Joyful Media
// subscriber (source "btfh-subscribe", see SOURCE_SUB in lib/db.ts), then one welcome email.
const SOURCE = 'btfh-subscribe'
const SUBJECT = 'You’re in. Here’s where to start.'

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  const email = typeof b.email === 'string' ? b.email.trim().toLowerCase().slice(0, 160) : ''
  const name = typeof b.name === 'string' ? b.name.trim().slice(0, 80) : ''
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: 'Please add a valid email.' }, { status: 400 })

  const { duplicate } = addWaitlistEntry({ email, name, source: SOURCE, note: 'newsletter' })
  setUnsubscribed(email, false)   // she asked to be on the list, so an old opt-out no longer applies
  if (duplicate) return NextResponse.json({ ok: true })   // already in: no second welcome

  recordSignup({ email, source: SOURCE, note: 'newsletter' })
  logActivity({ type: 'note', title: `🌙 New subscriber: ${name || email}`, detail: 'bethereforher.com/subscribe', icon: '🌙', source: 'bethereforher' })
  after(() => welcome(email, name))
  return NextResponse.json({ ok: true })
}

async function welcome(email: string, name: string) {
  if (process.env.RESEND_AUDIENCE_ID) await resendAddContact(email, name)
  const oneClick = unsubscribeApiUrl(email)
  const html = renderBrandEmail('btfh', {
    preheader: 'Seven minutes, headphones, after bedtime.',
    heading: 'You’re in.',
    body: `${name ? `Hi ${name.split(' ')[0]},` : 'Hi,'}

You’ve been there for everyone. This is where you practice being there for her: the woman in the mirror.

Start tonight. “The Little You” is a free seven-minute meditation. Headphones on, after bedtime. No experience needed.`,
    cta_label: 'Listen to The Little You',
    cta_url: 'https://www.bethereforher.com/intuition',
    ps: 'My emails come from “AI Mom.” That’s me. If this landed in Promotions or Spam, move it to your inbox so you don’t miss the next one.',
    reason: 'You subscribed at bethereforher.com.',
  }, { unsubscribeUrl: unsubscribeUrl(email) ?? undefined })
  const r = await resendSend(email, SUBJECT, html, undefined, undefined,
    oneClick ? { 'List-Unsubscribe': `<${oneClick}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : undefined)
  logSend({ email, subject: SUBJECT, product: 'btfh-welcome', status: r.ok ? 'sent' : 'failed', via: 'resend' })
  if (!r.ok) logActivity({ type: 'note', title: '⚠ Subscribe welcome email failed', detail: `${email}: ${r.error ?? ''}`, icon: '⚠️', source: 'bethereforher' })
}
