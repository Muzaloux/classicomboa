import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getRoleAccess } from '../../../lib/auth'
import { currentEdition } from '../../../data/current-edition'
import { formatXaf } from '../../../lib/formatting'
import { orderStatusLabels, referralSourceLabels } from '../../../lib/ticketing-validation'
import { PageHero } from '../../../components/shared/page'
import { AdminNav } from '../../../components/shared/admin-nav'
import { TicketTypeForm } from '../../../components/tickets/admin-forms'
export const dynamic = 'force-dynamic'
export const metadata = { title: 'Organisation — billetterie', robots: { index: false, follow: false } }
export default async function AdminTickets({ searchParams }: { searchParams: Promise<{ page?: string; status?: string; reference?: string }> }) {
  const identity = await getRoleAccess(currentEdition.id, ['admin', 'manager'])
  if (!identity) notFound()
  const params = await searchParams
  const page = Math.min(10000, Math.max(1, Number.parseInt(params.page ?? '1', 10) || 1))
  const status = Object.hasOwn(orderStatusLabels, params.status ?? '') ? params.status! : ''
  const reference = (params.reference ?? '').trim().slice(0, 35)
  let query = identity.supabase.from('ticket_orders').select('reference,customer_name,quantity,total_xaf,status,is_test,expires_at', { count: 'exact' }).eq('edition_id', currentEdition.id)
  if (status) query = query.eq('status', status)
  if (reference) query = query.eq('reference', reference)
  const [orders, types, referralStats, tickets, ticketAnalytics] = await Promise.all([
    query.order('created_at', { ascending: false }).order('id').range((page - 1) * 20, page * 20 - 1),
    identity.supabase.from('ticket_types').select('id,name,price_xaf,capacity,status,is_test').eq('edition_id', currentEdition.id).order('price_xaf'),
    identity.supabase.rpc('ticket_referral_stats', { p_edition: currentEdition.id }),
    identity.supabase.from('tickets').select('id,ticket_code,holder_name,status,supported_club,delivery_mode,issued_at,ticket_orders!inner(reference)').eq('edition_id', currentEdition.id).order('issued_at', { ascending: false }).limit(100),
    identity.supabase.rpc('get_ticket_analytics', { p_edition: currentEdition.id }),
  ])
  if (orders.error || types.error || referralStats.error || tickets.error || ticketAnalytics.error) throw new Error('Billetterie indisponible. Réessayez.')
  const analytics = ticketAnalytics.data[0]
  const href = (p: number) => '/admin/tickets?' + new URLSearchParams({ page: String(p), status, reference })
  return <main id="main-content" className="page-container"><PageHero eyebrow="ORGANISATION" title="La billetterie." description="Suivez les commandes et réglez les catégories. Les commandes de test ne sont pas des recettes réelles." /><AdminNav /><Link className="button button-primary" href="/admin/tickets/issue">Émettre un billet →</Link>
    <h2>Indicateurs de l’édition</h2><div className="ticket-grid">
      <article className="inquiry-card"><h3>Total</h3><p>{analytics.total_tickets} billet(s) · {formatXaf(analytics.ticket_revenue_xaf)} de recettes</p></article>
      <article className="inquiry-card"><h3>Catégories</h3><p>{analytics.classique_tickets} Classique · {analytics.vip_tickets} VIP</p></article>
      <article className="inquiry-card"><h3>Format</h3><p>{analytics.digital_tickets} numérique(s) · {analytics.printed_tickets} imprimé(s)</p></article>
      <article className="inquiry-card"><h3>Club soutenu</h3><p>{analytics.real_mboa_tickets} Real Mboa · {analytics.barca_mboa_tickets} Barça Mboa</p></article>
      <article className="inquiry-card"><h3>Entrée</h3><p>{analytics.checked_in_tickets} contrôlé(s) · {analytics.valid_tickets} billet(s) encore valides</p></article>
    </div>
    <h2>Billets récents · 100 maximum</h2>
    <div className="inquiry-list">{tickets.data.map(ticket => <article className="inquiry-card" key={ticket.ticket_code}><h3>{ticket.holder_name}</h3><p>{ticket.ticket_code} · {ticket.supported_club === 'real_mboa' ? 'Real Mboa' : 'Barça Mboa'} · {ticket.delivery_mode === 'printed' ? 'Imprimé' : 'Numérique'} · {ticket.status}</p><Link className="text-link order-reference" href={'/admin/tickets/' + ticket.id}>Détail du billet →</Link> · <Link className="text-link order-reference" href={'/admin/tickets/' + ticket.ticket_orders.reference}>Commande {ticket.ticket_orders.reference} →</Link></article>)}</div>
    <h2>Acheteurs par source</h2><p>Seules les commandes payées sont comptées. Un acheteur qui sélectionne plusieurs sources compte pour chacune de ses sélections.</p><div className="ticket-grid">{referralStats.data.map(stat => <article className="inquiry-card" key={stat.referral_source}><h3>{referralSourceLabels[stat.referral_source] ?? stat.referral_source}</h3><p>{stat.customer_count} client(s) · {stat.ticket_count} billet(s) payé(s)</p></article>)}</div>
    <form className="platform-form" method="get"><label>Référence exacte<input name="reference" defaultValue={reference} placeholder="ex. K7M2QX" maxLength={35} /></label><label>Statut<select name="status" defaultValue={status}><option value="">Tous</option>{Object.entries(orderStatusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><button className="button button-outline">Filtrer</button></form>
    <h2>{orders.count ?? 0} commande(s)</h2><div className="inquiry-list">{orders.data.map(order => <article className="inquiry-card" key={order.reference}><span className="eyebrow">{order.is_test ? 'TEST — aucun encaissement' : 'RÉEL'}</span><h3>{order.customer_name}</h3><p>{order.quantity} billet(s) · {formatXaf(order.total_xaf)} · {orderStatusLabels[order.status === 'pending' && Date.parse(order.expires_at) <= Date.now() ? 'expired' : order.status]}</p><Link className="text-link order-reference" href={'/admin/tickets/' + order.reference}>{order.reference} →</Link></article>)}</div>
    <nav className="account-actions" aria-label="Pagination des commandes">{page > 1 && <Link href={href(page - 1)}>← Précédent</Link>}{page * 20 < (orders.count ?? 0) && <Link href={href(page + 1)}>Suivant →</Link>}</nav>
    <h2>Catégories</h2><p>Une catégorie ouverte n’active pas les paiements réels. Les capacités des billets annulés restent réservées pour préserver les historiques.</p><div className="ticket-grid">{types.data.map(type => <TicketTypeForm key={JSON.stringify(type)} type={type} />)}</div>
  </main>
}
