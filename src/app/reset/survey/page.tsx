import type { Metadata } from 'next'
import PublicSurvey from '@/components/PublicSurvey'

export const metadata: Metadata = { title: 'The Reset Survey' }

// The post-Reset survey. Its questions are edited in Campaigns › Surveys ("How was it?").
export default function ResetSurvey() {
  return <PublicSurvey formId="reset" />
}
