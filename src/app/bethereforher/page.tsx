export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { MetaPixel } from '@/components/funnel/shared'
import SocialIcons from '@/components/wfh/SocialIcons'

// bethereforher.com — the new face: an intro to a growing line of mindful products that
// bring women back to themselves (intuition, inner-child, reconnection, postpartum).
// The former "Listen To Your Intuition" sales page now lives at /bethereforher/intuition.
export const metadata: Metadata = {
  title: 'Be There For Her — Mindful Products to Bring You Back to Yourself',
  description:
    'A growing line of mindful products — guided meditations and gentle practices for your intuition, your inner child, and your way back home to yourself. Start with a free beginner meditation.',
  openGraph: {
    title: 'Practice Mindful Listening',
    description: 'Be there for the woman in the mirror.',
    url: 'https://www.bethereforher.com',
    siteName: 'Be There For Her',
    images: [{ url: '/og-bethereforher-v2.png', width: 1200, height: 630 }],
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Practice Mindful Listening',
    description: 'Be there for the woman in the mirror.',
    images: ['/og-bethereforher-v2.png'],
  },
}

// Be There For Her's own accounts for the footer icons.
const BTFH_SOCIALS = [
  { name: 'Instagram', icon: 'instagram', href: 'https://www.instagram.com/mandijoybeck/' },
  { name: 'YouTube', icon: 'youtube', href: 'https://www.youtube.com/@Joyfulmediapresents' },
]

const SERIES: { title: string; line: string; href: string; status: string; icon?: string }[] = [
  { title: 'The Reset', line: '1 hour to yourself. Sundays, 8 PM. Your accountability and guide to press reset before the week begins again.', href: '/reset', status: 'Available now', icon: '/bethereforher/icon-reset.png' },
  { title: 'Turning Up Your Intuition', line: 'The quiet knowing you were taught to silence — turned back up 15 minutes at a time before you sleep at night.', href: '/bethereforher/intuition', status: 'Available now', icon: '/bethereforher/icon-intuition-btfh.png' },
  { title: 'Love Yourself In The Kitchen', line: 'Seasonal cookbooks with notes in the margin that encourage play, joy, and relief in the kitchen.', href: '/bethereforher/in-the-kitchen', status: 'Free' },
  { title: 'The Whole Integrated Woman', line: 'Every scattered part of you — warrior, woman, lover, mother — gathered back into one whole.', href: '', status: 'In the works' },
  { title: 'Postpartum Support', line: 'For the tender, unspooled months no one prepares you for.', href: '', status: 'In the works' },
]

