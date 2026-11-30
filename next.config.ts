import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    '/tickets/order/[reference]': ['./assets/tickets/templates/**/*'],
    '/tickets/my/[reference]': ['./assets/tickets/templates/**/*'],
    '/tickets/download/[reference]': ['./assets/tickets/templates/**/*'],
    '/admin/tickets/[reference]': ['./assets/tickets/templates/**/*'],
  },
  async redirects() {
    return [{ source: '/village', destination: '/stands', permanent: true }]
  },
}
export default nextConfig
