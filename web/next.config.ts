import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(__filename)

const nextConfig: NextConfig = {
  // Self-contained server build for the Docker image (no Vercel-specific features).
  output: 'standalone',
  // The floating Next.js badge covers the admin sidebar's footer in development.
  devIndicators: false,
  // The PDF downloads read their fonts and logos from disk at run time (src/lib/report/pdf.tsx),
  // so the standalone build has to be told to copy them.
  outputFileTracingIncludes: Object.fromEntries(
    [
      '/results/report.pdf',
      '/results/answers/report.pdf',
      '/staff/responses/*/results/report.pdf',
      '/staff/responses/*/answers/report.pdf',
    ].map((route) => [route, ['src/assets/fonts/pdf/*.ttf', 'src/assets/brand/*.png']]),
  ),
  experimental: {
    // One 404 page for unmatched URLs (app/global-not-found.tsx): the app has two root layouts
    // (participant site and Payload admin), so there's no single layout to build it from.
    globalNotFound: true,
  },
  images: {
    localPatterns: [
      {
        pathname: '/api/media/file/**',
      },
    ],
  },
  webpack: (webpackConfig) => {
    webpackConfig.resolve.extensionAlias = {
      '.cjs': ['.cts', '.cjs'],
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
      '.mjs': ['.mts', '.mjs'],
    }

    return webpackConfig
  },
  turbopack: {
    root: path.resolve(dirname),
  },
}

export default withPayload(nextConfig, { devBundleServerPackages: false })