export default function BeThereForHer() {
  return (
    <main className="b">
      <MetaPixel />
      <style>{css}</style>

      <section className="hero">
        <nav className="nav">
          <a href="/bethereforher">Be There For Her</a>
          <a className="navsub" href="/bethereforher/subscribe">Subscribe</a>
        </nav>
        <div className="wrap">
          <h1>Come back to <em>yourself.</em></h1>
          <p className="sub">
            A growing line of mindful products &mdash; guided meditations and gentle practices that bring
            women home to themselves. Because you&rsquo;ve been there for everyone else. This is for her:
            the one in the mirror.
          </p>
          <a className="cta" href="/bethereforher/intuition">Start with a free beginner meditation</a>
        </div>
      </section>

      <section className="series">
        <div className="wrap">
          <h2>The series</h2>
          <p className="ssub">Each one is a doorway back to the woman underneath the to-do list.</p>
          <div className="grid">
            {SERIES.map((s) => (
              s.href ? (
                <a className="card live" href={s.href} key={s.title}>
                  <span className="status live">{s.status}</span>
                  <span className="chead">
                    {s.icon && <img className="cicon" src={s.icon} alt="" />}
                    <span className="ctitle">{s.title}</span>
                  </span>
                  <span className="cline">{s.line}</span>
                  <span className="cgo">Explore &rarr;</span>
                </a>
              ) : (
                <div className="card" key={s.title}>
                  <span className="status">{s.status}</span>
                  <span className="ctitle">{s.title}</span>
                  <span className="cline">{s.line}</span>
                </div>
              )
            ))}
          </div>
          <p className="more">&hellip;and more in this lane &mdash; anything to bring women back to themselves.</p>
        </div>
      </section>

      <section className="meaning">
        <div className="wrap">
          <img className="emblem" src="/bethereforher/emblem.png" alt="" />
          <div className="mtext">
          <p className="tag">WHAT IT MEANS</p>
          <h2>Be there for <em>her.</em></h2>
          <p>
            It started five months postpartum. Mandi was running on coffee and survival, there for everyone in her house and
            nowhere to be found for herself. The turn didn&rsquo;t come from doing more. It came from sitting down, listening, and
            saying to the woman inside her, and to the little girl she used to be: <em>I&rsquo;m here now. I&rsquo;ve got you.
            I&rsquo;ll never leave you again.</em>
          </p>
          <p>
            Be There For Her is for the woman who holds everyone&rsquo;s life together and can&rsquo;t remember the last decision
            she made just for herself. The one who feels the answer in her gut, then talks herself out of it. You haven&rsquo;t
            lost your knowing. You&rsquo;ve just been too busy keeping everyone else afloat to hear it.
          </p>
          <p>
            And it matters more than ever. The world is speeding up, the noise is getting louder, and technology is learning to
            think for us. The one thing it can&rsquo;t replicate is a woman who trusts herself. When she shows up for herself, she
            shows up for her family, her work, and her world with everything she&rsquo;s got.
          </p>
          <p className="rise">
            We are, and have always been, the answer to making the world a better place for all.
            <strong>Rise with us. Be there for her.</strong>
          </p>
          <a className="cta subscribe" href="/bethereforher/subscribe">Subscribe &rarr;</a>
          </div>
        </div>
      </section>

      <section className="start">
        <div className="wrap">
          <p className="tag">NEW TO MINDFULNESS?</p>
          <h2>Start with a free beginner meditation.</h2>
          <p>Never made time to sit with herself. Make the time now. Click below.</p>
          <a className="cta" href="/bethereforher/intuition">Begin here &rarr;</a>
        </div>
      </section>

      <footer className="foot">
        <div className="wrap">
          <SocialIcons color="#E0A458" links={BTFH_SOCIALS} />
          <p><a href="https://www.aiworksforher.com">AI Works For Her</a> &middot; <a href="https://www.aiworksforher.com/listen">The AI Mom Podcast</a></p>
          <p className="fine">Be There For Her &middot; by Mandi Beck</p>
        </div>
      </footer>
    </main>
  )
}

