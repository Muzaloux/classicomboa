import Link from 'next/link'
import { notFound } from 'next/navigation'
import { AdminNav } from '../../../../components/shared/admin-nav'
import { PageHero } from '../../../../components/shared/page'
import { TicketPrintSelection } from '../../../../components/tickets/ticket-print-selection'
import { currentEdition } from '../../../../data/current-edition'
import { getRoleAccess } from '../../../../lib/auth'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Lot de billets à imprimer', robots: { index: false, follow: false } }

export default async function AdminTicketPrintBatch() {
  const identity = await getRoleAccess(currentEdition.id, ['admin', 'manager'])
  if (!identity) notFound()
  const { data, error } = await identity.supabase.from('tickets')
    .select('id,ticket_code,holder_name,status,supported_club,delivery_mode,issued_at,public_reference,qr_token,ticket_types!inner(name),ticket_orders!inner(reference,created_at)')
    .eq('edition_id', currentEdition.id).eq('is_test', false).in('status', ['valid'])
    .order('ticket_code', { ascending: true }).limit(2000)
  if (error) throw new Error('Liste des billets indisponible.')

  return <main id="main-content" className="page-container admin-ticket-print-page">
    <PageHero eyebrow="ESPACE ORGANISATEUR · BILLETTERIE" title="Impression par lot." description="Sélectionnez les billets valides à imprimer. Le système crée un PDF A4 unique, avec six billets par page." />
    <AdminNav />
    <p><Link className="text-link" href="/admin/tickets">← Retour à la billetterie</Link></p>
    <p><Link className="text-link" href="/admin/tickets/print-batches">Historique des lots d’impression →</Link></p>
    <TicketPrintSelection tickets={(data ?? []).map(ticket => ({
      id: ticket.id, code: ticket.ticket_code, holder: ticket.holder_name, club: ticket.supported_club,
      type: Array.isArray(ticket.ticket_types) ? ticket.ticket_types[0]?.name ?? '' : ticket.ticket_types.name,
      issuedAt: ticket.issued_at, status: ticket.status, delivery: ticket.delivery_mode,
    }))} />
  </main>
}
