// Dec 9: the everyday b-roll shots a creator ever needs (Mandi's list: open the laptop, close it,
// walk into a room, look around and walk out…), plus where each sits in a reel (Note #304, the
// Format Finder B-roll Shot Map) and the mundane-video ambush (Note #164). A b-roll card suggests
// shots from here so she never has to guess what to film. Hands, objects, backs: never a child's face.

export type BrollShot = { id: string; name: string; how: string; fits: RegExp }

export const BROLL_KIT: BrollShot[] = [
  { id: 'laptop_open', name: 'Opening your laptop', how: 'Sit down, open the lid, start typing. Phone propped beside you, side angle.', fits: /\b(start|begin|decid|work|business|build|plan|ai|write|idea|money|chose|choose|yes)\w*/i },
  { id: 'laptop_close', name: 'Closing your laptop', how: 'Shut the lid, sit back or stand and walk off. Same angle as the opener if you use both.', fits: /\b(done|stop|enough|boundar|rest|no\b|quit|leave it|log off|close|finish|tired|burn)\w*/i },
  { id: 'walk_in', name: 'Walking into a room', how: 'Camera still on a shelf or counter. You walk in through the doorway and stop.', fits: /\b(arriv|show(ing)? up|enter|walk in|room|new|return|back|seen|visib|belong)\w*/i },
  { id: 'look_walk_out', name: 'Looking around, then walking out', how: 'Stand in the room, look around for a beat, turn and walk out of frame.', fits: /\b(leav|walk(ing)? away|out of|odd one|don.?t fit|not for me|outgrew|overstep|left out|alone)\w*/i },
  { id: 'coffee', name: 'Coffee or tea moment', how: 'Pour it, wrap both hands around the mug, look out a window. Slow and quiet.', fits: /\b(quiet|morning|pause|slow|breath|calm|intuition|know|listen|still|peace|alone)\w*/i },
  { id: 'hands_busy', name: 'Hands busy with a house task', how: 'Folding laundry, wiping a counter, unloading the dishwasher. Hands only. The boring visual is the point.', fits: /\b(mom|chore|laundry|dishes|over.?give|invisible|kids|house|everyone else|peacemak|apolog|people.?pleas)\w*/i },
  { id: 'car', name: 'In the car', how: 'Parked, phone on the dash: you looking ahead, or a slow look out the window. Never film while driving.', fits: /\b(car|drive|driv|think|alone|escape|errand|pickup|school run|on the way)\w*/i },
]

/** The 2–3 shots that fit this post best (always returns at least 2). */
export function suggestShots(text: string, n = 3): BrollShot[] {
  const t = text || ''
  const scored = BROLL_KIT.map((s, i) => ({ s, i, hits: (t.match(new RegExp(s.fits.source, 'gi')) ?? []).length }))
  const hit = scored.filter(x => x.hits > 0).sort((a, b) => b.hits - a.hits || a.i - b.i).map(x => x.s)
  const fallback = ['coffee', 'laptop_open', 'walk_in'].map(id => BROLL_KIT.find(s => s.id === id)!)
  const out = [...hit]
  for (const f of fallback) if (out.length < Math.max(2, n) && !out.includes(f)) out.push(f)
  return out.slice(0, n)
}
