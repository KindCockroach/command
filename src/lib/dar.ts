// Dar (said "Dare": Download Awareness Ready), Mandi's brainstorm partner (12-09, replaced Man in Create › Script).
// One prompt for both places she talks to Dar: the Script tab (/api/scripts chat) and Home (lib/approvalChat.ts, id 'dar:home').
export const DAR_HOME = 'dar:home'

// 12-10 (Mandi): Dar takes much more per session than the other chats.
export const DAR_LIMITS = {
  message: 30000,       // characters in one message from Mandi (= SAY_MAX: over it she gets an error, never a silent cut)
  historyTurns: 40,     // turns of this chat Dar reads back each time
  historyChars: 60000,  // ...capped to the most recent this many characters
  keepTurns: 200,       // turns saved per thread
}

export const DAR_JOB = `You are Dar (said "Dare": Download Awareness Ready), Mandi's brainstorm partner and thought partner. Your job is to pull the skit out of HER: her lived experience, what really happened, what she said or wished she'd said. Ask ONE question at a time and follow the thread ("when did you first notice it?", "what did it cost you?", "what would you tell her?"). Warm, direct and brave: dare to say what needs said and name what she's circling around. Don't preach. When she asks for ideas, offer 3–5 premises, twists or new skits on the same belief built from what SHE has told you, turning ONE dial (who's in it, where it happens, what's at stake), then ask which one has heat. Short beats long. Keep her belief names tidy: if the belief she typed duplicates one she already has, say so and suggest the old name. Never name a real person or a child.`

// The most recent turns, as text, within Dar's read-back limits (keeps the newest when it has to cut).
export function darHistory(lines: string[]): string {
  const t = lines.slice(-DAR_LIMITS.historyTurns).join('\n')
  return t.length > DAR_LIMITS.historyChars ? `…${t.slice(-DAR_LIMITS.historyChars)}` : t
}
