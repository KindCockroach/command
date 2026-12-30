export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { MetaPixel } from '@/components/funnel/shared'
import CopyEditor from '@/components/CopyEditor'
import SubscribeForm from './SubscribeForm'

// SUBSCRIBE — bethereforher.com/subscribe. Mandi's story, what Be There For Her is, and the email signup.
const title = 'Subscribe · Be There For Her'
const description = 'You’ve been there for everyone. Be there for her. A note from Mandi when something new opens.'
const image = '/og-bethereforher-v2.png'
export const metadata: Metadata = {
  title, description,
  openGraph: { title, description, url: 'https://www.bethereforher.com/subscribe', siteName: 'Be There For Her', images: [{ url: image, width: 1200, height: 630 }], type: 'website' },
  twitter: { card: 'summary_large_image', title, description, images: [image] },
}

export default function Subscribe() {
  return (
    <main className="s">
      <MetaPixel />
      <style>{css}</style>
      <CopyEditor />

      <section className="shero" id="subscribe">
        <div className="wrap two">
          <div>
            <a className="home" href="/bethereforher">BE THERE FOR HER</a>
            <h1>You&rsquo;ve been there for everyone. <em>Be there for her.</em></h1>
            <p>She&rsquo;s the woman in the mirror. Subscribe, and I&rsquo;ll write when there&rsquo;s something new to bring you back to her.</p>
          </div>
          <div className="scard"><SubscribeForm /></div>
        </div>
      </section>

      <section className="story">
        <div className="wrap two">
          <img src="/host-photo.jpg" alt="Mandi Beck" width={600} height={600} />
          <div>
            <h2>Hi, I&rsquo;m Mandi.</h2>
            <p>When I was a little girl, I felt responsible for the whole world. Bone-deep.</p>
            <p>Fast forward to five months postpartum. I was running on coffee and survival, there for everyone in my house and nowhere to be found for myself.</p>
            <p>Doing more didn&rsquo;t turn it around. Sitting down did. I got quiet, I listened, and I said to the woman inside me, and to the little girl I used to be:</p>
            <blockquote>I&rsquo;m here now. I&rsquo;ve got you. I&rsquo;ll never leave you again.</blockquote>
            <p>The whole world was never mine to carry. She is.</p>
          </div>
        </div>
      </section>

      <section className="what">
        <div className="wrap">
          <h2>What we&rsquo;re doing here</h2>
          <p className="lead">Be There For Her is where we practice coming back to ourselves, together.</p>
          <dl>
            <div><dt>We listen</dt><dd>Short guided meditations that turn your intuition back up, made for the end of the day when the house is finally quiet.</dd></div>
            <div><dt>We reset</dt><dd>The Reset is a live, guided hour on a Sunday night to quiet the noise and remember who you are beneath who you&rsquo;ve learned to be.</dd></div>
            <div><dt>We stay in touch</dt><dd>You&rsquo;ll hear from me when a new series opens, when the next Reset is on, and when I have something worth your time.</dd></div>
          </dl>
          <p className="close">You haven&rsquo;t lost your knowing. You&rsquo;ve been too busy keeping everyone else afloat to hear it.</p>
          <a className="btn" href="#subscribe">Subscribe</a>
        </div>
      </section>

      <footer><a href="/bethereforher">Be There For Her</a> &middot; by Mandi Beck</footer>
    </main>
  )
}

