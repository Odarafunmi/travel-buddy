import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import { ServiceWorkerRegister } from '@/components/service-worker-register'
import './globals.css'

const urbanist = localFont({
  src: '../fonts/urbanist-ng.woff2',
  variable: '--font-urbanist',
  display: 'swap',
  weight: '100 900',
  preload: true,
})

export const metadata: Metadata = {
  title: { default: 'Travel buddy · Lagos', template: '%s · Travel buddy' },
  description: 'Find a clearer way across Lagos. Step-by-step routes for public transport and driving.',
  applicationName: 'Travel buddy',
  appleWebApp: { capable: true, title: 'Travel buddy', statusBarStyle: 'default' },
  icons: { icon: '/icon.svg', apple: '/icon.svg' },
  manifest: '/manifest.webmanifest',
  formatDetection: { telephone: false },
}

export const viewport: Viewport = {
  themeColor: '#ffffff',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en-NG"><body className={urbanist.variable}>{children}<ServiceWorkerRegister/></body></html>
}
