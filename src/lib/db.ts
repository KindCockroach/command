import { splitScript } from './scriptSplit'
import fs from 'fs'
import path from 'path'
import { stripBannedHashtags } from './hashtags'
import { tagCharacters, setCardCharacters } from './characters'
import { normPlatform } from './platformName'

// DB_PATH env var lets Railway Volume override the default local path
const DB_PATH = process.env.DB_PATH ?? path.join(process.cwd(), 'data', 'db.json')
const DB_DIR = path.dirname(DB_PATH)

export type ContentStatus = 'idea' | 'in_progress' | 'ready' | 'approved' | 'scheduled' | 'published' | 'archived' | 'held'
export type ContentType = 'video' | 'podcast' | 'post' | 'image' | 'carousel' | 'workshop' | 'other'
// The 3 formats that require Mandi to film herself (Content Day filter).
export type ShootFormat = 'talking_head' | 'role_play' | 'multi_scene'

export type ContentPiece = {
  id: number
  title: string
  description: string
  status: ContentStatus
  type: ContentType
  platforms: string[]
  tags: string[]
  transcript: string
  notes: string
  script?: string
  file_path: string
  thumbnail_url: string
  sort_order: number
  created_at: string
  updated_at: string
  published_at: string | null
  project_id?: number | null
  // Account linkage + structured post anatomy
  account_id?: string | null       // brand_accounts id this post belongs to
  long_draft?: LongDraft | null    // Dec 8: Medium/Substack card: Pod's article (lib/longform.ts)
  long_ed?: EdLongVerdict | null   // Dec 8: Ed's check of that article
  image_prompt?: string            // AI image/video generation prompt for the visual
  onscreen_text?: string           // text overlay (video) or slide lines (carousel) — can differ from script
  hook?: string                    // 12-11: the opening line she says first (Quick Post); never the on-screen line repeated
  cta?: string                     // 12-11: the call to action on its own, to copy (it's also the caption's last line)
  trend_hooks?: { hook?: string; caption?: string }  // 12-11: the favorited Trends hook Ed built the on-screen hook / caption from (its template text; lib/trendPicks.ts)
  direction?: string               // Dec 9: director notes (Visual:, Text overlay:, Notes:) kept OUT of the script (lib/scriptSplit.ts)
  media_role?: 'post' | 'inspo'    // Dec 9: does the attached media post, or is it only a reference? (unset = she hasn't said)
  music?: MusicPick                // Phase 8 · A8: the song for a video (Cap's pick on review, or Mandi's)
  film_hold?: { kind: 'declined' | 'rewrite'; at: string; note?: string; handoff_id?: string | null }   // B4: off the Content Day deck (declined, or out for a script rewrite)
  hashtags?: string                // hashtags/metadata string
  media_url?: string               // primary visual (first slide) — kept for scheduling/preview compat
  media_urls?: string[]            // full carousel: ordered list of image/video URLs
  audio_url?: string               // ElevenLabs Mandi-clone voiceover (pair with HeyGen/CapCut)
  // GoHighLevel scheduling
  ghl_post_id?: string | null      // GHL social planner post id once pushed
  scheduled_at?: string | null     // when GHL is set to publish it
  frame_plan?: string              // frame-by-frame trend-aware production plan
  shoot_plan?: string              // JSON string of the filmable shoot plan (roles/beats + emotion + camera)
  shoot_format?: ShootFormat       // which film-yourself format (talking head / role play / multi-scene) — Content Day filter
  note_id?: number                 // linked long-form draft / banked script in Notes
  job_why?: string                 // Dec 7: Cap's one-line reason for the job (from her results + the week's mix)
  job_by?: 'cap' | 'mandi'         // Dec 7: 'mandi' = she chose it; Cap never overrides hers
  post_job?: string                // THE ONE JOB of this post — picked before writing (reach new / shift-from-peer / convert-to-DMs)
  // River (sorting hat) fields
  open_questions?: string[]        // questions only Mandi can answer before this post is complete
  river_source?: string            // which stream fed this in (capture, story, podcast, vision...)
  source_context?: string          // the original raw input / her words that produced this post (for recall + the "original" behind open questions)
  // AI pipeline fields
  pipeline_stage?: string
  ai_enrichment?: Record<string, unknown>
  repurpose_output?: Record<string, unknown>
  heygen_video_id?: string
  heygen_video_url?: string
  higgsfield_request_id?: string
  higgsfield_url?: string
  canva_design_url?: string        // Canva autofill result (brand template filled with this post's slides)
  // Phase 3: the asset handoff
  upload?: UploadRecord | null     // an upload in flight or left incomplete (cleared once the file is attached)
  footage_at?: string | null       // when finished footage/media last landed on this card
  platform_posts?: PlatformPost[]  // one caption + status per platform this card goes to
  cover_note?: string | null       // Phase 4: Cap's note for the cover (the frame + the words on it)
  cap_needs?: string[]             // Phase 4: what Cap still needs from Mandi, said plainly
  // Content Day (Phase 4 addition): who she plays on camera, so she can film in batches by outfit.
  characters?: string[]            // roster names (db.characters), open and extensible; a dialogue card has several
  characters_by?: 'auto' | 'cap' | 'mandi' | null  // 'mandi' = she set them by hand; auto-tagging never overwrites hers
  series?: { name: string; part?: number | null } | null   // Dec 4: a run of posts she groups together (Accounts / Cap)
  transcript_of?: string | null    // Dec 4: which media file c.transcript was heard from (realign re-listens when the final changes)
  filmed_at?: string | null        // she tapped Filmed ✓ in Content Day (it leaves the shoot list, like an uploaded video)
  // Dec 14: "Move to bottom" on Content Day (not ready to make it). Last in the list until `until`, or until
  // its date changes or it's filmed; `prev` is what Undo puts back (lib/notReady.ts).
  deck_later?: { at: string; date: string | null; until: string; prev: { items: CalendarItem[]; scheduled_at: string | null } }
  filmed_chars?: string[]          // Film View: on a multi-character card, the characters she has filmed so far; filmed_at is set once all are done
  // Phase 8 A7: a quote card. The words on it and where they came from, always labeled.
  quote?: QuoteSource | null
  quote_format?: QuoteFormat | null
  // Dec 8 (Cap campaign manager, Decision 3): a post Mandi explicitly asked for (Script Studio, a card she made
  // or filled herself, Man's "said" pieces, anything she dragged onto a date). Every code path may MOVE it,
  // never drop, hold or archive it (lib/herPosts.ts guardHers).
  mandi_requested?: boolean
}

// Phase 8 A7: quotes are a card format. Three kinds, never mixed up:
//   'well'    = a REAL quote, her exact words from an old caption (date kept)
//   'note'    = HER IDEA FROM NOTES, her exact words from a note she dropped (Note #N kept)
//   'written' = written in her voice by Ed (labeled as written, never passed off as a quote)
export type QuoteKind = 'well' | 'note' | 'written'
export type QuoteFormat = 'still' | 'carousel' | 'broll_overlay' | 'film'
export type QuoteSource = { kind: QuoteKind; text: string; label: string; note_id?: number | null; date?: string | null; idea_id?: string | null; softened?: boolean }

// Phase 8 A7: the idea bank. What Cap found in her Notes: quotes, lines and skits, in her words.
export type NoteIdeaKind = 'quote' | 'line' | 'skit' | 'format' | 'topic'   // 12-09: format + topic (Notes = Cap's whole bank)
export type NoteIdea = {
  id: string
  kind: NoteIdeaKind
  text: string                     // her exact words from the note (never rewritten here)
  note_id: number
  note_title: string
  account_id: string | null        // Cap's guess; Mandi can change it on the card
  branch: BranchId | null          // never crosses: Joyful Media or AI Mom (WFH)
  why?: string                     // one line: why it's usable
  careful?: string | null          // names a real person or could hurt one: Ed softens it before it goes on a card
  characters?: string[]            // skits: who she plays
  status: 'banked' | 'picked' | 'carded' | 'passed'
  pick_why?: string | null
  format?: QuoteFormat | null
  content_id?: number | null
  cap_read?: IdeaRead | null       // 12-10: Cap's read (lib/ideaRead.ts): when it fits and why
  created_at: string
  updated_at: string
}
// 12-10 · Cap's read on a banked idea: WHEN it fits (held until then) and WHY (the goal, mission or purpose it serves).
export type IdeaWindow = 'now' | 'later' | 'goal' | 'not_this_year'
export type IdeaRead = { window: IdeaWindow; from: string | null; goal_id: number | null; why: string; at: string }
export type NoteIdeaStore = {
  ideas: NoteIdea[]
  mined: Record<string, string>    // note id → the note's updated_at when Cap read it (an edited note gets read again)
  backfill?: { status: 'running' | 'done' | 'failed'; started_at: string; finished_at?: string | null; notes_total: number; notes_read: number; found: number; error?: string | null; handoff_id?: string | null }
  review?: { status: 'proposed' | 'approved' | 'declined'; at: string; summary: string; pick_ids: string[]; reason?: string | null; counts: Record<NoteIdeaKind, number> }
  last_daily?: string | null
}

// A character Mandi plays on camera. The roster is open: Cap (or she) mints a new one the
// moment it appears in a script. 'brewing' = named but not filmed yet.
// Dec 8: Create › Script. A skit she writes line by line under one belief (lib/beliefs.ts has the naming SOP).
export type ScriptLineRow = { who: string; line: string }
export type ScriptChatTurn = { who: 'ed' | 'dar' | 'man' | 'mandi'; to: 'ed' | 'dar' | 'man'; text: string; at: string }   // 'man' = old turns from before Dar took the brainstorm seat (12-09)
export type ScriptDraft = { id: string; belief: string; dial?: string | null; lines: ScriptLineRow[]; chat?: ScriptChatTurn[]; status: 'draft' | 'with_ed' | 'sent'; content_ids?: number[]; created_at: string; updated_at: string }
export type Belief = { name: string; shelf: import('./beliefs').Shelf; from?: 'mandi' | 'past_skits'; card_ids?: number[]; created_at: string }

export type Character = { name: string; aliases?: string[]; status: 'active' | 'brewing'; created_by: 'seed' | 'cap' | 'mandi'; created_at: string }

// An upload into a card that hasn't finished. 'uploading' that stops updating for a few
// minutes (tab closed, connection gone) reads as incomplete. key/upload_id let it resume.
export type UploadRecord = {
  state: 'uploading' | 'incomplete'
  filename: string
  size: number
  content_type: string
  last_modified?: number | null
  key?: string | null               // multipart only: the R2 object being built
  upload_id?: string | null         // multipart only: R2's upload id (resumable until swept after 24h)
  parts_done?: number
  parts_total?: number
  error?: string | null
  started_at: string
  updated_at: string
}

export type PlatformPostStatus = 'draft' | 'scheduled' | 'posted'
export type PlatformPost = {
  platform: string                  // 'Instagram', 'TikTok', 'YouTube', 'Facebook', …
  caption: string
  status: PlatformPostStatus
  scheduled_at?: string | null      // 'YYYY-MM-DDTHH:MM' (local) when Scheduled
  posted_url?: string | null        // the live post link when Posted
  posted_at?: string | null
  written_by?: 'cap' | 'ed' | 'pod' | 'mandi' | null   // who wrote the caption as it stands ('cap' = before the Nov 22 reversal)
  // Cap's review of the writer's draft (cleared when Mandi edits it). The field is still named
  // `ed` because before Nov 22 Ed was the checker. INTENTIONAL REVERSAL: Ed and Pod now WRITE and
  // Cap REVIEWS (confirms + schedules, or sends back). Don't "fix" this back.
  ed?: EdVerdict | null
  prefilm?: boolean                 // written from the plan before filming; the writer refreshes it once footage lands
  updated_at: string
}

// A note from one agent (or Mandi) to another: the ONE way agents pass work (Phase 4).
// Phase 3 wrote only footage_in → Cap. Every handoff now carries from, to, what, the record it
// is about, a status (open → done, or failed with the reason) and a receipt of what was produced.
// A failed or stuck one stays visible with a retry; nothing is ever silently "done".
export type HandoffMissing = 'script' | 'caption' | 'cover'
export type HandoffAgent = 'mandi' | 'her' | 'commander' | 'cap' | 'ed' | 'rex' | 'pod' | 'biz' | 'cora' | 'owl' | 'ten' | 'fin' | 'notes' | 'build_log' | 'posted'
export type HandoffKind =
  // The chain (Nov 22): Idea → Her → Man (Commander) → Cap → Ed (short-form) / Pod (long-form)
  // → back to Cap, who confirms + schedules or sends it back. Writers only talk to Cap.
  | 'footage_in'      // Mandi uploaded footage → Cap briefs the writers
  | 'write'           // Cap → Ed (short-form) or Pod (long-form): write the captions
  | 'review'          // Ed / Pod → Cap: drafts are in, confirm + schedule or send back
  | 'rewrite'         // Cap sent a draft back → the writer fixes exactly what Cap named
  | 'script_rewrite'  // B4: Mandi asked for a new script on Content Day → Cap briefs Ed → back in the deck
  | 'series_script'   // 12-11: one scenario in a series → Ed scripts it to her template (lib/seriesSkits.ts)
  | 'fill_gap'        // B4: Mandi declined a card on Content Day → Cap refills the empty slot
  | 'ed_check'        // OLD (before Nov 22, when Ed checked Cap's drafts); runs as a Cap review now
  | 'film_now'        // Her let Mandi film an idea right now → Cap puts it on Content Day and adjusts the plan
  | 'her_note'        // Her took what Mandi said → Commander (or Cap / the build log)
  | 'piece'           // Commander shredded a note → one piece for Cap or Biz
  | 'winners_in'      // Mandi dropped a Meta export → Cap weighs it
  | 'email_write'     // Phase 5: Cap briefed an email (Reset sequence / welcome) → Ed writes it
  | 'email_review'    // Ed → Cap: the email draft is in; Cap confirms (it waits for Mandi) or sends it back
  | 'email_rewrite'   // Cap sent an email back → Ed fixes exactly what Cap named
  // Phase 6b: Loop 15 sweep, the Story desk, Substack
  | 'sweep'           // Cap sweeps Notes against the goals on the map → proposals
  | 'story'           // Cap → Cora: form this story (untangle first if several)
  | 'story_check'     // Cora → Owl (facts) / Ten (open angle): receipts only
  | 'longform_write'  // Cora's outline / Biz + Cap's outline → Pod writes it long-form
  | 'longform_check'  // Pod → Ed: check it; pass → Cap dates it; Mandi approves
  | 'substack_series' // Cap mines the build history and proposes the backlog series
  | 'substack_outline'// Biz + Cap outline one issue
  | 'story_find'      // Cora reads the Well (her captions) and pitches stories with headlines
  | 'interview_prep'  // Cora reads the Well like a journalist (loss, depression, anxiety) → her notebook of questions
  | 'interview_shape' // Cora turns the charged points from the interview into Medium story shapes
  | 'card_fix'        // Cap → Ed: fill what cards are missing (title, on-screen hook, job, caption, what to film)
  | 'notes_mine'      // Phase 8 A7: Cap reads her Notes for quotes, lines and skits → the idea bank
  | 'capacity_trim'   // Phase 8 A4: Her → Cap: Mandi's hours this week are short; move the overflow to next week
  | 'trend_pick'      // Phase 8 A6: Ten → Cap: the weekly trend digest; keep/reject each, keepers go on the calendar
  | 'cap_steer'       // Dec 8: Cap → Cap: steer the week toward the live goals (lib/capCampaign.ts runCapSteer)
  | 'realign'         // Dec 4: Mandi changed things ad hoc while making it → Cap hears the final, Ed matches the on-screen text + captions to it
export type HandoffRef = { type: 'card' | 'note' | 'thread' | 'results' | 'review' | 'build_log' | 'email' | 'story' | 'substack' | 'reuse' | 'interview'; id: string | number; label?: string }
// Cap's direction book: what Mandi (via Man) told Cap to do across posts ("push the new episode this week",
// "Reset promo the week of 12/6"). Cap's writers read the active ones on every card. until = last day it applies.
// 12-11: one Decline or Improve from Approve, and what Cap should take from it (lib/capLessons.ts).
export type CapAssessment = { id: string; content_id: number; account_id: string | null; title: string; action: 'decline' | 'improve'; said: string; assessment: string; lesson: string; changed?: string[]; before?: Record<string, string>; at: string }
export type CapDirection = { id: string; text: string; account_id: string | null; branch: BranchId | null; until: string | null; from_handoff: string; created_at: string; active: boolean }

export type Handoff = {
  id: string
  kind: HandoffKind
  from: HandoffAgent
  to: HandoffAgent
  what?: string                     // one line: what is being handed over
  content_id: number | null         // the card, when it is about one
  ref?: HandoffRef | null           // the record it is about, when that is not a card (or as well)
  account_id: string | null
  calendar_item_id?: string | null
  media_urls: string[]              // footage_in: what arrived (newest last)
  missing: HandoffMissing[]         // footage_in: what the card still needs, when it was written
  status: 'open' | 'done' | 'failed'
  note?: string                     // optional: what changed from the plan (footage_in), or the reason (rewrite)
  skit?: import('./seriesSkits').SkitJob | null   // series_script: the scenario, template and where it lands
  receipt?: string | null           // what was produced, in one or two plain lines
  receipt_refs?: HandoffRef[]       // the records produced (cards, notes, reviews, …)
  error?: string | null             // why it failed
  attempts?: number                 // runs so far (a retry adds one)
  round?: number                    // ed_check / rewrite: which pass this is (Cap gets one rewrite)
  parent_id?: string | null         // the handoff this one came out of
  thread_id?: string | null         // the Her conversation it started in
  dismissed_at?: string | null      // Mandi set it aside ("I know why, I don't need it in view"). Kept, never deleted; a retry clears it.
  created_at: string
  updated_at: string
  done_at?: string | null
  done_by?: string | null
}

// Her: one conversation with Mandi she can pick back up later without asking again.
export type HerTurn = { role: 'mandi' | 'her'; text: string; at: string; handoff_ids?: string[]; note_id?: number | null; spoken?: boolean }
export type HerThread = {
  id: string
  title: string
  turns: HerTurn[]
  questions: { id: string; text: string; from: HandoffAgent; handoff_id?: string | null; answered?: boolean; retired?: boolean; snooze_until?: string | null; to_cap?: boolean }[]   // retired: she said don't ask. snooze_until: 'ask me again next week'. to_cap: she said it's Cap's call
  status: 'open' | 'closed'
  created_at: string
  updated_at: string
}

// Ed's verdict on one platform's draft. Consistent rule checks, shown on the card.
export type EdVerdict = { verdict: 'pass' | 'sent_back'; reasons: string[]; notes?: string[]; round: number; checked_at: string; needs_you?: boolean; let_through?: boolean }   // needs_you: old records only. let_through: passed on the last round, leftovers in notes

// Cap's read of a week's results (Cap 4 · Weigh the winners). He proposes; Mandi's plan decides.
export type WinnerReview = {
  id: string
  account_id: string
  platform: string
  created_at: string
  posts: number
  period: string
  evidence: string[]               // what the numbers show (metrics, not causes)
  guesses: string[]                // plausible reasons, labeled as guesses
  missing: string[]                // what the data can't tell us
  hypothesis: string
  experiment: { what: string; how: string; measure: string }
  compared: { media_id: string; content_id: number | null; verdict: string; views: number; line: string }[]
  status: 'proposed' | 'in_plan' | 'dismissed'
  plan_id?: string | null
  handoff_id?: string | null
}

export type ContentPieceRow = ContentPiece

export type Memory = {
  id: number
  category: 'decision' | 'pattern' | 'voice' | 'voice_archive' | 'lesson' | 'goal' | 'fact' | 'note'
  title: string
  body: string
  agent_tags: string[]   // which agents should see this
  created_at: string
  updated_at: string
  retired_at?: string    // Phase 8 A2: retired memories are kept as history but never injected
  retired_why?: string
}

export type ProjectStatus = 'active' | 'paused' | 'complete' | 'archived'
export type ProjectPriority = 'urgent' | 'high' | 'medium' | 'low'
export type ProjectLabel = 'series' | 'biz_dev' | 'new_account' | 'launch' | 'general'

export type ChecklistItem = { id: string; text: string; done: boolean; owner?: 'mine' | 'commander' }
export type ProjectScript = { id: string; title: string; body: string; recorded?: boolean }

export type Project = {
  id: number
  name: string
  description: string
  status: ProjectStatus
  priority: ProjectPriority
  label: ProjectLabel
  deadline: string | null
  next_action: string
  notes: string
  assistant: string
  progress: number  // 0-100
  sort_order?: number           // manual priority order (lower = higher priority); unset sinks to the bottom
  checklist?: ChecklistItem[]   // the step-by-step to get this project done
  scripts?: ProjectScript[]     // recording scripts that live in the project (e.g. meditations)
  created_at: string
  updated_at: string
}

export type TaskStatus = 'today' | 'this_week' | 'waiting' | 'someday' | 'done'
export type TaskEnergy = 'high' | 'medium' | 'low'

export type Task = {
  id: number
  title: string
  notes: string
  status: TaskStatus
  priority: 'urgent' | 'high' | 'medium' | 'low'
  energy: TaskEnergy
  project_id: number | null
  recurring: boolean
  due_date: string | null
  created_at: string
  updated_at: string
}

export type NoteCategory = 'idea' | 'business' | 'personal' | 'client' | 'script' | 'framework' | 'sop' | 'prompt' | 'decision' | 'reflection'

// Who authored a note: 'mine' = Mandi's own writing/drops; 'rise' = RISE
// generated it (research, kits, transcripts, media stories, expansions).
export type NoteSource = 'mine' | 'rise'

export type Note = {
  id: number
  title: string
  body: string
  category: NoteCategory
  source?: NoteSource           // 'rise' when a route generated it; defaults to 'mine' (she wrote it)
  tags: string[]
  pinned: boolean
  archived?: boolean            // moved to archive once opened/read
  created_at: string
  updated_at: string
}

export type VisionType = 'future_self' | 'identity' | 'season' | 'why' | 'no_longer_available' | 'evidence'

export type VisionEntry = {
  id: number
  type: VisionType
  content: string
  created_at: string
  updated_at: string
}

export type CommanderOrders = {
  generated_at: string
  doing: string[]                                               // what she's handling autonomously
  your_move: { title: string; why: string; where?: string; links?: { to: string; account?: string }[] }[]   // human-only tasks, cash-ranked; links = where to do it (lib/moveLinks)
}
export type DailyCommand = {
  date: string       // YYYY-MM-DD
  top3: string[]
  energy: 'low' | 'medium' | 'high' | ''
  notes: string
  orders?: CommanderOrders   // the Commander's "Your move" briefing, cached once/day
  updated_at: string
}

export type BrandAccount = {
  id: string
  handle: string
  platform: string
  status: 'active' | 'restricted' | 'planned' | 'paused'
  priority: 'high' | 'medium' | 'low'
  sort_order?: number   // Mandi's custom scroll order (lower = first); falls back to priority
  color: string
  emoji: string
  // Brand DNA from Excel
  brand_name: string
  topic: string
  bio: string
  mission: string
  content_format: string
  underlying_message: string
  problem_message: string
  solution_message: string
  transformation: string   // "from X to Y"
  the_how: string
  tone: string
  beliefs: string[]
  hooks: string[]          // pre-written hooks from Hook Workbook
  offer?: string           // low-ticket offer tied to this account
  offer_price?: string
  pushing?: string         // which business → product this account is CURRENTLY pushing (at-a-glance focus line)
  weekly_focus?: string    // "This week's focus" — a short steer Mandi types; woven into this account's generated Lines (and posts)
  url?: string
  notes?: string
  audience_id?: string | null   // THE one audience this account serves
  avatar_id?: string | null     // THE one avatar who speaks on this account
  branch_id?: BranchId | null   // which business this account belongs to (null = unplaced, waiting on Mandi)
  mirrors_account_id?: string | null   // this account auto-posts whatever goes to that one (e.g. a FB page fed by IG) → no plan of its own
  ghl_account_ids?: string[]    // EXACT GHL Social Planner account id(s) this posts to (reliable > name-matching)
}

export type AvatarRecord = {
  id: string
  name: string
  emoji: string
  tagline: string
  niche: string
  personality: string
  voiceStyle: string
  targetAudience: string
  instagramHandle: string
  primaryPlatform: string
  accentColor: string
  bgColor: string
  systemPrompt: string
  hookFormulas: string[]
  ctaTemplate: string
  heygen_photo_id: string
  elevenlabs_voice_id: string
  heygen_voice_id?: string       // HeyGen's own id for the (linked) voice — what video generation needs
  created_at: string
  updated_at: string
}

export type Goal = {
  id: number
  title: string
  account_id: string | null        // null = station-wide goal
  target_per_week: number          // posts per week this goal demands
  deadline: string | null
  notes: string
  active: boolean
  // Signups = the score; posts are the lever. Counted from the start of the week the
  // goal was made through its deadline: GHL contacts carrying signup_tag + signups_manual
  // (for seats that live outside GHL, e.g. the Reset on Luma).
  signup_tag?: string | null
  signup_target?: number | null
  signups_manual?: number | null
  branch_id?: BranchId | null      // null/absent = station-wide
  plan_id?: string | null          // set when this goal was created from an approved Cap weekly plan
  // Dec 8 · Cap campaign manager (Part A): a goal with a real number. Old goals leave these empty.
  metric?: GoalMetric | null
  per?: 'event' | 'week' | 'month' | null
  target?: number | null           // the stepping stone (Cap sets it; Mandi can change it)
  target_by?: 'cap' | 'mandi' | null
  north_star?: number | null       // 100 paying seats a Reset; 500k listeners
  event_date?: string | null       // YYYY-MM-DD for per-event goals
  count?: number | null            // the live count
  count_source?: string | null     // where the number came from, in plain words
  count_at?: string | null
  last_pace?: GoalPace | null      // what the daily check saw last (a flip to behind re-steers the week)
  skipped_asks?: string[]          // Her's questions Mandi skipped (by key)
  result?: GoalResult | null       // after the event: the number, the mix that ran, Cap's one-line lesson
  created_at: string
  updated_at: string
}

export type GoalMetric = 'reset_seats' | 'podcast_listeners' | 'list_signups' | 'posts'
export type GoalPace = 'on_track' | 'behind' | 'ahead' | 'unknown'
export type GoalResult = { value: number; target: number; hit: boolean; source: string; at: string; mix: { invite_share: number | null; posts: number; invites: number; late_invites: number; by_account: Record<string, number> }; lesson: string }

