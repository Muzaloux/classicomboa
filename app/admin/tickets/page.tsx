import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getRoleAccess } from '../../../lib/auth'
import { currentEdition } from '../../../data/current-edition'
import { formatXaf } from '../../../lib/formatting'
import { orderStatusLabels, referralSourceLabels, supportedClubLabels, ticketStatusLabels } from '../../../lib/ticketing-validation'
import { PageHero } from '../../../components/shared/page'
import { AdminNav } from '../../../components/shared/admin-nav'
import { ResendTicketsForm, TicketTypeForm } from '../../../components/tickets/admin-forms'
import { ticketWhatsAppUrl } from '../../../lib/tickets/share-links'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Organisation — billetterie', robots: { index: false, follow: false } }

export default async function AdminTickets({ searchParams }: { searchParams: Promise<{ page?: string; status?: string; reference?: string }> }) {
  const identity = await getRoleAccess(currentEdition.id, ['admin', 'manager'])
  if (!identity) notFound()
  const params = await searchParams
  const page = Math.min(10000, Math.max(1, Number.parseInt(params.page ?? '1', 10) || 1))
  const status = Object.hasOwn(orderStatusLabels, params.status ?? '') ? params.status! : ''
  const reference = (params.reference ?? '').trim().slice(0, 35)
  let orderQuery = identity.supabase.from('ticket_orders').select('reference,customer_name,customer_email,customer_phone,quantity,total_xaf,status,is_test,expires_at,created_at', { count: 'exact' }).eq('edition_id', currentEdition.id)
  if (status) orderQuery = orderQuery.eq('status', status)
  if (reference) orderQuery = orderQuery.eq('reference', reference)

  const [orders, pendingOrders, types, referralStats, tickets, printBatch, ticketAnalytics] = await Promise.all([
    orderQuery.order('created_at', { ascending: false }).order('id').range((page - 1) * 20, page * 20 - 1),
    identity.supabase.from('ticket_orders').select('reference,customer_name,customer_phone,customer_email,quantity,total_xaf,status,expires_at,created_at').eq('edition_id', currentEdition.id).eq('is_test', false).eq('status', 'pending').gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(5),
    identity.supabase.from('ticket_types').select('id,name,price_xaf,capacity,status,is_test').eq('edition_id', currentEdition.id).order('price_xaf'),
    identity.supabase.rpc('ticket_referral_stats', { p_edition: currentEdition.id }),
    identity.supabase.from('tickets').select('id,ticket_code,holder_name,holder_phone,holder_email,status,supported_club,delivery_mode,issued_at,public_reference,qr_token,ticket_orders!inner(reference,customer_name,customer_email,customer_phone,status,created_at)').eq('edition_id', currentEdition.id).neq('delivery_mode', 'printed').order('issued_at', { ascending: false }).limit(10),
    identity.supabase.from('tickets').select('id', { count: 'exact', head: true }).eq('edition_id', currentEdition.id).eq('delivery_mode', 'printed').eq('is_test', false),
    identity.supabase.rpc('get_ticket_analytics', { p_edition: currentEdition.id }),
  ])
  if (orders.error || pendingOrders.error || types.error || referralStats.error || tickets.error || printBatch.error || ticketAnalytics.error) throw new Error('Billetterie indisponible. Réessayez.')
  const analytics = ticketAnalytics.data[0]
  const href = (p: number) => '/admin/tickets?' + new URLSearchParams({ page: String(p), status, reference })

  return <main id="main-content" className="page-container admin-tickets-page">
    <div className="admin-ticket-page-head">
      <PageHero eyebrow="ESPACE ORGANISATEUR" title="Billetterie" description="Traitez les paiements, émettez les billets et envoyez-les en quelques étapes." />
      <div className="admin-ticket-primary-actions"><Link className="button button-primary" href="/admin/tickets/issue">+ Émettre un billet</Link><Link className="button button-outline" href="/admin/check-in">Ouvrir le scanner</Link></div>
    </div>
    <AdminNav />

    <form className="admin-ticket-lookup" action="/admin/tickets" method="get">
      <div><span className="eyebrow">VALIDER UNE COMMANDE</span><label htmlFor="ticket-reference">Référence de paiement ou de commande</label></div>
      <input id="ticket-reference" name="reference" defaultValue={reference} placeholder="Ex. K7M2QX" maxLength={35} autoComplete="off" />
      <button className="button button-primary">Rechercher</button>
    </form>

    <div className="admin-ticket-summary" aria-label="Résumé de billetterie"><span><strong>{analytics.valid_tickets}</strong> billets valides</span><span><strong>{analytics.checked_in_tickets}</strong> entrées validées</span><Link href="/admin/tickets/issue">Créer un billet <span aria-hidden="true">→</span></Link></div>

    <section className="admin-ticket-print-batch"><div><span className="eyebrow">LOT D’IMPRESSION</span><h2>{printBatch.count ?? 0} billet(s) imprimé(s)</h2><p>Les billets au format imprimé sont rangés séparément de l’activité numérique.</p></div><Link className="button button-outline" href="/admin/tickets/print">Ouvrir le lot à imprimer →</Link></section>

    <div className="admin-ticket-workspace">
      <section className="admin-ticket-section" aria-labelledby="pending-tickets-title">
        <div className="admin-ticket-section-heading"><div><span className="eyebrow">À FAIRE</span><h2 id="pending-tickets-title">Paiements à vérifier</h2></div><span className="admin-ticket-count">{pendingOrders.data.length}</span></div>
        {!pendingOrders.data.length ? <p className="admin-ticket-empty">Aucun paiement en attente de vérification.</p> : <div className="admin-ticket-list">{pendingOrders.data.map(order => <article className="admin-ticket-order" key={order.reference}>
          <div className="admin-ticket-order-copy"><span className="admin-ticket-order-status">En attente</span><strong>{order.customer_name}</strong><code>{order.reference}</code><small>{order.quantity} billet(s) · {formatXaf(order.total_xaf)} · {order.customer_phone}</small><small>Réservé le {new Intl.DateTimeFormat('fr-CM', { dateStyle: 'short', timeStyle: 'medium', timeZone: currentEdition.timezone }).format(new Date(order.created_at))} (heure locale)</small></div>
          <Link className="button button-primary" href={`/admin/tickets/${order.reference}`}>Vérifier le paiement</Link>
        </article>)}</div>}
      </section>

      <section className="admin-ticket-section" aria-labelledby="recent-tickets-title">
        <div className="admin-ticket-section-heading"><div><span className="eyebrow">DERNIÈRE ACTIVITÉ</span><h2 id="recent-tickets-title">Billets récents</h2></div><Link href="/admin/tickets?status=paid">Toutes les commandes →</Link></div>
        {!tickets.data.length ? <p className="admin-ticket-empty">Aucun billet émis pour le moment.</p> : <div className="admin-ticket-list">{tickets.data.map(ticket => {
          const order = ticket.ticket_orders
          const whatsappUrl = ticketWhatsAppUrl(ticket.holder_phone, ticket.holder_name || order.customer_name, ticket)
          return <article className="admin-ticket-recent" key={ticket.id}>
            <div className="admin-ticket-recent-main"><span className={`admin-ticket-status${ticket.status === 'valid' ? ' is-valid' : ''}`}>{ticketStatusLabels[ticket.status] ?? ticket.status}</span><strong>{ticket.ticket_code}</strong><small>{ticket.holder_name || 'Nom à compléter'} · {supportedClubLabels[ticket.supported_club]} · Numérique</small><small>Commande <code>{order.reference}</code> · {order.customer_email || 'E-mail absent'}</small><small>Réservé le {new Intl.DateTimeFormat('fr-CM', { dateStyle: 'short', timeStyle: 'medium', timeZone: currentEdition.timezone }).format(new Date(order.created_at))} · Émis le {new Intl.DateTimeFormat('fr-CM', { dateStyle: 'short', timeStyle: 'medium', timeZone: currentEdition.timezone }).format(new Date(ticket.issued_at))} (heure locale)</small></div>
            <div className="admin-ticket-recent-actions"><Link className="button button-outline" href={`/admin/tickets/${ticket.id}`}>Détail</Link>{whatsappUrl && <a className="button button-whatsapp" href={whatsappUrl} target="_blank" rel="noreferrer">WhatsApp</a>}{ticket.status === 'valid' && order.status === 'paid' && order.customer_email && <ResendTicketsForm reference={order.reference} email={order.customer_email} compact />}</div>
          </article>
        })}</div>}
      </section>
    </div>

    <details className="admin-ticket-more" open={Boolean(reference || status)}>
      <summary>Historique, catégories et statistiques</summary>
      <section className="admin-ticket-archive" aria-labelledby="orders-title"><div className="admin-ticket-section-heading"><div><span className="eyebrow">HISTORIQUE</span><h2 id="orders-title">{orders.count ?? 0} commande(s)</h2></div></div>
        <form className="platform-form admin-ticket-filters" action="/admin/tickets" method="get"><label>Référence exacte<input name="reference" defaultValue={reference} placeholder="Ex. K7M2QX" maxLength={35} /></label><label>Statut<select name="status" defaultValue={status}><option value="">Tous les statuts</option>{Object.entries(orderStatusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><button className="button button-outline">Filtrer</button></form>
        {!orders.data.length ? <p className="admin-ticket-empty">Aucune commande ne correspond à cette recherche.</p> : <div className="admin-ticket-list">{orders.data.map(order => <article className="admin-ticket-order" key={order.reference}><div className="admin-ticket-order-copy"><span className="admin-ticket-order-status">{order.is_test ? 'Test' : orderStatusLabels[order.status === 'pending' && Date.parse(order.expires_at) <= Date.now() ? 'expired' : order.status]}</span><strong>{order.customer_name}</strong><code>{order.reference}</code><small>{order.quantity} billet(s) · {formatXaf(order.total_xaf)}</small><small>Réservé le {new Intl.DateTimeFormat('fr-CM', { dateStyle: 'short', timeStyle: 'medium', timeZone: currentEdition.timezone }).format(new Date(order.created_at))} (heure locale)</small></div><Link className="button button-outline" href={`/admin/tickets/${order.reference}`}>Ouvrir</Link></article>)}</div>}
        <nav className="account-actions" aria-label="Pagination des commandes">{page > 1 && <Link href={href(page - 1)}>← Précédent</Link>}{page * 20 < (orders.count ?? 0) && <Link href={href(page + 1)}>Suivant →</Link>}</nav>
      </section>
      <section className="admin-ticket-archive" aria-labelledby="ticket-settings-title"><div className="admin-ticket-section-heading"><div><span className="eyebrow">CONFIGURATION</span><h2 id="ticket-settings-title">Catégories</h2></div></div><p>Les catégories ouvertes n’activent pas les paiements réels. Les billets annulés restent dans l’historique.</p><div className="ticket-grid">{types.data.map(type => <TicketTypeForm key={JSON.stringify(type)} type={type} />)}</div></section>
      <section className="admin-ticket-archive" aria-labelledby="ticket-referral-title"><div className="admin-ticket-section-heading"><div><span className="eyebrow">ACQUISITION</span><h2 id="ticket-referral-title">Acheteurs par source</h2></div></div><p>Un acheteur peut sélectionner plusieurs sources.</p><div className="ticket-grid">{referralStats.data.map(stat => <article className="inquiry-card" key={stat.referral_source}><h3>{referralSourceLabels[stat.referral_source] ?? stat.referral_source}</h3><p>{stat.customer_count} client(s) · {stat.ticket_count} billet(s) payé(s)</p></article>)}</div></section>
    </details>
  </main>
}
