import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  experimental: {
    // 2 MB question-image uploads + multipart overhead (7.4 D7) — the default
    // 1 MB limit would 500 before the upload action runs.
    serverActions: { bodySizeLimit: '3mb' },
  },
}

export default nextConfig
