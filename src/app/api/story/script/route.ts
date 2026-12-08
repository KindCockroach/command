import { NextRequest, NextResponse } from 'next/server'
import { fableText } from '@/lib/fable'
import { createNote, createContent } from '@/lib/db'
import { openHandoff } from '@/lib/handoffs'
import { CRAFT_RULES } from '@/lib/craft'
import { extractJsonObject, cut } from '@/lib/jsonkit'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

// Script Studio (Create › Story). Mandi submits a script she wrote.
//   submit → it is reviewed, improved and multiplied: her script made better, more embellished and
//            funnier (still hers), plus ONE new script with the same characters. Her original is banked to Notes.
//   send   → a script she likes becomes a card and goes to Cap, who places and schedules it.
type Script = { title: string; script: string; note: string }

export async function POST(req: NextRequest) {
  const body = await req.json()

  if (body.action === 'send') {
    const title = String(body.title ?? '').trim() || 'Script from the Script Studio'
    const script = String(body.script ?? '').trim()
    if (!script) return NextResponse.json({ error: 'There’s no script to send.' }, { status: 400 })
    const belief = String(body.belief ?? '').trim()   // Dec 8: from Create › Script, the belief the skit lands
    const card = createContent({ title: cut(title, 120), script, status: 'idea', type: 'video', platforms: [], tags: belief ? ['script-studio', 'skit'] : ['script-studio'],
      mandi_requested: true,   // Dec 8: her script stays on the schedule (Decision 3)
      notes: `From the Script Studio. Mandi liked this one and sent it to Cap.${belief ? ` Belief: “${cut(belief, 90)}”.` : ''}` })
    const h = openHandoff({ kind: 'piece', from: 'mandi', to: 'cap', content_id: card.id,
      what: cut(`Script from the Script Studio: “${title}”.${belief ? ` Belief: “${belief}”.` : ''} Place it on the map and schedule it.`, 300),
      ref: { type: 'card', id: card.id, label: title } })
    return NextResponse.json({ ok: true, content_id: card.id, handoff_id: h.id })
  }

  const script = String(body.script ?? '').trim()
  if (!script) return NextResponse.json({ error: 'Write or paste a script first.' }, { status: 400 })

  let out: { improved?: Script; extra?: Script }
  try {
    out = JSON.parse(extractJsonObject(await fableText({ job: 'write_short', useClaude: true, json: true, maxTokens: 5000,
      instructions: `You are the writer's room for Mandi's Script Studio. She hands you a script she wrote (a skit, a role play, a talking-head bit). Review it, improve it and multiply it.

1. IMPROVED: her script, made better. Keep HER premise, HER characters, HER best lines and the shape of it, so she still recognizes it as hers. Then make it land harder: embellish the scene with concrete, strangely specific details; sharpen every line so it is easier to say out loud; and make it FUNNIER (surprise, escalation, a better button at the end). Don't make it longer than it needs to be, and don't turn it into a lecture.
2. EXTRA: one more script that is NEW, with the SAME characters and the same world and tone, on a different situation or angle. It is not a rewrite of the first one.

Format both scripts the way hers are written: speaker labels ("Inner Child: …", "Adult me: …") if hers has them, and short stage directions in [brackets]. If hers is a solo talking-head, keep both solo.
Never name a real person or a child; if she did, use the role ("my son", "my mom"). No hashtags, no captions, no CTAs: these are scripts to film.
For each, "note" is ONE plain line on what you changed or what the new one is about.

${CRAFT_RULES}

Reply ONLY with JSON: {"improved":{"title":"","script":"","note":""},"extra":{"title":"","script":"","note":""}}`,
      input: `HER SCRIPT:\n${cut(script, 8000)}` })))
  } catch (e) {
    return NextResponse.json({ error: `The writer's room couldn’t finish (${e instanceof Error ? e.message : 'no answer'}). Try Submit again.` }, { status: 502 })
  }
  if (!out.improved?.script || !out.extra?.script) return NextResponse.json({ error: 'The scripts came back empty. Try Submit again.' }, { status: 502 })

  try { createNote({ title: `🎬 ${cut(out.improved.title || 'Script', 80)} (my original)`, body: script, tags: ['script-studio'] } as Parameters<typeof createNote>[0]) } catch { /* banking is best-effort */ }
  return NextResponse.json({ improved: out.improved, extra: out.extra })
}
