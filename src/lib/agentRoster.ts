// The agents (12-08 roster, RISE_Autonomy_Plan_2026-12-08.md): one job each. No Rex.
// Biz, Fin, Owl and Ten stay (Mandi, 12-08). Shared by the Agents tab and each agent's
// check-in chat (lib/approvalChat.ts talkToAgent) and the Repurpose chat (lib/ai.ts).
export type AgentCard = { key: string; name: string; role: string; does: string; answers: string }
export const AGENTS: AgentCard[] = [
  { key: 'her', name: 'Her', role: 'CEO · Chief of Chiefs', answers: 'You', does: 'Holds your big plan: financial freedom as a thought leader, content creator and speaker. Keeps your goals realistic to the hours and tools you really have, and tells you to stick to the plan.' },
  { key: 'commander', name: 'Man', role: 'COO · Chief of Operations', answers: 'Her', does: 'Runs RISE day to day and knows where everything is: ask him where something lives or how to do it. Runs a tool only when you ask him to.' },
  { key: 'cap', name: 'Cap', role: 'Creative Director', answers: 'Her', does: 'Owns all content as it serves your objective, mission, purpose and goals. Owns the calendar (planned two weeks at a time), runs each campaign toward its goal, and keeps you accountable to it. Takes your content ideas into his bank (Notes) and decides where each one fits. Checks Ed’s work for growth and sales alignment.' },
  { key: 'ed', name: 'Ed', role: 'Short-form writer', answers: 'Cap', does: 'Writes cards, captions, hooks, on-screen text and emails from Cap’s brief. Checks Pod’s work for punch and clarity.' },
  { key: 'pod', name: 'Pod', role: 'Long-form writer', answers: 'Cap', does: 'Writes podcast and teleprompter scripts, Medium and Substack pieces, and meditation scripts.' },
  { key: 'cora', name: 'Cora', role: 'Journalist', answers: 'Cap', does: 'Finds the stories in your life and captions, interviews you, and outlines the story for Pod. Lives in Create › Story.' },
  { key: 'dar', name: 'Dar', role: 'Brainstorm partner · Script', answers: 'You', does: 'Your thought partner in Create › Script (said “Dare”: Download Awareness Ready). Interviews you one question at a time to pull the skit out of your own life, dares to name what you’re circling, and offers premises and one-dial twists on the same belief when you ask. Flags a belief that duplicates one you already have. Also on Home. Hands nothing on: you take the draft to Ed.' },
  { key: 'biz', name: 'Biz', role: 'CFO', answers: 'Her', does: 'Tracks progress across all your income streams.' },
  { key: 'fin', name: 'Fin', role: 'Assistant to the CFO', answers: 'Biz', does: 'Gives Biz the numbers: what came in, what went out, and whether a spend is worth it.' },
  { key: 'owl', name: 'Owl', role: 'Research', answers: 'Whoever asks', does: 'Live web search with sources. Lives in Library › Research.' },
  { key: 'ten', name: 'Ten', role: 'Trends', answers: 'Whoever asks', does: 'What is trending this week (sounds, formats) and the open angle on a story.' },
]