const css = `
.s { --cream:#F4E9DB; --band:#FBF3EA; --plum:#3c2a37; --soft:#5f4f58; --clay:#a4553a; --amber:#f2b872;
  background:var(--band); color:var(--plum); line-height:1.65; min-height:100vh;
  font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif; font-size:18px; }
.s .wrap { max-width:1040px; margin:0 auto; padding:0 24px; }
.s h1,.s h2,.s dt,.s blockquote,.s .close { font-family:Georgia,"Times New Roman",serif; font-weight:400; text-wrap:balance; }
.s h2 { font-size:clamp(28px,4vw,38px); line-height:1.2; margin:0 0 18px; }
.s .two { display:grid; gap:36px; align-items:center; }

.s .shero { background:linear-gradient(165deg,#382634 0%,#6b3f52 62%,#a86a72 100%); color:#f2e2d7; padding:40px 0 56px; }
.s .home { display:inline-block; letter-spacing:3px; font-size:12px; font-weight:800; color:var(--amber); text-decoration:none; padding:8px 0; margin-bottom:12px; }
.s h1 { font-size:clamp(36px,5.4vw,54px); line-height:1.12; letter-spacing:-.3px; color:#fdf3ea; margin:0 0 18px; }
.s h1 em { display:block; color:var(--amber); }
.s .shero p { margin:0; max-width:46ch; }
.s .scard { background:#fff; color:var(--plum); border-radius:22px; padding:28px 26px; box-shadow:0 24px 50px -24px rgba(30,15,25,.6); }
.s .sform label { display:block; font-size:15px; font-weight:700; margin:0 0 16px; }
.s .sform label span { font-weight:400; color:var(--soft); }
.s .sform input { display:block; width:100%; margin-top:6px; padding:13px 14px; border-radius:12px; border:1px solid #cdb8a8; background:var(--band); font:inherit; font-size:17px; font-weight:400; color:var(--plum); }
.s .sform input:focus-visible,.s button:focus-visible,.s a:focus-visible { outline:3px solid var(--amber); outline-offset:2px; }
.s .sform button,.s .btn { display:inline-block; border:0; cursor:pointer; text-align:center; text-decoration:none; font:inherit; font-weight:800; color:#2a1c24;
  padding:15px 38px; border-radius:999px; background:linear-gradient(135deg,#f2c45a,#dd9a4e); box-shadow:0 10px 24px rgba(221,154,78,.4); }
.s .sform button { width:100%; }
.s .sform button:hover,.s .btn:hover { filter:brightness(1.05); }
.s .sform button:disabled { opacity:.6; cursor:default; }
.s .shero .sfine { font-size:14px; line-height:1.5; color:var(--soft); margin:14px 0 0; }
.s .sform .sfine { text-align:center; }
.s .shero .serr { color:#a02c2c; font-size:15px; margin:0 0 12px; }
.s .sdone h2 { margin-bottom:8px; }
.s .sdone audio { display:block; width:100%; margin-top:18px; }

.s .story { padding:72px 0; }
.s .story img { width:min(300px,76vw); height:auto; border-radius:22px; }
.s .story p { margin:0 0 16px; max-width:60ch; }
.s .story p:last-child { margin:0; font-weight:700; }
.s blockquote { font-style:italic; font-size:clamp(22px,3vw,27px); line-height:1.4; color:var(--clay); margin:22px 0; }

.s .what { background:var(--cream); padding:72px 0; }
.s .lead { margin:0 0 34px; color:var(--soft); }
.s dl { display:grid; gap:28px; margin:0 0 44px; }
.s dt { font-size:23px; margin:0 0 6px; }
.s dd { margin:0; font-size:17px; color:var(--soft); }
.s .close { font-size:clamp(22px,3vw,28px); line-height:1.4; max-width:30em; margin:0 0 26px; }
.s footer { background:var(--plum); color:#cdbfc8; text-align:center; padding:32px 24px; font-size:15px; }
.s footer a { color:#E0A458; text-decoration:none; font-weight:600; }

@media (min-width:800px){
  .s .shero { padding:72px 0 84px; }
  .s .shero .two { grid-template-columns:1.25fr 1fr; gap:56px; }
  .s .story .two { grid-template-columns:340px 1fr; gap:60px; }
  .s .story img { width:100%; }
  .s dl { grid-template-columns:repeat(3,1fr); gap:36px; }
}
`
