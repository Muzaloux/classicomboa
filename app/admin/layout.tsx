import type { ReactNode } from 'react'
import { redirect } from 'next/navigation'
import { AdminFrame } from '../../components/admin/admin-frame'
import { currentEdition } from '../../data/current-edition'
import { getIdentity } from '../../lib/auth'

export const dynamic = 'force-dynamic'

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const identity = await getIdentity()
  if (!identity) redirect('/auth/sign-in')

  const { supabase, user } = identity
  const [management, support, checkin, editor] = await Promise.all([
    supabase.rpc('has_edition_role', { p_edition: currentEdition.id, p_roles: ['admin', 'manager'] }),
    supabase.rpc('has_edition_role', { p_edition: currentEdition.id, p_roles: ['support'] }),
    supabase.rpc('has_edition_role', { p_edition: currentEdition.id, p_roles: ['checkin'] }),
    supabase.rpc('has_edition_role', { p_edition: currentEdition.id, p_roles: ['editor'] }),
  ])
  const roleResults = [management, support, checkin, editor]
  if (roleResults.some(({ error }) => error)) throw new Error('Impossible de vérifier les autorisations organisateur.')

  const capabilities = {
    canManage: management.data === true,
    canCheckIn: management.data === true || checkin.data === true,
    canManageInquiries: management.data === true,
    canUseSecurity: management.data === true || support.data === true || checkin.data === true || editor.data === true,
  }
  if (!Object.values(capabilities).some(Boolean)) redirect('/auth/sign-in?error=access')
  if (!capabilities.canManage && (support.data === true || checkin.data === true || editor.data === true)) {
    const { data, error } = await supabase.rpc('can_manage_inquiries', { target_edition: currentEdition.id })
    if (error) throw new Error('Impossible de vérifier l’accès aux demandes organisateur.')
    capabilities.canManageInquiries = data === true
  }

  return <AdminFrame email={user.email ?? ''} capabilities={capabilities}>{children}</AdminFrame>
}