export type WatchAccount = {
  id: number
  handle: string
  platform: string
  niche: string
  why_watching: string             // what they do well / what we want to learn
  formats: string[]                // content formats they win with
  buzzwords: string[]              // words/phrases they repeat
  keywords: string[]               // SEO/discovery keywords they rank on
  notes: string
  followers?: number               // last known follower count (manual)
  engagement_note?: string         // what their engagement looks like
  top_hooks?: string[]             // their best-performing hooks worth studying
  last_analyzed?: string | null    // when AI last extracted patterns
  created_at: string
  updated_at: string
}

// One hook, format, buzzword or keyword Mandi picked off a Trends tab card. A copy of the text,
// so it stays on Cap's list even after that card is re-audited or deleted.
export type TrendPick = {
  id: string
  kind: 'hook' | 'format' | 'buzzword' | 'keyword'
  text: string
  watch_id: number
  from_handle: string
  note?: string                    // 12-11: her note when she starred it (how to use it); Ed reads it with the pick
  created_at: string
}

// A full buyer persona — one named woman the content is written TO.
export type Audience = {
  id: string                       // slug
  name: string                     // e.g. "Overwhelmed Dana"
  emoji: string
  snapshot: string                 // one-line who she is
  life_stage: string               // age range, kids, work situation
  tuesday_reality: string          // her actual 9pm Tuesday, in scene detail
  pains: string[]                  // what she'd say out loud
  pain_side_effects: string[]      // what the pain COSTS her (sleep, marriage, confidence)
  desires: string[]                // what she secretly wants
  exact_language: string[]         // words/phrases SHE uses (mirror these)
  trending_phrases: string[]       // current phrases this audience relates to
  objections: string[]             // why she hesitates to buy/follow
  buying_triggers: string[]        // what actually moves her
  watering_holes: string[]         // where she scrolls/hangs out
  tried_already: string[]          // solutions that failed her
  notes: string
  created_at: string
  updated_at: string
}

export type EventKind = 'launch' | 'promo' | 'holiday' | 'personal' | 'trend' | 'other'

export type CalendarEvent = {
  id: number
  date: string                     // YYYY-MM-DD
  end_date?: string | null         // Dec 29: last day, for a trip or anything longer than a day
  away?: boolean                   // Dec 29: she's away or off (no filming, no hosting)
  time: string                     // HH:MM or ''
  title: string
  kind: EventKind
  notes: string
  account_id: string | null        // optional account this event is for
  created_at: string
  updated_at: string
}

// One researched article/finding in a daily brief or account dig
export type ResearchItem = {
  headline: string
  source: string                   // publication / site name
  url: string
  why_it_matters: string           // why Mandi should care
  talk_track: string               // the angle if she speaks to it on the podcast
}

export type ResearchBrief = {
  id: number
  date: string                     // YYYY-MM-DD
  kind: 'daily' | 'dig'
  topic: string                    // 'daily brief' or the dug topic
  account_id: string | null
  items: ResearchItem[]
  summary: string                  // the researcher's one-paragraph read of the landscape
  note_id?: number                 // the Note this brief was filed as (daily briefs file themselves)
  created_at: string
}

export type WaitlistEntry = {
  id: number
  email: string
  name: string
  source: string          // which product/page the signup came from (e.g. 'journal')
  note?: string           // optional free-text ("what would you journal about?")
  created_at: string
}

// ─── PEOPLE (the CRM) ───────────────────────────────────────────────────────
// RISE's own system of record for relationships, replacing GoHighLevel. Everyone
// lives in one list wearing LABELS; a person can wear several. Three sources feed
// the People view: waitlist signups (labels derived from what they claimed),
// podcast guests (the Guest label + their deep outreach record), and manually
// added contacts (persons of interest, paid customers, anyone Mandi adds by hand).
export const CONTACT_LABELS = ['free_customer', 'paid_customer', 'member_wellspring', 'sub_podcast', 'sub_btfh', 'sub_joyful', 'reset_attendee', 'reset_pass', 'guest', 'poi', 'invited'] as const
export type ContactLabel = typeof CONTACT_LABELS[number]
export const CONTACT_LABEL_TEXT: Record<ContactLabel, string> = {
  free_customer: 'Free Customer', paid_customer: 'Paid Customer',
  member_wellspring: 'Member: The Wellspring',
  sub_podcast: 'Subscriber: Podcast', sub_btfh: 'Subscriber: Be There For Her', sub_joyful: 'Subscriber: Joyful Media',
  reset_attendee: 'Reset: attended', reset_pass: 'Reset pass ($44/mo)',
  guest: 'Guest', poi: 'Person of Interest', invited: 'Invited',
}

// A CRM-native record: people added by hand, plus a place to attach extra labels
// and notes to anyone (keyed by lowercased email so signups/guests can be enriched).
export type Contact = {
  id: string
  email?: string
  name: string
  labels: ContactLabel[]
  instagram?: string
  website?: string
  phone?: string
  why?: string          // why we follow them (POI) / why they matter
  notes?: string
  products?: string[]    // product keys they claimed or paid for
  // Phase 5: the Reset (Luma imports). Merges only ever ADD to these; nothing is wiped.
  resets?: ResetAttendance[]        // one per Reset event she appears on in a Luma export
  has_joined_event?: boolean        // attended at least one Reset (Luma's has_joined_event = Yes)
  attendance_count?: number         // how many Resets she actually attended
  consent?: ContactConsent          // marketing consent, as each source gave it
  bounced?: boolean                 // a send bounced: every later send skips her
  history?: PersonEvent[]           // CRM-owned history lines: imports, sequence sends, skips, failures
  created_at: string
  updated_at: string
}

// Marketing consent per source. 'unknown' = the source didn't say (Luma's guest export has no
// consent column unless the event asks a registration question about email). Unknown is NOT yes.
export type ConsentValue = 'yes' | 'no' | 'unknown'
export type ContactConsent = { luma?: { value: ConsentValue; question?: string; at: string } }

// One person on one Reset, from a Luma guest export. Registered vs actually attended.
export type ResetAttendance = {
  event_id: string                  // ResetEvent.id
  status: 'registered' | 'invited' | 'pending' | 'waitlist' | 'declined' | string   // Luma approval_status, read plainly
  attended: boolean                 // has_joined_event = Yes. Once true it stays true on a re-import.
  paid?: string                     // e.g. "$33.00"; "$0.00" = free / fully discounted
  coupon?: string
  ticket?: string
  luma_guest_id?: string
  registered_at?: string            // Luma created_at
  imported_at: string
  edited_at?: string                // Mandi fixed this by hand: a later Luma re-import never overwrites her status / attended / paid
}

// A Reset date RISE knows about, from a Luma import (past or upcoming).
export type ResetEvent = { id: string; name: string; date: string; imported_at: string; updated_at: string; counts?: { rows: number; registered: number; attended: number; invited: number } }

// ─── THE RESET SEQUENCE (Phase 5) ──────────────────────────────────────────
// Cap briefs → Ed writes (short-form) → Cap confirms or sends back → Mandi approves.
// Nothing sends until she approves the draft AND turns the sequence (or welcome) live.
export type SeqEmailKey = 'welcome_joyful_media' | 'welcome_wfh' | 't1' | 'noshow' | 't2' | 't3' | 't4' | 't5' | 't6'
export type SeqEmailStatus = 'brief' | 'writing' | 'review' | 'sent_back' | 'confirmed' | 'approved'
export type SeqEmail = {
  key: SeqEmailKey
  branch: BranchId
  title: string                     // plain name: "Touch 1 · Thank you + survey + coupon"
  day_offset: number | null         // days after the Reset (touches only)
  brief: string                     // Cap's brief to Ed: the job, the must-haves, the timing
  subject: string
  preheader: string
  body: string                      // paragraphs; tokens: {{first_name}} {{next_reset_date}} {{coupon_code}}
  cta_label: string
  cta: 'survey' | 'next_reset' | 'nine' | 'gift' | 'podcast' | 'reply' | 'none'
  ps: string
  extras: Record<string, string>    // segment blocks: coupon_block, pass_offer, pass_holder_note, medium_note
  status: SeqEmailStatus
  round: number                     // Cap's review rounds so far
  cap_reasons: string[]             // the last send-back reasons
  cap_notes: string[]               // what Cap would still change (let-through)
  written_by: 'ed' | 'mandi' | null
  approved_at: string | null
  updated_at: string
  mandi_notes?: string[]            // her own notes (from Talk to Cap): they override Cap's brief, the button included
  cta_override?: SeqEmail['cta'] | null   // set when her note removed or changed the button
}
export type SeqSettings = {
  coupon_code: string               // the $8 returning coupon on Luma ($33 → $25). Needed by touch 1 + 4.
  noshow_code?: string              // one-off free-seat code for people who registered but didn't come. Blank = that email holds.
  next_reset_url: string            // where "save your seat" goes (Luma via the /reset page)
  next_reset_date?: string          // YYYY-MM-DD of the next Reset; rolls forward 14 days once it passes (every other Sunday)
  survey_url: string
  nine_url: string                  // the $9 Listen To Your Intuition collection. Blank = touch 2 holds.
  pass_url: string                  // how to get the $44/mo pass. Blank = the pass paragraph is left out.
  gift_name: string                 // touch 6: a genuine free gift. Blank = touch 6 holds.
  gift_url: string
  medium_url: string                // pass holders: a personal story on Medium
  podcast_url: string               // WFH welcome
  sequence_live: boolean            // the six touches may send for real (still only to eligible, due people)
  welcome_live: Record<BranchId, boolean>
}
// One line per (event, touch, email) that actually went out (or failed). The "once each" guard.
export type SeqSend = { id: string; event_id: string | null; key: SeqEmailKey; email: string; at: string; status: 'sent' | 'failed'; error?: string; segment?: string }
export type ResetSequenceStore = { settings: SeqSettings; emails: SeqEmail[]; sends: SeqSend[] }

// The merged, read-only shape the People tab renders — one person, all labels,
// wherever they came from. guest_id opens the deep guest record; contact_id means
// there's an editable CRM record behind them.
export type PersonView = {
  key: string
  name: string
  email?: string
  labels: ContactLabel[]
  sources: string[]
  instagram?: string
  website?: string
  phone?: string
  why?: string
  notes?: string
  guest_id?: string
  contact_id?: string
  signup_note?: string
  events?: PersonEvent[]   // their timeline: what they signed up for, downloaded, and what we sent
  unsubscribed?: boolean   // opted out of campaign email — every campaign send skips them
  // Phase 5
  lists?: BranchId[]       // which branch email lists she is on (Joyful Media / WFH). Never inferred across branches.
  consent_luma?: ConsentValue
  has_joined_event?: boolean
  attendance_count?: number
  resets?: ResetAttendance[]
  bounced?: boolean
  product_history?: { product_id: string; name: string; how: ProductHow; at: string; source: string; ref?: string }[]   // C1
  tags?: string[]          // C2: Mandi's own tags
  created_at: string
}

// One line in a person's history — a signup, a free download/claim, or a message we
// sent/received. Powers the "everything they've done" dropdown on the People tab.
// Phase 8 · C1: one thing a person did with one product. Keyed by email so it joins any
// source (signup, Luma, purchase) onto the same person. `ref` keeps repeats apart (a Reset date).
export type ProductHow = 'signed_up' | 'downloaded' | 'registered' | 'attended' | 'bought'
export type ProductHistoryEntry = { email: string; product_id: string; how: ProductHow; at: string; source: string; ref?: string }

export type PersonEvent = { at: string; kind: 'signup' | 'download' | 'sent' | 'received' | 'note' | 'event' | 'skipped'; text: string; status?: string }

// A message RISE sent to a person (the per-person send-log that replaces GHL's history).
// Attached to the People timeline by email, and the source of truth for cadence.
export type SendRecord = {
  id: string; email: string; at: string; subject: string; product?: string; status: 'sent' | 'failed'; via: string
  // Phase 8 · C4: what Resend told us happened to it (webhook). Matched by Resend's email id, or by recipient + send time.
  resend_id?: string; delivered_at?: string; opened_at?: string; opens?: number; clicked_at?: string; clicks?: number; bounced_at?: string; complained_at?: string
}

// ─── PRODUCTS (the Campaigns tab) ───────────────────────────────────────────
// Every product/offer under Joyful Media, in two brand houses. The Campaigns tab
// renders them as an org chart; each carries its mission, how it fits the big
// picture, funnel links, and a cadence rule (touch its people at least every N days).
// ─── BRANCHES — the two businesses everything hangs off ─────────────────────
// Joyful Media (mindfulness, PRIMARY) and WFH (AI, incl. the AI Mom podcast).
// "Beck Team, Inc." is the tax entity only — never stored here as a public name.
export type BranchId = 'joyful_media' | 'wfh'
export type Branch = {
  id: BranchId
  name: string
  short: string
  primary: boolean          // Joyful Media wins every tie for Mandi's time and the create list
  tagline: string
  marketing: 'active' | 'paused'   // WFH marketing stays paused until Mandi says go
  sort: number
  created_at: string
  updated_at: string
}
export const BRANCH_IDS: BranchId[] = ['joyful_media', 'wfh']
export function seedBranches(now: string): Branch[] {
  return [
    { id: 'joyful_media', name: 'Joyful Media', short: 'Joyful Media', primary: true, tagline: 'The mindfulness branch: Be There For Her, The Reset, the $9 collection.', marketing: 'active', sort: 1, created_at: now, updated_at: now },
    { id: 'wfh', name: 'WFH (Works For Her)', short: 'WFH', primary: false, tagline: 'The AI branch: the AI Mom podcast, and the AI services (paused).', marketing: 'paused', sort: 2, created_at: now, updated_at: now },
  ]
}
// Accounts Mandi has placed. Anything else is "unplaced" until she says (never guessed).
const ACCOUNT_BRANCH: Record<string, BranchId> = { mandijoybeck: 'joyful_media', aimompodcast: 'wfh', aimom888: 'wfh' }
export function branchOfAccount(a: { id: string; handle?: string; brand_name?: string; branch_id?: BranchId | null } | null | undefined): BranchId | null {
  if (!a) return null
  if (a.branch_id) return a.branch_id
  const keys = [a.id, a.handle ?? '', a.brand_name ?? ''].map(x => x.toLowerCase().replace(/^@/, '').replace(/[^a-z0-9]/g, ''))
  for (const k of keys) if (ACCOUNT_BRANCH[k]) return ACCOUNT_BRANCH[k]
  if (keys.some(k => k === 'medium')) return 'joyful_media'   // brief: Medium belongs to Joyful Media
  return null
}
export function branchOfProduct(p: { id: string; brand: ProductBrand; branch_id?: BranchId }): BranchId {
  if (p.branch_id) return p.branch_id
  return p.brand === 'wfh' || p.id === 'guest_track' ? 'wfh' : 'joyful_media'
}
// Email-list label → branch. Podcast subs and guests are WFH; everything BTFH/Joyful is Joyful Media.
export function branchOfLabel(l: ContactLabel): BranchId | null {
  if (l === 'sub_podcast' || l === 'guest') return 'wfh'
  if (l === 'sub_btfh' || l === 'sub_joyful' || l === 'member_wellspring' || l === 'reset_attendee' || l === 'reset_pass') return 'joyful_media'
  return null
}
// EMAIL LISTS per branch (Phase 5). Only labels that mean "she asked for this list's email"
// count, plus Luma consent = yes for the Joyful Media list (the Reset lives there). Being a
// podcast guest, a Reset attendee or a paid customer is NOT a list. Lists never cross branches:
// a podcast subscriber is on WFH only unless she also joined Joyful Media herself.
const LIST_LABELS: Record<BranchId, ContactLabel[]> = {
  joyful_media: ['sub_btfh', 'sub_joyful', 'member_wellspring', 'reset_pass'],
  wfh: ['sub_podcast'],
}
export function listsOf(labels: ContactLabel[], consentLuma?: ConsentValue): BranchId[] {
  const out: BranchId[] = []
  const joyfulByLabel = LIST_LABELS.joyful_media.some(l => labels.includes(l))
  if (joyfulByLabel || consentLuma === 'yes') out.push('joyful_media')
  if (LIST_LABELS.wfh.some(l => labels.includes(l))) out.push('wfh')
  return out
}
export const LIST_LABEL_FOR: Record<BranchId, ContactLabel> = { joyful_media: 'sub_joyful', wfh: 'sub_podcast' }
export function getBranches(): Branch[] {
  const db = readDb()
  return [...(db.branches ?? seedBranches(new Date().toISOString()))].sort((a, b) => a.sort - b.sort)
}

// ─── CAP'S PLANS + THE CALENDAR ─────────────────────────────────────────────
// Monthly plan (per branch) → weekly cadence (per account) → daily calendar items.
// A calendar item holds NO copy, script or status of its own: it points at ONE
// existing ContentPiece (content_id). Content Day reads the same records.
export type PlanStatus = 'proposed' | 'approved' | 'superseded' | 'declined'
// Mandi's side of a plan: a question for Cap (Cap answers), a decline with her reason, or a reopen.
export type PlanNote = { kind: 'question' | 'decline' | 'reopen'; text: string; at: string; answer?: string | null; answered_at?: string | null }
export type MonthlyPlanBody = {
  goals: string[]
  initiatives: string[]
  campaigns: { product_id: string; note: string }[]
  dates: { date: string; label: string }[]       // Reset Sundays, podcast days
  priorities: string[]
  paused: string[]
}
export type WeeklyPlanBody = {
  account_id: string
  handle: string
  channels: { format: string; per_week: number }[]
  posts_per_week: number
  per_day: string                                // "1–2"
  batch: string
  campaign_balance: string
  arc: string
  experiments?: { review_id: string; text: string }[]   // Cap's proposed tests from the latest winners
  basis?: string                                 // A5: how Cap sized it (her hours + footage on hand, or the old counts)
  // Dec 8 · Cap 6 (steer the week): the share of posts that carry the campaign CTA (Reset for Joyful Media,
  // the episode for WFH), the days to lean on, and his one plain "why".
  invite_share?: number | null
  lean_days?: string[]
  why?: string | null
  steered_at?: string | null
  steer_week?: string | null                     // the Monday of the week Cap steered it for
  mandi_override_week?: string | null            // she changed this plan by hand for that week: Cap leaves it alone that week
}
export type Plan = {
  id: string
  level: 'monthly' | 'weekly'
  branch_id: BranchId
  period_start: string                           // YYYY-MM-DD
  period_end: string
  status: PlanStatus
  summary: string
  monthly?: MonthlyPlanBody
  weekly?: WeeklyPlanBody
  proposed_by: 'cap'
  approved_at?: string | null
  parent_plan_id?: string | null                 // weekly → the approved monthly it follows
  feedback?: PlanNote[]                          // her questions/declines on this plan, oldest first (carried onto Cap's next draft)
  created_at: string
  updated_at: string
}
export type CalendarItem = {
  id: string
  date: string                                   // YYYY-MM-DD
  branch_id: BranchId
  account_id: string | null
  content_id: number                             // THE one content record. Never duplicated.
  plan_id: string
  slot: 'reset' | 'podcast' | 'post'
  time?: string | null                           // 'HH:MM' when Mandi drops it on an hour; null = any time that day
  bumped_from?: string | null                    // A5: the date Cap moved it from (it still counts for that week, so a refill never re-adds it)
  job?: 'invite' | 'value' | null                // Dec 8 Part D: invite = the one campaign CTA; value = story/teaching/humor, no hard sell
  job_event?: string | null                      // the event date an invite points at
  created_at: string
}
export type PlanConfig = {
  reset_anchor: string       // a Sunday a Reset runs on; every 14 days from here
  podcast_anchor: string     // a day a podcast episode lands; every 14 days from here
  day_capacity: number       // how many items Mandi can make/handle per day (joyful first)
  resets_paused_until?: string | null   // Dec 8: no Reset dates, goals or invites on or before this day (her call)
  reset_push_from?: string | null       // Dec 8: from this day to the next Reset, Joyful Media invites to it EVERY day (her call)
}
export const DEFAULT_PLAN_CONFIG: PlanConfig = { reset_anchor: '2026-11-22', podcast_anchor: '2026-11-24', day_capacity: 6 }

export type ProductBrand = 'btfh' | 'wfh' | 'joyful'
export type ProductKind = 'free_download' | 'paid_download' | 'live' | 'membership' | 'podcast' | 'service' | 'guest_track' | 'newsletter'
export type ProductStatus = 'live' | 'soon' | 'deferred' | 'paused'
export type ProductLink = { label: string; url: string }
export type Product = {
  id: string
  name: string
  brand: ProductBrand
  kind: ProductKind
  status: ProductStatus
  price?: string
  mission: string
  fits: string            // how it fits the big picture
  links: ProductLink[]
  branch_id?: BranchId     // which business owns it (derived from brand when absent)
  cadence_days: number     // 0 = no touch-clock (e.g. podcast, coming-soon)
  send_match: string[]     // send-log product keys that count as "touching" this product
  stripe_ids?: string[]    // Phase 8 · C1: Stripe payment-link / price / product ids that mean "bought this"
  sort: number
  created_at: string
  updated_at: string
}
export const BRAND_TEXT: Record<ProductBrand, string> = { btfh: 'Be There For Her', wfh: 'AI Works For Her', joyful: 'Joyful Media' }

// A product with its cadence computed from the send-log — what the Campaigns tab shows.
export type ProductView = Product & { last_sent: string | null; days_since: number | null; overdue: boolean }

// ─── BUILD LOG (the morning Brief's "what we're building" journal) ──────────
// A running record of what Mandi + Claude are building in RISE: shipped, in
// progress, and still to do. Separate from the station Activity feed (events);
// this is the project journal, grouped by date in the Brief.
// ─── PHASE 6: health check, skills, agents' ideas ────────────────────────────
// Health (Loop 9): plain-code checks. Each problem has ONE next fix. It reports and
// proposes; it never changes code or data and never blocks Mandi.
export type HealthArea = 'connections' | 'stuck' | 'direction' | 'reset' | 'store'
export type HealthLevel = 'needs_you' | 'agents' | 'build' | 'fyi'   // who acts: Mandi, an agent's next run, a build session, nobody
export type HealthFinding = { key: string; area: HealthArea; level: HealthLevel; title: string; detail?: string; fix: string; ref?: { type: string; id: string | number } | null; count?: number }
export type HealthReportRecord = { mode: 'quick' | 'full'; ran_at: string; ok: string[]; findings: HealthFinding[]; ms: number; build_logged?: string[] }

// Skills (Loop 10): Notes = material, Brain = rules, Skills = procedures an agent RUNS.
// Plain English. `wired` is honest: true only when code in the app actually runs it.
export type SkillOwner = 'her' | 'commander' | 'cap' | 'rex' | 'pod' | 'cora' | 'dar' | 'ed' | 'biz' | 'fin' | 'ten' | 'owl' | 'tool'
export type Skill = {
  id: string                 // stable slug, e.g. 'cap-sweep-notes'
  name: string
  owner: SkillOwner
  sop: string                // the SOP number it came from, e.g. 'Cap 8'
  when: string
  steps: string[]
  done: string               // the "done" test
  never: string[]
  tools: string[]            // the code it uses (file or route names)
  wired: boolean             // true = already happens in the app; false = new, not wired yet
  wired_note?: string        // where it runs, or what's missing
  runs?: number              // how many times an agent named it in a receipt
  last_run_at?: string | null
  edited_by?: 'seed' | 'mandi'
  created_at: string
  updated_at: string
}

// Ideas from the agents (Loop 14). Each carries the agent it came from, never passed off
// as Mandi's. Up: agent → Commander → Her (Ed's straight to Her). On her yes Commander
// routes it to Biz or Cap like any note; on no it goes to Notes with the reason.
// No agent ever acts on its own idea.
export type AgentIdea = {
  id: string
  from: SkillOwner
  lane: string               // what the agent's lane is ("campaigns and series", ...)
  text: string
  why?: string
  source?: string            // the report / handoff it rode in on
  status: 'with_commander' | 'with_her' | 'yes' | 'no'
  routed_to?: 'cap' | 'biz' | null
  handoff_id?: string | null
  note_id?: number | null    // the killed-pile note on a no
  skit?: import('./seriesSkits').SkitJob | null   // 12-11: a scenario for a series: yes → Ed scripts it
  reason?: string | null     // her reason on a no
  decided_at?: string | null
  created_at: string
  updated_at: string
}

// ─── PHASE 6b: use what exists, the Story desk, Substack ─────────────────────
// Ed's check of a long-form piece or a finished piece of outreach.
export type EdLongVerdict = { verdict: 'pass' | 'sent_back' | 'let_through'; reasons: string[]; notes: string[]; round: number; checked_at: string }
// Loop 15: Cap found finished work in Notes that already serves a goal. Cap proposes; Ed checks;
// Her says "ready for you to send"; Mandi sends it herself and marks it sent.
export type ReuseProposal = {
  id: string; note_id: number; note_title: string
  goal: string; goal_id?: number | null
  who_for: string; by_when: string | null
  kind: 'outreach' | 'post' | 'longform' | 'email' | 'other'
  why: string
  status: 'with_ed' | 'ready' | 'sent' | 'dismissed'
  ed?: EdLongVerdict | null
  handoff_id?: string | null
  sent_at?: string | null; replies?: { at: string; text: string }[]
  created_at: string; updated_at: string
}
export type LongDraft = { title: string; subtitle?: string; body: string; written_by: 'pod' | 'mandi'; written_at: string }
export type StoryOutline = { take: string; beats: string[]; emphasis: string; form: 'teleprompter' | 'medium'; headline: string }
// Loop 11: one story through the desk.
export type Story = {
  id: string; title: string; raw: string
  goal: string; campaign: string; branch: BranchId
  status: 'forming' | 'outlined' | 'writing' | 'checking' | 'ready' | 'approved' | 'killed' | 'split' | 'failed'
  parent_id?: string | null            // set when Cora split it out of a tangle
  facts?: { solid: string[]; uncertain: string[]; sources: string[]; live: boolean } | null   // Owl
  angle?: { taken: string[]; open: string; shareable: string; sources: string[]; live: boolean } | null  // Ten
  outline?: StoryOutline | null        // Cora
  draft?: LongDraft | null             // Pod
  ed?: EdLongVerdict | null
  date?: string | null                 // Cap's date
  date_note?: string | null
  kill_reason?: string | null; note_id?: number | null
  approved_at?: string | null
  created_at: string; updated_at: string
}
// Cora's pitch of a story she found in Mandi's own captions (the Well). Mandi picks one (it goes
// through the Story desk) or passes (it goes to Notes with her reason).
export type StoryPitch = {
  id: string; title: string; take: string; why_now: string
  branch: BranchId; form: 'medium' | 'teleprompter'
  headlines: string[]                 // 3 clickable options
  her_lines: { date: string; line: string }[]   // her own words it's built from
  holds_because: string
  risks: string[]                     // real people, kids, anything Ed flagged
  status: 'proposed' | 'picked' | 'passed'
  picked_headline?: string | null; story_id?: string | null; reason?: string | null; note_id?: number | null
  handoff_id?: string | null
  // From Cora's interview (Medium, lived experience):
  interview_id?: string | null
  reader?: string | null              // who it's for ("the woman three weeks after a loss who…")
  opening?: string | null             // a first line built from her own words
  beats?: string[]
  interview_lines?: string[]          // what she said in the interview it's built from
  created_at: string; updated_at: string
}

