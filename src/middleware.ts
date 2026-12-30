import { NextRequest, NextResponse } from 'next/server'

// Gate for the private Command Center. Everything is private EXCEPT the public
// funnel (homepage, sales pages, welcome pages) and the signup API the public
// forms post to. (Retired /captionwriter /seen /queen /lite /journal now redirect
// to / in next.config.ts.)
//
// Fail-open by design: if STATION_KEY is unset, nothing is locked — so you can
// never lock yourself out, and local dev stays open. Set STATION_KEY in Railway
// to turn the lock on. Enter once at /station?k=YOURKEY and a cookie keeps you in.
const KEY = process.env.STATION_KEY || ''
const COOKIE = 'station_auth'

function isPublic(path: string): boolean {
  if (path === '/') return true
  if (path === '/reset' || path === '/cheatcode' || path === '/workshop') return true // public session pages (+ /workshop redirect)
  if (path === '/reset/survey' || path === '/survey' || path === '/api/survey') return true // surveys from Campaigns › Surveys (answers are owner-only inside the route)
  if (path === '/unsubscribe' || path === '/api/unsubscribe') return true // email opt-out (signed link from every campaign email)
  if (path === '/insait') return true // private $10 Reset (unlisted, no-index)
  if (path === '/bethereforher' || path === '/bethereforher/library' || path === '/bethereforher/intuition') return true // Be There For Her product
  if (path === '/bethereforher/subscribe' || path === '/api/subscribe') return true // bethereforher.com/subscribe
  if (path === '/bethereforher/in-the-kitchen' || path === '/api/kitchen' || path === '/api/kitchen/update') return true
  if (path === '/bethereforher/cookbook' || path === '/bethereforher/invitation-to-reset' || path === '/cookbook/download') return true // cookbook funnel + download // Love Yourself In The Kitchen signup
  if (path === '/assessment' || path === '/ugc' || path === '/meet' || path === '/api/wfh') return true // WFH funnel (/meet/manage stays private)
  if (path === '/api/copy') return true // site copy editor (writes are owner-only inside the route)
  if (path === '/retire' || path === '/speak' || path === '/api/wfh/intake') return true // WFH questionnaires
  if (path === '/joyful-media') return true // Joyful Media intro page
  if (path === '/welcome') return true // thank-you page after any email signup
  if (path === '/intro-to-ai') return true // private intro-to-AI session (unlisted)
  if (path === '/cookbook') return true // unlisted podcast-listener cookbook signup
  if (path === '/aimom') return true // podcast · be a guest · speaking (former homepage)
  if (path === '/aimomeducation') return true // AI Mom Podcast landing (aimomeducation.com)
  if (path === '/listen' || path === '/thesis') return true // podcast platforms · speaker page
  if (path === '/book' || path === '/api/podcast/schedule') return true // guest scheduler (/book/manage stays private; admin actions check the cookie in the route)
  if (path === '/wellspring' || path === '/bethereforher/wellspring') return true // The Wellspring membership
  if (path === '/resetwelcome' || path === '/bethereforher/resetwelcome') return true // Reset registrants' welcome + gift
  if (path === '/guest' || path === '/api/guest-questionnaire') return true // podcast/collab guest questionnaire (private token link)
  if (path === '/api/journal-waitlist') return true // public signup form (podcast page, BTFH opt-in, Wellspring)
  if (path === '/api/email/resend-webhook') return true // Resend bounce/complaint webhook (the route requires Resend's Svix signature)
  if (path === '/api/stripe/webhook') return true // Stripe checkout webhook (off without STRIPE_WEBHOOK_SECRET; the route checks Stripe's signature)
  return false
}

// Stamp the path on the request so AI usage rows can say which route spent them
// (lib/usage.ts reads x-rise-route). Every pass-through goes via pass().
function pass(req: NextRequest, path?: string) {
  const headers = new Headers(req.headers)
  headers.set('x-rise-route', path ?? req.nextUrl.pathname)
  return NextResponse.next({ request: { headers } })
}

