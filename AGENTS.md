<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# No handoff without a runner (RISE rule)

Every `openHandoff({ kind, to })` must have code that actually runs it: a case in `src/lib/agentRun.ts`
and a match in `hasRunner()` in `src/lib/handoffs.ts`. If you add a new kind or send an existing kind to a
new agent, wire the runner in the same change, and say what consumes its output. Never write UI or health
text that promises an agent "picks it up" unless that code exists. The health check flags any open handoff
with no runner as a "Gap" after one day.
