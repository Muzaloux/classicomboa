import Link from 'next/link'
import { notFound } from 'next/navigation'
import { PageHero } from '../../../../components/shared/page'
import { createAdminSupabase } from '../../../../lib/supabase/admin'
import { ensureTicketArtifacts, findPublicTicket } from '../../../../lib/tickets/generate-ticket'
import { formatXaf, formatEventDate } from '../../../../lib/formatting'
import { ticketStatusLabels, supportedClubLabels } from '../../../../lib/ticketing-validation'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Mon billet', robots: { index: false, follow: false }, referrer: 'no-referrer' as const }

export default async function PublicTicketPage({ params, searchParams }: { params: Promise<{ reference: string }>; searchParams: Promise<{ token?: string }> }) {
  const [{ reference }, { token }] = await Promise.all([params, searchParams])
  const ticket = await findPublicTicket(reference, token ?? '')
  if (!ticket) notFound()
  const db = createAdminSupabase()
  const [typeResult, editionResult] = await Promise.all([
    db.from('ticket_types').select('name').eq('id', ticket.ticket_type_id).single(),
    db.from('event_editions').select('name,event_date,venue,city').eq('id', ticket.edition_id).single(),
  ])
  if (typeResult.error || editionResult.error) throw new Error('Billet indisponible.')
  try { await ensureTicketArtifacts(ticket.id) } catch { /* The ticket stays valid; an admin can regenerate its image. */ }
  const artifactUrl = `/tickets/download/${ticket.public_reference}?token=${ticket.qr_token}`
  const status = ticketStatusLabels[ticket.status] ?? ticket.status
  return <main id="main-content" className="page-container public-ticket-page">
    <PageHero eyebrow="BILLET OFFICIEL" title={editionResult.data.name} description={`${supportedClubLabels[ticket.supported_club]} · ${typeResult.data.name} · ${status}`} />
    <section className="public-ticket-details" aria-labelledby="public-ticket-details-title">
      <h2 id="public-ticket-details-title">Détails du billet</h2>
      <dl>
        <div><dt>Titulaire</dt><dd>{ticket.holder_name}</dd></div>
        {ticket.holder_phone && <div><dt>Téléphone renseigné</dt><dd>{ticket.holder_phone}</dd></div>}
        {ticket.holder_email && <div><dt>E-mail renseigné</dt><dd>{ticket.holder_email}</dd></div>}
        <div><dt>Club soutenu</dt><dd>{supportedClubLabels[ticket.supported_club]}</dd></div>
        <div><dt>Catégorie</dt><dd>{typeResult.data.name}</dd></div>
        <div><dt>Format choisi</dt><dd>{ticket.delivery_mode === 'printed' ? 'Billet imprimé' : 'Billet numérique'}</dd></div>
        <div><dt>Prix</dt><dd>{formatXaf(ticket.price_xaf)}</dd></div>
        <div><dt>Date</dt><dd>{formatEventDate(editionResult.data.event_date)}</dd></div>
        <div><dt>Lieu</dt><dd>{editionResult.data.venue}, {editionResult.data.city}</dd></div>
      </dl>
    </section>
    {ticket.is_test && <div className="test-banner">BILLET DE TEST — SANS DROIT D’ENTRÉE</div>}
    {ticket.artifact_status === 'failed' && <p role="status">Le fichier du billet est momentanément indisponible. Réessayez dans quelques instants ou contactez l’organisation.</p>}
    <div className="public-ticket-artifact"><img src={`${artifactUrl}&format=png`} alt={`Billet Classico Mboa ${ticket.ticket_code}`} />
      <div className="account-actions"><Link className="button button-primary" href={`${artifactUrl}&format=png&download=1`}>Télécharger le billet PNG</Link><Link className="button button-outline" href={`${artifactUrl}&format=pdf&download=1`}>Télécharger le PDF</Link></div>
      <p>Code billet : <strong>{ticket.ticket_code}</strong> · Présentez le QR code à l’entrée.</p>
    </div>
    <Link className="text-link" href="/tickets/retrieve">Retrouver une autre commande →</Link>
  </main>
}
