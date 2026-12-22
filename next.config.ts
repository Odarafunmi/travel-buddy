import type { NextConfig } from 'next'

const config: NextConfig = {
  // The preview service uses a dynamic proxy origin; Next must accept it.
  allowedDevOrigins: ['*.e2b.app', 'localhost', '127.0.0.1'],
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
  images: { formats: ['image/avif', 'image/webp'] },
}

export default config
