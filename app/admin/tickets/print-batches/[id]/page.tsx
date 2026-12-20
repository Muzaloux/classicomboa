import Link from 'next/link'
import { notFound } from 'next/navigation'
import { AdminNav } from '../../../../../components/shared/admin-nav'
import { PageHero } from '../../../../../components/shared/page'
import { MarkPrintBatchButton } from '../../../../../components/tickets/mark-print-batch-button'
import { currentEdition } from '../../../../../data/current-edition'
import { getRoleAccess } from '../../../../../lib/auth'
import { createAdminSupabase } from '../../../../../lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Détail du lot imprimé', robots: { index: false, follow: false } }

export default async function PrintBatchDetail({ params }: { params: Promise<{ id: string }> }) {
  const identity = await getRoleAccess(currentEdition.id, ['admin', 'manager'])
  if (!identity) notFound()
  const { id } = await params
  const db = createAdminSupabase() as unknown as { from: (table: string) => any }
  const { data: batch } = await db.from('ticket_print_batches').select('id,batch_reference,ticket_count,page_count,status,created_at,printed_at').eq('id', id).eq('edition_id', currentEdition.id).maybeSingle()
  if (!batch) notFound()
  const { data: items } = await db.from('ticket_print_batch_items').select('page_number,slot_number,tickets!inner(ticket_code,holder_name,supported_club)').eq('batch_id', batch.id).order('page_number').order('slot_number')
  const downloadUrl = `/api/admin/tickets/print-batches/${batch.id}/file`
  return <main className="page-container">
    <PageHero eyebrow="ESPACE ORGANISATEUR · LOT D’IMPRESSION" title={batch.batch_reference} description={`${batch.ticket_count} billet(s) · ${batch.page_count} page(s) A4 · État : ${batch.status}`} />
    <AdminNav />
    <p><Link href="/admin/tickets/print-batches" className="text-link">← Historique des lots</Link></p>
    {['ready','printed'].includes(batch.status) && <p><a className="button button-primary" href={downloadUrl}>Télécharger le PDF</a> <MarkPrintBatchButton batchId={batch.id} /></p>}
    <div className="ticket-print-list">{items?.map((item: { page_number: number; slot_number: number; tickets: { ticket_code: string; holder_name: string; supported_club: string } }) => <div className="ticket-print-row" key={`${item.page_number}-${item.slot_number}`}><strong>Page {item.page_number} · emplacement {item.slot_number}</strong><span>{item.tickets.ticket_code} · {item.tickets.holder_name}</span><span>{item.tickets.supported_club === 'real_mboa' ? 'Real Mboa' : 'Barça Mboa'}</span></div>)}</div>
  </main>
}