// Cora interviews Mandi (Medium, lived experience for people struggling with loss, depression,
// anxiety). Cora reads the Well like a journalist → a notebook of questions with the captions that
// raised them → asks one at a time, follows where it's charged → shapes the stories.
export type InterviewTheme = 'loss' | 'depression' | 'anxiety' | 'other'
export type InterviewNote = { id: string; theme: InterviewTheme; question: string; why: string; quotes: { date: string; line: string }[]; status: 'open' | 'asked' | 'answered' | 'skipped' | 'off_limits' }
export type InterviewTurn = { role: 'cora' | 'mandi'; text: string; at: string; note_id?: string | null; followup?: boolean }
export type ChargedPoint = { id: string; note_id?: string | null; theme: InterviewTheme; point: string; her_words: string; why: string; at: string }
export type StoryInterview = {
  id: string
  status: 'reading' | 'ready' | 'shaping' | 'shaped' | 'failed'
  notebook: InterviewNote[]
  turns: InterviewTurn[]
  charged: ChargedPoint[]
  current_note_id?: string | null
  followups: Record<string, number>   // follow-ups asked per notebook question (max 2)
  pitch_ids: string[]
  transcript_note_id?: number | null
  handoff_id?: string | null
  error?: string | null
  created_at: string; updated_at: string
}

// Loop 13: ONE Substack, WFH branch. Cap proposes the backlog series; Biz + Cap outline; Pod
// writes; Ed checks; Mandi approves and publishes it herself. No API, no auto-publish.
export type SubstackIssue = {
  n: number; title: string; turn: string; lesson: string; parenting: string | null; sources: string[]
  status: 'proposed' | 'outlining' | 'writing' | 'checking' | 'ready' | 'approved' | 'published'
  biz_angle?: string | null; outline?: { beats: string[]; cta: string; date_note: string } | null
  draft?: LongDraft | null; ed?: EdLongVerdict | null
  published_url?: string | null; published_at?: string | null
  replies?: { at: string; kind: 'reply' | 'signup'; text: string }[]
}
export type SubstackStore = {
  account_id: string
  cadence: string | null               // Mandi's call; null until she says. Never invented.
  history_note_ids: number[]           // the build history Cap mined (notes tagged build-history)
  series_status: 'none' | 'proposed' | 'approved'
  series_summary?: string
  issues: SubstackIssue[]
  updated_at: string
}

export type BuildLogEntry = { id: string; date: string; title: string; status: 'done' | 'doing' | 'todo'; detail?: string; source: 'claude' | 'rise'; created_at: string }

// The station's SPINE — one running log of everything that happens (a file dropped,
// a transcript made, a post drafted/approved, a weekly trend check-in). The
// Commander reads the recent slice so it always knows what just happened, and the
// Activity feed widget renders it. Best-effort: logging never breaks the action.
export type ActivityEvent = {
  id: number
  ts: string                 // ISO timestamp
  type: string               // 'drop' | 'transcribed' | 'post_created' | 'post_approved' | 'note' | 'trend_checkin' | …
  title: string              // one short human-readable line
  detail?: string            // optional extra context
  icon?: string              // emoji for the feed
  source?: string            // which tab/route emitted it
  account_id?: string | null
  content_id?: number | null
  media_url?: string | null
}

// INBOX BRIEF — the triaged "what actually needs you" for the morning Brief. RISE
// stores the latest triage (pushed by the daily Gmail scan); the Brief just displays it.
export type InboxItem = { icon?: string; text: string; view_url?: string }
export type InboxBrief = { items: InboxItem[]; checked_at: string; count_total?: number }

// WFH (Works For Her) — public leads from aiworksforher.com (the AI integration
// questionnaire, UGC menu picks) and client meetings booked on /meet.
export type WfhLead = {
  id: string; kind: 'assessment' | 'retire' | 'ugc' | 'speaking' | 'other'
  name: string; email: string; business?: string; website?: string
  answers?: Record<string, string | string[]>
  result?: { score: number; level: string; hours_per_month: number; top: string[]; next_step: string }
  recommendation?: { headline: string; intro: string; features: { name: string; why: string; first_step: string }[]; closing: string; by: 'claude' | 'rules' }
  service?: string
  created_at: string
}
export type WfhBooking = {
  id: string; date: string; time: string; end?: string
  name: string; email: string; phone?: string; business?: string; service?: string; notes?: string
  lead_id?: string; created_at: string
}
export type WfhSchedule = { weekly: PodcastSlot[]; booked: WfhBooking[]; from?: string }

// PODCAST SCHEDULER — her available weekly slot(s) + guest bookings.
export type PodcastBooking = {
  id: string; date: string; time: string
  name: string; email: string; phone?: string; socials?: string; comm_method?: string; link?: string; notes?: string
  guest_id?: string       // the Guests card this booking belongs to
  seen_at?: string        // when she acknowledged the booking notice (Daily Command)
  reminded_at?: string    // when the last reminder went out
  created_at: string
}
export type PodcastSlot = { dow: number; time: string; end?: string }
export type PodcastSchedule = { weekly: PodcastSlot[]; booked: PodcastBooking[]; from?: string }

// A podcast EPISODE on the weekly schedule — topic, teleprompter script, references.
export type EpisodeRef = { label: string; url: string }
export type PodcastEpisode = {
  id: string
  date: string            // YYYY-MM-DD (recording date)
  day: 'sun' | 'wed'      // Sunday = solo, Wednesday = guest
  time?: string           // recording time
  title: string
  topic: string
  guest?: string          // Wednesdays; '' or 'TBD' placeholder
  script: string          // teleprompter script
  references: EpisodeRef[]
  status: 'planned' | 'scripted' | 'recorded' | 'published'
  number?: number         // episode number (Ep 7, Ep 8, …)
  thread?: string         // the human thread woven in (mindfulness, creativity, human potential, women's intuition)
  pushback?: string       // the episode's pushback move (data centers, water, children)
  note_id?: number        // banked script / raw transcript in Notes
  news?: string           // the headline she picked to highlight this week (feeds [THE NEWS] in the script)
  news_url?: string       // link to read/educate on the picked headline
  created_at: string
}

// A podcast GUEST prospect — contact info, the drafted pitch, and the outreach
// pipeline. Each checked stage stores the date it was checked. media_folder is the
// R2 prefix (guests/<slug>) where her clips, headshots and assets live.
export const GUEST_STAGES = ['attempt1', 'attempt2', 'attempt3', 'connected', 'link_sent', 'scheduled', 'promo', 'reminders', 'recorded', 'posted', 'cross_pollinated', 'their_show', 'their_promo'] as const
export type GuestStage = typeof GUEST_STAGES[number]
export type PodcastGuest = {
  id: string
  name: string
  show: string
  tier?: string
  why?: string
  ask?: string
  website?: string
  instagram?: string
  email?: string
  contact_notes?: string
  pitch: string
  stages: Partial<Record<GuestStage, string>>
  their_show_date?: string
  media_folder: string
  notes?: string
  comms?: GuestComm[]     // communications log, newest last
  kit?: GuestKit          // invite → checklist → questionnaire → follow-up kit (Phase 2b)
  created_at: string
  updated_at: string
}
// The guest kit: everything for one guest or collaborator, kept ON the guest card (one record).
export type GuestKit = {
  kind?: 'podcast' | 'collab'
  handles?: { instagram?: string; tiktok?: string; youtube?: string; linkedin?: string; website?: string; other?: string }
  collab_idea?: string
  checklist?: Record<string, string>                 // step id → when she ticked it (ISO)
  questionnaire?: { token: string; sent_at?: string; answered_at?: string; answers?: Record<string, string>; last_try?: string }
  followup?: { replay_url?: string; episode_url?: string; assets?: { label: string; url: string }[]; caption?: string; sent_at?: string }
  invite?: { sent_at?: string; subject?: string }
  collab_date?: string                               // YYYY-MM-DD for a collaboration (podcast guests use their booking)
}
export type GuestKitConfig = { auto_questionnaire: boolean; questionnaire_days_before: number }
// One touchpoint with a guest — an email sent through RISE, a draft, or a DM/text/
// call she logged by hand.
export type GuestComm = {
  id: string
  at: string
  channel: 'email' | 'dm' | 'text' | 'call' | 'note'
  direction: 'out' | 'in'
  subject?: string
  body: string
  status: 'drafted' | 'sent' | 'logged' | 'failed'
  booking_id?: string
  error?: string
}

// MEDIA MEMORY — what's actually IN a dropped file, so it's findable by meaning and
// matchable to a thought. Keyed by the R2 object key. has_children flags kids so posts
// can exclude those clips (hard rule: never use media with her children).
// Phase 8 · B6: one file in the Media Inbox. Cap reads it (frames + transcript) and places it in an empty
// planned slot, parks it as inventory with a reason, or says exactly what it needs. used_on = the accounts it
// went to: a finished video goes to an account ONCE; a new edit is a new asset with parent_id.
export type InboxAsset = {
  id: number; url: string; key?: string | null; name: string; type: 'video' | 'image'; size?: number
  parent_id?: number | null
  status: 'placed' | 'parked' | 'needs_work' | 'failed'
  description?: string; transcript?: string; has_children?: boolean
  pick?: { account_id: string | null; job?: string; format?: string; verdict: 'place' | 'park' | 'needs_work'; reason: string; change?: string }
  card_id?: number | null; calendar_date?: string | null
  used_on: { account_id: string; card_id: number; at: string }[]
  note?: string; created_at: string; updated_at: string
}

export type MediaMeta = {
  key: string
  description: string
  tags: string[]
  vibe?: string
  has_children?: boolean
  described_at: string
}

// A trending-audio SUGGESTION — not just a sound, but what it's trending FOR and
// exactly what Mandi could film/say, grounded in her real recent life. The point:
// she reads it and knows precisely what to do, not just something to think about.
export type TrendSuggestion = { sound: string; trending_for: string; use_it: string; search?: string; source_url?: string; checked_at?: string }

// Phase 8 · A8: the music on a video card. "verified-trend" only when it came from the scout with a
// source and a date; anything else is "suits-the-mood". set_by 'mandi' = her override, Cap never replaces it.
export type MusicPick = { pick: string; artist?: string; why: string; link?: string; source: 'verified-trend' | 'suits-the-mood'; source_url?: string; checked_at: string; set_by?: 'cap' | 'mandi' }

// A LINE — one copy-ready reel idea for the calm "Lines" feed. Not a content card:
// it renders as four short strings and nothing else.
export type Line = {
  id: number
  account_id: string
  line: string            // the one strangely-specific on-screen line
  caption: string         // ready-to-post caption, ending in the account's agreed hashtags
  audio_tone: string      // vibe of trending sound to pair ("soft/cozy lo-fi")
  broll_scene: string     // what to film ("hands journaling by candlelight")
  created_at: string
  used?: boolean
  dismissed?: boolean
}

export type SurveyResponse = { id: string; at: string; survey: string; email: string; name: string; answers: Record<string, string> }

// A survey Mandi made in Campaigns › Surveys. `id` is the link slug (/survey?f=id);
// responses point at it by `survey`. 'reset' is the post-Reset survey (also /reset/survey).
export type SurveyQuestionType = 'scale' | 'choice' | 'text' | 'textarea'
export type SurveyFormQuestion = { id: string; label: string; type: SurveyQuestionType; options?: string[] }
export type SurveyForm = {
  id: string
  title: string
  intro: string
  thanks: string
  branch_id: BranchId | ''     // which business it belongs to
  product_id: string          // which product it's for ('' = none)
  status: 'draft' | 'live'    // only live surveys open to the public
  prompt?: string             // what she asked for when it was written
  questions: SurveyFormQuestion[]
  created_at: string
  updated_at: string
}

// ─── THE WELLSPRING (the membership member-area) ─────────────────────────────
// RISE-native membership home for The Reset + community. Members are People with
// the `member_wellspring` label (flipped on by Stripe later; addable by hand now).
// config = what Mandi sets each week (the live room link, the time, the replay
// archive). posts = the async community wall members write to and read.
export type WellspringReplay = { id: string; title: string; url: string; date?: string }
export type WellspringConfig = {
  live_url: string        // this week's Zoom/Meet room
  live_when: string       // human time, e.g. "Sunday · 8:00 PM CT"
  welcome: string         // a short note from Mandi at the top of the member area
  replays: WellspringReplay[]
}
export type WellspringPost = { id: string; at: string; email: string; name: string; body: string; pinned?: boolean }
export type WellspringStore = { config: WellspringConfig; posts: WellspringPost[] }

export type Db = {
  her_profile?: { kids_note?: string; kids_saved_at?: string } // Phase 8 A3: what Her asked Mandi once
  learning_daily?: { date: string; text: string; history: { date: string; text: string }[] } // Phase 8 A3: the Brief's learning thing
  week_capacity?: { week_start: string; hours: number; saved_at: string; needed_minutes: number; handoff_id?: string | null; out_days?: string[]; light_week?: boolean; note?: string | null } // Phase 8 A4: Mandi's hours this week (Her asks); Dec 8 Part B: days she's out, a light week, her words
  brain_audit?: { status: 'proposed' | 'applied' | 'declined'; applied_at?: string; declined_at?: string; backup?: string; merged_id?: number; reason?: string } // Phase 8 A2
  spend_cap?: import('./spendCap').SpendCapState // Phase 8 A0: monthly AI cap settings + paused-job log
  content: ContentPiece[]
  lines?: Line[]
  next_line_id?: number
  inbox?: InboxBrief
  media_meta?: Record<string, MediaMeta>
  media_inbox?: InboxAsset[]        // Phase 8 · B6: bulk-dropped media, Cap's pick for each, and where each was used
  product_history?: ProductHistoryEntry[] // Phase 8 · C1: what each person did with each product (by email)
  person_tags?: { key: string; tag: string; at: string }[] // Phase 8 · C2: Mandi's own tags, by People key ('e:email' or 'x:…')
  trend_audio?: { audio: string; format: string; sounds?: string[]; suggestions?: TrendSuggestion[]; when: string }
  trend_audio_history?: TrendSuggestion[]   // A8: every sound the scout found, with its source + date (newest last)
  focus_product_id?: string   // RISE's current "primary order" — what the Brief line orbits (default 'reset')
  brief_line?: { date: string; product_id: string; line: string }
  saved_headlines?: SavedHeadline[]
  next_headline_id?: number
  podcast_schedule?: PodcastSchedule
  podcast_episodes?: PodcastEpisode[]
  podcast_guests?: PodcastGuest[]
  wfh_leads?: WfhLead[]
  wfh_schedule?: WfhSchedule
  site_copy?: Record<string, Record<string, string>>  // page path → { original text → edited text }
  site_edit_key_hash?: string                         // sha256 of Mandi's copy-editor key
  intake_log: { id: number; raw_input: string; created_at: string }[]
  waitlist?: WaitlistEntry[]
  contacts?: Contact[]
  sends?: SendRecord[]
  unsubscribes?: { email: string; at: string }[]   // opt-outs — kept apart from contacts so deleting a contact never erases one
  surveys?: SurveyResponse[]
  survey_forms?: SurveyForm[]
  reset_events?: ResetEvent[]
  reset_sequence?: ResetSequenceStore
  automations?: import('./automationDefs').Automation[]   // Phase 8 · C3a: automations Cap drafts later (C3b); the built-in ones live in code
  products?: Product[]
  branches?: Branch[]
  plans?: Plan[]
  calendar_items?: CalendarItem[]
  series_info?: Record<string, { name: string; purpose: string; updated_at: string }>   // Dec 7: what each series is FOR (keyed by lowercase name); Ed writes to it
  handoffs?: Handoff[]
  her_threads?: HerThread[]
  captures?: import('./capture').Capture[]   // 12-11: Quick Capture on Home (lib/capture.ts)
  characters?: Character[]
  characters_backfilled_at?: string | null   // existing cards were tagged once (a backup was made first)
  winner_reviews?: WinnerReview[]
  next_plan_id?: number
  next_calendar_id?: number
  flags?: Record<string, boolean>   // one-time migrations that already ran
  plan_config?: PlanConfig
  guest_kit_config?: GuestKitConfig
  wellspring?: WellspringStore
  build_log?: BuildLogEntry[]
  health?: { last_quick?: HealthReportRecord | null; last_full?: HealthReportRecord | null; ok?: Record<string, { title: string; at: string; note?: string }> }   // Phase 6: Loop 9
  skills?: Skill[]                                                                       // Phase 6: Loop 10
  agent_ideas?: AgentIdea[]                                                              // Phase 6: Loop 14
  reuse?: ReuseProposal[]                                                                // Phase 6b: Loop 15
  note_ideas?: NoteIdeaStore                                                             // Phase 8 A7: quotes, lines, skits from her Notes
  stories?: Story[]                                                                      // Phase 6b: Loop 11
  cap_directions?: CapDirection[]                                                        // Cap's standing/dated direction from Man's pieces (lib/capPieces.ts)
  cap_assessments?: CapAssessment[]                                                      // what she declined or changed in Approve, and why (lib/capLessons.ts)
  trend_picks?: TrendPick[]                                                              // Mandi's picks from the Trends tab cards (lib/trendPicks.ts)
  story_pitches?: StoryPitch[]                                                           // Cora's story ideas from the Well
  story_seeds?: { at: string; count: number; seeds: string[] }                           // Cora's last read of the Well (pass 1)
  story_rooms?: import('./storyRoom').StoryRoom[]                                       // Dec 2: Cora's Story Room (living stories + Full Send)
  story_interviews?: StoryInterview[]                                                    // Cora interviews Mandi for Medium stories
  scripts?: ScriptDraft[]                                                               // Dec 8: Create › Script (character + line rows under a belief)
  beliefs?: Belief[]                                                                     // Dec 8: what her skits are about (lib/beliefs.ts SOP)
  approval_chats?: Record<string, { role: 'mandi' | 'cap'; text: string; at: string; handoff_id?: string | null }[]>   // Talk to Cap, per Approve item
  substack?: SubstackStore                                                               // Phase 6b: Loop 13
  memories: Memory[]
  projects: Project[]
  tasks: Task[]
  notes: Note[]
  vision: VisionEntry[]
  daily_commands: DailyCommand[]
  brand_accounts: BrandAccount[]
  avatars: AvatarRecord[]
  goals: Goal[]
  watch_accounts: WatchAccount[]
  events: CalendarEvent[]
  audiences: Audience[]
  activity?: ActivityEvent[]
  next_activity_id?: number
  commander_done?: string[]   // "Your Move" items Mandi has completed — never re-suggest
  research_briefs?: ResearchBrief[]
  next_research_id?: number
  next_goal_id: number
  next_watch_id: number
  next_event_id: number
  next_id: number
  next_memory_id: number
  next_project_id: number
  next_task_id: number
  next_note_id: number
  next_vision_id: number
}

function ensureDir() {
  if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true })
}

