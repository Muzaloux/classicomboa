'use client'

import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'

export function SiteRouteShell({ children, publicHeader, publicFooter }: {
  children: ReactNode
  publicHeader: ReactNode
  publicFooter: ReactNode
}) {
  const pathname = usePathname()
  if (pathname?.startsWith('/admin')) return children
  return <>{publicHeader}{children}{publicFooter}</>
}
