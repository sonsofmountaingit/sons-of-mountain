import localFont from 'next/font/local'

// Self-hosted variable fonts (OFL, from google/fonts) so builds never depend
// on Google Fonts' flaky /l/font?kit= responses (vercel/next.js#99114).
export const spaceGrotesk = localFont({
  src: './SpaceGrotesk-variable.ttf',
  weight: '300 700',
  variable: '--font-space-grotesk',
  display: 'swap',
})

export const dancingScript = localFont({
  src: './DancingScript-variable.ttf',
  weight: '400 700',
  variable: '--font-dancing-script',
  display: 'swap',
  preload: false,
})