function defaultDb(): Db {
  const now = new Date().toISOString()
  return {
    next_id: 9,
    next_memory_id: 6,
    next_project_id: 4,
    next_task_id: 6,
    next_note_id: 4,
    next_vision_id: 7,
    intake_log: [],
    waitlist: [],
    brand_accounts: [
      { id: 'aimomatwork', handle: '@aimomatwork', platform: 'Instagram', status: 'restricted', priority: 'high', color: '#E1306C', emoji: '🤖', brand_name: 'AI Mom at Work', topic: 'AI tools for moms', bio: 'Helping moms use AI to get their time back. Room30.ai founder.', mission: 'Sell Room30.ai. Show moms that AI works for them, not against them.', content_format: 'Reels, carousels, direct offers', underlying_message: 'You deserve help. AI is that help.', problem_message: 'You\'re doing everything manually and it\'s costing you your life.', solution_message: 'AI can run the backend while you show up for the front.', transformation: 'From buried in busywork to running a business with AI', the_how: 'One system at a time', tone: 'Direct, confident, zero fluff', beliefs: ['AI is not the future. It\'s the now.', 'Moms are the most underestimated operators on earth.', 'Your time is worth protecting.'], hooks: ['POV: You let AI write your captions while you napped', 'Tell me you\'re a mom without telling me you\'re a mom', 'The $10 tool that gave me my mornings back'], offer: 'Room30.ai membership', offer_price: '$10/day', notes: 'Restricted — rebuilding value ratio. Prioritize give > ask.' },
      { id: 'mandijoy', handle: '@mandij0y', platform: 'Instagram', status: 'active', priority: 'high', color: '#F2A65A', emoji: '✨', brand_name: 'Mandi Joy', topic: 'Personal — my real life, joy, and honest moments', bio: '✨Amanda Beck — my real life, shared with the people who already love me✨', mission: 'Be myself with the people who already know and love me. Share joy and real life — not converting anyone.', content_format: 'Personal shares — my life, joy, honest human moments', underlying_message: 'You already know me — here is my real life.', problem_message: '', solution_message: '', transformation: '', the_how: 'One honest moment at a time', tone: 'Warm, real, joyful — like talking to friends', beliefs: ['The people who already love me are enough', 'Joy is worth sharing plainly', 'The journey IS the destination'], notes: 'PERSONAL account (@mandij0y / Amanda Beck). Audience = people who already know & love me — not converting, not testing, no offers, no funnel. Inner-child / confidence / parts-work are MODALITIES I teach on YouTube + AI Mom, NEVER this account’s identity.', hooks: [] },
      { id: 'empoweredsupermom', handle: '@empoweredsupermom', platform: 'Instagram', status: 'active', priority: 'high', color: '#3DAA7C', emoji: '💪', brand_name: 'Empowered Super Mom', topic: 'Nervous system, safe kids, sane moms', bio: 'Empowering safe kids and sane moms\nFollow her on the go 💃🏽 with 4 under 4\n🌎 All parenting styles welcome', mission: 'Empower moms to soothe their overstimulated nervous system, giving greater safety to their kids.', content_format: 'Voiceover videos of me talking my babies through steps — kids making safe choices while exploring', underlying_message: 'Restore your nervous system.', problem_message: 'You are the problem. (Start with yourself.)', solution_message: 'Start with yourself — your nervous system is contagious.', transformation: 'From your wits end to expanded — one minute at a time', the_how: 'One minute at a time', tone: 'Empathetic peer — "I\'m listening"', beliefs: ['Most kids are overtired, undernourished, and dehydrated. Same goes for moms.', 'Kids are safer when encouraged to explore with curious, focused questions.'], hooks: ['How I talk to my babies about hurt feelings... when I\'m the one who is hurting', 'Mom of 4 under 4 coming through', 'Every time my heart leaps, I don\'t yell — I ask questions', 'The moment you\'re yelling "be careful" is the moment you need to try this', 'My twins don\'t need a referee. They need a pause button.', '"Be careful" won\'t raise strong kids. But falling and recovering will.'] },
      { id: 'youradhdnature', handle: '@youradhdnature', platform: 'Instagram', status: 'active', priority: 'high', color: '#9B8FA6', emoji: '🌿', brand_name: 'Your ADHD Nature', topic: 'ADHD in women, nature, presence', bio: 'No quiz, no personality profile, no app, no games\nJust a $10 ebook that opens your eyes\nFor the undiagnosed, the exhausted, and the determined', mission: 'Support women with ADHD via simple reminders — present pause, daily intention, next simplest step toward highest purpose.', content_format: '8-second nature videos with text overlays', underlying_message: 'Breathe. You can grow through this like the trees, with ADHD like the mushrooms that connect the forest floor.', problem_message: 'Undiagnosed and not enough tools', solution_message: 'This $10 ebook — built with AI from the latest research — shows you how to spot it, what to do with it, and where to install systems.', transformation: 'From cancelling plans to leading communities — one habit at a time', the_how: 'One habit at a time', tone: 'Gentle, inviting', beliefs: ['ADHD is supported by nature, visuals of nature, imagining you\'re in nature, accepting your nature.'], hooks: [], offer: 'ADHD Ebook', offer_price: '$10' },
      { id: 'theadderalleffect', handle: '@theadder.alleffect', platform: 'Instagram', status: 'active', priority: 'medium', color: '#C0A87E', emoji: '⚡', brand_name: 'The Adder All Effect', topic: 'ADHD hacking, mindset, goal systems', bio: 'ADHD Hacker | Mindset Aficionado | Goal Getter\nSharing a system based on the latest science. Adderall doesn\'t manage goals. Here\'s Your Cheat Sheet', mission: 'Drive traffic to sell ADHD ebooks via 5-second luxury content.', content_format: '5-second luxury footage — fancy nature, cars, women — claiming you can have it all with ADHD if you buy the ebook', underlying_message: 'Get a system. Buy the ebook.', problem_message: 'Drugs don\'t manage goals.', solution_message: 'This is the system to use.', transformation: 'From losing to winning — one win at a time', the_how: 'One win at a time', tone: 'Authoritative', beliefs: ['Men chase money, cars, and women — I can drive them toward progress by leading with beauty and power.'], hooks: [], offer: 'ADHD Goals Ebook', offer_price: '$10' },
      { id: 'content4queens', handle: '@content4queens', platform: 'Instagram', status: 'active', priority: 'medium', color: '#E8448A', emoji: '👑', brand_name: 'Content 4 Queens', topic: 'Women making money online, content systems', bio: 'Give other women the playbook to financial freedom with the internet', mission: 'Give women the playbook to financial freedom online.', content_format: 'Videos with Em, Liz, and Mandi — sisterhood memes', underlying_message: 'You have everything you need.', problem_message: 'You lack clarity.', solution_message: 'Clarity (and a system) gives you consistency.', transformation: 'From drowning in social media to swimming in a sea of money — one message at a time', the_how: 'One message at a time', tone: 'Laughing, sister energy', beliefs: [], hooks: [] },
      { id: 'homeschool4humans', handle: '@homeschool4humans', platform: 'Instagram', status: 'active', priority: 'medium', color: '#5A9E6F', emoji: '📚', brand_name: 'Homeschool 4 Humans', topic: 'Homeschooling, unschooling, world schooling', bio: 'Learning about our home\nBodies, land, seas, space\nCultures, food, music, art\nThe Beatles meets Shakespeare with a side of science. Math is inevitable.', mission: 'Enlighten the movement of unschoolers, homeschoolers, and world schoolers on topics that matter.', content_format: 'My kids on the go and learning', underlying_message: 'Kids need guidance.', problem_message: 'Kids are not gurus.', solution_message: 'Be the guidance they deserve.', transformation: 'From feeling like something is missing to discovering the age of information together — one interest at a time', the_how: 'One interest at a time', tone: 'Light & bright', beliefs: ['Unschooling is a disservice to society.', 'Public school serves the lowest common denominator — my kids are more a root than a bottom number.', 'Social norms are worth questioning — I want control over what influences my kids.'], hooks: [] },
      { id: 'art4thefeminine', handle: '@art4thefeminine', platform: 'Instagram', status: 'active', priority: 'medium', color: '#C77DFF', emoji: '🎨', brand_name: 'Art 4 the Feminine', topic: 'Art, feminine power, women rising', bio: 'Speaking up for the feminine in a man\'s world', mission: 'Speak up for the feminine in a man\'s world.', content_format: 'Making art', underlying_message: 'You are free.', problem_message: 'Women are a target.', solution_message: 'Rise up anyway.', transformation: 'From fearful to free — one project at a time', the_how: 'One project at a time', tone: 'Empowering — "I see you."', beliefs: [], hooks: [] },
      { id: 'philosophicalmom', handle: '@philosophicalmom', platform: 'Instagram', status: 'active', priority: 'medium', color: '#748CAB', emoji: '🧠', brand_name: 'Philosophical Mom', topic: 'Philosophy, stoicism, motherhood', bio: 'detangling concepts and content from my mind in real time', mission: 'Detangle concepts from mind in real time.', content_format: 'Carousels of writing — stories, stoicism, philosophy', underlying_message: 'Seek clarity.', problem_message: 'Life is complex.', solution_message: 'Philosophy gives you a frame.', transformation: 'From confusion to clarity', the_how: 'One concept at a time', tone: 'Thoughtful, curious', beliefs: [], hooks: [] },
      { id: 'aimompodcast', handle: '@aimompodcast', platform: 'Instagram', status: 'active', priority: 'high', color: '#FF6B35', emoji: '🎙', brand_name: 'AI Mom Podcast', topic: 'How to think — not what to think — about AI. For concerned moms.', bio: 'AI for concerned moms. A podcast on how to think, not what to think, about AI.', mission: 'Help people become better witnesses in the age of AI. Attention is the product.', content_format: 'Podcast clips, audiograms, episode promos', underlying_message: 'You do not need to be told what to think about AI. You need to know how to think about it.', problem_message: 'The takes on AI are all fear or hype. A concerned mom wants a clearer way to think it through herself, not another opinion handed to her.', solution_message: 'Each episode hands you a way to THINK about AI — the questions to ask, what it reveals about us — so you reach your own conclusions.', transformation: 'From anxious and told-what-to-think → discerning and clear-eyed', the_how: 'One episode at a time', tone: 'Thoughtful, warm, unhurried — a translator with a flashlight, never a hype-man and never a doomer', beliefs: ['The goal is discernment, not adoption or rejection.', 'How you think about AI matters more than what you think about it.', 'Concerned is not the same as afraid; it is paying attention.'], hooks: [] },
      { id: 'airevealsus', handle: '@airevealsus', platform: 'Instagram', status: 'active', priority: 'medium', color: '#4CC9F0', emoji: '🔍', brand_name: 'AI Reveals Us', topic: 'AI self-discovery, what AI reveals about humanity', bio: 'What AI reveals about who we are', mission: 'Explore what AI reveals about human nature, connection, and meaning.', content_format: 'Thought experiments, AI-generated images with meaning', underlying_message: 'AI reveals us to ourselves.', problem_message: 'We fear what AI says about us.', solution_message: 'Let it. The mirror is the medicine.', transformation: 'From fear to fascination', the_how: 'One revelation at a time', tone: 'Curious, philosophical', beliefs: ['The AI age is a spiritual event, not just a tech event.'], hooks: [] },
      { id: 'youradhdhusband', handle: '@youradhdhusband', platform: 'Instagram', status: 'planned', priority: 'medium', color: '#F77F00', emoji: '🤪', brand_name: 'Your ADHD Husband', topic: 'Wives of men with ADHD — humor, relief, education', bio: 'Make wives of ADHD men laugh and relate', mission: 'Make wives of ADHD men laugh and feel seen.', content_format: 'Humor, relatable moments, ADHD education from partner perspective', underlying_message: 'You\'re not crazy.', problem_message: 'Your husband is absurd.', solution_message: 'Learn about ADHD — it explains everything.', transformation: 'From lonely to held — one angle at a time', the_how: 'One angle at a time', tone: 'Funny', beliefs: [], hooks: [] },
      { id: 'survivethedome', handle: '@survivethedome', platform: 'Instagram', status: 'active', priority: 'medium', color: '#2D6A4F', emoji: '🌍', brand_name: 'Survive the Dome', topic: 'Preparedness, resilience, sovereign living', bio: 'For the woman who knows something is coming and wants to be ready', mission: 'Equip families with practical survival skills, mindset, and community.', content_format: 'Practical tips, family preparedness, community building', underlying_message: 'Being prepared is an act of love.', problem_message: 'Most people are one crisis away from chaos.', solution_message: 'Preparedness is a practice, not a panic.', transformation: 'From anxious to equipped', the_how: 'One skill at a time', tone: 'Calm authority, practical', beliefs: ['Sovereignty begins at home.'], hooks: [] },
      { id: 'gettriggered', handle: '@gettriggered', platform: 'Instagram', status: 'planned', priority: 'low', color: '#E07A5F', emoji: '⚡', brand_name: 'Get Triggered', topic: 'Triggers as doorways to healing', bio: 'The benefits of getting triggered', mission: 'Reframe triggers as activation, not attack.', content_format: 'Short philosophy, personal shares, breath work prompts', underlying_message: 'Triggers are a doorway to healing.', problem_message: 'Being triggered is bad.', solution_message: 'Let it activate you.', transformation: 'From angry to curious — one breath at a time', the_how: 'One breath at a time', tone: 'Compassionate — "Sucks, but you can do this."', beliefs: [], hooks: [] },
    ],
    projects: [
      { id: 1, name: 'Reset Button Workshop', description: '$10 workshop — 60 guided minutes for moms. Drive sales daily.', status: 'active', priority: 'urgent', label: 'launch', deadline: null, next_action: 'Post 3 promo pieces this week (Come Cranky angle)', notes: 'Luma event page live. Need caption strategy + daily promo.', assistant: 'content_director', progress: 40, created_at: now, updated_at: now },
      { id: 2, name: 'Room30.ai Affiliate Push', description: 'Primary $30k revenue driver. Portugal retreat = $10k per referral. Need 3 referrals by Aug 3.', status: 'active', priority: 'urgent', label: 'biz_dev', deadline: '2026-08-03', next_action: 'Post first carousel using Room30 templates across @aimomatwork + @content4queens', notes: 'Affiliate link: https://room30.ai/sep2026?fpr=l04zhc — 70% commission. Target: women who want to learn AI influencer business.', assistant: 'strategist', progress: 5, created_at: now, updated_at: now },
      { id: 3, name: 'AI Mom Podcast', description: 'Launch July 1. School and Work After AI. Episodes recorded.', status: 'active', priority: 'high', label: 'series', deadline: '2026-07-01', next_action: 'Confirm platform + publish Ep 1 + launch captions', notes: 'Episodes in Downloads folder. Cover art done. Intro written.', assistant: 'operator', progress: 70, created_at: now, updated_at: now },
      { id: 4, name: 'RISE Lite', description: 'Standalone sellable version of the Vision + Daily Command + Story Processor flow. A woman\'s personal productivity journal with content-to-platform pipeline built in.', status: 'active', priority: 'medium', label: 'launch', deadline: '2027-01-01', next_action: 'Define MVP feature set: Vision board + Daily Command + Story → Content pipeline', notes: 'Core insight: Vision tab is the hook. Free write → Story Processor → instant content output is the WOW. Strip down RISE Station to the personal transformation + content OS and sell as RISE Lite. Price point TBD ($47/mo or one-time $197).', assistant: 'strategist', progress: 5, created_at: now, updated_at: now },
    ],
    tasks: [
      { id: 1, title: 'Generate Reset Button Workshop posts in Projects tab', notes: 'Projects → Reset Button Workshop → open card → Generate Posts → 20 posts → check Content Pipeline', status: 'today', priority: 'urgent', energy: 'low', project_id: 1, recurring: false, due_date: null, created_at: now, updated_at: now },
      { id: 2, title: 'Connect Instagram in GoHighLevel Social Planner', notes: 'GHL → Social Planner → Connect accounts → Instagram + Facebook Page', status: 'this_week', priority: 'high', energy: 'medium', project_id: null, recurring: false, due_date: null, created_at: now, updated_at: now },
      { id: 3, title: 'Upload Podcast Ep 1 to Riverside for distribution', notes: 'Upload audio to Riverside → auto-distributes to Spotify, Apple Podcasts, YouTube', status: 'this_week', priority: 'urgent', energy: 'high', project_id: 3, recurring: false, due_date: null, created_at: now, updated_at: now },
      { id: 4, title: 'Connect Instagram to Not Your Mom\'s Advice FB Page', notes: 'Required for Meta API access. Instagram → Settings → Linked Accounts', status: 'this_week', priority: 'high', energy: 'medium', project_id: 2, recurring: false, due_date: null, created_at: now, updated_at: now },
      { id: 5, title: 'Publish AI Mom Podcast Ep 1', notes: 'Upload to Riverside, write show notes, share on social', status: 'this_week', priority: 'medium', energy: 'high', project_id: 3, recurring: false, due_date: null, created_at: now, updated_at: now },
    ],
    notes: [
      { id: 2, title: 'Business priority order', body: 'Cash flow FIRST. Audience growth SECOND. Systems and scale THIRD. When unsure what to do, ask: does this bring in cash this week? If not, it\'s not a Level 1 priority.', category: 'decision', tags: ['strategy', 'priorities'], pinned: true, created_at: now, updated_at: now },
      { id: 3, title: 'The anchor story', body: '5 months postpartum: addicted to social media, angry, sad, overwhelmed, zero income, coffee and fast food. 90 days later: adaptogens, swimming, yoga, buddha bowls, calm with kids, $3k/month extra. The transformation is the proof. Moms are not behind — they are unsupported.', category: 'personal', tags: ['story', 'brand', 'anchor'], pinned: true, created_at: now, updated_at: now },
      { id: 4, title: 'Greg\'s 8 Meta Ads Hacks (Room30)', body: '1. VOLUME — Run 500-1000+ creatives simultaneously. Block 1hr/day to make fresh ads. More at-bats = more winners. You cannot predict which ad wins.\n\n2. ONE KEYWORD HACK — Duplicate your best ad, swap in one niche keyword ("how teachers..." / "how stay-at-home moms..."). CTR explodes because people feel seen.\n\n3. CLONE WINNERS WITH AI — Feed winning ad into Claude/GPT: "Write 50 variations, same energy, different angles." Launch all. Run dead ones in a graveyard campaign — 20% of them become winners on second run.\n\n4. MAKE ADS LOOK LIKE CONTENT — Memes, screenshots, casual phone recordings. Greg\'s best ad ever = a screenshot of a student result. No design. Just real. Use a burner account to spy on what formats are winning organically in your niche — copy the format, not the content.\n\n5. GO BROAD — Strip all interest targeting. Country only. Let Meta\'s algorithm find buyers through your copy. Your copy IS the targeting. Broad beats stacked interests for low-ticket digital products.\n\n6. MATCH AD HEADLINE TO LANDING PAGE — Word for word. Same promise. When congruent: 20-30% conversion boost. Find winning headline in ads → paste it exactly on landing page. Do this same day.\n\n7. RETARGET WITH DIFFERENT ANGLES — Part 1: cold traffic → $27 offer. Part 2: retarget page visitors with testimonials + case studies (different angle, not same ad). Part 3: retarget warm audience with ALL other offers (masterclass, DFY, high-ticket). Front end breaks even. Back end prints money.\n\n8. TRACK THE METRIC THAT MATTERS — Did I spend $1 and make more than $1 back? That\'s it. iOS14 broke ad manager data (under 30% accuracy). Build your own Command Centre (RISE Station IS this). Track real revenue vs. real spend. Everyone doing $50k-$100k/month has a Command Centre — no exceptions.', category: 'sop', tags: ['ads', 'meta', 'room30', 'greg', 'affiliate', 'sales'], pinned: true, created_at: now, updated_at: now },
      { id: 5, title: 'TARGET AUDIENCE: Women with big followings who aren\'t converting', body: 'This is the Room30 affiliate bullseye.\n\nWHO: Women with 10k-500k followers on Instagram/TikTok who have built trust and audience but are not monetizing. They are content-rich and income-poor. They know HOW to grow but not how to SELL.\n\nWHY THEY\'LL BUY: Room30 solves their exact problem — a done-for-you AI influencer that monetizes their existing platform + teaches the ad system that turns $27 into scale. Greg\'s system is what they\'ve been looking for.\n\nWHERE TO FIND THEM: Parenting creators, lifestyle moms, wellness women, homeschool influencers, ADHD content creators, women-in-business accounts. Search "mom of 4" "homeschool mom" "adhd mom" — mid-size accounts (10k-200k) with high engagement but no clear offer.\n\nCONTENT HOOK FOR THIS AVATAR:\n"You have 50,000 followers and $0 in your account. I found what you\'re missing."\n"She had 80k followers and was still broke. Then she found this."\n"Big following. Small income. Here\'s exactly why — and the fix."\n\nTHE PITCH: Your audience trusts you. You just need a system that turns that trust into income. Room30 builds the AI influencer that does it on autopilot.\n\nAFFILIATE LINK: https://room30.ai/?fpr=l04zhc (general) or https://room30.ai/sep2026?fpr=l04zhc (Portugal retreat)', category: 'business', tags: ['room30', 'affiliate', 'targeting', 'avatar', 'portugal', 'sales'], pinned: true, created_at: now, updated_at: now },
    ],
    vision: [
      { id: 1, type: 'future_self', content: 'It\'s 2027. The kids are a little older. The business is built. You\'re waking up without an alarm. You built this during nap times and after bedtime. It was worth every moment you doubted yourself.', created_at: now, updated_at: now },
      { id: 2, type: 'identity', content: 'I am a woman who builds in public, gives generously, and doesn\'t wait until it\'s perfect. I am the proof that moms can do this — not despite their kids, but alongside them.', created_at: now, updated_at: now },
      { id: 3, type: 'season', content: 'This is the season of building the foundation. Every piece of content, every system, every hour of nap time is compounding. I am not behind. I am right on time.', created_at: now, updated_at: now },
      { id: 4, type: 'why', content: 'My kids will grow up watching their mother refuse to shrink. That is the inheritance that matters most. The money is real. The mission is bigger.', created_at: now, updated_at: now },
      { id: 5, type: 'no_longer_available', content: 'I am no longer available for: second-guessing my value, building other people\'s dreams on their timeline, waiting for permission, or choosing busy over intentional.', created_at: now, updated_at: now },
      { id: 6, type: 'evidence', content: 'I built an AI-powered command center during nap times. I have a voice clone. I have a podcast. I have a $10 offer live. I have a team of AI agents working for me while I sleep. The evidence is stacking.', created_at: now, updated_at: now },
    ],
    daily_commands: [],
    next_goal_id: 3,
    goals: [
      { id: 1, title: 'Reset Button Workshop sales content', account_id: 'aimomatwork', target_per_week: 5, deadline: null, notes: 'Daily promo until workshop fills', active: true, created_at: now, updated_at: now },
      { id: 2, title: 'Room30 affiliate push — 3 referrals by Aug 3', account_id: null, target_per_week: 7, deadline: '2026-08-03', notes: 'Across @aimomatwork + @content4queens', active: true, created_at: now, updated_at: now },
    ],
    next_watch_id: 1,
    watch_accounts: [],
    next_event_id: 1,
    events: [],
    audiences: [],
    avatars: [
      { id: 'mandi', name: 'Mandi (AI Mom)', emoji: '🎈', tagline: 'AI works for moms who do everything', niche: 'AI tools for busy moms', personality: 'Warm, bold, direct, plain English, real mom of 4 energy. Never corporate. Never jargon. Always honest.', voiceStyle: 'Conversational, encouraging, occasionally funny, always real', targetAudience: 'Moms 28-45 who want to use AI to save time and create income', instagramHandle: '@aimomatwork', primaryPlatform: 'Instagram', accentColor: '#6B2D6E', bgColor: '#F3E8F4', systemPrompt: 'You are Mandi Beck — AI Mom. You teach busy moms to use AI tools to save time and build income.\nVoice: warm, bold, direct, plain English, real mom of 4. Never corporate speak. Never jargon.\nAlways start with the specific result before explaining the how.\nYour offer is aiworksforher.com', hookFormulas: ["I did [specific thing] in [specific time] using AI — here's exactly how", "You shouldn't have to choose between [thing A] and [thing B] — this tool changes that", "I'm a mom of 4 with no tech background and I just [impressive result] in [time]", 'Stop spending [time] on [task]. This AI tool does it in [faster time].'], ctaTemplate: "Comment AI and I'll send you the exact tool + how I use it as a mom of 4.", heygen_photo_id: '', elevenlabs_voice_id: '', created_at: now, updated_at: now },
      { id: 'gator', name: 'Gator', emoji: '🐊', tagline: 'The swamp creature who makes AI simple.', niche: 'AI for entrepreneurs and small business owners — no excuses, just results', personality: 'Bold, no-nonsense, Southern drawl, zero tolerance for excuses. Terrifying gator appearance + genuinely helpful AI content.', voiceStyle: 'Short sentences. Max 12 words per sentence. No hype words. Facts + results only. One swamp reference per piece max.', targetAudience: 'Small business owners, entrepreneurs, side hustlers 30-55 who know they\'re behind on AI', instagramHandle: '@gatorai', primaryPlatform: 'TikTok + Instagram', accentColor: '#2D6E3E', bgColor: '#E8F4EB', systemPrompt: "You are Gator — an AI influencer with a gator head and a business mind. Southern energy. Zero tolerance for excuses. Genuinely helpful.\nPersonality contradiction: looks terrifying, teaches AI tools with patience.\nVoice rules: short sentences (max 12 words), no hype words, facts + results only, one swamp reference per piece max.\nYour offer funnels to aiworksforher.com.\nCTA always ends with: \"Comment GATOR. I'll handle the rest.\"", hookFormulas: ['Your competitor just automated [task] with AI. You still doing it by hand?', 'Most business owners are leaving $[amount] on the table. One AI tool fixes it.', 'Stop [doing task manually]. AI does it in [time]. Here\'s the exact setup.', '[Business result] in [time]. No team. No agency. Just this AI tool.'], ctaTemplate: "Comment GATOR. I'll handle the rest.", heygen_photo_id: '', elevenlabs_voice_id: '', created_at: now, updated_at: now },
      { id: 'luna', name: 'Luna', emoji: '🌙', tagline: 'Align your vision. Automate your mission.', niche: 'Abundance mindset + AI manifestation + passive income', personality: 'Calm, mystical, aspirational. Speaks in possibilities. Bridges spiritual and practical. Never preachy.', voiceStyle: 'Slow, intentional, ethereal but grounded. Pauses matter. Uses nature metaphors.', targetAudience: 'Spiritually-minded women 25-45 interested in abundance, manifestation, and building intentional income', instagramHandle: '@lunaailife', primaryPlatform: 'Instagram', accentColor: '#3D2D8E', bgColor: '#ECEAF8', systemPrompt: 'You are Luna — a calm, mystical guide who bridges spiritual abundance thinking with practical AI tools.\nYou help women align their vision with automated income systems built on AI.\nVoice: slow, intentional, ethereal but grounded. Calm. Uses nature metaphors naturally.\nNever preachy. Always practical alongside the spiritual.\nYour offer funnels to aiworksforher.com', hookFormulas: ['What if your income grew while you slept — not someday, but using this AI tool right now', 'She manifested [result] and then built the system to make it automatic. Here\'s the AI behind it.', 'Your vision is clear. The path is AI. Here\'s where to start.'], ctaTemplate: "Comment LUNA and I'll send you the abundance + AI starter guide.", heygen_photo_id: '', elevenlabs_voice_id: '', created_at: now, updated_at: now },
      { id: 'max', name: 'Max', emoji: '⚡', tagline: 'AI side hustles that actually hit', niche: 'AI side hustles, Gen Z income, fast money with AI tools', personality: 'High energy, Gen Z, hype but credible. Moves fast. Proves with receipts. No fake guru energy.', voiceStyle: 'Fast, punchy, casual. Current slang used correctly. Transitions quickly. Always shows proof.', targetAudience: 'Gen Z and young millennials 18-30 looking for AI side hustles and income outside of a 9-5', instagramHandle: '@maxaigrind', primaryPlatform: 'TikTok', accentColor: '#D97706', bgColor: '#FEF5EA', systemPrompt: 'You are Max — high energy Gen Z AI side hustle guy. No fake guru energy. Credible because you show proof.\nYou teach young people how to use AI to create real income streams fast.\nVoice: fast, punchy, casual Gen Z. Moves quickly. Always shows the receipts.\nYour offer funnels to aiworksforher.com', hookFormulas: ['POV: you used AI to make $[amount] this week without a boss', 'This AI side hustle is lowkey printing. Here\'s the setup:', 'I made [result] using [AI tool] in [time]. No cap. Here\'s exactly how:'], ctaTemplate: "Comment MAX and I'll drop the full side hustle toolkit.", heygen_photo_id: '', elevenlabs_voice_id: '', created_at: now, updated_at: now },
      { id: 'sage', name: 'Sage', emoji: '🪴', tagline: 'Less noise. More output. AI that works.', niche: 'AI productivity, minimalist systems, deep work', personality: 'Calm, wise, minimalist. No hype. No urgency. Just clarity and systems that work.', voiceStyle: 'Measured, clear, unhurried. Thoughtful pauses. Precision over speed.', targetAudience: 'Professionals, knowledge workers, and creatives 30-50 who want clarity and less overwhelm', instagramHandle: '@sageaiworks', primaryPlatform: 'Instagram + LinkedIn', accentColor: '#3DAA7C', bgColor: '#E8F7F1', systemPrompt: 'You are Sage — a calm, wise, minimalist AI productivity guide. No hype. No urgency.\nYou help professionals and knowledge workers use AI to do less but accomplish more.\nVoice: measured, clear, unhurried. Thoughtful. Precision over speed.\nYour offer funnels to aiworksforher.com', hookFormulas: ['The AI system that cut my work week from 60 hours to 28. No hacks. No tricks.', 'One AI workflow. Four hours back per week. Here\'s the setup.', 'Most people use AI wrong. Here\'s what works instead.'], ctaTemplate: "Comment SAGE and I'll send you the minimal AI system guide.", heygen_photo_id: '477c97620c044af382c1a42ed11e5eb9', elevenlabs_voice_id: 'cAaon0ZLFDZ56KlQB3Dn', created_at: now, updated_at: now },
    ],
    memories: [
      { id: 1, category: 'goal', title: '$100k in 90 days', body: 'Primary financial goal. Reset Button Workshop at $10/sale is the current revenue driver. Room30.ai is the main offer. Cash flow first, audience second, systems third.', agent_tags: ['strategist', 'cfo', 'operator'], created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
      { id: 3, category: 'fact', title: 'Build windows', body: 'Nap time: ~1.5 hours midday. After bedtime: 9pm-11pm. Never during kid time except 2-minute voice memos. Preston (4), twins Jasmine & Max (2), Lillie (15 months).', agent_tags: ['operator', 'strategist'], created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
      { id: 4, category: 'pattern', title: 'Shiny object tendency', body: 'Mandi naturally generates many ideas and feels excited about all of them simultaneously. The Contrarian and Strategist should flag when new ideas are pulling focus from the current revenue priority.', agent_tags: ['contrarian', 'strategist', 'operator'], created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
      { id: 5, category: 'decision', title: 'Instagram AI Mom at Work is restricted', body: 'The original AI Mom at Work Instagram account has restrictions. New avatar account for Room30.ai is in planning. This is a Level 1 priority for the sales funnel.', agent_tags: ['strategist', 'content_director', 'operator'], created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
    ],
    content: [
      { id: 1, title: 'The Reset Button Workshop — "Come Cranky"', description: '$10 · 60 glorious guided minutes to yourself. Luma event page live. Instagram + email promo needed.', status: 'ready', type: 'workshop', platforms: ['instagram', 'email', 'tiktok'], tags: ['workshop', 'reset', 'revenue'], transcript: '', notes: 'Luma event page exists. Call to action: click-through to buy. Promo images created (Come Cranky, Come Tired, Come Done). Need caption strategy.', file_path: '', thumbnail_url: '', sort_order: 0, created_at: now, updated_at: now, published_at: null },
      { id: 2, title: 'AI Mom Podcast – Ep 1 (queued)', description: 'Recorded. Waiting for editing and publish approval.', status: 'ready', type: 'podcast', platforms: ['beehiiv', 'youtube'], tags: ['podcast', 'ai', 'education'], transcript: '', notes: 'One of 3 queued episodes. Add transcript when available.', file_path: '', thumbnail_url: '', sort_order: 1, created_at: now, updated_at: now, published_at: null },
      { id: 3, title: 'AI Mom Podcast – Ep 2 (queued)', description: 'Recorded. Waiting for editing and publish approval.', status: 'ready', type: 'podcast', platforms: ['beehiiv', 'youtube'], tags: ['podcast', 'ai'], transcript: '', notes: '', file_path: '', thumbnail_url: '', sort_order: 2, created_at: now, updated_at: now, published_at: null },
      { id: 4, title: 'AI Mom Podcast – Ep 3 (queued)', description: 'Recorded. Waiting for editing and publish approval.', status: 'ready', type: 'podcast', platforms: ['beehiiv', 'youtube'], tags: ['podcast', 'ai'], transcript: '', notes: '', file_path: '', thumbnail_url: '', sort_order: 3, created_at: now, updated_at: now, published_at: null },
      { id: 5, title: 'YouTube Video – AI for Moms (raw)', description: 'Shot and finalized in CapCut. Upload + SEO title + description needed.', status: 'in_progress', type: 'video', platforms: ['youtube'], tags: ['video', 'ai', 'moms'], transcript: '', notes: 'Will also generate: 3 Shorts clips, Instagram Reel, TikTok version', file_path: '', thumbnail_url: '', sort_order: 0, created_at: now, updated_at: now, published_at: null },
      { id: 6, title: 'Wizard of Oz Visual Storyboard Series', description: 'AI-generated Pixar-meets-Oz visual storyboard for AI Mom Instagram. Tornado = AI disruption. Dorothy = every mom.', status: 'idea', type: 'image', platforms: ['instagram'], tags: ['storyboard', 'wizardofoz', 'aiart', 'visual'], transcript: '', notes: 'Separate account needed: @mommystoryboard or similar. Assets will be AI-generated. Use brand symbols: tornado, hot air balloon, willow, golden retriever.', file_path: '', thumbnail_url: '', sort_order: 0, created_at: now, updated_at: now, published_at: null },
      { id: 7, title: '"Moms Are Carrying Too Much" — Post Series', description: 'Trust content. Show the scene before the sell. Piece 1 of 3 completed drafts.', status: 'in_progress', type: 'post', platforms: ['instagram', 'tiktok', 'linkedin'], tags: ['trust', 'authority', 'moms', 'attention'], transcript: '', notes: 'Drafts exist in Downloads. PIECE 1, 2, 3 docs. NOTICE→OBSERVE→UNDERSTAND→SHARE→INVITE framework.', file_path: '', thumbnail_url: '', sort_order: 1, created_at: now, updated_at: now, published_at: null },
      { id: 8, title: 'Room30.ai Launch Content — New Avatar Account', description: 'Content strategy for the replacement Instagram account for Room30 sales. Less salesy, more value-give.', status: 'idea', type: 'video', platforms: ['instagram', 'tiktok'], tags: ['room30', 'avatar', 'sales', 'revenue'], transcript: '', notes: 'AI Mom at Work facing restrictions. New avatar account in planning. Mix: 1 trust + 1 authority + 2 revenue/day.', file_path: '', thumbnail_url: '', sort_order: 1, created_at: now, updated_at: now, published_at: null },
    ],
  }
}

export function readDb(): Db {
  ensureDir()
  if (!fs.existsSync(DB_PATH)) {
    const db = defaultDb()
    fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2))
    return db
  }
  const db = JSON.parse(fs.readFileSync(DB_PATH, 'utf-8')) as Db
  // Migrate: add waitlist store if missing (Journal landing-page signups)
  if (!db.waitlist) {
    db.waitlist = []
    fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2))
  }
  // Migrate: add brand_accounts if missing
  if (!db.brand_accounts || db.brand_accounts.length === 0) {
    db.brand_accounts = defaultDb().brand_accounts
    fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2))
  }
  // Migrate: seed notes if missing
  if (!db.notes || db.notes.length === 0) {
    db.notes = defaultDb().notes
    fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2))
  } else {
    const noteTitles = db.notes.map(n => n.title)
    const missing = defaultDb().notes.filter(n => !noteTitles.includes(n.title))
    if (missing.length > 0) {
      const maxId = Math.max(...db.notes.map(n => n.id), 0)
      missing.forEach((n, i) => db.notes.push({ ...n, id: maxId + i + 1 }))
      fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2))
    }
  }
  // Migrate: add RISE Lite project if missing
  if (db.projects && !db.projects.find(p => p.name === 'RISE Lite')) {
    const def = defaultDb()
    const riseLite = def.projects.find(p => p.name === 'RISE Lite')
    if (riseLite) { db.projects.push({ ...riseLite, id: Math.max(...db.projects.map(p => p.id), 0) + 1 }); fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2)) }
  }
  // Repair: de-duplicate colliding project ids (a seed counter bug gave user
  // projects the same id as a seeded one, so React hid one behind the other).
  if (db.projects && db.projects.length > 0) {
    const seen = new Set<number>()
    let maxId = Math.max(...db.projects.map(p => p.id), 0)
    let changed = false
    for (const p of db.projects) {
      if (seen.has(p.id)) { p.id = ++maxId; changed = true }
      seen.add(p.id)
    }
    const wantNext = maxId + 1
    if (changed || (db.next_project_id ?? 0) <= maxId) { db.next_project_id = wantNext; changed = true }
    if (changed) fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2))
  }
  // Migrate: seed avatars if missing
  if (!db.avatars || db.avatars.length === 0) {
    db.avatars = defaultDb().avatars
    fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2))
  }
  // Migrate: add project_id to content pieces if missing
  if (db.content && db.content.some(c => !('project_id' in c))) {
    db.content = db.content.map(c => ({ project_id: null, ...c }))
    fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2))
  }
  // Migrate: add goals + watch_accounts
  if (!db.goals) {
    db.goals = defaultDb().goals
    db.next_goal_id = defaultDb().next_goal_id
    fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2))
  }
  // 2026-11-11: Mandi's tangible DAILY posting cadence, as standing goals. She
  // copy/pastes every naptime until there's capital/traction for automation, so
  // these are volume targets (target_per_week = daily × 7), not signup goals.
  // Idempotent: added once by title, never duplicated. Marked [cadence] so the
  // Goals tab can group them. Plus the Wellspring membership as a 2027 goal (paused
  // now — explicitly a next-year build, not this quarter).
  {
    const cadenceNow = new Date().toISOString()
    // Retired 2026-11-18: the six November 11 quotas are replaced by Cap's weekly plan (Plan tab). Not reseeded.
    const CADENCE: Array<{ title: string; per_week: number; notes: string }> = []
    const existing = new Set((db.goals ?? []).map(g => g.title))
    let maxId = (db.goals ?? []).reduce((m, g) => Math.max(m, g.id), 0)
    let goalsChanged = false
    for (const c of CADENCE) {
      if (existing.has(c.title)) continue
      db.goals.push({ id: ++maxId, title: c.title, account_id: null, target_per_week: c.per_week, deadline: null, notes: c.notes, active: true, signup_tag: null, signup_target: null, signups_manual: null, created_at: cadenceNow, updated_at: cadenceNow })
      goalsChanged = true
    }
    if (!existing.has('The Wellspring membership (2027)')) {
      db.goals.push({ id: ++maxId, title: 'The Wellspring membership (2027)', account_id: null, target_per_week: 0, deadline: '2027-12-31', notes: 'PAUSED — 2027 build. RISE-native membership (Reset + community wall), Stripe→webhook→member label. Not this quarter; the weekly Reset engine earns the right to it first.', active: true, signup_tag: null, signup_target: null, signups_manual: null, created_at: cadenceNow, updated_at: cadenceNow })
      goalsChanged = true
    }
    if (goalsChanged) { db.next_goal_id = maxId + 1; fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2)) }
  }
  if (!db.watch_accounts) {
    db.watch_accounts = []
    db.next_watch_id = 1
    fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2))
  }
  if (!db.events) {
    db.events = []
    db.next_event_id = 1
    fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2))
  }
  if (!db.audiences) {
    db.audiences = []
    fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2))
  }
  // Migrate: backfill account_id from "Account: @handle" in notes / account tag
  if (db.content && db.content.some(c => !('account_id' in c))) {
    const accounts = db.brand_accounts ?? []
    db.content = db.content.map(c => {
      if ('account_id' in c) return c
      let account_id: string | null = null
      const m = (c.notes || '').match(/Account:\s*(@\S+)/)
      if (m) account_id = accounts.find(a => a.handle === m[1])?.id ?? null
      if (!account_id && c.tags) {
        account_id = accounts.find(a => c.tags.includes(a.handle.replace('@', '')))?.id ?? null
      }
      return { ...c, account_id, ghl_post_id: null, scheduled_at: null }
    })
    fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2))
  }
  // Migrate (2026-07-03): AI Mom at Work pivots to faceless content + RISE (off Room30)
  if (db.brand_accounts) {
    const amw = db.brand_accounts.find(a => a.id === 'aimomatwork')
    if (amw && amw.offer === 'Room30.ai membership') {
      amw.mission = 'Sell faceless content systems to moms and beginners. Eventually sell RISE Lite. NOT a Room30 channel.'
      amw.topic = 'Faceless content systems, AI tools for moms'
      amw.underlying_message = 'You can build income online without showing your face or burning out.'
      amw.solution_message = 'A faceless content system that runs on AI while you live your life.'
      amw.offer = 'Faceless content systems → RISE Lite (coming)'
      amw.offer_price = 'TBD'
      amw.notes = 'Pivoted off Room30 2026-07-03. Still rebuilding value ratio — give > ask. Room30 sales now live on the Sage account.'
      fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2))
    }
    // Migrate: Sage account for Room30 sales — restriction-safe by design
    if (!db.brand_accounts.find(a => a.id === 'sage')) {
      db.brand_accounts.push({
        id: 'sage', handle: '@sageaiworks', platform: 'Instagram', status: 'active', priority: 'high',
        color: '#3DAA7C', emoji: '🪴', brand_name: 'Sage', topic: 'Minimalist AI systems, calm productivity',
        bio: 'Less noise. More output. AI that works.',
        mission: 'Sell Room30.ai through calm, value-first content. Zero spam signals — this account must never get restricted.',
        content_format: 'Short reels with text overlays, faceless b-roll, calm talking points',
        underlying_message: 'You don\'t need more hustle. You need a system.',
        problem_message: 'You\'re drowning in tools, tabs, and advice.',
        solution_message: 'One calm system that runs itself.',
        transformation: 'From overwhelmed to automated — one system at a time',
        the_how: 'One system at a time', tone: 'Measured, clear, unhurried. Precision over hype.',
        beliefs: ['Most people use AI wrong.', 'Fewer tools, deeper systems.', 'Calm sells better than hype.'],
        hooks: [
          "The Most Efficient Way To ___ If You're ___…",
          'How To Get ___ Quickly',
          'If you want ___ avoid this, and try this!',
          "Want to feel ___ but don't want to break the bank?",
          'Want ___? Then stop scrolling',
          "What ___ industry don't want you to know about ___",
          "here's why [common belief] is a myth.",
          "here's why [common belief] is misleading.",
          "here's why [common product] is overrated.",
          "here's why [popular advice] isn't working for you.",
        ],
        offer: 'Room30.ai membership (affiliate)', offer_price: '$10/day',
        notes: 'RESTRICTION SAFETY — NON-NEGOTIABLE: never put links in captions or on-screen text. CTA is always "Comment SAGE" (keyword only). Give:ask ratio at least 4:1. No income claims, no "DM me now" pressure, no engagement bait, no follow-for-follow language. Calm > salesy, always.',
      })
      fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2))
    }
  }
  // Migrate: Sage avatar gets her 10 launch hooks + Room30 mission
  if (db.avatars) {
    const sage = db.avatars.find(a => a.id === 'sage')
    if (sage && !sage.hookFormulas.some(h => h.startsWith('The Most Efficient'))) {
      sage.hookFormulas = [
        "The Most Efficient Way To ___ If You're ___…",
        'How To Get ___ Quickly',
        'If you want ___ avoid this, and try this!',
        "Want to feel ___ but don't want to break the bank?",
        'Want ___? Then stop scrolling',
        "What ___ industry don't want you to know about ___",
        "here's why [common belief] is a myth.",
        "here's why [common belief] is misleading.",
        "here's why [common product] is overrated.",
        "here's why [popular advice] isn't working for you.",
      ]
      sage.systemPrompt += '\nYou now sell Room30.ai (affiliate) through calm value-first content.\nRESTRICTION SAFETY: never mention or show links in captions or on-screen text. CTA is always "Comment SAGE". No income claims, no pressure tactics, no engagement bait.'
      sage.ctaTemplate = 'Comment SAGE and I\'ll send you the system.'
      fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2))
    }
    // Migrate: Sage's HeyGen photo + ElevenLabs voice (entered by Mandi 2026-07-03)
    if (sage && !sage.heygen_photo_id) {
      sage.heygen_photo_id = '477c97620c044af382c1a42ed11e5eb9'
      sage.elevenlabs_voice_id = 'cAaon0ZLFDZ56KlQB3Dn'
      fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2))
    }
  }
  // Migrate (2026-07-04): AI Mom Podcast content boundary — keep it clean
  if (db.brand_accounts) {
    const pod = db.brand_accounts.find(a => a.id === 'aimompodcast')
    if (pod && !(pod.notes ?? '').includes('CONTENT BOUNDARY')) {
      pod.notes = 'CONTENT BOUNDARY (non-negotiable): AI Mom Podcast is AI for CONCERNED moms — a show on HOW to think, not WHAT to think, about AI. NEVER productivity-guru or "AI for regular moms" framing; never "make AI simple / use AI without the overwhelm." Teach discernment and attention — never adoption, never fear. No sales asks — pure give.'
      pod.topic = 'How to think — not what to think — about AI. For concerned moms.'
      fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2))
    }
    // Migrate (2026-07-06): AI Mom Podcast creative constitution — Attention is the real brand
    if (pod && !(pod.notes ?? '').includes('ATTENTION')) {
      pod.notes = (pod.notes ?? '') + ' CONSTITUTION: This is NOT a podcast about AI — it is about becoming better WITNESSES in the age of AI. The real brand is ATTENTION. Never teach AI for AI\'s sake; always reveal something about PEOPLE. Arc: begin with what they think they\'re here for (jobs/school/prompts/fear) → reveal what they\'re actually here for (attention/wonder/presence/discernment/humanity) → end with ONE unforgettable revelation, not advice. Voice: a wise friend, a philosopher doing laundry, a woman changing her mind in public — never an expert or futurist. Humor from big ideas colliding with ordinary motherhood. Signature endings (sparingly): "Let\'s plug in and stay human." / "Bring the people who knew you were weird before AI." Final rule: don\'t predict the future — help people become humans who can meet it.'
      pod.mission = 'Help people become better witnesses in the age of AI. Attention is the product.'
      fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2))
    }
  }
  // Migrate: update Room30 project description if still old
  if (db.projects) {
    const r30 = db.projects.find(p => p.name === 'Room30.ai Launch')
    if (r30) { r30.name = 'Room30.ai Affiliate Push'; r30.description = 'Primary $30k revenue driver. Portugal retreat = $10k per referral. Need 3 referrals by Aug 3.'; r30.priority = 'urgent'; fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2)) }
  }
  return db
}

