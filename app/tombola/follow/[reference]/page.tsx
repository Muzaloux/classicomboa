import Link from 'next/link'
import { redirect } from 'next/navigation'
import { PageHero, Section } from '../../../../components/shared/page'
import { tombolaSocialLinks, tombolaSponsorLinks, tombolaWhatsAppGroup } from '../../../../data/tombola-community'
import { ownedTombola } from '../../../../lib/tombola'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Suivez Classico Mboa', robots: { index: false, follow: false }, referrer: 'no-referrer' as const }

export default async function TombolaFollowPage({ params }: { params: Promise<{ reference: string }> }) {
  const { reference } = await params
  const order = await ownedTombola(reference)
  if (order.status !== 'paid') redirect(`/tombola/order/${order.reference}`)

  const links = [
    ...tombolaSocialLinks,
    ...(tombolaWhatsAppGroup ? [tombolaWhatsAppGroup] : []),
    ...tombolaSponsorLinks,
  ]

  return <main id="main-content" className="page-container">
    <PageHero eyebrow="VOTRE PARTICIPATION EST CONFIRMÉE" title="Restez avec nous." description="Suivez Classico Mboa et ses partenaires pour ne rien manquer des cadeaux et des annonces du match." status="Paiement confirmé" />
    <Section title="Suivez nos réseaux">
      <div className="contact-links">{links.map(link => <a className="contact-link" key={link.href} href={link.href} target="_blank" rel="noopener noreferrer"><span><strong>{link.name}</strong><span>{link.detail ?? 'Suivre Classico Mboa'}</span></span><span aria-hidden="true">↗</span></a>)}</div>
      <p className="muted">Les liens s’ouvrent dans un nouvel onglet. Après les avoir suivis, revenez ici pour lire les règles de la tombola.</p>
    </Section>
    <Section title="Les partenaires">
      {tombolaSponsorLinks.length ? <div className="contact-links">{tombolaSponsorLinks.map(link => <a className="contact-link" key={link.href} href={link.href} target="_blank" rel="noopener noreferrer"><span><strong>{link.name}</strong><span>Suivre le partenaire</span></span><span aria-hidden="true">↗</span></a>)}</div> : <p className="muted">Les pages officielles des partenaires seront ajoutées dès que leurs liens seront confirmés.</p>}
    </Section>
    <p className="muted">Les abonnements sur les réseaux ne peuvent pas être vérifiés automatiquement. Votre participation à la tombola reste confirmée.</p>
    <Link className="button button-primary" href={`/tombola/guide/${order.reference}`}>J’ai suivi, voir comment jouer →</Link>
  </main>
}
