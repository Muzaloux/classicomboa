import Link from 'next/link'
import { redirect } from 'next/navigation'
import { PageHero, Section } from '../../../../components/shared/page'
import { currentEdition } from '../../../../data/current-edition'
import { formatEventDate } from '../../../../lib/formatting'
import { createAdminSupabase } from '../../../../lib/supabase/admin'
import { ownedTombola } from '../../../../lib/tombola'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Comment jouer à la tombola', robots: { index: false, follow: false }, referrer: 'no-referrer' as const }

export default async function TombolaGuidePage({ params }: { params: Promise<{ reference: string }> }) {
  const { reference } = await params
  const order = await ownedTombola(reference)
  if (order.status !== 'paid') redirect(`/tombola/order/${order.reference}`)

  const db = createAdminSupabase()
  const [draw, entries] = await Promise.all([
    db.from('tombola_draws').select('name,status').eq('id', order.draw_id).eq('edition_id', currentEdition.id).single(),
    db.from('tombola_entries').select('entry_number').eq('order_id', order.id).order('entry_number'),
  ])
  if (draw.error || entries.error) throw new Error('Informations de tombola indisponibles. Réessayez.')

  return <main id="main-content" className="page-container">
    <PageHero eyebrow="TOMBOLA CLASSICO MBOA" title="Comment jouer ?" description={`${draw.data.name} · ${formatEventDate(currentEdition.eventDate)} · ${currentEdition.venue}, ${currentEdition.city}`} status="Votre paiement est confirmé" />
    <Section title="Les étapes">
      <ol className="results-list">
        <li><strong>Votre participation est confirmée.</strong> Vos numéros, attribués après validation du paiement, sont affichés ci-dessous.</li>
        <li><strong>Le tirage a lieu après la clôture.</strong> Les gagnants sont tirés au sort parmi les numéros des participations payées.</li>
        <li><strong>Les cadeaux sont remis le jour du match.</strong> Si votre numéro gagne, l’organisation vous contactera. Présentez votre référence et votre numéro pour retirer votre cadeau au Stade Annexe Bepanda.</li>
      </ol>
    </Section>
    <Section title="Vos numéros confirmés">
      <p className="order-reference">Référence : {order.reference}</p>
      <p className="tombola-numbers">{entries.data.map(entry => <span key={entry.entry_number}>{entry.entry_number}</span>)}</p>
      <p>Gardez cette référence et cette page jusqu’au tirage et à la remise des cadeaux.</p>
    </Section>
    <Link className="button button-outline" href={`/tombola/order/${order.reference}`}>Retour à ma participation →</Link>
  </main>
}
