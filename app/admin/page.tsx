import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { currentEdition } from '../../data/current-edition'
import { getRoleAccess } from '../../lib/auth'
import { formatXaf } from '../../lib/formatting'
import { getQuizAvailability, getQuizDb } from '../../lib/quiz'
import { ticketWhatsAppUrl } from '../../lib/tickets/share-links'
import { ResendTicketsForm } from '../../components/tickets/admin-forms'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Centre de commandement', robots: { index: false, follow: false } }

function StatCard({ label, value, detail, href }: { label: string; value: string | number; detail: string; href?: string }) {
  const content = <><span>{label}</span><strong>{value}</strong><small>{detail}</small></>
  return href ? <Link className="command-stat" href={href}>{content}<i aria-hidden="true">↗</i></Link> : <div className="command-stat">{content}</div>
}

export default async function AdminDashboard() {
  const identity = await getRoleAccess(currentEdition.id, ['admin', 'manager'])
  if (!identity) notFound()
  const db = identity.supabase
  const quizState = await getQuizAvailability()
  const [metricsResult, ticketAnalyticsResult, quizAnalytics, latestOrders, pendingOrders, recentTickets] = await Promise.all([
    db.rpc('get_admin_dashboard_metrics', { p_edition: currentEdition.id }),
    db.rpc('get_ticket_analytics', { p_edition: currentEdition.id }),
    getQuizDb().rpc('get_quiz_daily_analytics', { p_quiz_date: quizState.localDate }),
    db.from('ticket_orders').select('reference,customer_name,quantity,total_xaf,status,created_at').eq('edition_id', currentEdition.id).eq('is_test', false).order('created_at', { ascending: false }).limit(5),
    db.from('ticket_orders').select('reference,customer_name,customer_phone,quantity,total_xaf,expires_at,created_at').eq('edition_id', currentEdition.id).eq('is_test', false).eq('status', 'pending').gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(5),
    db.from('tickets').select('id,ticket_code,holder_name,holder_phone,holder_email,status,supported_club,delivery_mode,source,public_reference,qr_token,ticket_orders!inner(reference,customer_name,customer_email,customer_phone,status)').eq('edition_id', currentEdition.id).order('issued_at', { ascending: false }).limit(5),
  ])
  if (metricsResult.error || ticketAnalyticsResult.error || latestOrders.error || pendingOrders.error || recentTickets.error) {
    throw new Error('Une partie des indicateurs est indisponible. Réessayez.')
  }
  const metrics = metricsResult.data?.[0] as {
    tickets_sold: number; ticket_revenue_xaf: number; paid_vote_orders: number; vote_revenue_xaf: number;
    tombola_entries: number; tombola_revenue_xaf: number; accepted_checkins: number; new_inquiries: number;
    paid_player_registrations: number
  } | undefined
  if (!metrics) throw new Error('Indicateurs de l’édition indisponibles. Réessayez.')
  const ticketAnalytics = ticketAnalyticsResult.data?.[0]
  if (!ticketAnalytics) throw new Error('Indicateurs de billetterie indisponibles. Réessayez.')
  const revenue = metrics.ticket_revenue_xaf + metrics.vote_revenue_xaf + metrics.tombola_revenue_xaf
  const analytics = quizAnalytics.data as unknown as { participants: number; completed: number } | null
  const eventDate = new Date(`${currentEdition.eventDate}T12:00:00+01:00`)
  const daysToEvent = Math.max(0, Math.ceil((eventDate.getTime() - Date.now()) / 86_400_000))

  return <main id="main-content" className="page-container command-center admin-dashboard">
    <header className="command-header">
      <div><span className="eyebrow">CLASSICO MBOA · ESPACE ORGANISATEUR</span><h1>{currentEdition.editionNumber}e édition</h1><p>{new Intl.DateTimeFormat('fr-CM', { dateStyle: 'long', timeZone: currentEdition.timezone }).format(eventDate)} · {currentEdition.venue}</p></div>
      <div className="command-edition"><span>PROCHAIN ÉVÉNEMENT</span><strong>{currentEdition.name}</strong><small>{daysToEvent} jours restants</small></div>
    </header>

    <section className="admin-dashboard-ticket-tools" aria-labelledby="admin-ticket-tools-title">
      <div className="admin-dashboard-section-heading"><div><span className="eyebrow">GESTION DES BILLETS</span><h2 id="admin-ticket-tools-title">Billetterie</h2><p>Vérifiez les paiements puis envoyez le billet par e-mail ou WhatsApp.</p></div><div className="admin-dashboard-ticket-actions"><Link className="button button-primary" href="/admin/tickets/issue">+ Émettre</Link><Link className="button button-outline" href="/admin/tickets/print">Lot imprimé</Link><Link className="button button-outline" href="/admin/check-in">Scanner</Link></div></div>
      <form className="admin-dashboard-reference" action="/admin/tickets" method="get"><label htmlFor="dashboard-order-reference">Retrouver une commande par référence</label><div><input id="dashboard-order-reference" name="reference" placeholder="Ex. K7M2QX" maxLength={35} autoComplete="off" /><button className="button button-outline">Ouvrir</button></div></form>
      <div className="admin-dashboard-ticket-columns">
        <section className="admin-dashboard-ticket-panel" aria-labelledby="dashboard-pending-title"><div className="admin-dashboard-panel-heading"><div><span className="eyebrow">À TRAITER</span><h3 id="dashboard-pending-title">Paiements en attente</h3></div><Link href="/admin/tickets">Tout voir →</Link></div>
          {!pendingOrders.data?.length ? <p className="command-empty">Aucun paiement à vérifier.</p> : <ul className="admin-dashboard-order-list">{pendingOrders.data.map(order => <li key={order.reference}><div><strong>{order.customer_name}</strong><small><code>{order.reference}</code> · {order.quantity} billet(s) · {formatXaf(order.total_xaf)} · {order.customer_phone}</small></div><Link className="admin-dashboard-row-action" href={`/admin/tickets/${order.reference}`}>Vérifier</Link></li>)}</ul>}
        </section>
        <section className="admin-dashboard-ticket-panel" aria-labelledby="dashboard-recent-title"><div className="admin-dashboard-panel-heading"><div><span className="eyebrow">RÉCEMMENT ÉMIS</span><h3 id="dashboard-recent-title">Billets récents</h3></div><Link href="/admin/tickets">Billetterie →</Link></div>
          {!recentTickets.data?.length ? <p className="command-empty">Aucun billet émis pour le moment.</p> : <ul className="admin-dashboard-recent-list">{recentTickets.data.map(ticket => {
            const order = ticket.ticket_orders
            const unassignedStock = ticket.source === 'import' && !ticket.holder_name
            const whatsappUrl = unassignedStock ? null : ticketWhatsAppUrl(ticket.holder_phone, ticket.holder_name || order.customer_name, ticket)
            return <li key={ticket.id}><div><strong>{ticket.ticket_code} · {ticket.holder_name || 'Stock manuel'}</strong><small>{order.reference} · {ticket.supported_club === 'real_mboa' ? 'Real Mboa' : 'Barça Mboa'} · {ticket.status === 'valid' ? 'Valide' : ticket.status}</small></div><div className="admin-dashboard-row-actions"><Link href={`/admin/tickets/${ticket.id}`}>Détail</Link>{!unassignedStock && ticket.status === 'valid' && order.status === 'paid' && order.customer_email && <ResendTicketsForm reference={order.reference} email={order.customer_email} compact />}{whatsappUrl && <a href={whatsappUrl} target="_blank" rel="noreferrer">WhatsApp</a>}</div></li>
          })}</ul>}
        </section>
      </div>
    </section>

    <details className="admin-dashboard-more"><summary>Indicateurs et autres opérations</summary>
      <section className="command-section" aria-labelledby="command-kpis"><div className="command-section-title"><div><span className="eyebrow">VUE D’ENSEMBLE</span><h2 id="command-kpis">Sur l’édition</h2></div><span className="command-live"><i /> Données actualisées à l’ouverture</span></div>
        <div className="command-stats">
          <StatCard label="Billets vendus" value={metrics.tickets_sold} detail="Commandes payées, hors tests" href="/admin/tickets" />
          <StatCard label="Recettes confirmées" value={formatXaf(revenue)} detail="Billets, votes et tombola" href="/admin/tickets" />
          <StatCard label="Billets numériques" value={ticketAnalytics.digital_tickets} detail={`${ticketAnalytics.printed_tickets} imprimés`} href="/admin/tickets" />
          <StatCard label="Choix Real Mboa" value={ticketAnalytics.real_mboa_tickets} detail={`${ticketAnalytics.barca_mboa_tickets} choix Barça Mboa`} href="/admin/tickets" />
          <StatCard label="Paiements votes" value={metrics.paid_vote_orders} detail={formatXaf(metrics.vote_revenue_xaf)} href="/admin/votes" />
          <StatCard label="Participations tombola" value={metrics.tombola_entries} detail={formatXaf(metrics.tombola_revenue_xaf)} href="/admin/tombola" />
          <StatCard label="Entrées contrôlées" value={metrics.accepted_checkins} detail="Scans acceptés" href="/admin/check-in" />
          <StatCard label="Quiz aujourd’hui" value={analytics?.participants ?? 0} detail={`${analytics?.completed ?? 0} terminés · ${quizState.status === 'open' ? 'ouvert' : 'verrouillé'}`} href="/admin/quiz" />
          <StatCard label="Joueurs inscrits" value={metrics.paid_player_registrations} detail="Inscriptions confirmées" href="/admin/players" />
          <StatCard label="À traiter" value={metrics.new_inquiries} detail="Demandes nouvelles" href="/admin/demandes?status=new" />
        </div>
      </section>
      <div className="command-columns">
        <section className="command-panel"><div className="command-section-title"><div><span className="eyebrow">AUTRES MODULES</span><h2>Accès rapide</h2></div></div><ul className="command-actions">
          {metrics.new_inquiries > 0 && <li><span className="command-action-dot urgent" /><div><strong>{metrics.new_inquiries} demande(s) à examiner</strong><small>Partenariats, contacts et stands</small></div><Link href="/admin/demandes?status=new">Ouvrir →</Link></li>}
          <li><span className="command-action-dot" /><div><strong>Quiz {quizState.status === 'open' ? 'ouvert' : 'verrouillé'}</strong><small>{quizState.status === 'open' ? 'Les participants peuvent jouer.' : 'Ouverture automatique à 20 h, heure de Douala.'}</small></div><Link href="/admin/quiz">Gérer →</Link></li>
          <li><span className="command-action-dot" /><div><strong>Joueurs et inscriptions</strong><small>Demandes et paiements joueurs</small></div><Link href="/admin/players">Ouvrir →</Link></li>
          <li><span className="command-action-dot" /><div><strong>Votes et tombola</strong><small>Engagement et opérations</small></div><Link href="/admin/votes">Ouvrir →</Link></li>
        </ul></section>
        <section className="command-panel"><div className="command-section-title"><div><span className="eyebrow">ACTIVITÉ</span><h2>Dernières commandes</h2></div><Link href="/admin/tickets">Tout voir →</Link></div>
          {!latestOrders.data?.length ? <p className="command-empty">Aucune commande de billet réelle pour cette édition.</p> : <ul className="command-orders">{latestOrders.data.map(order => <li key={order.reference}><div><strong>{order.customer_name}</strong><small>{order.reference} · {order.quantity} billet(s) · {new Intl.DateTimeFormat('fr-CM', { dateStyle: 'medium', timeZone: currentEdition.timezone }).format(new Date(order.created_at))}</small></div><span>{order.status === 'paid' ? formatXaf(order.total_xaf) : 'En attente'}</span></li>)}</ul>}
        </section>
      </div>
      <p className="command-footnote">Les indicateurs financiers affichent uniquement les ventes confirmées actuellement disponibles dans le système.</p>
    </details>
  </main>
}
