import Link from 'next/link'
import { notFound } from 'next/navigation'
import { AdminNav } from '../../../../components/shared/admin-nav'
import { PageHero } from '../../../../components/shared/page'
import { currentEdition } from '../../../../data/current-edition'
import { getRoleAccess } from '../../../../lib/auth'
import { createAdminSupabase } from '../../../../lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Historique des lots imprimés', robots: { index: false, follow: false } }

export default async function PrintBatchHistory() {
  const identity = await getRoleAccess(currentEdition.id, ['admin', 'manager'])
  if (!identity) notFound()
  const db = createAdminSupabase() as unknown as { from: (table: string) => any }
  const { data, error } = await db.from('ticket_print_batches').select('id,batch_reference,ticket_count,page_count,status,created_at').eq('edition_id', currentEdition.id).order('created_at', { ascending: false }).limit(100)
  if (error) throw new Error('Historique des lots indisponible.')
  return <main className="page-container">
    <PageHero eyebrow="ESPACE ORGANISATEUR · BILLETTERIE" title="Historique d’impression." description="Consultez les lots PDF générés pour cette édition." />
    <AdminNav />
    <p><Link href="/admin/tickets/print" className="text-link">← Retour à la sélection des billets</Link></p>
    <div className="ticket-print-list">{data?.map((batch: { id: string; batch_reference: string; ticket_count: number; page_count: number; status: string; created_at: string }) => <Link className="ticket-print-row" key={batch.id} href={`/admin/tickets/print-batches/${batch.id}`}><strong>{batch.batch_reference}</strong><span>{batch.ticket_count} billets · {batch.page_count} pages · {batch.status}</span><span>{new Intl.DateTimeFormat('fr-CM', { dateStyle: 'short', timeStyle: 'short', timeZone: currentEdition.timezone }).format(new Date(batch.created_at))}</span></Link>)}{!data?.length && <p>Aucun lot généré.</p>}</div>
  </main>
}
