// The map of RISE (12-09): every tab and sub-tab in the app, what lives there, and where to go
// for the common jobs. Man (Commander, the COO) reads it so he can answer "where does this live?"
// and walk Mandi through a demo without guessing. Source of truth for the tabs is TABS in
// components/Dashboard.tsx: when a tab moves or is added there, update this map in the same change.

export const RISE_MAP = `THE MAP OF RISE (8 tabs across the bottom/top; each has sub-tabs)

1. HOME: "Drop anything in Quick Capture; RISE sends it to the right agent."
   - Capture: Cap's weekly report at the top (one card per branch: where each goal stands against its stepping stone and north star, what Cap did this week and why, and the one-number questions he needs her to answer). Then QUICK CAPTURE: one box (type or say it), not an agent and not a chat. A cheap sorter reads it and hands it to the one agent whose job it is: content idea → Cap's bank (Notes tagged cap-bank); "write a post" → the River writes a card; to-do → Man files a task; a date → Man puts it on the calendar; a thought from her own life → Dar's bank (Notes tagged dar-bank); a story → Cora opens a Story Room; "should I…?" → Her's verdict; "where/how in RISE" → Man answers; "look up…" → Owl digs on the web; money → Biz (Notes). Each capture shows who got it, what was done, the model, an Open link and "Wrong agent?" to move it. Then QUICK POST (drop a video or photo, write one line of context, tick what you need: hook, caption, hashtags, on-screen text, CTA, sound; "Send to Cap"). Cap glances at the calendar first: if the post is already written he hands over its pieces, each with a Copy button ("Not this one, write it new" if it's wrong); if nothing fits he decides the post's job, whether it belongs in a series and what the CTA is for, and Ed writes it right away, using her starred Trends hooks and notes where they fit. Then edit, copy, Schedule or "Post it". A floating ⚡ bubble opens Quick Capture from any tab.
   - My board: the customizable home screen of widgets. On top: Agent Ideas, Approvals and Health Check (answer them right there; same lists as Approve). Others to pick from (Daily Command, Goals, Tasks, Projects, Notes, Trends, Capture, Media, Podcast, Script Studio and more), in the order she picks.

2. APPROVE: everything waiting on her yes, in one list. Read the draft right there, approve it, or say no with a reason. Posts are approved inside their account.

3. CREATE: "Film, write and record."
   - Content Day: ONLY for filming. Approved cards, each with the script, the emotion to hit and the context. Upload footage onto a card; swipe to decline. What to film today lives here (it comes from Cap's plan).
   - Story: Cora's Story Room (living stories; Cora talks with her, interviews her, drafts hooks; Full Send writes every piece from the whole story; 📅 sends a piece to Cap). Also the long-form desks (Story desk, Substack, Ready to send).
   - Script: the skit writer. The belief goes at the top, then rows of character | line. Ed (script doctor) and Dar (brainstorm partner) sit beside it; "Hand to Ed" brings her draft back tightened plus one more on the same belief; Send to Cap schedules it. Hook templates: tap one and Ed brings back three finished hooks for this script (she never fills in the blanks). The Skit Library sits under the chat (Archived chip for old skits).
   - Podcast: the weekly show schedule (Sundays solo/scripted, Wednesdays guest), teleprompter scripts, every episode in a table, and the share/copy blocks.
   - (No longer a tab: /repurpose, the Repurpose Studio, still works by link: turn one finished piece into many, with a chat to Ed, Pod, Cap, Cora or Ten.)

4. PLAN: "Cap's plans, the calendar, your accounts, your goals and what's working."
   - Calendar: Cap's plan (monthly per branch → weekly cadence per account → the next two weeks of daily items). Month/Week/Day views, drag to move.
   - Accounts: every social account and its posts (To review, ready, scheduled, posted). On each card, hashtags live at the end of the caption (no separate box), and "Same post, other platforms" holds the native Facebook, TikTok and YouTube (title + description) captions she posts by hand; Ed writes them from the main caption, her own words are never written over, and marking one Posted never changes the card's own status.
   - Goals: active goals with real numbers (stepping stone + north star) and Cap's report, with the posting calendar.
   - Winners: paste the week's reel results; RISE scores each against the account's normal and says what to make more of ("Break it down", "Spin more").
   - Trends: the accounts she watches and logs herself, each with its hooks, formats, buzzwords and keywords (her writing library). What she clicks goes on Cap's list, and a pop-up lets her add a note (how to use it) that Ed follows; tap a pick on the list to edit its note. "Hooks that became posts" shows her favorited hooks that have a post written from them; tapping one opens those posts in Accounts, the ones waiting for approval first.

5. CAMPAIGNS: "Your emails and the people who get them."
   - Campaigns: the email composer (pick what you're sending → Cap drafts → pick who gets it → send).
   - People: the CRM (everyone with labels, filters and search; Guests view for podcast guests; Reset attendance).

6. LIBRARY: "Everything you've saved."
   - Notes: every note (brain-dumps, decisions, parked ideas, Her's notes).
   - Media: Media Inbox (bulk-drop footage; Cap places each file on a planned slot or parks it), Universal Capture, and the Media Library.
   - Research: Owl's daily brief and the deep-dig research desk (with sources).
   - Vision: her vision board entries.
   - Links: Brain (/brain: the rules each agent follows) and Archive (/archive).

7. AGENTS: "Who does what in RISE, what they did, and how RISE is running."
   - Talk: every conversation with an agent happens here: Her (CEO: yes / not now / no against the plan), Man (COO: where things live, acts on what you ask), Cap (Creative Director: content ideas, campaigns, the calendar) and Dar (thought partner: interviews her one question at a time).
   - Agents: the roster (Her CEO, Man COO, Cap Creative Director, Biz CFO, Fin, Ed, Pod, Cora, Owl, Ten), each with a Chat button to check in, plus the Skills each one runs.
   - Activity: the running feed of everything RISE did (drops, transcripts, drafts, approvals), "while you were away", and a chat about the feed.

8. BUSINESS: "Your sites, audience, projects and pitches."
   - Sites: her websites (aiworksforher.com and the others this app serves).
   - Audience: who each account is for (the reader personas).
   - Projects: projects with checklists and tasks, in priority order.
   - Pitch: the pitch studio.

WHERE TO GO FOR THE COMMON JOBS
- Caption a post fast → Home › Capture (Quick Post)
- Ask "should I do this?" → Her (Agents › Talk, or drop it in Home › Quick Capture)
- Find where something lives / how to do it in RISE → Man (Agents › Talk, or Quick Capture)
- Brainstorm a skit, get interviewed for one → Dar (Agents › Talk, or Create › Script beside the rows)
- Drop something for the calendar → Home › Quick Capture (or Cap in Agents › Talk)
- Drop a content idea (hook, format, topic, skit, quote) → Home › Quick Capture: it goes to Cap's bank in Notes
- Flesh out an idea first → Man (Agents › Talk), who saves the finished idea to Cap's bank
- See what to film today, and film it → Create › Content Day
- Approve drafts and posts → Approve
- See or move the schedule → Plan › Calendar
- Upload a pile of footage → Library › Media
- Shape a story → Create › Story
- Write a skit → Create › Script
- Send an email → Campaigns
- Find a contact → Campaigns › People
- Feed back what worked → Plan › Winners
- See what the agents did → Agents › Activity

A SIMPLE DEMO PATH (about 10 minutes)
1. Home › Capture: drop a short video into Quick Post and show the ready pieces appear.
2. Ask Her "should I start a new series?" to show a verdict against the plan.
3. Plan › Calendar: show Cap's plan turning into dated posts per account.
4. Create › Content Day: show a card with its script, ready to film.
5. Approve: approve one draft.
6. Plan › Winners: show how results feed the next week.
7. Agents › Activity: show everything RISE did on its own.`
