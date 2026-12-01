import Link from 'next/link'
import { notFound } from 'next/navigation'
import { AdminNav } from '../../../../components/shared/admin-nav'
import { PageHero } from '../../../../components/shared/page'
import { TicketTypeForm } from '../../../../components/tickets/admin-forms'
import { currentEdition } from '../../../../data/current-edition'
import { getRoleAccess } from '../../../../lib/auth'
import { referralSourceLabels } from '../../../../lib/ticketing-validation'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Paramètres de billetterie', robots: { index: false, follow: false } }

export default async function TicketSettingsPage() {
  const identity = await getRoleAccess(currentEdition.id, ['admin', 'manager'])
  if (!identity) notFound()
  const [types, referrals] = await Promise.all([
    identity.supabase.from('ticket_types').select('id,name,price_xaf,capacity,status,is_test').eq('edition_id', currentEdition.id).order('price_xaf'),
    identity.supabase.rpc('ticket_referral_stats', { p_edition: currentEdition.id }),
  ])
  if (types.error || referrals.error) throw new Error('Paramètres de billetterie indisponibles.')
  return <main id="main-content" className="page-container admin-tickets-page"><PageHero eyebrow="ESPACE ORGANISATEUR · BILLETTERIE" title="Paramètres." description="Gérez les catégories de billets et consultez les sources de découverte déclarées par les acheteurs." /><AdminNav /><Link className="text-link" href="/admin/tickets/sold">← Retour aux billets vendus</Link>
    <section className="admin-ticket-archive"><div className="admin-ticket-section-heading"><div><span className="eyebrow">CONFIGURATION</span><h2>Catégories</h2></div></div><p>Les catégories ouvertes n’activent pas les paiements réels. Les billets annulés restent dans l’historique.</p><div className="ticket-grid">{types.data.map(type => <TicketTypeForm key={JSON.stringify(type)} type={type} />)}</div></section>
    <section className="admin-ticket-archive"><div className="admin-ticket-section-heading"><div><span className="eyebrow">ACQUISITION</span><h2>Acheteurs par source</h2></div></div><p>Un acheteur peut sélectionner plusieurs sources.</p><div className="ticket-grid">{referrals.data.filter(stat => stat.referral_source !== 'influencer_tik_dengue').map(stat => <article className="inquiry-card" key={stat.referral_source}><h3>{referralSourceLabels[stat.referral_source] ?? stat.referral_source}</h3><p>{stat.customer_count} client(s) · {stat.ticket_count} billet(s) payé(s)</p></article>)}</div></section>
  </main>
}
