import Link from 'next/link'
import { notFound } from 'next/navigation'
import { AdminNav } from '../../../../components/shared/admin-nav'
import { PageHero } from '../../../../components/shared/page'
import { PrintBatchButton } from '../../../../components/tickets/print-batch-button'
import { currentEdition } from '../../../../data/current-edition'
import { getRoleAccess } from '../../../../lib/auth'
import { ensureTicketArtifacts } from '../../../../lib/tickets/generate-ticket'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Lot de billets à imprimer', robots: { index: false, follow: false } }

function dateLabel(value: string) {
  return new Intl.DateTimeFormat('fr-CM', { dateStyle: 'short', timeStyle: 'medium', timeZone: currentEdition.timezone }).format(new Date(value))
}

export default async function AdminTicketPrintBatch() {
  const identity = await getRoleAccess(currentEdition.id, ['admin', 'manager'])
  if (!identity) notFound()
  const { data, error, count } = await identity.supabase.from('tickets')
    .select('id,ticket_code,holder_name,status,supported_club,issued_at,public_reference,qr_token,ticket_orders!inner(reference,customer_name,created_at)', { count: 'exact' })
    .eq('edition_id', currentEdition.id).eq('delivery_mode', 'printed').eq('is_test', false)
    .order('issued_at', { ascending: true }).limit(1000)
  if (error) throw new Error('Lot de billets imprimés indisponible.')
  await Promise.all((data ?? []).map(ticket => ensureTicketArtifacts(ticket.id).catch(() => null)))

  return <main id="main-content" className="page-container admin-ticket-print-page">
    <div className="no-print"><PageHero eyebrow="ESPACE ORGANISATEUR · BILLETTERIE" title="Lot à imprimer." description={`${count ?? 0} billet(s) au format imprimé. Ce lot est séparé des billets numériques et peut être imprimé en une seule fois depuis le navigateur.`} /><AdminNav /><div className="admin-ticket-print-toolbar"><Link className="text-link" href="/admin/tickets">← Retour à la billetterie</Link><PrintBatchButton /></div></div>
    {!data?.length ? <p className="admin-ticket-empty no-print">Aucun billet imprimé dans ce lot.</p> : <div className="admin-ticket-print-grid">{data.map(ticket => {
      const order = ticket.ticket_orders
      const ticketUrl = `/tickets/download/${ticket.public_reference}?token=${ticket.qr_token}&format=png`
      return <article className="admin-ticket-print-card" key={ticket.id}>
        <img src={ticketUrl} alt={`Billet ${ticket.ticket_code} · ${ticket.holder_name}`} />
        <div className="admin-ticket-print-caption no-print"><strong>{ticket.ticket_code} · {ticket.holder_name}</strong><span>Réservé le {dateLabel(order.created_at)} · Émis le {dateLabel(ticket.issued_at)} (heure locale)</span><Link href={ticketUrl} target="_blank" rel="noreferrer">Ouvrir le billet</Link></div>
      </article>
    })}</div>}
  </main>
}
