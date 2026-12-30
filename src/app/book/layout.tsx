import type { Metadata } from 'next'

// The page itself is a client component, so its tab title lives here.
export const metadata: Metadata = { title: 'Be a Guest · The AI Mom Podcast' }

export default function BookLayout({ children }: { children: React.ReactNode }) {
  return children
}
