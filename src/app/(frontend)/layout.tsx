import type { Metadata } from 'next'
import { spaceGrotesk, dancingScript } from '@/fonts'
import { Suspense } from 'react'
import { cookies } from 'next/headers'
import { LanguageProvider } from '@/lib/language-context'
import type { Language } from '@/lib/translations'
import { Navigation } from '@/components/ui/Navigation'
import { Footer } from '@/components/ui/Footer'
import { GoogleAnalytics } from '@/components/analytics/GoogleAnalytics'
import { CookieConsentBanner } from '@/components/analytics/CookieConsentBanner'
import { Toaster } from 'sonner'
import '../globals.css'

export const metadata: Metadata = {
  title: {
    template: '%s | Sons of Mountains',
    default: 'Sons of Mountains — Hikes, journeys, and expeditions in Bulgaria and around the world',
  },
  description: 'Travel with Sons of Mountains where comfort meets adventure.',
  metadataBase: new URL(process.env.NEXT_PUBLIC_SERVER_URL ?? 'http://localhost:3000'),
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
  openGraph: {
    siteName: 'Sons of Mountains',
    locale: 'bg_BG',
    type: 'website',
  },
  icons: {
    icon: [
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/apple-icon.png', sizes: '180x180', type: 'image/png' }],
  },
}

export default async function FrontendLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies()
  const stored = cookieStore.get('language')?.value as Language | undefined
  const initialLanguage: Language = stored === 'BG' || stored === 'EN' ? stored : 'BG'

  return (
    <html lang="bg" className={`${spaceGrotesk.variable} ${dancingScript.variable}`} data-scroll-behavior="smooth" suppressHydrationWarning>
      <body suppressHydrationWarning>
        <GoogleAnalytics />
        <LanguageProvider initialLanguage={initialLanguage}>
          <CookieConsentBanner />
          <Navigation />
          <main className="pt-[72px] md:pt-[88px]">{children}</main>
          <Suspense fallback={null}>
            <Footer />
          </Suspense>
          <Toaster position="bottom-right" richColors closeButton duration={4000} />
        </LanguageProvider>
      </body>
    </html>
  )
}
