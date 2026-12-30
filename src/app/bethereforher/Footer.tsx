import SocialIcons from '@/components/wfh/SocialIcons'

// The one bethereforher.com footer, shared by the homepage and /subscribe.
const BTFH_SOCIALS = [
  { name: 'Instagram', icon: 'instagram', href: 'https://www.instagram.com/mandijoybeck/' },
  { name: 'YouTube', icon: 'youtube', href: 'https://www.youtube.com/@Joyfulmediapresents' },
]

export default function Footer() {
  return (
    <footer style={{ background: '#3c2a37', textAlign: 'center', padding: '44px 24px' }}>
      <SocialIcons color="#E0A458" links={BTFH_SOCIALS} />
      <p style={{ fontSize: 13, lineHeight: 1.65, color: '#b3a4ad', margin: '10px 0 0' }}>Joyful Media Presents | Be There For Her by Amanda Joy Beck</p>
    </footer>
  )
}
