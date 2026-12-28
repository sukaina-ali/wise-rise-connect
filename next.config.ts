import type { NextConfig } from 'next'

const config: NextConfig = {
  turbopack: { root: import.meta.dirname },
  poweredByHeader: false,
  // Room for a 4 MB PDF. Vercel itself stops at 4.5 MB.
  experimental: { serverActions: { bodySizeLimit: '4.4mb' } },
}

export default config