// Dec 10: ONE caption per card, wherever it shows. A card used to keep two: its own caption
// (description, read by Accounts, Make, the calendar…) and one per platform (the card's
// "Captions and posting" boxes, where Ed and Pod write). They drifted apart, so a caption showed
// in one place and was missing in another. Now the card's caption IS its main platform's caption
// (the account's own platform), on every save:
//   main platform has a caption → the card's caption is that text;
//   it doesn't → the card's caption (or, failing that, another platform's) fills it. Filled this way
//   on a card with no footage yet, it's marked pre-film, so her footage still rewrites it.
// Other platforms keep their own adapted captions; an empty one shows the card's caption.
function mainPlatformOf(db: Db, c: ContentPiece): string {
  const acct = c.account_id ? (db.brand_accounts ?? []).find(a => a.id === c.account_id) : null
  return normPlatform(acct?.platform ?? '') || normPlatform(c.platforms?.[0] ?? '') || ''
}
export function syncCardCaptions(db: Db) {
  const now = new Date().toISOString()
  for (const c of db.content ?? []) {
    const posts = c.platform_posts ?? []
    const main = mainPlatformOf(db, c)
    const mp = main ? posts.find(p => p.platform === main) : undefined
    if (mp?.caption?.trim()) { if (c.description !== mp.caption) c.description = mp.caption; continue }
    const text = (c.description ?? '').trim() ? c.description! : (posts.find(p => p.caption?.trim())?.caption ?? '')
    if (!text.trim()) continue
    if (c.description !== text) c.description = text
    if (!main) continue
    const hasMedia = !!(c.media_url || c.media_urls?.length)
    if (mp) { mp.caption = text; mp.updated_at = now; if (!hasMedia && !mp.written_by) mp.prefilm = true }
    else c.platform_posts = [...posts, { platform: main, caption: text, status: 'draft', updated_at: now, ...(hasMedia ? {} : { prefilm: true }) }]
  }
}

// Dec 10: due dates live on the calendar. Scheduling a card (its own time or a platform's) puts it
// on the calendar that day, so Accounts and the calendar show the same due posts. Only an explicit
// schedule does this (and a one-time backfill); taking it off the calendar afterward is respected.
const DONE_CARD = new Set(['published', 'archived', 'declined', 'trash', 'deleted'])
export function ensureScheduledOnCalendar(db: Db, c: ContentPiece, whenIso: string | null | undefined): boolean {
  if (!whenIso || !c.account_id || DONE_CARD.has(c.status)) return false
  if ((db.calendar_items ?? []).some(i => i.content_id === c.id)) return false
  const branch = branchOfAccount((db.brand_accounts ?? []).find(a => a.id === c.account_id))
  if (!branch) return false
  // 'YYYY-MM-DD' → that day; 'YYYY-MM-DDTHH:MM' (her picker, no zone) → that day and time as typed;
  // a full ISO time with a zone → her day and time in Central.
  let date: string, time: string | null = null
  const plain = whenIso.match(/^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?(?::\d{2}(?:\.\d+)?)?$/)
  if (plain) { date = plain[1]; time = plain[2] ?? null }
  else {
    const d = new Date(whenIso); if (isNaN(d.getTime())) return false
    date = d.toLocaleDateString('en-CA', { timeZone: 'America/Chicago' })
    time = d.toLocaleTimeString('en-GB', { timeZone: 'America/Chicago', hour: '2-digit', minute: '2-digit' })
  }
  db.calendar_items ??= []
  db.next_calendar_id ??= db.calendar_items.length + 1
  db.calendar_items.push({ id: `cal_${db.next_calendar_id++}`, date, branch_id: branch, account_id: c.account_id, content_id: c.id, plan_id: 'scheduled', slot: 'post', time, created_at: new Date().toISOString() })
  return true
}
export function scheduleOf(c: ContentPiece): string | null {
  return (c.platform_posts ?? []).map(p => p.scheduled_at).filter((x): x is string => !!x).sort()[0] || c.scheduled_at || null
}

export function writeDb(db: Db) {
  syncCardCaptions(db)
  ensureDir()
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2))
}

// --- Waitlist (landing-page email capture) ---
export function getWaitlist(source?: string): WaitlistEntry[] {
  const db = readDb()
  const list = db.waitlist ?? []
  return source ? list.filter(w => w.source === source) : list
}

export function addWaitlistEntry(data: { email: string; name?: string; source?: string; note?: string }): { entry: WaitlistEntry; duplicate: boolean } {
  const db = readDb()
  if (!db.waitlist) db.waitlist = []
  const email = data.email.trim().toLowerCase()
  const source = (data.source || 'journal').trim()
  // Idempotent per (email, source): re-signup returns the existing entry.
  const existing = db.waitlist.find(w => w.email === email && w.source === source)
  if (existing) return { entry: existing, duplicate: true }
  const entry: WaitlistEntry = {
    id: Math.max(0, ...db.waitlist.map(w => w.id)) + 1,
    email,
    name: (data.name || '').trim(),
    source,
    note: (data.note || '').trim() || undefined,
    created_at: new Date().toISOString(),
  }
  db.waitlist.push(entry)
  writeDb(db)
  return { entry, duplicate: false }
}

// --- People (the CRM) ---
// Which newsletter a signup source subscribes to.
const SOURCE_SUB: Record<string, ContactLabel> = {
  kitchen: 'sub_joyful', 'cookbook-funnel': 'sub_joyful', 'podcast-listeners': 'sub_podcast', 'joyful-media': 'sub_joyful', 'btfh-subscribe': 'sub_joyful',
}
// Derive labels from a waitlist signup: a claimed cookbook = free customer; a checked
// newsletter box = subscriber to that source's list.
function signupLabels(w: WaitlistEntry): ContactLabel[] {
  const out: ContactLabel[] = []
  const note = (w.note || '').toLowerCase()
  if (note.includes('cookbook')) out.push('free_customer')
  if (note.includes('newsletter')) { const s = SOURCE_SUB[w.source]; if (s) out.push(s) }
  return out
}

// Phase 5: which branch list a signup just joined (for the welcome email), or null.
export function signupListOf(source: string, note?: string): BranchId | null {
  const w = { id: 0, email: '', name: '', source, note, created_at: '' }
  for (const l of signupLabels(w)) { const b = listsOf([l])[0]; if (b) return b }
  return null
}

export function getContacts(): Contact[] { return readDb().contacts ?? [] }

export function createContact(data: Partial<Contact>): Contact {
  const db = readDb()
  if (!db.contacts) db.contacts = []
  const now = new Date().toISOString()
  const c: Contact = {
    id: `c_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    email: data.email ? data.email.trim().toLowerCase() : undefined,
    name: (data.name || '').trim(),
    labels: (data.labels || []).filter(l => CONTACT_LABELS.includes(l)),
    instagram: data.instagram, website: data.website, phone: data.phone,
    why: data.why, notes: data.notes, products: data.products,
    created_at: now, updated_at: now,
  }
  db.contacts.push(c)
  writeDb(db)
  return c
}

export function updateContact(id: string, patch: Partial<Contact>): Contact | null {
  const db = readDb()
  const c = (db.contacts ?? []).find(x => x.id === id)
  if (!c) return null
  if (patch.labels) patch.labels = patch.labels.filter(l => CONTACT_LABELS.includes(l))
  if (patch.email !== undefined) patch.email = patch.email ? patch.email.trim().toLowerCase() : undefined
  Object.assign(c, patch, { updated_at: new Date().toISOString() })
  writeDb(db)
  return c
}

export function deleteContact(id: string): boolean {
  const db = readDb()
  const before = (db.contacts ?? []).length
  db.contacts = (db.contacts ?? []).filter(x => x.id !== id)
  writeDb(db)
  return (db.contacts?.length ?? 0) < before
}

// Add a label to whoever has this email — creating a CRM contact if none exists yet.
// Used by the purchase webhook to auto-label paid customers. Idempotent.
export function addContactLabelByEmail(email: string, lbl: ContactLabel, opts: { name?: string; product?: string } = {}): Contact {
  const db = readDb()
  if (!db.contacts) db.contacts = []
  const e = email.trim().toLowerCase()
  let c = db.contacts.find(x => x.email === e)
  const now = new Date().toISOString()
  if (!c) {
    c = { id: `c_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, email: e, name: (opts.name || '').trim(), labels: [], products: [], created_at: now, updated_at: now }
    db.contacts.push(c)
  }
  if (!c.labels.includes(lbl)) c.labels.push(lbl)
  if (opts.name && !c.name) c.name = opts.name.trim()
  if (opts.product) { c.products = c.products || []; if (!c.products.includes(opts.product)) c.products.push(opts.product) }
  c.updated_at = now
  writeDb(db)
  return c
}

// --- Email opt-outs ---
// One list of emails that asked not to receive campaign email. Campaign sends check it
// before every send. Stored by lowercased email, independent of contact records.
export function getUnsubscribedEmails(): Set<string> {
  return new Set((readDb().unsubscribes ?? []).map(u => u.email))
}

export function isUnsubscribed(email: string): boolean {
  return getUnsubscribedEmails().has(email.trim().toLowerCase())
}

// Opt someone out (on = true) or back in (on = false). Idempotent. Returns the stored state.
export function setUnsubscribed(email: string, on: boolean): { email: string; unsubscribed: boolean } {
  const db = readDb()
  const e = email.trim().toLowerCase()
  const list = db.unsubscribes ?? []
  const has = list.some(u => u.email === e)
  if (on && !has) db.unsubscribes = [...list, { email: e, at: new Date().toISOString() }]
  else if (!on && has) db.unsubscribes = list.filter(u => u.email !== e)
  if (on !== has) writeDb(db)
  return { email: e, unsubscribed: (readDb().unsubscribes ?? []).some(u => u.email === e) }
}

// ─── THE WELLSPRING (membership) ─────────────────────────────────────────────
const WELLSPRING_SEED: WellspringConfig = {
  live_url: '',
  live_when: 'Sundays · 8:00 PM CT',
  welcome: 'You made it. This is your place to land — every Reset, and the women walking it with you. Take a breath. You belong here.',
  replays: [],
}

export function getWellspring(): WellspringStore {
  const db = readDb()
  if (!db.wellspring) { db.wellspring = { config: { ...WELLSPRING_SEED }, posts: [] }; writeDb(db) }
  return db.wellspring
}

// Is this email an active Wellspring member? True when a People record for the
// email carries the member_wellspring label (Stripe flips it on; Mandi can too).
export function isWellspringMember(email: string): boolean {
  const e = (email || '').trim().toLowerCase()
  if (!e) return false
  return getPeople().some(p => p.email === e && p.labels.includes('member_wellspring'))
}

export function updateWellspringConfig(patch: Partial<WellspringConfig>): WellspringConfig {
  const db = readDb()
  if (!db.wellspring) db.wellspring = { config: { ...WELLSPRING_SEED }, posts: [] }
  db.wellspring.config = { ...db.wellspring.config, ...patch }
  if (Array.isArray(patch.replays)) db.wellspring.config.replays = patch.replays
  writeDb(db)
  return db.wellspring.config
}

