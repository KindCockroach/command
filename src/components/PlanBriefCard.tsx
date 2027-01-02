'use client'
import { Fragment, useState, type ReactNode } from 'react'
import { ChevronDown, User, Compass, TriangleAlert, ChartNoAxesColumn, LifeBuoy } from 'lucide-react'
import type { PlanBrief } from '@/lib/planBrief'
import { STAGE, STAGE_ORDER, StageTile, StageBar, EVENT, MOMENT, BRANCH_LOOK } from './stageMeta'
import { PlatformBadge } from './PlatformBadge'

// Dec 29: Cap's monthly plan, spelled out: the goal, the dates, what each week is for, what she does,
// what Cap does, and what's missing. Same card in Approve (pinned on top) and in Plan.
// `folded` starts with just the goal and dates showing (an approved plan in Plan).
const at = (d: string) => new Date(`${d}T00:00:00Z`)
const f = (d: string, o: Intl.DateTimeFormatOptions) => at(d).toLocaleDateString('en-US', { ...o, timeZone: 'UTC' })
const md = (d: string) => f(d, { month: 'short', day: 'numeric' })
const range = (a: string, b: string) => a.slice(0, 7) === b.slice(0, 7) ? `${md(a)}–${f(b, { day: 'numeric' })}` : `${md(a)} – ${md(b)}`
export const daysAway = (n: number) => n < 0 ? 'done' : n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`

export default function PlanBriefCard({ b, children, folded = false }: { b: PlanBrief; children?: ReactNode; folded?: boolean }) {
  const [open, setOpen] = useState(!folded)
  const [week, setWeek] = useState<string | null>(null)
  const ev = EVENT[BRANCH_LOOK[b.branch].event]
  const waiting = b.status === 'proposed'
  return (
    <article className="pb" aria-label={`${b.name} plan`}>
      <style>{css}</style>
      <header className="pb-top" style={{ background: ev.bg }}>
        <div className="pb-kick"><span>{ev.emoji} {b.name}</span><span>{md(b.from)} – {md(b.to)}</span><em>{waiting ? 'Needs your yes' : 'Approved'}</em></div>
        <h3>{b.headline}</h3>
        <div className="pb-evs">
          {b.events.map(e => (
            <div key={e.date} className="pb-ev">
              <div className="pb-date"><span>{f(e.date, { month: 'short' })}</span><b>{f(e.date, { day: 'numeric' })}</b><span>{f(e.date, { weekday: 'short' })}</span></div>
              <div><b>{e.label}</b><span>Goal: {e.target} {e.unit}</span><span>{daysAway(e.days_left)}</span></div>
            </div>
          ))}
        </div>
      </header>

      {/* Jan 2: a plan that needs her yes has its buttons right under the goal, not below the whole plan. */}
      {children && waiting && <div className="pb-foot pb-foot-top">{children}</div>}

      {folded && <button type="button" className="pb-fold" aria-expanded={open} onClick={() => setOpen(o => !o)}>{open ? 'Hide the plan' : 'See the whole plan'} <ChevronDown size={18} style={{ transform: open ? 'rotate(180deg)' : 'none' }} /></button>}
      {open && (
        <div className="pb-body">
          <p className="pb-idea">{b.idea}</p>

          <h4>Week by week</h4>
          <div className="pb-weeks">
            {/* Jan 2: a week's posts open right under that week (they used to open below every week, off a phone's screen). */}
            {b.weeks.map(w => (<Fragment key={w.from}>
              <button type="button" className={`pb-week${week === w.from ? ' on' : ''}`} aria-expanded={w.total ? week === w.from : undefined} onClick={() => setWeek(x => x === w.from ? null : w.from)}>
                <span className="pb-wr">{range(w.from, w.to)}{w.now && <em>Now</em>}</span>
                {w.event && <span className="pb-wev" style={{ background: ev.bg }}>{ev.emoji} {f(w.event.date, { weekday: 'short', month: 'short', day: 'numeric' })}</span>}
                <b>{w.title}</b>
                <span className="pb-focus">{w.focus}</span>
                <span className="pb-ask"><b>We ask her to:</b> {w.ask}</span>
                <span className="pb-bar"><StageBar stages={w.stages} total={w.total} />
                  <span>{w.total ? <><b>{w.stages.ready + w.stages.scheduled + w.stages.posted} of {w.total}</b> posts made · {week === w.from ? 'hide' : 'see'} them</> : <b>No posts planned yet</b>}{w.total > 0 && <ChevronDown size={16} style={{ transform: week === w.from ? 'rotate(180deg)' : 'none' }} />}</span></span>
              </button>
              {week === w.from && w.total > 0 && (
            <div className="pb-posts">
              <div className="pb-key">{STAGE_ORDER.filter(k => w.stages[k]).map(k => <span key={k}><StageTile stage={k} size={22} /> {w.stages[k]} {STAGE[k].label.toLowerCase()}</span>)}</div>
              <ul>{w.posts.map(p => <li key={p.id}><StageTile stage={p.stage} size={22} /><span className="pb-pd">{f(p.date, { weekday: 'short', day: 'numeric' })}</span><span className="pb-pt">{p.invite && '💌 '}{p.title}</span><span className="pb-ph">{p.handle}</span></li>)}</ul>
            </div>
              )}
            </Fragment>))}
          </div>

          <h4>Dates to plan around</h4>
          <div className="pb-accts">
            {b.moments.map(m => <span key={`${m.id}${m.date}${m.name}`}><span aria-hidden>{MOMENT[m.kind].emoji}</span><b>{m.end > m.date ? range(m.date, m.end) : md(m.date)}</b>{m.name}</span>)}
            {!b.moments.some(m => m.kind === 'away' || m.kind === 'mine') && <span>💛 {b.small_events ? `${b.small_events} short event${b.small_events === 1 ? '' : 's'} of yours, none that change the plan` : 'None of your own dates in this plan'}</span>}
            {!b.moments.some(m => m.kind === 'release') && <span>🚀 No releases added</span>}
          </div>

          {b.gaps.length > 0 && <div className="pb-gaps"><h4><TriangleAlert size={18} /> Not covered yet</h4><ul>{b.gaps.map(g => <li key={g}>{g}</li>)}</ul></div>}

          <div className="pb-two">
            <section><h4><User size={18} /> What you do</h4><ul>{b.you.map(x => <li key={x}>{x}</li>)}</ul></section>
            <section><h4><Compass size={18} /> What Cap does</h4><ul>{b.cap.map(x => <li key={x}>{x}</li>)}</ul></section>
          </div>

          <div className="pb-two">
            <section><h4><ChartNoAxesColumn size={18} /> What it’s based on</h4><ul>{b.behind.map(x => <li key={x}>{x}</li>)}</ul></section>
            {b.backup.length > 0 && <section><h4><LifeBuoy size={18} /> If we fall behind</h4><ul>{b.backup.map(x => <li key={x}>{x}</li>)}</ul></section>}
          </div>

          {b.accounts.length > 0 && <>
            <h4>Where it goes: {b.per_week} posts a week</h4>
            <div className="pb-accts">{b.accounts.map(a => <span key={a.id}><PlatformBadge platform={a.platform} handle={a.handle} /><b>{a.handle}</b><em>{a.per_week}/week</em></span>)}</div>
          </>}
          {b.offers.length > 0 && <>
            <h4>What we’re selling</h4>
            <div className="pb-accts">{b.offers.map(o => <span key={o.name}><b>{o.name}</b><em>{o.price}</em>{o.when}</span>)}</div>
          </>}
          {b.not_doing.length > 0 && <p className="pb-not"><b>Paused this month:</b> {b.not_doing.join(' · ')}</p>}
        </div>
      )}
      {children && !waiting && <div className="pb-foot">{children}</div>}
    </article>
  )
}

const css = `
.pb{border-radius:20px;overflow:hidden;background:var(--surface);border:1px solid var(--border);box-shadow:var(--card-shadow);color:var(--text);container-type:inline-size;min-width:0}
.pb button{font-family:inherit}
.pb h3,.pb h4,.pb p,.pb ul{margin:0}
.pb-top{color:#fff;padding:20px 22px;display:flex;flex-direction:column;gap:14px}
.pb-kick{display:flex;gap:6px 14px;flex-wrap:wrap;align-items:center;font-size:14px;font-weight:600}
.pb-kick em{margin-left:auto;font-style:normal;background:#fff;color:#2A1A66;border-radius:99px;padding:4px 12px}
.pb-top h3{font-size:24px;line-height:1.25;font-weight:600;letter-spacing:-.015em;color:#fff;max-width:32ch;text-wrap:balance}
.pb-evs{display:flex;gap:10px;flex-wrap:wrap}
.pb-ev{display:flex;gap:12px;align-items:center;background:rgba(10,6,40,.28);border-radius:14px;padding:8px 16px 8px 8px}
.pb-ev>div:last-child{display:flex;flex-direction:column;font-size:14px;line-height:1.4}
.pb-ev>div:last-child b{font-size:16px;font-weight:600}
.pb-date{background:#fff;color:#1C1840;border-radius:10px;min-width:54px;padding:5px 0;display:flex;flex-direction:column;align-items:center;font-size:12px;font-weight:600;line-height:1.2}
.pb-date b{font-size:24px;line-height:1.1}
.pb-fold{all:unset;box-sizing:border-box;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:6px;width:100%;padding:12px;font-size:14px;font-weight:600;color:var(--link)}
.pb-fold:focus-visible,.pb-week:focus-visible{outline:2px solid var(--act);outline-offset:-2px}
.pb-body{padding:20px 22px;display:flex;flex-direction:column;gap:12px}
.pb-idea{font-size:16px;line-height:1.5;max-width:68ch}
.pb h4{font-size:16px;font-weight:600;display:flex;align-items:center;gap:7px;margin-top:8px}
.pb-weeks{display:grid;grid-auto-flow:row dense;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.pb-week{all:unset;box-sizing:border-box;cursor:pointer;display:flex;flex-direction:column;align-items:flex-start;gap:8px;background:var(--bg);border:1px solid var(--border);border-radius:14px;padding:14px;font-size:14px;line-height:1.45;transition:border-color .15s}
.pb-week:hover,.pb-week.on{border-color:var(--act)}
.pb-wr{font-weight:600;color:var(--text-muted);display:flex;gap:8px;align-items:center}
.pb-wr em{font-style:normal;font-size:12px;background:var(--needs-bg);color:var(--needs);border-radius:99px;padding:2px 9px}
.pb-wev{color:#fff;border-radius:99px;padding:4px 12px;font-weight:600}
.pb-week>b{font-size:18px;line-height:1.25;font-weight:600}
.pb-focus{color:var(--text)}
.pb-ask b{font-weight:600}
.pb-bar{margin-top:auto;padding-top:6px;width:100%;display:flex;flex-direction:column;gap:6px}
.pb-bar>span:last-child{display:flex;align-items:center;gap:4px}
.pb-bar svg{margin-left:auto}
.pb-posts{grid-column:1/-1;min-width:0;border:1px solid var(--border);border-radius:14px;padding:12px 14px}
.pb-key{display:flex;gap:8px 16px;flex-wrap:wrap;font-size:14px;font-weight:600;margin-bottom:8px}
.pb-key span{display:inline-flex;align-items:center;gap:6px}
.pb ul{list-style:disc;padding-left:20px;font-size:15px;line-height:1.5;display:flex;flex-direction:column;gap:5px}
.pb .pb-posts ul{list-style:none;padding:0;gap:0;max-height:340px;overflow:auto}
.pb-posts li{display:flex;gap:10px;align-items:center;padding:6px 0;border-top:1px solid var(--border);font-size:14px}
.pb-pd{flex:none;width:52px;font-weight:600}
.pb-pt{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pb-ph{flex:none;max-width:34%;color:var(--text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pb-gaps{background:var(--needs-bg);border-radius:14px;padding:14px 16px}
.pb-gaps h4,.pb-two h4{margin:0 0 8px}
.pb-gaps h4{color:var(--needs)}
.pb-two{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px}
.pb-two section{background:var(--surface-raised);border-radius:14px;padding:14px 16px}
.pb-accts{display:flex;gap:8px;flex-wrap:wrap}
.pb-accts>span{display:inline-flex;align-items:center;gap:8px;border:1px solid var(--border);border-radius:12px;padding:8px 12px;font-size:14px}
.pb-accts b,.pb-not b{font-weight:600}
.pb-accts em{font-style:normal;font-weight:600;color:var(--link)}
.pb-not{font-size:14px;line-height:1.5}
.pb-foot{border-top:1px solid var(--border);padding:14px 22px;display:flex;flex-direction:column;gap:8px;font-size:14px}
.pb-foot-top{border-top:0;border-bottom:1px solid var(--border)}
@container (min-width:1000px){.pb-weeks{grid-template-columns:repeat(auto-fit,minmax(215px,1fr))}}
@container (max-width:520px){.pb-weeks{grid-template-columns:minmax(0,1fr)}.pb-top,.pb-body,.pb-foot{padding-left:16px;padding-right:16px}.pb-top h3{font-size:20px}.pb-ph{display:none}.pb-pt{white-space:normal;overflow-wrap:anywhere}.pb .pb-posts ul{max-height:none}}
`
