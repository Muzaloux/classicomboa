import Link from 'next/link'
import { notFound } from 'next/navigation'
import { AdminNav } from '../../../../components/shared/admin-nav'
import { PageHero } from '../../../../components/shared/page'
import { currentEdition } from '../../../../data/current-edition'
import { formatXaf } from '../../../../lib/formatting'
import { getRoleAccess } from '../../../../lib/auth'
import { supportedClubLabels, ticketStatusLabels } from '../../../../lib/ticketing-validation'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Billets vendus', robots: { index: false, follow: false } }

function dateLabel(value: string) {
  return new Intl.DateTimeFormat('fr-CM', { dateStyle: 'short', timeStyle: 'medium', timeZone: currentEdition.timezone }).format(new Date(value))
}

export default async function SoldTicketsPage({ searchParams }: { searchParams: Promise<{ page?: string; q?: string }> }) {
  const identity = await getRoleAccess(currentEdition.id, ['admin', 'manager'])
  if (!identity) notFound()
  const params = await searchParams
  const page = Math.min(10000, Math.max(1, Number.parseInt(params.page ?? '1', 10) || 1))
  const query = (params.q ?? '').trim().slice(0, 40)
  let ticketsQuery = identity.supabase.from('tickets')
    .select('id,ticket_code,holder_name,status,supported_club,delivery_mode,issued_at,price_xaf,public_reference,qr_token,ticket_orders!inner(reference,customer_name,created_at,status)', { count: 'exact' })
    .eq('edition_id', currentEdition.id).eq('is_test', false).eq('ticket_orders.status', 'paid')
  if (query) ticketsQuery = ticketsQuery.ilike('ticket_code', `%${query}%`)
  const [analyticsResult, ticketsResult] = await Promise.all([
    identity.supabase.rpc('get_ticket_analytics', { p_edition: currentEdition.id }),
    ticketsQuery.order('issued_at', { ascending: false }).range((page - 1) * 50, page * 50 - 1),
  ])
  if (analyticsResult.error || ticketsResult.error) throw new Error('Billets vendus indisponibles. Réessayez.')
  const analytics = analyticsResult.data[0]
  const pageHref = (value: number) => `/admin/tickets/sold?${new URLSearchParams({ page: String(value), q: query })}`

  return <main id="main-content" className="page-container admin-tickets-page admin-sold-tickets-page">
    <div className="admin-ticket-page-head"><PageHero eyebrow="ESPACE ORGANISATEUR · BILLETTERIE" title="Billets vendus." description="Consultez les billets émis pour les commandes payées, leurs détails et les heures exactes de réservation et d’émission." /><div className="admin-ticket-primary-actions"><Link className="button button-outline" href="/admin/tickets">Demandes à traiter</Link><Link className="button button-primary" href="/admin/tickets/print">Lot à imprimer</Link><Link className="button button-outline" href="/admin/tickets/settings">Paramètres</Link></div></div>
    <AdminNav />

    <div className="ticket-grid admin-sold-ticket-stats">
      <article className="inquiry-card"><h3>Total</h3><p>{analytics.total_tickets} billet(s) · {formatXaf(analytics.ticket_revenue_xaf)} de recettes</p></article>
      <article className="inquiry-card"><h3>Catégories</h3><p>{analytics.classique_tickets} Classique · {analytics.vip_tickets} VIP</p></article>
      <article className="inquiry-card"><h3>Format</h3><p>{analytics.digital_tickets} numérique(s) · {analytics.printed_tickets} imprimé(s)</p></article>
      <article className="inquiry-card"><h3>Club soutenu</h3><p>{analytics.real_mboa_tickets} Real Mboa · {analytics.barca_mboa_tickets} Barça Mboa</p></article>
      <article className="inquiry-card"><h3>Entrée</h3><p>{analytics.checked_in_tickets} contrôlé(s) · {analytics.valid_tickets} billet(s) encore valides</p></article>
    </div>

    <section className="admin-ticket-section admin-sold-ticket-list" aria-labelledby="sold-tickets-title">
      <div className="admin-ticket-section-heading"><div><span className="eyebrow">COMMANDES PAYÉES</span><h2 id="sold-tickets-title">Tous les billets vendus</h2></div><span className="admin-ticket-count">{ticketsResult.count ?? 0}</span></div>
      <form className="admin-ticket-lookup" action="/admin/tickets/sold" method="get"><label htmlFor="sold-ticket-query">Code du billet</label><input id="sold-ticket-query" name="q" defaultValue={query} placeholder="Ex. TKT-…" maxLength={40} autoComplete="off" /><button className="button button-primary">Rechercher</button></form>
      {!ticketsResult.data.length ? <p className="admin-ticket-empty">Aucun billet vendu ne correspond à cette recherche.</p> : <div className="admin-ticket-list">{ticketsResult.data.map(ticket => {
        const order = ticket.ticket_orders
        return <article className="admin-ticket-recent" key={ticket.id}>
          <div className="admin-ticket-recent-main"><span className={`admin-ticket-status${ticket.status === 'valid' ? ' is-valid' : ''}`}>{ticketStatusLabels[ticket.status] ?? ticket.status}</span><strong>{ticket.ticket_code}</strong><small>{ticket.holder_name} · {supportedClubLabels[ticket.supported_club]} · {ticket.delivery_mode === 'printed' ? 'Imprimé' : 'Numérique'} · {formatXaf(ticket.price_xaf)}</small><small>Commande <code>{order.reference}</code> · {order.customer_name}</small><small>Réservé le {dateLabel(order.created_at)} · Émis le {dateLabel(ticket.issued_at)} (heure locale)</small></div>
          <div className="admin-ticket-recent-actions"><Link className="button button-outline" href={`/admin/tickets/${ticket.id}`}>Détail</Link>{ticket.delivery_mode === 'printed' && <Link className="button button-outline" href="/admin/tickets/print">Lot imprimé</Link>}</div>
        </article>
      })}</div>}
      <nav className="account-actions" aria-label="Pagination des billets">{page > 1 && <Link href={pageHref(page - 1)}>← Précédent</Link>}{page * 50 < (ticketsResult.count ?? 0) && <Link href={pageHref(page + 1)}>Suivant →</Link>}</nav>
    </section>
  </main>
}
