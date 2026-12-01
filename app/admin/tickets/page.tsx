import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getRoleAccess } from '../../../lib/auth'
import { currentEdition } from '../../../data/current-edition'
import { formatXaf } from '../../../lib/formatting'
import { orderStatusLabels } from '../../../lib/ticketing-validation'
import { PageHero } from '../../../components/shared/page'
import { AdminNav } from '../../../components/shared/admin-nav'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Organisation — demandes de billetterie', robots: { index: false, follow: false } }

function dateLabel(value: string) {
  return new Intl.DateTimeFormat('fr-CM', { dateStyle: 'short', timeStyle: 'medium', timeZone: currentEdition.timezone }).format(new Date(value))
}

export default async function AdminTickets({ searchParams }: { searchParams: Promise<{ reference?: string }> }) {
  const identity = await getRoleAccess(currentEdition.id, ['admin', 'manager'])
  if (!identity) notFound()
  const params = await searchParams
  const reference = (params.reference ?? '').trim().slice(0, 35)
  let recentQuery = identity.supabase.from('ticket_orders').select('reference,customer_name,customer_email,customer_phone,quantity,total_xaf,status,is_test,expires_at,created_at', { count: 'exact' }).eq('edition_id', currentEdition.id).eq('is_test', false)
  let pendingQuery = identity.supabase.from('ticket_orders').select('reference,customer_name,customer_phone,customer_email,quantity,total_xaf,status,expires_at,created_at', { count: 'exact' }).eq('edition_id', currentEdition.id).eq('is_test', false).eq('status', 'pending').gt('expires_at', new Date().toISOString())
  if (reference) {
    recentQuery = recentQuery.eq('reference', reference)
    pendingQuery = pendingQuery.eq('reference', reference)
  }
  const [recentOrders, pendingOrders] = await Promise.all([
    recentQuery.order('created_at', { ascending: false }).limit(20),
    pendingQuery.order('created_at', { ascending: false }).limit(10),
  ])
  if (recentOrders.error || pendingOrders.error) throw new Error('Demandes de billetterie indisponibles. Réessayez.')

  return <main id="main-content" className="page-container admin-tickets-page">
    <div className="admin-ticket-page-head">
      <PageHero eyebrow="ESPACE ORGANISATEUR" title="Demandes de billetterie" description="Consultez les commandes récentes, vérifiez les paiements reçus et délivrez les billets après confirmation." />
      <div className="admin-ticket-primary-actions"><Link className="button button-primary" href="/admin/tickets/sold">Billets vendus</Link><Link className="button button-outline" href="/admin/tickets/print">Lot à imprimer</Link></div>
    </div>
    <AdminNav />

    <form className="admin-ticket-lookup" action="/admin/tickets" method="get">
      <div><span className="eyebrow">RETROUVER UNE DEMANDE</span><label htmlFor="ticket-reference">Référence de paiement ou de commande</label></div>
      <input id="ticket-reference" name="reference" defaultValue={reference} placeholder="Ex. K7M2QX" maxLength={35} autoComplete="off" />
      <button className="button button-primary">Rechercher</button>
    </form>

    <div className="admin-ticket-workspace admin-ticket-request-workspace">
      <section className="admin-ticket-section" aria-labelledby="pending-tickets-title">
        <div className="admin-ticket-section-heading"><div><span className="eyebrow">À FAIRE</span><h2 id="pending-tickets-title">Paiements à vérifier</h2></div><span className="admin-ticket-count">{pendingOrders.count ?? 0}</span></div>
        {!pendingOrders.data.length ? <p className="admin-ticket-empty">Aucun paiement en attente de vérification.</p> : <div className="admin-ticket-list">{pendingOrders.data.map(order => <article className="admin-ticket-order" key={order.reference}>
          <div className="admin-ticket-order-copy"><span className="admin-ticket-order-status">En attente</span><strong>{order.customer_name}</strong><code>{order.reference}</code><small>{order.quantity} billet(s) · {formatXaf(order.total_xaf)} · {order.customer_phone}</small><small>Demandée le {dateLabel(order.created_at)} (heure locale)</small></div>
          <Link className="button button-primary" href={`/admin/tickets/${order.reference}`}>Vérifier et confirmer</Link>
        </article>)}</div>}
      </section>

      <section className="admin-ticket-section" aria-labelledby="recent-requests-title">
        <div className="admin-ticket-section-heading"><div><span className="eyebrow">DERNIÈRES DEMANDES</span><h2 id="recent-requests-title">Commandes récentes</h2></div><span className="admin-ticket-count">{recentOrders.count ?? 0}</span></div>
        {!recentOrders.data.length ? <p className="admin-ticket-empty">Aucune commande ne correspond à cette recherche.</p> : <div className="admin-ticket-list">{recentOrders.data.map(order => <article className="admin-ticket-order" key={order.reference}>
          <div className="admin-ticket-order-copy"><span className="admin-ticket-order-status">{orderStatusLabels[order.status] ?? order.status}</span><strong>{order.customer_name}</strong><code>{order.reference}</code><small>{order.quantity} billet(s) · {formatXaf(order.total_xaf)} · {order.customer_email || order.customer_phone}</small><small>Demandée le {dateLabel(order.created_at)} (heure locale)</small></div>
          <Link className="button button-outline" href={`/admin/tickets/${order.reference}`}>{order.status === 'pending' ? 'Traiter la demande' : 'Ouvrir la commande'}</Link>
        </article>)}</div>}
      </section>
    </div>
  </main>
}
