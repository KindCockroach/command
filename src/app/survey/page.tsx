import type { Metadata } from 'next'
import PublicSurvey from '@/components/PublicSurvey'

export const metadata: Metadata = { title: 'Survey · Mandi Beck' }

// Any live survey from Campaigns › Surveys: /survey?f=ID
export default async function SurveyPage({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const { f } = await searchParams
  return <PublicSurvey formId={(f || 'reset').slice(0, 60)} />
}
