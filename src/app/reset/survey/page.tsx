import PublicSurvey from '@/components/PublicSurvey'

// The post-Reset survey. Its questions are edited in Campaigns › Surveys ("How was it?").
export default function ResetSurvey() {
  return <PublicSurvey formId="reset" />
}
