import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Travel buddy · Lagos', short_name: 'Travel buddy', description: 'Step-by-step directions around Lagos.',
    start_url: '/', display: 'standalone', background_color: '#ffffff', theme_color: '#ffffff', orientation: 'portrait-primary',
    icons: [
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' },
    ],
  }
}