export function middleware(req: NextRequest) {
  // Domain routing: bethereforher.com serves the "Be There For Her" product at
  // its root. Runs before the STATION_KEY gate so it always applies.
  const host = (req.headers.get('host') || '').toLowerCase()
  if (host === 'bethereforher.com' || host === 'www.bethereforher.com') {
    const p = req.nextUrl.pathname
    if (p === '/' || p === '/bethereforher') {
      const u = req.nextUrl.clone(); u.pathname = '/bethereforher'; return NextResponse.rewrite(u)
    }
    // Clean link: bethereforher.com/intuition (the old /bethereforher/intuition path redirects to it).
    if (p === '/intuition') {
      const u = req.nextUrl.clone(); u.pathname = '/bethereforher/intuition'; return NextResponse.rewrite(u)
    }
    if (p === '/bethereforher/intuition') {
      const u = req.nextUrl.clone(); u.pathname = '/intuition'; return NextResponse.redirect(u, 308)
    }
    // This week's funnel: bethereforher.com/cookbook → /invitation-to-reset.
    if (p === '/cookbook' || p === '/invitation-to-reset') {
      const u = req.nextUrl.clone(); u.pathname = '/bethereforher' + p; return NextResponse.rewrite(u)
    }
    if (p === '/bethereforher/cookbook' || p === '/bethereforher/invitation-to-reset') {
      const u = req.nextUrl.clone(); u.pathname = p.replace('/bethereforher', ''); return NextResponse.redirect(u, 308)
    }
    if (p === '/subscribe') {
      const u = req.nextUrl.clone(); u.pathname = '/bethereforher/subscribe'; return NextResponse.rewrite(u)
    }
    if (p === '/bethereforher/subscribe') {
      const u = req.nextUrl.clone(); u.pathname = '/subscribe'; return NextResponse.redirect(u, 308)
    }
    if (p === '/in-the-kitchen') {
      const u = req.nextUrl.clone(); u.pathname = '/bethereforher/in-the-kitchen'; return NextResponse.rewrite(u)
    }
    if (p === '/bethereforher/in-the-kitchen') {
      const u = req.nextUrl.clone(); u.pathname = '/in-the-kitchen'; return NextResponse.redirect(u, 308)
    }
    if (p === '/library' || p === '/bethereforher/library') {
      const u = req.nextUrl.clone(); u.pathname = '/bethereforher/library'; return NextResponse.rewrite(u)
    }
    if (p === '/wellspring' || p === '/bethereforher/wellspring') {
      const u = req.nextUrl.clone(); u.pathname = '/bethereforher/wellspring'; return NextResponse.rewrite(u)
    }
    if (p === '/resetwelcome' || p === '/bethereforher/resetwelcome') {
      const u = req.nextUrl.clone(); u.pathname = '/bethereforher/resetwelcome'; return NextResponse.rewrite(u)
    }
  }

  // aimomeducation.com serves the AI Mom Podcast landing at its root.
  if (host === 'aimomeducation.com' || host === 'www.aimomeducation.com') {
    const p = req.nextUrl.pathname
    if (p === '/' || p === '/aimomeducation') {
      const u = req.nextUrl.clone(); u.pathname = '/aimomeducation'; return NextResponse.rewrite(u)
    }
  }

  // Lock is off until you set a key.
  if (!KEY) return pass(req)

  const { pathname, searchParams } = req.nextUrl
  if (isPublic(pathname)) return pass(req)

  // The self-scheduled jobs (instrumentation.ts) call /api/cron/* and the weekly health check
  // on 127.0.0.1 with ?key=CRON_SECRET and no cookie. Let exactly those through when the
  // secret is set and matches; nothing else gets in this way.
  const CRON = process.env.CRON_SECRET || ''
  if (CRON && searchParams.get('key') === CRON && (pathname.startsWith('/api/cron/') || pathname === '/api/health')) return pass(req)

  // Already unlocked via cookie?
  if (req.cookies.get(COOKIE)?.value === KEY) return pass(req)

  // Unlocking now via ?k=KEY — set the cookie and let them in.
  if (searchParams.get('k') === KEY) {
    const res = pass(req)
    res.cookies.set(COOKIE, KEY, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 365,
    })
    return res
  }

  // Blocked.
  if (pathname.startsWith('/api/')) {
    return new NextResponse('Unauthorized', { status: 401 })
  }
  return new NextResponse(
    `<!doctype html><meta charset="utf-8"><title>Private</title><body style="font-family:system-ui;background:#171C3A;color:#F5EFE6;display:grid;place-items:center;height:100vh;margin:0"><div style="text-align:center"><p style="font-size:44px;margin:0">🔒</p><p style="opacity:.85">This is a private area. Add <b>?k=YOUR-KEY</b> to the URL to enter.</p></div></body>`,
    { status: 401, headers: { 'content-type': 'text/html; charset=utf-8' } }
  )
}

// Run on everything except Next internals and static asset files.
export const config = {
  matcher: [
    '/((?!_next/|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|svg|ico|webp|css|js|woff|woff2|ttf|map|mp3|wav|m4a|pdf)).*)',
  ],
}
