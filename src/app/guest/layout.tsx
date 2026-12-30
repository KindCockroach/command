import type { Metadata } from 'next'

// The page itself is a client component, so its tab title lives here.
export const metadata: Metadata = { title: 'Guest Questionnaire', robots: { index: false, follow: false } }

export default function GuestLayout({ children }: { children: React.ReactNode }) {
  return children
}
