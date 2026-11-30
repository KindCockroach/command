import { NextRequest, NextResponse } from 'next/server'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { addContactLabelByEmail, getProducts, logActivity } from '@/lib/db'
import { recordProduct } from '@/lib/productHistory'

export const dynamic = 'force-dynamic'

// Phase 8 · C1: Stripe → People. A paid checkout writes "bought" on the buyer's product history
// and labels her Paid Customer (a Wellspring checkout also turns on member_wellspring).
// OFF until STRIPE_WEBHOOK_SECRET is set (Mandi adds the endpoint in Stripe herself:
// https://www.aiworksforher.com/api/stripe/webhook, event checkout.session.completed).
// Which product: the Checkout/Payment Link metadata `rise_product` (a RISE product id), else a
// product whose stripe_ids holds the session's payment link id. Nothing here sends email.
const TOLERANCE_S = 300

function verify(raw: string, header: string | null, secret: string): boolean {
  if (!header) return false
  const parts = Object.fromEntries(header.split(',').map(kv => { const i = kv.indexOf('='); return [kv.slice(0, i).trim(), kv.slice(i + 1).trim()] }))
  const t = Number(parts.t)
  if (!t || Math.abs(Date.now() / 1000 - t) > TOLERANCE_S) return false
  const want = createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')
  const sigs = header.split(',').filter(kv => kv.trim().startsWith('v1=')).map(kv => kv.trim().slice(3))
  return sigs.some(s => s.length === want.length && timingSafeEqual(Buffer.from(s), Buffer.from(want)))
}

export async function POST(req: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim()
  if (!secret) return NextResponse.json({ ok: false, off: true, error: 'Stripe webhook is off (no STRIPE_WEBHOOK_SECRET).' }, { status: 503 })
  const raw = await req.text()
  if (!verify(raw, req.headers.get('stripe-signature'), secret)) return NextResponse.json({ error: 'Bad signature.' }, { status: 400 })
  let evt: { type?: string; data?: { object?: Record<string, unknown> } }
  try { evt = JSON.parse(raw) } catch { return NextResponse.json({ error: 'Bad JSON.' }, { status: 400 }) }
  if (evt.type !== 'checkout.session.completed') return NextResponse.json({ ok: true, ignored: evt.type ?? 'unknown' })

  const s = evt.data?.object ?? {}
  if (s.payment_status && s.payment_status !== 'paid' && s.payment_status !== 'no_payment_required') return NextResponse.json({ ok: true, ignored: `payment ${String(s.payment_status)}` })
  const cd = (s.customer_details ?? {}) as { email?: string; name?: string }
  const email = String(cd.email || s.customer_email || '').trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ ok: true, ignored: 'no email' })
  const meta = (s.metadata ?? {}) as Record<string, string>
  const products = getProducts()
  const plink = typeof s.payment_link === 'string' ? s.payment_link : ''
  const prod = products.find(p => p.id === (meta.rise_product || '').trim().toLowerCase())
    ?? (plink ? products.find(p => (p.stripe_ids ?? []).includes(plink)) : undefined)
  const amount = typeof s.amount_total === 'number' ? `$${(s.amount_total / 100).toFixed(2)}` : ''

  addContactLabelByEmail(email, 'paid_customer', { name: cd.name || '', product: prod?.id })
  if (prod?.kind === 'membership' && prod.id === 'wellspring') addContactLabelByEmail(email, 'member_wellspring', { product: prod.id })
  if (prod) recordProduct({ email, product_id: prod.id, how: 'bought', source: 'stripe', ref: typeof s.id === 'string' ? s.id : undefined })
  logActivity({ type: 'note', icon: '💳', source: 'stripe',
    title: `💳 Stripe purchase: ${prod?.name ?? 'product not matched'}`,
    detail: `${(cd.name || '').split(/\s+/)[0] || 'A buyer'}${amount ? ` · ${amount}` : ''}${prod ? '' : ' · set rise_product metadata on the Stripe link so RISE knows which product'}` })
  return NextResponse.json({ ok: true, product: prod?.id ?? null })
}
