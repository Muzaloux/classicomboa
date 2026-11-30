import { notFound } from 'next/navigation'
import { PageHero } from '../../../../components/shared/page'
import { AdminNav } from '../../../../components/shared/admin-nav'
import { IssueTicketForm } from '../../../../components/tickets/admin-forms'
import { currentEdition } from '../../../../data/current-edition'
import { getRoleAccess } from '../../../../lib/auth'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Émettre un billet', robots: { index: false, follow: false } }

export default async function AdminIssueTicketPage() {
  const identity = await getRoleAccess(currentEdition.id, ['admin','manager'])
  if (!identity) notFound()
  const { data, error } = await identity.supabase.from('ticket_types').select('id,name,price_xaf').eq('edition_id', currentEdition.id).eq('is_test', false).eq('status','active').order('price_xaf')
  if (error) throw new Error('Types de billet indisponibles.')
  return <main id="main-content" className="page-container"><PageHero eyebrow="ORGANISATION" title="Émettre un billet." description="Les émissions manuelles sont réservées aux ventes autorisées, invités, sponsors et membres de l’équipe." /><AdminNav />
    {!data.length ? <p>Aucun type de billet réel n’est ouvert. Activez une catégorie avant l’émission.</p> : <IssueTicketForm types={data} />}
  </main>
}