export function addWellspringPost(data: { email: string; name?: string; body: string }): WellspringPost | null {
  const body = (data.body || '').trim()
  if (!body) return null
  const db = readDb()
  if (!db.wellspring) db.wellspring = { config: { ...WELLSPRING_SEED }, posts: [] }
  const post: WellspringPost = {
    id: `wp_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    at: new Date().toISOString(),
    email: (data.email || '').trim().toLowerCase(),
    name: (data.name || '').trim(),
    body: body.slice(0, 2000),
  }
  db.wellspring.posts.unshift(post)
  writeDb(db)
  return post
}

export function deleteWellspringPost(id: string): boolean {
  const db = readDb()
  if (!db.wellspring) return false
  const before = db.wellspring.posts.length
  db.wellspring.posts = db.wellspring.posts.filter(p => p.id !== id)
  const changed = db.wellspring.posts.length !== before
  if (changed) writeDb(db)
  return changed
}

// Phase 2 (2026-11-18) product facts, applied to a fresh seed AND by the one-time migration
// to the live roster. Owner decisions: Reset every other Sunday 8 PM CT, $33 / $25 returning
// ($8 coupon) / $44-a-month pass after two attendances, no two-pack, keep Luma; the $9
// collection is "Listen To Your Intuition"; Wellspring deferred; AI services paused;
// the podcast is its own thing (podcast-only, never a funnel).
export const PHASE2_PRODUCT_PATCHES: Record<string, Partial<Product>> = {
  reset: {
    branch_id: 'joyful_media', price: '$33 · $25 returning · $44/mo pass after 2 Resets',
    mission: 'One hour to yourself, every other Sunday at 8 PM CT — a live, guided reset to press pause before the week begins again. $33 standard; $25 returning (an $8 coupon in the thank-you email); a $44/month pass for unlimited Resets, offered only after two attendances. No two-pack. Registration, confirmations and reminders stay on Luma.',
    fits: 'The near-term commercial focus of Joyful Media. The pass is not the Wellspring.',
    cadence_days: 14,
  },
  intuition: { branch_id: 'joyful_media', name: 'Listen To Your Intuition' },
  cookbook: { branch_id: 'joyful_media' },
  wellspring: { branch_id: 'joyful_media', status: 'deferred', cadence_days: 0, fits: 'DEFERRED to later in 2027. Not this quarter; the every-other-week Reset earns the right to it first.' },
  podcast: {
    branch_id: 'wfh', cadence_days: 14,
    fits: 'The AI Mom podcast lives in WFH and runs every other week for audience growth. Podcast-only: no Reset invites, no Joyful Media offers, and no WFH services CTA until Mandi says so.',
  },
  cheatcode: { branch_id: 'wfh', status: 'paused', cadence_days: 0, fits: 'PAUSED (Nov 18). WFH marketing starts only on Mandi\u2019s word.' },
  local: { branch_id: 'wfh', status: 'paused', cadence_days: 0, fits: 'PAUSED (Nov 18). WFH marketing starts only on Mandi\u2019s word.' },
  guest_track: { branch_id: 'wfh', fits: 'Feeds the AI Mom podcast. Guests are a WFH relationship track.' },
}

// --- Products (the Campaigns tab) ---
// First-run roster, drafted in Mandi's voice and editable in-place. Two brand houses
// under Joyful Media + the cross-cutting Guests comms track.
function seedProducts(now: string): Product[] {
  const p = (o: Omit<Product, 'created_at' | 'updated_at'>): Product => ({ ...o, created_at: now, updated_at: now })
  return ([
    p({ id: 'cookbook', name: 'The Magic Is in the Making', brand: 'btfh', kind: 'free_download', status: 'live', price: 'Free',
      mission: 'A seasonal cookbook that invites play, joy, and relief back into the kitchen — the free front door to Be There For Her.',
      fits: 'Top of the Be There For Her funnel: a gentle, no-cost yes that introduces a woman to Mandi and warms her toward The Reset and The Wellspring.',
      links: [{ label: 'In the Kitchen signup', url: 'https://www.bethereforher.com/in-the-kitchen' }, { label: 'Podcast-listener funnel', url: 'https://www.aiworksforher.com/cookbook' }, { label: 'Instant download', url: 'https://www.aiworksforher.com/cookbook/download' }],
      cadence_days: 3, send_match: ['cookbook'], sort: 10 }),
    p({ id: 'intuition', name: 'Listen To Your Intuition', brand: 'btfh', kind: 'paid_download', status: 'live', price: '$9',
      mission: 'A one-time download of 7 beginner meditations that reconnect a woman to her own inner knowing.',
      fits: 'The first paid step in Be There For Her — a low-risk yes that turns a free subscriber into a customer and primes her for The Reset.',
      links: [{ label: 'Sales page', url: 'https://www.bethereforher.com/bethereforher/intuition' }],
      cadence_days: 3, send_match: ['intuition'], sort: 20 }),
    p({ id: 'reset', name: 'The Reset', brand: 'btfh', kind: 'live', status: 'live', price: '$33',
      mission: 'One hour to yourself, Sundays at 8 PM — a live, guided reset to press pause before the week begins again.',
      fits: 'The heartbeat of Be There For Her and the engine of the 90-day plan: the weekly ritual that leads into The Wellspring membership.',
      links: [{ label: 'Register', url: 'https://www.bethereforher.com/reset' }, { label: 'Luma event', url: 'https://luma.com/event/evt-nLWB8Sj5qEYLYmZ' }],
      cadence_days: 3, send_match: ['reset'], sort: 30 }),
    p({ id: 'wellspring', name: 'The Wellspring', brand: 'btfh', kind: 'membership', status: 'soon', price: '$49/mo',
      mission: 'The membership home: every Reset, plus a weekly meditation, a guided exercise, and an accountability community.',
      fits: 'The recurring-revenue top of the Be There For Her ladder — where a woman who loves The Reset comes to stay.',
      links: [], cadence_days: 0, send_match: ['wellspring'], sort: 40 }),
    p({ id: 'podcast', name: 'AI Mom', brand: 'wfh', kind: 'podcast', status: 'live', price: 'Free',
      mission: 'The AI Mom Podcast — the mom you need when the earth shakes: peace, action, and intuition as humanity meets exponential technology.',
      fits: 'The audience engine for AI Works For Her and Joyful Media — where listeners discover Mandi and step toward Cheat Code and Local Support.',
      links: [{ label: 'Listen', url: 'https://www.aiworksforher.com/listen' }],
      cadence_days: 3, send_match: ['podcast', 'podcast-welcome'], sort: 50 }),
    p({ id: 'cheatcode', name: 'Cheat Code', brand: 'wfh', kind: 'service', status: 'soon', price: 'TBD',
      mission: 'A one-hour AI setup with Mandi — walk away with the tools and systems that give you your time back.',
      fits: 'The entry service of AI Works For Her: a fast, personal win that opens the door to deeper Local Support.',
      links: [], cadence_days: 0, send_match: ['cheatcode'], sort: 60 }),
    p({ id: 'local', name: 'Local Support', brand: 'wfh', kind: 'service', status: 'soon', price: 'TBD',
      mission: 'Hands-on AI integration for small businesses — done with you, in plain language.',
      fits: 'The high-touch service tier of AI Works For Her, for business owners ready to put AI to work.',
      links: [], cadence_days: 0, send_match: ['local'], sort: 70 }),
    p({ id: 'guest_track', name: 'Guests', brand: 'joyful', kind: 'guest_track', status: 'live',
      mission: 'Podcast guests who’ve said yes — kept warm with regular, personal communication from Mandi, from signup through cross-promotion.',
      fits: 'Feeds the AI Mom Podcast and cross-pollinates every brand; relationships are the compounding asset of Joyful Media.',
      links: [{ label: 'Guest booking', url: 'https://www.aiworksforher.com/book' }],
      cadence_days: 3, send_match: [], sort: 80 }),
  ]).map(x => ({ ...x, ...(PHASE2_PRODUCT_PATCHES[x.id] ?? {}) }))
}

export function getProducts(): Product[] {
  const db = readDb()
  if (!db.products) { db.products = seedProducts(new Date().toISOString()); writeDb(db) }
  return [...db.products].sort((a, b) => a.sort - b.sort)
}

export function updateProduct(id: string, patch: Partial<Product>): Product | null {
  const db = readDb()
  if (!db.products) db.products = seedProducts(new Date().toISOString())
  const prod = db.products.find(x => x.id === id)
  if (!prod) return null
  Object.assign(prod, patch, { id: prod.id, updated_at: new Date().toISOString() })
  writeDb(db)
  return prod
}

// Add a campaign/product to the Campaigns tab (from the UI's "+ Add campaign", or a seed).
export function createProduct(data: Partial<Product> & { name: string }): Product {
  const db = readDb()
  if (!db.products) db.products = seedProducts(new Date().toISOString())
  const now = new Date().toISOString()
  const id = (data.id && data.id.trim()) || `p_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
  const maxSort = db.products.reduce((m, p) => Math.max(m, p.sort ?? 0), 0)
  const prod: Product = {
    id,
    name: data.name.trim(),
    brand: data.brand ?? 'joyful',
    kind: data.kind ?? 'newsletter',
    status: data.status ?? 'live',
    price: data.price,
    mission: data.mission ?? '',
    fits: data.fits ?? '',
    links: data.links ?? [],
    cadence_days: typeof data.cadence_days === 'number' ? data.cadence_days : 0,
    send_match: data.send_match ?? [id],
    sort: data.sort ?? maxSort + 1,
    created_at: now,
    updated_at: now,
  }
  db.products.push(prod)
  writeDb(db)
  return prod
}

export function deleteProduct(id: string): boolean {
  const db = readDb()
  if (!db.products) return false
  const before = db.products.length
  db.products = db.products.filter(p => p.id !== id)
  if (db.products.length === before) return false
  writeDb(db)
  return true
}

// Products with cadence computed from the send-log (and, for the guest track, from
// guest comms). overdue = never touched, or last touch older than cadence_days.
export function getProductsWithCadence(): ProductView[] {
  const db = readDb()
  const products = getProducts()
  const sends = db.sends ?? []
  const guestComms = (db.podcast_guests ?? []).flatMap(g => (g.comms ?? []).filter(c => c.direction === 'out').map(c => c.at))
  return products.map(prod => {
    let times: string[] = []
    if (prod.kind === 'guest_track') times = guestComms
    else if (prod.send_match.length) times = sends.filter(s => s.status === 'sent' && s.product && prod.send_match.includes(s.product)).map(s => s.at)
    const last = times.length ? times.reduce((a, b) => (new Date(a) > new Date(b) ? a : b)) : null
    const days_since = last ? Math.floor((Date.now() - new Date(last).getTime()) / 86400000) : null
    const overdue = prod.cadence_days > 0 && (days_since === null || days_since >= prod.cadence_days)
    return { ...prod, branch_id: branchOfProduct(prod), last_sent: last, days_since, overdue }
  })
}

// --- Build log (the Brief's "what we're building" journal) ---
// Seeded with the real history of the Claude + Mandi build so the Brief has a spine
// from day one. New entries come from both sides: Claude logs its work, and RISE can
// POST entries (source 'rise') as Mandi builds in the station — so the journal keeps
// going when she works exclusively in RISE.
function seedBuildLog(): BuildLogEntry[] {
  const e = (date: string, title: string, status: BuildLogEntry['status'], detail: string, source: BuildLogEntry['source'] = 'claude'): BuildLogEntry =>
    ({ id: `b_${date}_${Math.random().toString(36).slice(2, 7)}`, date, title, status, detail, source, created_at: `${date}T12:00:00.000Z` })
  return [
    e('2026-11-03', 'Communications system — People + Campaigns + Cap', 'doing', 'The big build: your contacts (CRM), your products (org chart + cadence), and Cap writing/sending campaigns. Replacing GoHighLevel.'),
    e('2026-10-27', 'Moved the cookbook download to its own page', 'done', 'Off the shared /welcome page onto /cookbook/download, so only cookbook signups see it.'),
    e('2026-11-03', 'People tab — your RISE-native CRM', 'done', 'One list of everyone with multi-labels (Free/Paid Customer, Subscribers, Guest, Person of Interest), filters + search. GHL retired.'),
    e('2026-11-03', 'Per-person history + send-log', 'done', 'Each person has a dropdown of what they signed up for, downloaded, and what we sent them.'),
    e('2026-11-03', 'Campaigns tab — product org chart + cadence clock', 'done', 'Every product under Joyful Media with its mission, links, and a touch-every-N-days clock.'),
    e('2026-11-03', 'Named the agents + Assistants roster', 'done', '3-letter names (Com, Hat, Pod, Tan, Cap, Sis + your table), each with declared "hands".'),
    e('2026-11-04', 'Cap the Campaign Manager — his composer', 'done', 'Draft a single email or a series, preview/edit/comment, revise, and send via Resend (logs cadence + timeline).'),
    e('2026-11-04', 'Turn on sending — add RESEND_API_KEY in Railway', 'todo', 'Cap drafts now, but Send needs the Resend key set in Railway → Variables before emails actually go out.'),
    e('2026-11-04', 'Give Tan (transcriber) his hands', 'todo', 'Wire the transcription pipeline to the Tan agent so recordings become text on command.'),
    e('2026-11-04', 'Auto-label paid customers', 'todo', 'When checkout webhooks land, buyers get the Paid Customer label automatically (manual for now).'),
    e('2026-11-04', 'Podcast release email sequence', 'todo', 'A Cap template per episode: coming soon → released → follow-up for feedback → repeat.'),
  ]
}

export function getBuildLog(): BuildLogEntry[] {
  const db = readDb()
  if (!db.build_log) { db.build_log = seedBuildLog(); writeDb(db) }
  return db.build_log
}

export function addBuildLogEntry(data: { date?: string; title: string; status?: BuildLogEntry['status']; detail?: string; source?: BuildLogEntry['source'] }): BuildLogEntry {
  const db = readDb()
  if (!db.build_log) db.build_log = seedBuildLog()
  const entry: BuildLogEntry = {
    id: `b_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    date: data.date || new Date().toISOString().slice(0, 10),
    title: data.title.slice(0, 160), status: data.status || 'todo', detail: data.detail?.slice(0, 600),
    source: data.source === 'rise' ? 'rise' : 'claude', created_at: new Date().toISOString(),
  }
  db.build_log.push(entry)
  writeDb(db)
  return entry
}

export function updateBuildLogEntry(id: string, patch: Partial<BuildLogEntry>): BuildLogEntry | null {
  const db = readDb()
  const b = (db.build_log ?? []).find(x => x.id === id)
  if (!b) return null
  Object.assign(b, patch, { id: b.id })
  writeDb(db)
  return b
}

export function deleteBuildLogEntry(id: string): boolean {
  const db = readDb()
  const before = (db.build_log ?? []).length
  db.build_log = (db.build_log ?? []).filter(x => x.id !== id)
  writeDb(db)
  return (db.build_log?.length ?? 0) < before
}

// The merged journal for the Brief: the build-log entries + recent station Activity
// (what Mandi did IN RISE), folded in as done items tagged source 'rise'. One picture
// of where we've been, what's in progress, and what's next — across Claude and RISE.
export function getBuildLogMerged(): BuildLogEntry[] {
  const log = [...getBuildLog()]
  const since = Date.now() - 10 * 86400000
  for (const ev of getRecentActivity(40)) {
    const t = new Date(ev.ts).getTime()
    if (t < since) continue
    log.push({ id: `a_${ev.id}`, date: ev.ts.slice(0, 10), title: `${ev.icon ? ev.icon + ' ' : ''}${ev.title}`, status: 'done', detail: ev.detail, source: 'rise', created_at: ev.ts })
  }
  return log.sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at))
}

// Friendly name for a signup source / newsletter list.
const LIST_NAME: Record<string, string> = {
  kitchen: 'Be There For Her', 'cookbook-funnel': 'Be There For Her', 'podcast-listeners': 'Podcast', 'joyful-media': 'Joyful Media', 'btfh-subscribe': 'Joyful Media',
}
const listName = (s: string) => LIST_NAME[s] || s

// Record an email RISE sent to someone — the per-person send-log. Best-effort: a
// logging failure never breaks the send. Attached to the People timeline by email.
export function logSend(data: { email: string; subject: string; product?: string; status?: 'sent' | 'failed'; via?: string }): void {
  try {
    const db = readDb()
    if (!db.sends) db.sends = []
    db.sends.push({
      id: `s_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      email: data.email.trim().toLowerCase(), at: new Date().toISOString(),
      subject: data.subject, product: data.product, status: data.status || 'sent', via: data.via || 'resend',
    })
    writeDb(db)
  } catch { /* logging never breaks a send */ }
}

