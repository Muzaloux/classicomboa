import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    '/admin/tickets/issue': ['./public/classico-mboa-logo-transparent.png', './public/images/sponsors/pris-k.png', './public/images/sponsors/sponsor-1-transparent.png', './public/images/sponsors/my-store.png'],
    '/admin/tickets/[reference]': ['./assets/tickets/templates/**/*', './public/classico-mboa-logo-transparent.png', './public/images/sponsors/pris-k.png', './public/images/sponsors/sponsor-1-transparent.png', './public/images/sponsors/my-store.png'],
    '/tickets/order/[reference]': ['./assets/tickets/templates/**/*', './public/images/sponsors/sponsor-1-transparent.png', './public/images/sponsors/my-store.png'],
    '/tickets/my/[reference]': ['./assets/tickets/templates/**/*', './public/images/sponsors/sponsor-1-transparent.png', './public/images/sponsors/my-store.png'],
    '/tickets/download/[reference]': ['./assets/tickets/templates/**/*', './public/images/sponsors/sponsor-1-transparent.png', './public/images/sponsors/my-store.png'],
  },
  async redirects() {
    return [{ source: '/village', destination: '/stands', permanent: true }]
  },
}
export default nextConfig
