import type { Metadata } from 'next'
import { redirect } from 'next/navigation'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Sécurité organisateur', robots: { index: false, follow: false } }
export default async function SecurityPage({ searchParams }: { searchParams: Promise<{ recovery?: string }> }) {
  const { recovery } = await searchParams
  redirect(`/admin/account${recovery === '1' ? '?recovery=1' : ''}`)
}
