import type { Metadata, Viewport } from 'next'
import './globals.css'
import AuthShell from '@/components/layout/AuthShell'

export const metadata: Metadata = {
  title: 'VertexClip Studio',
  description: 'AI-powered YouTube clipping and short-form publishing workflow',
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#0A0A0F' },
    { media: '(prefers-color-scheme: dark)', color: '#0A0A0F' },
  ],
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Syne:wght@700;800&display=swap" rel="stylesheet" />
      </head>
      <body className="bg-bg text-white font-sans antialiased">
        <AuthShell>{children}</AuthShell>
      </body>
    </html>
  )
}
