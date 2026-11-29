import { NextResponse } from 'next/server'
import { JOB_TABLE, TIER_LABEL, routerSwitch } from '@/lib/router'

export const dynamic = 'force-dynamic'

// Routing R1 · read-only. The job table and whether the switch (RISE_ROUTER) is on for each
// job, for the Agents tab. Changing a row means editing lib/router.ts in a build session.
export async function GET() {
  const sw = routerSwitch()
  return NextResponse.json({
    mode: sw.mode,
    jobs: JOB_TABLE.filter(r => r.job !== 'decide').map(r => ({
      job: r.job, what: r.what, was: r.was,
      model: TIER_LABEL[r.tier], effort: r.effort,
      on: sw.jobs.includes(r.job),
    })),
  })
}