const css = `
.b { --cream:#F4E9DB; --band:#FBF3EA; --plum:#3c2a37; --clay:#a4553a; --ember:#d98c5f; --amber:#f2b872; --gold:#E0A458; --soft:#5f4f58;
  background:var(--cream); color:var(--plum); line-height:1.65; margin:0;
  font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif; }
.b .wrap { max-width:1040px; margin:0 auto; padding:0 24px; }
.b h1,.b h2 { font-family:Georgia,"Times New Roman",serif; font-weight:400; letter-spacing:-0.3px; line-height:1.18; text-wrap:balance; }
.b section { padding:80px 0; }
.b .tag { display:block; letter-spacing:2.5px; font-size:12px; font-weight:800; color:var(--clay); margin:0 0 12px; }
.b a:focus-visible { outline:3px solid var(--amber); outline-offset:3px; }

.b .cta { display:inline-block; color:#2a1c24; font-weight:800; font-size:17px; line-height:1.35; text-decoration:none; text-align:center;
  padding:15px 32px; border-radius:999px; background:linear-gradient(135deg,#f2c45a,#dd9a4e);
  box-shadow:0 10px 26px rgba(221,154,78,0.42); transition:box-shadow .2s ease, filter .2s ease; }
.b .cta:hover { filter:brightness(1.05); box-shadow:0 14px 36px rgba(221,154,78,0.58); }

.b .hero { background:linear-gradient(165deg,#382634 0%,#6b3f52 58%,#a86a72 100%); text-align:center; padding:0 0 100px; }
.b .nav { display:flex; justify-content:space-between; align-items:center; gap:16px; max-width:1040px; margin:0 auto; padding:20px 24px; }
.b .nav a { color:#fdf3ea; text-decoration:none; font-family:Georgia,serif; font-size:19px; }
.b .nav .navsub { font-family:inherit; font-size:15px; font-weight:700; color:var(--amber); border:1.5px solid rgba(242,184,114,.6); border-radius:999px; padding:8px 18px; }
.b .nav .navsub:hover { background:rgba(242,184,114,.14); }
.b .hero h1 { font-size:clamp(40px,7vw,68px); line-height:1.08; margin:72px 0 22px; color:#fdf3ea; }
.b .hero h1 em { font-style:italic; color:var(--amber); }
.b .hero .sub { font-size:19px; color:#f2e2d7; max-width:620px; margin:0 auto 32px; text-wrap:pretty; }

.b .series { background:var(--band); }
.b .series h2 { font-size:clamp(28px,4vw,40px); margin:0 0 6px; }
.b .series .ssub { font-size:18px; color:var(--soft); margin:0 0 32px; }
.b .grid { display:grid; grid-template-columns:1fr 1fr; gap:18px; }
.b .card { display:flex; flex-direction:column; gap:10px; border:1px solid #e2cfbf; border-radius:18px; padding:26px; color:var(--plum); text-decoration:none; }
.b .card.live { background:#fff; border-color:var(--ember); transition:transform .12s ease, box-shadow .12s ease; }
.b .card.live:hover { transform:translateY(-3px); box-shadow:0 16px 36px rgba(201,123,99,0.2); }
.b .card:first-child { grid-column:1 / -1; }
.b .chead { display:flex; align-items:center; gap:16px; }
.b .cicon { flex:none; width:64px; height:64px; border-radius:16px; object-fit:cover; }
.b .status { font-size:13px; font-weight:700; color:#79676f; }
.b .status.live { color:var(--clay); }
.b .ctitle { font-family:Georgia,serif; font-size:24px; line-height:1.25; }
.b .cline { font-size:17px; color:var(--soft); flex:1; line-height:1.55; max-width:60ch; }
.b .cgo { font-weight:800; color:var(--clay); }
.b .series .more { font-size:17px; color:var(--soft); font-style:italic; margin:28px 0 0; }

.b .meaning .wrap { display:grid; grid-template-columns:minmax(0,380px) minmax(0,1fr); gap:60px; align-items:center; }
.b .meaning .emblem { width:100%; height:auto; }
.b .meaning h2 { font-size:clamp(32px,4.6vw,46px); margin:0 0 20px; }
.b .meaning h2 em { font-style:italic; color:var(--clay); }
.b .meaning p:not(.tag) { font-size:18px; color:var(--soft); margin:0 0 18px; max-width:62ch; }
.b .meaning p em { color:var(--plum); }
.b .meaning p.rise { font-family:Georgia,serif; font-size:21px; line-height:1.5; color:var(--plum); margin:28px 0; }
.b .meaning .rise strong { display:block; margin-top:8px; font-weight:400; font-style:italic; color:var(--clay); }

.b .start { background:linear-gradient(165deg,#3B2A3A,#6b3f52); color:#fff; text-align:center; }
.b .start .tag { color:var(--gold); }
.b .start h2 { color:#fff; font-size:clamp(28px,4vw,40px); margin:0 0 14px; }
.b .start p:not(.tag) { font-size:18px; color:#efe4ea; max-width:600px; margin:0 auto 28px; }

.b .foot { background:var(--plum); color:#cdbfc8; text-align:center; padding:44px 0; font-size:15px; }
.b .foot a { color:var(--gold); text-decoration:none; font-weight:600; }
.b .foot .fine { font-size:13px; color:#b3a4ad; margin:10px 0 0; }

@media (max-width:760px){
  .b section { padding:56px 0; }
  .b .hero { padding:0 0 64px; }
  .b .hero h1 { margin-top:44px; }
  .b .grid { grid-template-columns:1fr; }
  .b .card { padding:22px; }
  .b .meaning .wrap { grid-template-columns:1fr; gap:28px; }
  .b .meaning .emblem { width:min(280px,72vw); margin:0 auto; }
}
`