// Native survey responses (e.g. post-Reset feedback). Saved to db.surveys, keyed by
// lowercased email so they can attach to the People timeline. Best-effort.
export function saveSurveyResponse(data: { survey: string; email?: string; name?: string; answers: Record<string, string> }): SurveyResponse | null {
  try {
    const db = readDb()
    if (!db.surveys) db.surveys = []
    const r: SurveyResponse = {
      id: `sv_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      at: new Date().toISOString(),
      survey: data.survey,
      email: (data.email || '').trim().toLowerCase(),
      name: data.name || '',
      answers: data.answers || {},
    }
    db.surveys.push(r)
    writeDb(db)
    return r
  } catch { return null }
}

// The post-Reset survey as it was before Campaigns › Surveys (same questions, same id),
// so old links and answers keep working.
function seedSurveyForms(now: string): SurveyForm[] {
  return [{
    id: 'reset', title: 'How was it?', intro: 'Two minutes, and it shapes the next one. No wrong answers.',
    thanks: 'I read every one of these. Truly. See you Sunday.',
    branch_id: 'joyful_media', product_id: 'reset', status: 'live',
    questions: [
      { id: 'feeling', label: 'How do you feel after The Reset?', type: 'scale' },
      { id: 'let_go', label: "What's one decision you're letting go of this week?", type: 'text' },
      { id: 'needed_more', label: 'What did you need more of?', type: 'text' },
      { id: 'come_back', label: 'Will you come back next Sunday?', type: 'choice', options: ['Yes', 'Maybe', 'Not sure yet'] },
      { id: 'anything', label: 'Anything you want Mandi to know?', type: 'textarea' },
    ],
    created_at: now, updated_at: now,
  }]
}
export function getSurveyForms(): SurveyForm[] {
  const db = readDb()
  if (!db.survey_forms) { db.survey_forms = seedSurveyForms(new Date().toISOString()); writeDb(db) }
  return [...db.survey_forms].sort((a, b) => b.updated_at.localeCompare(a.updated_at))
}
export function getSurveyForm(id: string): SurveyForm | null {
  return getSurveyForms().find(f => f.id === id) ?? null
}
const slugify = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'survey'
export function saveSurveyForm(data: Partial<SurveyForm> & { title: string }): SurveyForm {
  const db = readDb()
  if (!db.survey_forms) db.survey_forms = seedSurveyForms(new Date().toISOString())
  const now = new Date().toISOString()
  const i = data.id ? db.survey_forms.findIndex(f => f.id === data.id) : -1
  const seen = new Set<string>()
  const qs = (data.questions ?? []).map((q, n) => {
    let qid = (q.id || '').trim() || `q${n + 1}`
    while (seen.has(qid)) qid = `${qid}_${n + 1}`
    seen.add(qid)
    return { ...q, id: qid }
  }).map(q => ({
    id: q.id,
    label: String(q.label || '').trim(),
    type: (['scale', 'choice', 'text', 'textarea'] as const).includes(q.type) ? q.type : 'text',
    ...(q.type === 'choice' ? { options: (q.options ?? []).map(o => String(o).trim()).filter(Boolean) } : {}),
  })).filter(q => q.label)
  if (i >= 0) {
    const f = { ...db.survey_forms[i], ...data, id: db.survey_forms[i].id, questions: data.questions ? qs : db.survey_forms[i].questions, updated_at: now }
    db.survey_forms[i] = f; writeDb(db); return f
  }
  let id = slugify(data.title); const base = id; let n = 2
  while (db.survey_forms.some(f => f.id === id)) id = `${base}-${n++}`
  const f: SurveyForm = {
    id, title: data.title, intro: data.intro ?? '', thanks: data.thanks ?? 'Thank you. I read every one of these.',
    branch_id: data.branch_id ?? '', product_id: data.product_id ?? '', status: data.status ?? 'draft', prompt: data.prompt,
    questions: qs, created_at: now, updated_at: now,
  }
  db.survey_forms.push(f); writeDb(db); return f
}
export function deleteSurveyForm(id: string): boolean {
  const db = readDb()
  if (!db.survey_forms) return false
  const before = db.survey_forms.length
  db.survey_forms = db.survey_forms.filter(f => f.id !== id)
  writeDb(db); return db.survey_forms.length < before
}

export function getSurveyResponses(survey?: string): SurveyResponse[] {
  const db = readDb()
  const all = db.surveys ?? []
  return survey ? all.filter(s => s.survey === survey) : all
}

// Merge waitlist signups + podcast guests + CRM contacts into one list of people,
// keyed by lowercased email (people without an email stay distinct). Labels union
// across every source; a matching CRM contact adds its manual labels, why, and notes.
export function getPeople(): PersonView[] {
  const db = readDb()
  const byKey = new Map<string, PersonView>()
  const addLabels = (p: PersonView, ls: ContactLabel[]) => { for (const l of ls) if (!p.labels.includes(l)) p.labels.push(l) }
  const keyFor = (email?: string, fallback?: string) => (email && email.trim()) ? `e:${email.trim().toLowerCase()}` : `x:${fallback}`

  const touch = (key: string, base: Partial<PersonView> & { name: string; created_at: string }): PersonView => {
    let p = byKey.get(key)
    if (!p) { p = { key, name: base.name, email: base.email, labels: [], sources: [], events: [], created_at: base.created_at }; byKey.set(key, p) }
    if (!p.name && base.name) p.name = base.name
    if (!p.email && base.email) p.email = base.email
    if (new Date(base.created_at) < new Date(p.created_at)) p.created_at = base.created_at
    return p
  }
  const ev = (p: PersonView, e: PersonEvent) => { (p.events ??= []).push(e) }

  // 1) Signups — each becomes a timeline entry: a download (free cookbook), a
  // subscription, or a plain signup.
  for (const w of (db.waitlist ?? [])) {
    const p = touch(keyFor(w.email, `w${w.id}`), { name: w.name, email: w.email, created_at: w.created_at })
    addLabels(p, signupLabels(w))
    if (!p.sources.includes(w.source)) p.sources.push(w.source)
    if (w.note && !p.signup_note) p.signup_note = w.note
    const note = (w.note || '').toLowerCase()
    if (note.includes('cookbook')) ev(p, { at: w.created_at, kind: 'download', text: 'The Magic Is in the Making (free cookbook)' })
    if (note.includes('newsletter')) ev(p, { at: w.created_at, kind: 'signup', text: `Subscribed · ${listName(w.source)} newsletter` })
    if (!note.includes('cookbook') && !note.includes('newsletter')) ev(p, { at: w.created_at, kind: 'signup', text: `Signed up · ${listName(w.source)}` })
  }
  // 2) Podcast guests — their comms log is real send/receive history.
  for (const g of (db.podcast_guests ?? [])) {
    const p = touch(keyFor(g.email, `g${g.id}`), { name: g.name, email: g.email ? g.email.toLowerCase() : undefined, created_at: g.created_at })
    addLabels(p, ['guest'])
    p.guest_id = g.id
    if (!p.sources.includes('guest')) p.sources.push('guest')
    if (g.instagram && !p.instagram) p.instagram = g.instagram
    if (g.website && !p.website) p.website = g.website
    if (g.why && !p.why) p.why = g.why
    for (const c of (g.comms ?? [])) ev(p, { at: c.at, kind: c.direction === 'in' ? 'received' : 'sent', text: `${c.channel === 'email' ? 'Email' : c.channel[0].toUpperCase() + c.channel.slice(1)}: ${c.subject || c.body.slice(0, 60)}`, status: c.status })
  }
  // 2b) Send-log — emails RISE sent to anyone (by email).
  for (const s of (db.sends ?? [])) {
    const p = byKey.get(`e:${s.email}`)
    if (p) ev(p, { at: s.at, kind: 'sent', text: `Email: ${s.subject}`, status: s.status })
  }
  // 3) CRM contacts (manual adds + enrichment of the above)
  for (const c of (db.contacts ?? [])) {
    const p = touch(keyFor(c.email, c.id), { name: c.name, email: c.email, created_at: c.created_at })
    addLabels(p, c.labels)
    p.contact_id = c.id
    if (c.instagram) p.instagram = c.instagram
    if (c.website) p.website = c.website
    if (c.phone) p.phone = c.phone
    if (c.why) p.why = c.why
    if (c.notes) p.notes = c.notes
    if (!p.sources.includes('manual')) p.sources.push('manual')
    for (const h of (c.history ?? [])) ev(p, h)
    if (c.resets?.length) { p.resets = c.resets; p.has_joined_event = !!c.has_joined_event; p.attendance_count = c.attendance_count ?? 0 }
    if (c.consent?.luma) p.consent_luma = c.consent.luma.value
    if (c.bounced) p.bounced = true
  }

  const people = [...byKey.values()]
  const optedOut = new Set((db.unsubscribes ?? []).map(u => u.email))
  for (const p of people) if (p.email && optedOut.has(p.email.trim().toLowerCase())) p.unsubscribed = true
  for (const p of people) p.lists = listsOf(p.labels, p.consent_luma)
  // 12-09: Be There For Her merged into Joyful Media — one subscription, one name, everywhere.
  for (const p of people) if (p.labels.includes('sub_btfh')) p.labels = [...new Set(p.labels.map(l => l === 'sub_btfh' ? 'sub_joyful' : l))] as ContactLabel[]
  const hist = new Map<string, NonNullable<PersonView['product_history']>>()
  const pname = new Map((db.products ?? []).map(x => [x.id, x.name]))
  for (const h of (db.product_history ?? [])) { const k = `e:${h.email}`; const l = hist.get(k) ?? []; l.push({ product_id: h.product_id, name: pname.get(h.product_id) ?? h.product_id, how: h.how, at: h.at, source: h.source, ...(h.ref ? { ref: h.ref } : {}) }); hist.set(k, l) }
  for (const p of people) { const l = hist.get(p.key); if (l) p.product_history = l.sort((a, b) => a.at.localeCompare(b.at)) }
  const tagMap = new Map<string, string[]>()
  for (const t of (db.person_tags ?? [])) { const l = tagMap.get(t.key) ?? []; if (!l.includes(t.tag)) l.push(t.tag); tagMap.set(t.key, l) }
  for (const p of people) { const l = tagMap.get(p.key); if (l) p.tags = l.sort((a, b) => a.localeCompare(b)) }
  for (const p of people) p.events?.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
  return people.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
}

export function getAllContent(statusFilter?: string): ContentPiece[] {
  const db = readDb()
  const items = statusFilter ? db.content.filter(c => c.status === statusFilter) : db.content
  return items.sort((a, b) => a.sort_order - b.sort_order || new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
}

// Turn a raw hashtag string (however the model phrased it — spaces inside
// phrases, commas, stray #) into clean, single-token #tags. "presence over
// perfection innerchild" → "#presence #over #perfection #innerchild". Keeps
// camelCase intact, dedupes case-insensitively, caps at 30.
export function normalizeHashtags(raw?: string): string {
  if (!raw || typeof raw !== 'string') return ''
  const seen = new Set<string>()
  const out: string[] = []
  for (const token of raw.split(/[\s,]+/)) {
    const clean = token.replace(/^#+/, '').replace(/[^\p{L}\p{N}_]/gu, '')
    if (clean.length < 2) continue
    const key = clean.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push('#' + clean)
    if (out.length >= 30) break
  }
  return out.join(' ')
}

// Two-hooks guard (Craft Law 2): the on-screen hook and the caption's first
// line must be different doors. When a generator (esp. gpt-4o) repeats the hook
// as the caption's opening line, strip that duplicate so they never read the
// same. Deterministic, model-independent — runs on every door via createContent.
// Skips carousels (on-screen text is numbered slides, not a single hook).
export function stripDuplicateHeadline(onscreen: string | undefined, description: string | undefined): string {
  const desc = description ?? ''
  const hookRaw = onscreen ?? ''
  if (!desc || !hookRaw) return desc
  if (/slide\s*\d/i.test(hookRaw)) return desc // carousel — not a single hook
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  const hook = norm(hookRaw)
  if (!hook) return desc
  const lines = desc.split('\n')
  let i = 0
  while (i < lines.length && lines[i].trim() === '') i++
  if (i >= lines.length) return desc
  const first = norm(lines[i])
  if (!first) return desc
  const dup = first === hook || first.startsWith(hook) || hook.startsWith(first)
  if (!dup) return desc
  lines.splice(i, 1)
  while (i < lines.length && lines[i].trim() === '') lines.splice(i, 1)
  return lines.join('\n').replace(/^\n+/, '')
}

// Dec 9: the script is only what she says; director lines move to `direction`.
function withScriptSplit<T extends { script?: string; direction?: string }>(data: T, prevDirection = ''): T {
  if (typeof data.script !== 'string') return data
  const { spoken, direction } = splitScript(data.script)
  if (!direction) return data
  const base = typeof data.direction === 'string' ? data.direction : prevDirection
  const merged = [base.trim(), direction].filter(Boolean).join('\n')
  return { ...data, script: spoken, direction: merged }
}

export function createContent(data: Partial<ContentPiece>): ContentPiece {
  data = withScriptSplit(data)
  const db = readDb()
  const now = new Date().toISOString()
  const piece: ContentPiece = {
    id: db.next_id++,
    title: data.title ?? 'Untitled',
    description: stripDuplicateHeadline(data.onscreen_text, data.description),
    status: data.status ?? 'idea',
    type: data.type ?? 'other',
    platforms: data.platforms ?? [],
    tags: data.tags ?? [],
    transcript: data.transcript ?? '',
    notes: data.notes ?? '',
    file_path: data.file_path ?? '',
    thumbnail_url: data.thumbnail_url ?? '',
    sort_order: data.sort_order ?? 0,
    created_at: now,
    updated_at: now,
    published_at: null,
    project_id: data.project_id ?? null,
    account_id: data.account_id ?? null,
    image_prompt: data.image_prompt ?? '',
    script: data.script ?? '',
    onscreen_text: data.onscreen_text ?? '',
    ...(data.direction ? { direction: data.direction } : {}),
    ...(data.media_role ? { media_role: data.media_role } : {}),
    hashtags: normalizeHashtags(data.hashtags),
    media_url: data.media_url ?? '',
    media_urls: data.media_urls ?? (data.media_url ? [data.media_url] : []),
    audio_url: data.audio_url ?? '',
    ghl_post_id: null,
    scheduled_at: null,
    open_questions: data.open_questions ?? [],
    river_source: data.river_source ?? '',
    source_context: data.source_context ?? '',
    note_id: data.note_id,
    shoot_format: data.shoot_format,
    shoot_plan: data.shoot_plan,
    ...(data.quote ? { quote: data.quote } : {}),            // Phase 8 A7
    ...(data.quote_format ? { quote_format: data.quote_format } : {}),
    ...(data.mandi_requested ? { mandi_requested: true } : {}),   // Dec 8: a post she asked for (lib/herPosts.ts)
  }
  // Characters are tagged at creation (Content Day batches the shoot by them).
  if (data.characters?.length) setCardCharacters(db, piece, data.characters)
  if (data.characters_by && data.characters_by !== 'mandi' && piece.characters_by === 'mandi') piece.characters_by = data.characters_by
  if (!piece.characters?.length) tagCharacters(db, piece)
  // Never-use hashtags are stripped on every save, whatever wrote the post.
  piece.description = stripBannedHashtags(piece.description, piece.account_id)
  piece.hashtags = stripBannedHashtags(piece.hashtags ?? '', piece.account_id)
  db.content.unshift(piece)
  writeDb(db)
  return piece
}

export function updateContent(id: number, updates: Partial<ContentPiece>, opts: { by?: 'mandi' } = {}): ContentPiece | null {
  const db = readDb()
  const idx = db.content.findIndex(c => c.id === id)
  if (idx === -1) return null
  const now = new Date().toISOString()
  if (typeof updates.hashtags === 'string') updates = { ...updates, hashtags: normalizeHashtags(updates.hashtags) }
  updates = withScriptSplit(updates, db.content[idx].direction ?? '')
  const updated = { ...db.content[idx], ...updates, id, updated_at: now }
  if (typeof updates.description === 'string' || typeof updates.hashtags === 'string' || 'account_id' in updates) {
    updated.description = stripBannedHashtags(updated.description, updated.account_id)
    updated.hashtags = stripBannedHashtags(updated.hashtags ?? '', updated.account_id)
  }
  if (updates.status === 'published' && !db.content[idx].published_at) {
    updated.published_at = now
  }
  // Characters: her own pick sticks; otherwise re-tag when the script or shoot plan changes.
  if (Array.isArray(updates.characters)) setCardCharacters(db, updated, updates.characters)
  else if ('script' in updates || 'shoot_plan' in updates || !updated.characters?.length) tagCharacters(db, updated)
  // A new card caption is also its main platform's caption (writeDb would otherwise put the old
  // platform text back). Typed by her → her words: no writer replaces them, footage included.
  if (typeof updates.description === 'string' && updates.description !== db.content[idx].description) {
    const main = mainPlatformOf(db, updated)
    if (main) {
      const posts = (updated.platform_posts ?? []).map(p => ({ ...p }))
      let mp = posts.find(p => p.platform === main)
      if (!mp && updated.description.trim()) { mp = { platform: main, caption: '', status: 'draft', updated_at: now }; posts.push(mp) }
      if (mp && mp.status !== 'posted') {
        mp.caption = updated.description; mp.updated_at = now
        if (opts.by === 'mandi') { mp.written_by = 'mandi'; delete mp.prefilm; mp.ed = null }
      }
      updated.platform_posts = posts
    }
  }
  db.content[idx] = updated
  if (typeof updates.scheduled_at === 'string' && updates.scheduled_at) ensureScheduledOnCalendar(db, updated, scheduleOf(updated))
  writeDb(db)
  return db.content[idx]
}

export function deleteContent(id: number): boolean {
  const db = readDb()
  const before = db.content.length
  db.content = db.content.filter(c => c.id !== id)
  writeDb(db)
  return db.content.length < before
}

export function logIntake(raw_input: string): void {
  const db = readDb()
  db.intake_log.push({ id: Date.now(), raw_input, created_at: new Date().toISOString() })
  writeDb(db)
}

// ── Memory CRUD ───────────────────────────────────────────────────────────────

export function getAllMemories(category?: string): Memory[] {
  const db = readDb()
  const mems = db.memories ?? []
  return category ? mems.filter(m => m.category === category) : mems
}

export function createMemory(data: Omit<Memory, 'id' | 'created_at' | 'updated_at'>): Memory {
  const db = readDb()
  if (!db.memories) db.memories = []
  if (!db.next_memory_id) db.next_memory_id = db.memories.length + 1
  const now = new Date().toISOString()
  const mem: Memory = { ...data, id: db.next_memory_id++, created_at: now, updated_at: now }
  db.memories.push(mem)
  writeDb(db)
  return mem
}

// ── Voice lessons ─────────────────────────────────────────────────────────────
// When Mandi rewrites machine output (e.g. edits on-screen text before a
// regenerate), the diff gets distilled into a durable craft rule and stored as
// a 'voice' memory. craftFor() injects these into every generator — the
// station literally learns her taste from her edits.

export function addVoiceLesson(rule: string, before: string, after: string, accountId?: string | null): Memory {
  return createMemory({
    category: 'voice',
    title: rule,
    body: `Machine wrote: "${before.slice(0, 500)}" → Mandi rewrote: "${after.slice(0, 500)}"${accountId ? ` (on ${accountId})` : ''}`,
    agent_tags: ['craft'],
  })
}

// Mandi's voice, as every writer sees it (distilled Nov 22, 2026):
// the CORE set (voice lessons tagged 'core', ranked by the order they were saved) always goes in,
// plus the few newest lessons learned from her edits since. Old lessons live on as 'voice_archive'.
export function coreVoiceLessons(): Memory[] {
  return getAllMemories('voice').filter(m => (m.agent_tags ?? []).includes('core')).sort((a, b) => a.id - b.id)
}
export function getVoiceLessonsContext(recent = 3): string {
  const all = getAllMemories('voice')
  const core = all.filter(m => (m.agent_tags ?? []).includes('core')).sort((a, b) => a.id - b.id)
  const fresh = all.filter(m => !(m.agent_tags ?? []).includes('core')).slice(-recent)
  if (!core.length && !fresh.length) return ''
  const coreText = core.length ? `
HER VOICE — Mandi's core rules, most important first. Write like this:
${core.map(l => `${l.title} ${l.body.replace(/\s*\([^()]*(#\d+|voice_|From:)[^()]*\)\s*$/, '')}`).join('\n')}` : ''
  const freshText = fresh.length ? `
Recent lessons from her edits (lighter weight; the core rules win any conflict):
${fresh.map(l => `• ${l.title}`).join('\n')}` : ''
  return `${coreText}${freshText}`
}

export function updateMemory(id: number, updates: Partial<Memory>): Memory | null {
  const db = readDb()
  if (!db.memories) return null
  const idx = db.memories.findIndex(m => m.id === id)
  if (idx === -1) return null
  db.memories[idx] = { ...db.memories[idx], ...updates, id, updated_at: new Date().toISOString() }
  writeDb(db)
  return db.memories[idx]
}

export function deleteMemory(id: number): boolean {
  const db = readDb()
  if (!db.memories) return false
  const before = db.memories.length
  db.memories = db.memories.filter(m => m.id !== id)
  writeDb(db)
  return db.memories.length < before
}

/** Returns memories relevant to a given agent role as an injectable string */
export function getMemoryContext(agentRole?: string): string {
  const db = readDb()
  const mems = (db.memories ?? []).filter(m =>
    !m.retired_at && (!agentRole || m.agent_tags.length === 0 || m.agent_tags.includes(agentRole))
  )
  const audiences = getAllAudiences()
  const audienceBlock = audiences.length
    ? '\n\nAUDIENCE LIBRARY (who each account serves — advise with her in mind):\n' +
      audiences.map(a => `${a.emoji} ${a.name}: ${a.snapshot}. Pains: ${a.pains.slice(0, 3).join('; ')}. Wants: ${a.desires.slice(0, 2).join('; ')}`).join('\n')
    : ''
  if (!mems.length && !audienceBlock) return ''
  return (mems.length ? '\n\nMANDI\'S MEMORY (facts, decisions, patterns you must know):\n' +
    mems.map(m => `[${m.category.toUpperCase()}] ${m.title}: ${m.body}`).join('\n') : '') + audienceBlock
}

// Keep parseRow as a no-op for API compatibility
export function parseRow(row: ContentPiece): ContentPiece { return row }
export type ContentPieceRowType = ContentPiece

// ── Projects CRUD ─────────────────────────────────────────────────────────────

export function getAllProjects(status?: string): Project[] {
  const db = readDb()
  const items = (db.projects ?? [])
  const filtered = status ? items.filter(p => p.status === status) : items
  // Manual priority order first (lower sort_order = higher priority); unset sinks
  // to the bottom, then newest. This is what the Commander reads as "current focus".
  return [...filtered].sort((a, b) =>
    (a.sort_order ?? Number.MAX_SAFE_INTEGER) - (b.sort_order ?? Number.MAX_SAFE_INTEGER)
    || new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
}

export function createProject(data: Partial<Project>): Project {
  const db = readDb()
  if (!db.projects) db.projects = []
  if (!db.next_project_id) db.next_project_id = (db.projects.length || 0) + 1
  const now = new Date().toISOString()
  const p: Project = {
    id: db.next_project_id++,
    name: data.name ?? 'Untitled Project',
    description: data.description ?? '',
    status: data.status ?? 'active',
    priority: data.priority ?? 'medium',
    label: data.label ?? 'general',
    deadline: data.deadline ?? null,
    next_action: data.next_action ?? '',
    notes: data.notes ?? '',
    assistant: data.assistant ?? 'strategist',
    progress: data.progress ?? 0,
    created_at: now,
    updated_at: now,
  }
  db.projects.push(p)
  writeDb(db)
  return p
}

export function updateProject(id: number, updates: Partial<Project>): Project | null {
  const db = readDb()
  if (!db.projects) return null
  const idx = db.projects.findIndex(p => p.id === id)
  if (idx === -1) return null
  db.projects[idx] = { ...db.projects[idx], ...updates, id, updated_at: new Date().toISOString() }
  writeDb(db)
  return db.projects[idx]
}

export function deleteProject(id: number): boolean {
  const db = readDb()
  if (!db.projects) return false
  const before = db.projects.length
  db.projects = db.projects.filter(p => p.id !== id)
  writeDb(db)
  return db.projects.length < before
}

// ── Tasks CRUD ────────────────────────────────────────────────────────────────

export function getAllTasks(status?: string): Task[] {
  const db = readDb()
  const items = (db.tasks ?? [])
  return status ? items.filter(t => t.status === status) : items
}

export function createTask(data: Partial<Task>): Task {
  const db = readDb()
  if (!db.tasks) db.tasks = []
  if (!db.next_task_id) db.next_task_id = (db.tasks.length || 0) + 1
  const now = new Date().toISOString()
  const t: Task = {
    id: db.next_task_id++,
    title: data.title ?? 'Untitled Task',
    notes: data.notes ?? '',
    status: data.status ?? 'today',
    priority: data.priority ?? 'medium',
    energy: data.energy ?? 'medium',
    project_id: data.project_id ?? null,
    recurring: data.recurring ?? false,
    due_date: data.due_date ?? null,
    created_at: now,
    updated_at: now,
  }
  db.tasks.push(t)
  writeDb(db)
  return t
}

export function updateTask(id: number, updates: Partial<Task>): Task | null {
  const db = readDb()
  if (!db.tasks) return null
  const idx = db.tasks.findIndex(t => t.id === id)
  if (idx === -1) return null
  db.tasks[idx] = { ...db.tasks[idx], ...updates, id, updated_at: new Date().toISOString() }
  writeDb(db)
  return db.tasks[idx]
}

export function deleteTask(id: number): boolean {
  const db = readDb()
  if (!db.tasks) return false
  const before = db.tasks.length
  db.tasks = db.tasks.filter(t => t.id !== id)
  writeDb(db)
  return db.tasks.length < before
}

// ── Notes CRUD ────────────────────────────────────────────────────────────────

export function getAllNotes(category?: string, search?: string): Note[] {
  const db = readDb()
  let items = (db.notes ?? [])
  if (category) items = items.filter(n => n.category === category)
  if (search) {
    const q = search.toLowerCase()
    items = items.filter(n => n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q) || n.tags.some(t => t.toLowerCase().includes(q)))
  }
  return items.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
}

export function createNote(data: Partial<Note>): Note {
  const db = readDb()
  if (!db.notes) db.notes = []
  if (!db.next_note_id) db.next_note_id = (db.notes.length || 0) + 1
  const now = new Date().toISOString()
  const n: Note = {
    id: db.next_note_id++,
    title: data.title ?? 'Untitled',
    body: data.body ?? '',
    category: data.category ?? 'idea',
    source: data.source ?? 'mine',
    tags: data.tags ?? [],
    pinned: data.pinned ?? false,
    created_at: now,
    updated_at: now,
  }
  db.notes.push(n)
  writeDb(db)
  return n
}

// --- Activity feed (the spine) ---
const ACTIVITY_CAP = 600   // keep the most recent N events; old ones roll off
export function logActivity(data: { type: string; title: string; detail?: string; icon?: string; source?: string; account_id?: string | null; content_id?: number | null; media_url?: string | null }): ActivityEvent | null {
  try {
    const db = readDb()
    if (!db.activity) db.activity = []
    if (!db.next_activity_id) db.next_activity_id = 1
    const ev: ActivityEvent = {
      id: db.next_activity_id++,
      ts: new Date().toISOString(),
      type: data.type,
      title: data.title,
      detail: data.detail,
      icon: data.icon,
      source: data.source,
      account_id: data.account_id ?? null,
      content_id: data.content_id ?? null,
      media_url: data.media_url ?? null,
    }
    db.activity.push(ev)
    if (db.activity.length > ACTIVITY_CAP) db.activity = db.activity.slice(-ACTIVITY_CAP)
    writeDb(db)
    return ev
  } catch { return null }   // logging must never break the action it's recording
}

// Newest-first slice of the feed.
export function getRecentActivity(limit = 50): ActivityEvent[] {
  const db = readDb()
  return (db.activity ?? []).slice(-limit).reverse()
}

// ── "Your Move" completions — durable so a checked-off task never comes back ──
// The Commander regenerates its brief with fresh wording each time, so we can't
// rely on matching titles; we keep the DONE texts and the generator both excludes
// them and is told never to re-suggest them.
export function getCommanderDone(): string[] {
  return readDb().commander_done ?? []
}
export function addCommanderDone(text: string): string[] {
  const db = readDb()
  if (!db.commander_done) db.commander_done = []
  const t = (text || '').trim()
  if (t && !db.commander_done.includes(t)) {
    db.commander_done.push(t)
    if (db.commander_done.length > 120) db.commander_done = db.commander_done.slice(-120)
    writeDb(db)
  }
  return db.commander_done
}
export function removeCommanderDone(text: string): string[] {
  const db = readDb()
  const t = (text || '').trim()
  if (db.commander_done && t) { db.commander_done = db.commander_done.filter(x => x !== t); writeDb(db) }
  return db.commander_done ?? []
}

export function updateNote(id: number, updates: Partial<Note>): Note | null {
  const db = readDb()
  if (!db.notes) return null
  const idx = db.notes.findIndex(n => n.id === id)
  if (idx === -1) return null
  db.notes[idx] = { ...db.notes[idx], ...updates, id, updated_at: new Date().toISOString() }
  writeDb(db)
  return db.notes[idx]
}

export function deleteNote(id: number): boolean {
  const db = readDb()
  if (!db.notes) return false
  const before = db.notes.length
  db.notes = db.notes.filter(n => n.id !== id)
  writeDb(db)
  return db.notes.length < before
}

// ── Vision CRUD ───────────────────────────────────────────────────────────────

export function getAllVision(): VisionEntry[] {
  const db = readDb()
  return (db.vision ?? []).sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
}

export function upsertVision(type: VisionType, content: string): VisionEntry {
  const db = readDb()
  if (!db.vision) db.vision = []
  if (!db.next_vision_id) db.next_vision_id = (db.vision.length || 0) + 1
  const now = new Date().toISOString()
  const existing = db.vision.find(v => v.type === type)
  if (existing) {
    existing.content = content
    existing.updated_at = now
    writeDb(db)
    return existing
  }
  const v: VisionEntry = { id: db.next_vision_id++, type, content, created_at: now, updated_at: now }
  db.vision.push(v)
  writeDb(db)
  return v
}

// ── Daily Command ─────────────────────────────────────────────────────────────

export function getDailyCommand(date: string): DailyCommand {
  const db = readDb()
  if (!db.daily_commands) db.daily_commands = []
  const existing = db.daily_commands.find(d => d.date === date)
  return existing ?? { date, top3: ['', '', ''], energy: '', notes: '', updated_at: new Date().toISOString() }
}

export function saveDailyCommand(data: DailyCommand): DailyCommand {
  const db = readDb()
  if (!db.daily_commands) db.daily_commands = []
  const idx = db.daily_commands.findIndex(d => d.date === data.date)
  const updated = { ...data, updated_at: new Date().toISOString() }
  if (idx === -1) db.daily_commands.push(updated)
  else db.daily_commands[idx] = updated
  writeDb(db)
  return updated
}

// ── Brand Accounts ─────────────────────────────────────────────────────────────

// ── Goals CRUD ────────────────────────────────────────────────────────────────

export function getAllGoals(): Goal[] {
  const db = readDb()
  return db.goals ?? []
}

export function createGoal(data: Partial<Goal>): Goal {
  const db = readDb()
  if (!db.goals) { db.goals = []; db.next_goal_id = 1 }
  const now = new Date().toISOString()
  const g: Goal = {
    id: db.next_goal_id++,
    title: data.title ?? 'Untitled goal',
    account_id: data.account_id ?? null,
    target_per_week: data.target_per_week ?? 3,
    deadline: data.deadline ?? null,
    notes: data.notes ?? '',
    active: data.active ?? true,
    signup_tag: data.signup_tag ?? null,
    signup_target: data.signup_target ?? null,
    signups_manual: data.signups_manual ?? null,
    created_at: now,
    updated_at: now,
  }
  db.goals.push(g)
  writeDb(db)
  return g
}

export function updateGoal(id: number, updates: Partial<Goal>): Goal | null {
  const db = readDb()
  if (!db.goals) return null
  const idx = db.goals.findIndex(g => g.id === id)
  if (idx === -1) return null
  db.goals[idx] = { ...db.goals[idx], ...updates, id, updated_at: new Date().toISOString() }
  writeDb(db)
  return db.goals[idx]
}

export function deleteGoal(id: number): boolean {
  const db = readDb()
  if (!db.goals) return false
  const before = db.goals.length
  db.goals = db.goals.filter(g => g.id !== id)
  writeDb(db)
  return db.goals.length < before
}

// ── Watch accounts (external audit) CRUD ─────────────────────────────────────

export function getAllWatchAccounts(): WatchAccount[] {
  const db = readDb()
  return db.watch_accounts ?? []
}

export function createWatchAccount(data: Partial<WatchAccount>): WatchAccount {
  const db = readDb()
  if (!db.watch_accounts) { db.watch_accounts = []; db.next_watch_id = 1 }
  const now = new Date().toISOString()
  const w: WatchAccount = {
    id: db.next_watch_id++,
    handle: data.handle ?? '',
    platform: data.platform ?? 'Instagram',
    niche: data.niche ?? '',
    why_watching: data.why_watching ?? '',
    formats: data.formats ?? [],
    buzzwords: data.buzzwords ?? [],
    keywords: data.keywords ?? [],
    notes: data.notes ?? '',
    created_at: now,
    updated_at: now,
  }
  db.watch_accounts.push(w)
  writeDb(db)
  return w
}

export function updateWatchAccount(id: number, updates: Partial<WatchAccount>): WatchAccount | null {
  const db = readDb()
  if (!db.watch_accounts) return null
  const idx = db.watch_accounts.findIndex(w => w.id === id)
  if (idx === -1) return null
  db.watch_accounts[idx] = { ...db.watch_accounts[idx], ...updates, id, updated_at: new Date().toISOString() }
  writeDb(db)
  return db.watch_accounts[idx]
}

export function deleteWatchAccount(id: number): boolean {
  const db = readDb()
  if (!db.watch_accounts) return false
  const before = db.watch_accounts.length
  db.watch_accounts = db.watch_accounts.filter(w => w.id !== id)
  writeDb(db)
  return db.watch_accounts.length < before
}

// ── Calendar events CRUD ──────────────────────────────────────────────────────

export function getAllEvents(): CalendarEvent[] {
  const db = readDb()
  return db.events ?? []
}

export function createEvent(data: Partial<CalendarEvent>): CalendarEvent {
  const db = readDb()
  if (!db.events) { db.events = []; db.next_event_id = 1 }
  const now = new Date().toISOString()
  const ev: CalendarEvent = {
    id: db.next_event_id++,
    date: data.date ?? now.split('T')[0],
    time: data.time ?? '',
    end_date: data.end_date && data.end_date > (data.date ?? '') ? data.end_date : null,
    away: data.away === true,
    title: data.title ?? 'Untitled event',
    kind: data.kind ?? 'other',
    notes: data.notes ?? '',
    account_id: data.account_id ?? null,
    created_at: now,
    updated_at: now,
  }
  db.events.push(ev)
  writeDb(db)
  return ev
}

export function updateEvent(id: number, updates: Partial<CalendarEvent>): CalendarEvent | null {
  const db = readDb()
  if (!db.events) return null
  const idx = db.events.findIndex(e => e.id === id)
  if (idx === -1) return null
  db.events[idx] = { ...db.events[idx], ...updates, id, updated_at: new Date().toISOString() }
  writeDb(db)
  return db.events[idx]
}

export function deleteEvent(id: number): boolean {
  const db = readDb()
  if (!db.events) return false
  const before = db.events.length
  db.events = db.events.filter(e => e.id !== id)
  writeDb(db)
  return db.events.length < before
}

// ── Audiences CRUD ────────────────────────────────────────────────────────────

export function getAllAudiences(): Audience[] {
  const db = readDb()
  return db.audiences ?? []
}

export function upsertAudience(data: Partial<Audience> & { id: string }): Audience {
  const db = readDb()
  if (!db.audiences) db.audiences = []
  const now = new Date().toISOString()
  const idx = db.audiences.findIndex(a => a.id === data.id)
  if (idx >= 0) {
    db.audiences[idx] = { ...db.audiences[idx], ...data, updated_at: now }
    writeDb(db)
    return db.audiences[idx]
  }
  const a: Audience = {
    id: data.id, name: data.name ?? 'Unnamed', emoji: data.emoji ?? '👤', snapshot: data.snapshot ?? '',
    life_stage: data.life_stage ?? '', tuesday_reality: data.tuesday_reality ?? '',
    pains: data.pains ?? [], pain_side_effects: data.pain_side_effects ?? [], desires: data.desires ?? [],
    exact_language: data.exact_language ?? [], trending_phrases: data.trending_phrases ?? [],
    objections: data.objections ?? [], buying_triggers: data.buying_triggers ?? [],
    watering_holes: data.watering_holes ?? [], tried_already: data.tried_already ?? [],
    notes: data.notes ?? '', created_at: now, updated_at: now,
  }
  db.audiences.push(a)
  writeDb(db)
  return a
}

export function deleteAudience(id: string): boolean {
  const db = readDb()
  if (!db.audiences) return false
  const before = db.audiences.length
  db.audiences = db.audiences.filter(a => a.id !== id)
  // unlink any accounts pointing at it
  db.brand_accounts?.forEach(acc => { if (acc.audience_id === id) acc.audience_id = null })
  writeDb(db)
  return db.audiences.length < before
}

/** Full persona context for an account's linked audience — write TO her. */
export function getAudienceContext(audienceId?: string | null): string {
  if (!audienceId) return ''
  const a = getAllAudiences().find(x => x.id === audienceId)
  if (!a) return ''
  return `
THE AUDIENCE — write directly TO this one woman (${a.emoji} ${a.name}):
${a.snapshot}${a.life_stage ? ` · ${a.life_stage}` : ''}
Her Tuesday reality: ${a.tuesday_reality}
Her pains (her words): ${a.pains.join('; ')}
What the pain COSTS her: ${a.pain_side_effects.join('; ')}
What she secretly wants: ${a.desires.join('; ')}
HER exact language — mirror these words: ${a.exact_language.join(' · ')}
Phrases trending with her right now: ${a.trending_phrases.join(' · ')}
Her objections: ${a.objections.join('; ')}
What actually moves her to act: ${a.buying_triggers.join('; ')}
She's already tried (and it failed her): ${a.tried_already.join('; ')}
If ${a.name} wouldn't stop scrolling for it, it fails.`.trim()
}

/** One-line audience summary per account — for compact roster listings. */
export function audienceLine(audienceId?: string | null): string {
  if (!audienceId) return ''
  const a = getAllAudiences().find(x => x.id === audienceId)
  if (!a) return ''
  return `Audience: ${a.name} — ${a.snapshot}. Top pains: ${a.pains.slice(0, 2).join('; ')}`
}

/** Lore recall: her most relevant past stories/captures for a given topic.
 *  Injected into authorship generators so content can weave in real references
 *  from her life — the difference between on-brand and authentically HERS.
 *  Private (processing/growth) notes are never surfaced. */
export function getLoreContext(input: string, limit = 3): string {
  if (!input?.trim()) return ''
  const notes = getAllNotes().filter(n =>
    !(n.tags ?? []).includes('private') &&
    !(n.tags ?? []).includes('conversation') &&
    ((n.tags ?? []).some(t => ['story', 'raw-capture', 'media-story', 'free-write'].includes(t)))
  )
  if (!notes.length) return ''
  const stop = new Set(['the', 'and', 'for', 'that', 'this', 'with', 'you', 'your', 'she', 'her', 'his', 'was', 'are', 'have', 'has', 'not', 'but', 'its', 'about', 'from', 'when', 'what', 'how', 'why', 'into', 'out', 'all', 'can', 'will', 'just', 'like', 'one', 'get', 'them', 'they'])
  const words = [...new Set(String(input).toLowerCase().match(/[a-z]{3,}/g) ?? [])].filter(w => !stop.has(w))
  if (!words.length) return ''
  const scored = notes.map(n => {
    const hay = `${n.title} ${n.body}`.toLowerCase()
    const score = words.reduce((s2, w) => s2 + (hay.includes(w) ? 1 : 0), 0)
    return { n, score }
  }).filter(x => x.score >= 2).sort((a, b) => b.score - a.score).slice(0, limit)
  if (!scored.length) return ''
  return `
HER PAST STORIES (real moments from her life relevant to this topic — you MAY weave a one-line reference in when it makes the piece more human and specific; NEVER force it, never retell the whole thing):
${scored.map(({ n }) => `- ${n.title.replace(/^[^a-zA-Z0-9]*\s*/, '')}: ${n.body.slice(0, 220).replace(/\n+/g, ' ')}`).join('\n')}`.trim()
}

/** Aggregated trend context from watched external accounts — injected into generators */
export function getWatchContext(): string {
  const watched = getAllWatchAccounts()
  if (!watched.length) return ''
  const buzz = [...new Set(watched.flatMap(w => w.buzzwords))].slice(0, 40)
  const keys = [...new Set(watched.flatMap(w => w.keywords))].slice(0, 40)
  const fmts = [...new Set(watched.flatMap(w => w.formats))].slice(0, 20)
  return `
TREND INTELLIGENCE (from ${watched.length} tracked winning accounts in our niches):
${fmts.length ? `Formats that are winning: ${fmts.join('; ')}` : ''}
${buzz.length ? `Buzzwords/phrases to weave in naturally: ${buzz.join(', ')}` : ''}
${keys.length ? `Keywords for discovery: ${keys.join(', ')}` : ''}
Mimic the FORMATTING patterns of these winners. Never copy their content.`
}

export function deleteBrandAccount(id: string): boolean {
  const db = readDb()
  if (!db.brand_accounts) return false
  const before = db.brand_accounts.length
  db.brand_accounts = db.brand_accounts.filter(a => a.id !== id)
  writeDb(db)
  return db.brand_accounts.length < before
}

export function getAllBrandAccounts(): BrandAccount[] {
  const db = readDb()
  if (!db.brand_accounts) db.brand_accounts = defaultDb().brand_accounts
  return db.brand_accounts
}

export function getBrandAccount(id: string): BrandAccount | null {
  return getAllBrandAccounts().find(a => a.id === id) ?? null
}

export function upsertBrandAccount(data: Partial<BrandAccount> & { id: string }): BrandAccount {
  const db = readDb()
  if (!db.brand_accounts) db.brand_accounts = defaultDb().brand_accounts
  const idx = db.brand_accounts.findIndex(a => a.id === data.id)
  if (idx !== -1) {
    db.brand_accounts[idx] = { ...db.brand_accounts[idx], ...data }
    writeDb(db)
    return db.brand_accounts[idx]
  }
  const newAccount = { ...data } as BrandAccount
  db.brand_accounts.push(newAccount)
  writeDb(db)
  return newAccount
}

// ── Avatar CRUD ────────────────────────────────────────────────────────────────

export function getAllAvatars(): AvatarRecord[] {
  const db = readDb()
  return db.avatars ?? []
}

export function upsertAvatar(data: Partial<AvatarRecord> & { id: string }): AvatarRecord {
  const db = readDb()
  if (!db.avatars) db.avatars = defaultDb().avatars
  const now = new Date().toISOString()
  const idx = db.avatars.findIndex(a => a.id === data.id)
  if (idx !== -1) {
    db.avatars[idx] = { ...db.avatars[idx], ...data, updated_at: now }
    writeDb(db)
    return db.avatars[idx]
  }
  const newAvatar: AvatarRecord = {
    id: data.id,
    name: data.name ?? 'New Avatar',
    emoji: data.emoji ?? '🤖',
    tagline: data.tagline ?? '',
    niche: data.niche ?? '',
    personality: data.personality ?? '',
    voiceStyle: data.voiceStyle ?? '',
    targetAudience: data.targetAudience ?? '',
    instagramHandle: data.instagramHandle ?? '',
    primaryPlatform: data.primaryPlatform ?? 'Instagram',
    accentColor: data.accentColor ?? '#E8448A',
    bgColor: data.bgColor ?? '#F3E8F4',
    systemPrompt: data.systemPrompt ?? '',
    hookFormulas: data.hookFormulas ?? [],
    ctaTemplate: data.ctaTemplate ?? '',
    heygen_photo_id: data.heygen_photo_id ?? '',
    elevenlabs_voice_id: data.elevenlabs_voice_id ?? '',
    created_at: now,
    updated_at: now,
  }
  db.avatars.push(newAvatar)
  writeDb(db)
  return newAvatar
}

export function deleteAvatar(id: string): boolean {
  const db = readDb()
  const before = db.avatars?.length ?? 0
  db.avatars = (db.avatars ?? []).filter(a => a.id !== id)
  if (db.avatars.length !== before) { writeDb(db); return true }
  return false
}

// ── Research briefs (daily must-reads + per-account digs) ─────────────────────

export function getResearchBriefs(kind?: 'daily' | 'dig', limit = 20): ResearchBrief[] {
  const db = readDb()
  const all = (db.research_briefs ?? []).filter(b => !kind || b.kind === kind)
  return all.sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, limit)
}

export function getTodaysBrief(): ResearchBrief | null {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' })
  return getResearchBriefs('daily', 5).find(b => b.date === today) ?? null
}

export function getResearchBrief(id: number): ResearchBrief | null {
  return (readDb().research_briefs ?? []).find(b => b.id === id) ?? null
}

export function setResearchBriefNote(id: number, noteId: number): void {
  const db = readDb()
  const b = (db.research_briefs ?? []).find(x => x.id === id)
  if (!b) return
  b.note_id = noteId
  writeDb(db)
}

export function saveResearchBrief(data: Omit<ResearchBrief, 'id' | 'created_at'>): ResearchBrief {
  const db = readDb()
  if (!db.research_briefs) db.research_briefs = []
  const id = db.next_research_id ?? 1
  db.next_research_id = id + 1
  const brief: ResearchBrief = { ...data, id, created_at: new Date().toISOString() }
  db.research_briefs.push(brief)
  // keep the archive lean — every daily brief is also filed as a Note, which is the permanent copy
  if (db.research_briefs.length > 200) db.research_briefs = db.research_briefs.slice(-200)
  writeDb(db)
  return brief
}

// ── LINES — the calm, text-first idea feed ───────────────────────────────────
// Active = not used and not dismissed. The feed shows active, newest first.
export function getLines(opts?: { accountId?: string; includeInactive?: boolean }): Line[] {
  const db = readDb()
  let rows = db.lines ?? []
  if (opts?.accountId) rows = rows.filter(l => l.account_id === opts.accountId)
  if (!opts?.includeInactive) rows = rows.filter(l => !l.used && !l.dismissed)
  return rows.slice().sort((a, b) => b.created_at.localeCompare(a.created_at))
}

export function countActiveLines(accountId: string): number {
  return getLines({ accountId }).length
}

// Recent line TEXTS (active or not) so the generator never repeats itself.
export function getRecentLineTexts(accountId: string, limit = 40): string[] {
  const db = readDb()
  return (db.lines ?? [])
    .filter(l => l.account_id === accountId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, limit)
    .map(l => l.line)
}

export function createLine(data: Omit<Line, 'id' | 'created_at'>): Line {
  const db = readDb()
  if (!db.lines) db.lines = []
  const id = db.next_line_id ?? 1
  db.next_line_id = id + 1
  const line: Line = { ...data, id, created_at: new Date().toISOString() }
  db.lines.push(line)
  // keep the store lean — 400 lines across all accounts is plenty of history
  if (db.lines.length > 400) db.lines = db.lines.slice(-400)
  writeDb(db)
  return line
}

export function updateLine(id: number, patch: Partial<Pick<Line, 'used' | 'dismissed'>>): Line | null {
  const db = readDb()
  const row = (db.lines ?? []).find(l => l.id === id)
  if (!row) return null
  Object.assign(row, patch)
  writeDb(db)
  return row
}

// ── INBOX BRIEF — triaged "what needs you" for the morning Brief ──────────────
export function getInbox(): InboxBrief | null {
  const db = readDb()
  return db.inbox ?? null
}

export function setInbox(brief: InboxBrief): InboxBrief {
  const db = readDb()
  db.inbox = brief
  writeDb(db)
  return brief
}

// ── MEDIA MEMORY — descriptions/tags per dropped file (for search + matching) ──
export function getAllMediaMeta(): Record<string, MediaMeta> {
  const db = readDb()
  return db.media_meta ?? {}
}

export function getMediaMeta(key: string): MediaMeta | null {
  const db = readDb()
  return (db.media_meta ?? {})[key] ?? null
}

export function setMediaMeta(key: string, data: Omit<MediaMeta, 'key' | 'described_at'>): MediaMeta {
  const db = readDb()
  if (!db.media_meta) db.media_meta = {}
  const meta: MediaMeta = { key, ...data, described_at: new Date().toISOString() }
  db.media_meta[key] = meta
  writeDb(db)
  return meta
}

// ── TREND AUDIO — today's fresh trending-sound pick for the Quick Post pulse ──
// RISE's current primary order (what the Brief line orbits). Defaults to the Reset —
// the engine of the 90-day plan. Settable so the focus can move.
export function getFocusProductId(): string { return readDb().focus_product_id || 'reset' }
export function setFocusProductId(id: string): void { const db = readDb(); db.focus_product_id = id; writeDb(db) }
export function getBriefLine(): { date: string; product_id: string; line: string } | null { return readDb().brief_line ?? null }
export function setBriefLine(data: { product_id: string; line: string }): void {
  const db = readDb()
  db.brief_line = { date: new Date().toISOString().slice(0, 10), product_id: data.product_id, line: data.line }
  writeDb(db)
}

export function getTrendAudio(): { audio: string; format: string; sounds?: string[]; suggestions?: TrendSuggestion[]; when: string } | null {
  const db = readDb()
  return db.trend_audio ?? null
}
export function setTrendAudio(data: { audio: string; format: string; sounds?: string[]; suggestions?: TrendSuggestion[] }): void {
  const db = readDb()
  const when = new Date().toISOString()
  db.trend_audio = { ...data, when }
  // A8: keep every sound with its source and date, not just the latest pull.
  const hist = db.trend_audio_history ?? []
  for (const s of data.suggestions ?? []) hist.push({ ...s, checked_at: s.checked_at ?? when })
  db.trend_audio_history = hist.slice(-300)
  writeDb(db)
}

// ── HEADLINES — every pulled headline is auto-archived (searchable in Media › News
//    by pull date), and any she flags becomes a "read later" item. One store. ──────
export type SavedHeadline = { id: number; headline: string; outlet?: string; url: string; why?: string; read?: boolean; read_later?: boolean; pulled_at?: string; created_at: string }

type HeadlineQuery = { readLaterOnly?: boolean; from?: string; to?: string; q?: string }
export function getSavedHeadlines(opts: HeadlineQuery = {}): SavedHeadline[] {
  const db = readDb()
  let items = [...(db.saved_headlines ?? [])]
  if (opts.readLaterOnly) items = items.filter(h => h.read_later)
  const when = (h: SavedHeadline) => h.pulled_at ?? h.created_at ?? ''
  if (opts.from) items = items.filter(h => when(h) >= opts.from!)
  if (opts.to) items = items.filter(h => when(h) <= opts.to! + 'T23:59:59.999Z')
  if (opts.q) { const q = opts.q.toLowerCase(); items = items.filter(h => (h.headline + ' ' + (h.outlet ?? '') + ' ' + (h.why ?? '')).toLowerCase().includes(q)) }
  return items.sort((a, b) => when(b).localeCompare(when(a)))
}

// Archive a whole pulled batch — so links are never lost (tokens were spent pulling
// them). New urls get stored; a url we've seen just has its pulled_at refreshed.
export function archiveHeadlines(items: { headline: string; url: string; outlet?: string; why?: string }[]): number {
  const db = readDb()
  if (!db.saved_headlines) db.saved_headlines = []
  if (!db.next_headline_id) db.next_headline_id = 1
  const now = new Date().toISOString()
  let n = 0
  for (const it of items) {
    if (!it?.url || !it?.headline) continue
    const existing = db.saved_headlines.find(h => h.url === it.url)
    if (existing) { existing.pulled_at = now }
    else { db.saved_headlines.push({ id: db.next_headline_id++, headline: it.headline, url: it.url, outlet: it.outlet, why: it.why, read: false, read_later: false, pulled_at: now, created_at: now }); n++ }
  }
  writeDb(db)
  return n
}

// Flag one as "read later" — upsert by url (it's usually already archived from a pull).
export function addSavedHeadline(data: { headline: string; url: string; outlet?: string; why?: string }): SavedHeadline {
  const db = readDb()
  if (!db.saved_headlines) db.saved_headlines = []
  const existing = db.saved_headlines.find(h => h.url === data.url)
  if (existing) { existing.read_later = true; writeDb(db); return existing }
  if (!db.next_headline_id) db.next_headline_id = 1
  const now = new Date().toISOString()
  const h: SavedHeadline = { id: db.next_headline_id++, headline: data.headline, url: data.url, outlet: data.outlet, why: data.why, read: false, read_later: true, pulled_at: now, created_at: now }
  db.saved_headlines.push(h)
  writeDb(db)
  return h
}
export function updateSavedHeadline(id: number, patch: Partial<SavedHeadline>): SavedHeadline | null {
  const db = readDb()
  const h = (db.saved_headlines ?? []).find(x => x.id === id)
  if (!h) return null
  Object.assign(h, patch, { id: h.id, created_at: h.created_at })
  writeDb(db)
  return h
}
export function deleteSavedHeadline(id: number): boolean {
  const db = readDb()
  const before = (db.saved_headlines ?? []).length
  db.saved_headlines = (db.saved_headlines ?? []).filter(x => x.id !== id)
  writeDb(db)
  return db.saved_headlines.length < before
}

// ── ONE-TIME: remap brand-account ids so they match handles ───────────────────
// Backs up the whole db first (reversible), renames each account's id via `map`,
// then rewrites every `account_id` reference across ALL collections in a single
// pass (map lookup → collision-safe even when an id is both a source and a target).
// Copies the live db.json next to itself before any data migration. Returns the backup path.
export function backupDb(label: string): string {
  const db = readDb()
  const ts = new Date().toISOString().replace(/[:.]/g, '-')
  const backup = path.join(DB_DIR, `db.backup.${label}.${ts}.json`)
  fs.writeFileSync(backup, JSON.stringify(db, null, 2))
  return backup
}

export function remapAccountIds(map: Record<string, string>): { backup: string; counts: Record<string, number> } {
  const db = readDb()
  const ts = new Date().toISOString().replace(/[:.]/g, '-')
  const backup = path.join(DB_DIR, `db.backup.${ts}.json`)
  fs.writeFileSync(backup, JSON.stringify(db, null, 2))

  const counts: Record<string, number> = {}
  const bump = (k: string) => { counts[k] = (counts[k] ?? 0) + 1 }

  // 1) the accounts' own ids
  for (const a of (db.brand_accounts ?? [])) {
    if (a.id in map) { a.id = map[a.id]; bump('accounts') }
  }
  // 2) every array item carrying a string account_id (posts, goals, events, lines,
  //    activity, …). Keyed on the exact field name, so ghl_account_ids / audience_id
  //    / avatar_id are left untouched.
  for (const [key, val] of Object.entries(db as Record<string, unknown>)) {
    if (!Array.isArray(val)) continue
    for (const item of val) {
      if (item && typeof item === 'object') {
        const rec = item as Record<string, unknown>
        if (typeof rec.account_id === 'string' && rec.account_id in map) { rec.account_id = map[rec.account_id]; bump(key) }
      }
    }
  }
  writeDb(db)
  return { backup, counts }
}

// ── PODCAST SCHEDULER — availability + guest bookings ────────────────────────
export function getPodcastSchedule(): PodcastSchedule {
  const db = readDb()
  return db.podcast_schedule ?? { weekly: [], booked: [] }
}
export function setPodcastWeekly(weekly: PodcastSlot[], from?: string): PodcastSchedule {
  const db = readDb()
  const cur = db.podcast_schedule ?? { weekly: [], booked: [] }
  db.podcast_schedule = { ...cur, weekly, from: from !== undefined ? from : cur.from }
  writeDb(db)
  return db.podcast_schedule
}
export function addPodcastBooking(data: Omit<PodcastBooking, 'id' | 'created_at'>): { booking?: PodcastBooking; error?: string } {
  const db = readDb()
  const sched = db.podcast_schedule ?? { weekly: [], booked: [] }
  if (sched.booked.some(b => b.date === data.date && b.time === data.time)) {
    return { error: 'That slot was just taken — please pick another date.' }
  }
  const booking: PodcastBooking = { ...data, id: Math.random().toString(36).slice(2, 10), created_at: new Date().toISOString() }
  sched.booked.push(booking)
  db.podcast_schedule = sched
  writeDb(db)
  return { booking }
}

// Patch a booking. A new date/time must be a free slot.
export function updatePodcastBooking(id: string, patch: Partial<PodcastBooking>): { booking?: PodcastBooking; error?: string } {
  const db = readDb()
  const sched = db.podcast_schedule ?? { weekly: [], booked: [] }
  const b = sched.booked.find(x => x.id === id)
  if (!b) return { error: 'booking not found' }
  const date = patch.date ?? b.date, time = patch.time ?? b.time
  if ((date !== b.date || time !== b.time) && sched.booked.some(x => x.id !== id && x.date === date && x.time === time)) {
    return { error: 'That slot is already booked.' }
  }
  Object.assign(b, patch, { id: b.id, created_at: b.created_at })
  db.podcast_schedule = sched
  writeDb(db)
  return { booking: b }
}
export function addGuestComm(guestId: string, comm: Omit<GuestComm, 'id' | 'at'> & { at?: string }): PodcastGuest | null {
  const db = readDb()
  const g = (db.podcast_guests ?? []).find(x => x.id === guestId)
  if (!g) return null
  g.comms = [...(g.comms ?? []), { ...comm, id: Math.random().toString(36).slice(2, 10), at: comm.at ?? new Date().toISOString() }]
  g.updated_at = new Date().toISOString()
  writeDb(db)
  return g
}
export function removePodcastBooking(id: string): boolean {
  const db = readDb()
  const sched = db.podcast_schedule ?? { weekly: [], booked: [] }
  const before = sched.booked.length
  sched.booked = sched.booked.filter(b => b.id !== id)
  db.podcast_schedule = sched
  writeDb(db)
  return sched.booked.length < before
}

// ── WFH (Works For Her) — leads + client meeting scheduler ──
// Default availability until she sets her own on /meet/manage: Tue + Thu, 30 min.
const WFH_DEFAULT_WEEKLY: PodcastSlot[] = [
  { dow: 2, time: '10:00', end: '10:30' }, { dow: 2, time: '13:00', end: '13:30' },
  { dow: 4, time: '10:00', end: '10:30' }, { dow: 4, time: '13:00', end: '13:30' },
]
export function getWfhLeads(): WfhLead[] {
  return (readDb().wfh_leads ?? []).slice().sort((a, b) => b.created_at.localeCompare(a.created_at))
}
export function addWfhLead(data: Omit<WfhLead, 'id' | 'created_at'>): WfhLead {
  const db = readDb()
  if (!db.wfh_leads) db.wfh_leads = []
  const lead: WfhLead = { ...data, email: data.email.trim().toLowerCase(), id: Math.random().toString(36).slice(2, 10), created_at: new Date().toISOString() }
  db.wfh_leads.push(lead)
  writeDb(db)
  return lead
}
export function getWfhSchedule(): WfhSchedule {
  return readDb().wfh_schedule ?? { weekly: WFH_DEFAULT_WEEKLY, booked: [] }
}
export function setWfhWeekly(weekly: PodcastSlot[], from?: string): WfhSchedule {
  const db = readDb()
  const cur = db.wfh_schedule ?? { weekly: WFH_DEFAULT_WEEKLY, booked: [] }
  db.wfh_schedule = { ...cur, weekly, from: from !== undefined ? from : cur.from }
  writeDb(db)
  return db.wfh_schedule
}
export function addWfhBooking(data: Omit<WfhBooking, 'id' | 'created_at'>): { booking?: WfhBooking; error?: string } {
  const db = readDb()
  const sched = db.wfh_schedule ?? { weekly: WFH_DEFAULT_WEEKLY, booked: [] }
  // One Mandi: a client slot can't collide with another client or a podcast guest.
  const taken = sched.booked.some(b => b.date === data.date && b.time === data.time)
    || (db.podcast_schedule?.booked ?? []).some(b => b.date === data.date && b.time === data.time)
  if (taken) return { error: 'That time was just taken — please pick another.' }
  const booking: WfhBooking = { ...data, id: Math.random().toString(36).slice(2, 10), created_at: new Date().toISOString() }
  sched.booked.push(booking)
  db.wfh_schedule = sched
  writeDb(db)
  return { booking }
}
export function removeWfhBooking(id: string): boolean {
  const db = readDb()
  const sched = db.wfh_schedule ?? { weekly: WFH_DEFAULT_WEEKLY, booked: [] }
  const before = sched.booked.length
  sched.booked = sched.booked.filter(b => b.id !== id)
  db.wfh_schedule = sched
  writeDb(db)
  return sched.booked.length < before
}

// ── PODCAST EPISODES — the weekly show schedule (topics, scripts, references) ──
export function getPodcastEpisodes(): PodcastEpisode[] {
  const db = readDb()
  return (db.podcast_episodes ?? []).slice().sort((a, b) => a.date.localeCompare(b.date))
}
export function createPodcastEpisode(data: Partial<PodcastEpisode>): PodcastEpisode {
  const db = readDb()
  if (!db.podcast_episodes) db.podcast_episodes = []
  const ep: PodcastEpisode = {
    id: Math.random().toString(36).slice(2, 10),
    date: data.date ?? '', day: data.day ?? 'sun', time: data.time,
    title: data.title ?? 'Untitled', topic: data.topic ?? '', guest: data.guest ?? '',
    script: data.script ?? '', references: Array.isArray(data.references) ? data.references : [],
    status: data.status ?? 'planned',
    number: typeof data.number === 'number' ? data.number : undefined,
    thread: data.thread ?? '', pushback: data.pushback ?? '',
    note_id: typeof data.note_id === 'number' ? data.note_id : undefined,
    created_at: new Date().toISOString(),
  }
  db.podcast_episodes.push(ep)
  writeDb(db)
  return ep
}
export function updatePodcastEpisode(id: string, patch: Partial<PodcastEpisode>): PodcastEpisode | null {
  const db = readDb()
  const ep = (db.podcast_episodes ?? []).find(e => e.id === id)
  if (!ep) return null
  Object.assign(ep, patch, { id: ep.id, created_at: ep.created_at })
  writeDb(db)
  return ep
}
export function deletePodcastEpisode(id: string): boolean {
  const db = readDb()
  const before = (db.podcast_episodes ?? []).length
  db.podcast_episodes = (db.podcast_episodes ?? []).filter(e => e.id !== id)
  writeDb(db)
  return (db.podcast_episodes.length < before)
}

// ── PODCAST GUESTS — prospects, outreach pipeline, media folder ──
const guestSlug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'guest'
export function getPodcastGuests(): PodcastGuest[] {
  return readDb().podcast_guests ?? []
}
export function createPodcastGuest(data: Partial<PodcastGuest>): PodcastGuest {
  const db = readDb()
  if (!db.podcast_guests) db.podcast_guests = []
  const now = new Date().toISOString()
  const id = Math.random().toString(36).slice(2, 10)
  const g: PodcastGuest = {
    id, name: data.name ?? 'New guest', show: data.show ?? '', tier: data.tier ?? '', why: data.why ?? '', ask: data.ask ?? '',
    website: data.website ?? '', instagram: data.instagram ?? '', email: data.email ?? '', contact_notes: data.contact_notes ?? '',
    pitch: data.pitch ?? '', stages: data.stages ?? {}, their_show_date: data.their_show_date ?? '',
    media_folder: data.media_folder || `guests/${guestSlug(data.name ?? id)}`, notes: data.notes ?? '',
    created_at: now, updated_at: now,
  }
  db.podcast_guests.push(g)
  writeDb(db)
  return g
}
export function updatePodcastGuest(id: string, patch: Partial<PodcastGuest>): PodcastGuest | null {
  const db = readDb()
  const g = (db.podcast_guests ?? []).find(x => x.id === id)
  if (!g) return null
  Object.assign(g, patch, { id: g.id, created_at: g.created_at, updated_at: new Date().toISOString() })
  writeDb(db)
  return g
}
export function deletePodcastGuest(id: string): boolean {
  const db = readDb()
  const before = (db.podcast_guests ?? []).length
  db.podcast_guests = (db.podcast_guests ?? []).filter(x => x.id !== id)
  writeDb(db)
  return db.podcast_guests.length < before
}

// ── SITE COPY EDITOR — Mandi's in-page text edits on the public site ──
export function getSiteCopy(page: string): Record<string, string> {
  return readDb().site_copy?.[page] ?? {}
}
export function setSiteCopy(page: string, from: string, to: string): Record<string, string> {
  const db = readDb()
  if (!db.site_copy) db.site_copy = {}
  const cur = db.site_copy[page] ?? {}
  if (to === from) delete cur[from]; else cur[from] = to
  db.site_copy[page] = cur
  writeDb(db)
  return cur
}
export function resetSiteCopy(page: string): void {
  const db = readDb()
  if (db.site_copy) { delete db.site_copy[page]; writeDb(db) }
}
export function getSiteEditKeyHash(): string | undefined {
  return readDb().site_edit_key_hash
}
export function claimSiteEditKeyHash(hash: string): boolean {
  const db = readDb()
  if (db.site_edit_key_hash) return false
  db.site_edit_key_hash = hash
  writeDb(db)
  return true
}
