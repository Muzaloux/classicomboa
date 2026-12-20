import Link from 'next/link'
import { ownedOrder, testTicketingEnabled } from '../../../../lib/ticketing'
import { createAdminSupabase } from '../../../../lib/supabase/admin'
import { ensureTicketArtifacts } from '../../../../lib/tickets/generate-ticket'
import { orderStatusLabels, ticketStatusLabels, supportedClubLabels } from '../../../../lib/ticketing-validation'
import { formatXaf } from '../../../../lib/formatting'
import { currentEdition } from '../../../../data/current-edition'
import { PageHero } from '../../../../components/shared/page'
import { PrintTickets, TestPaymentForm } from '../../../../components/tickets/checkout-form'
import { formatPhone, paymentContacts, paymentWhatsAppUrl } from '../../../../lib/manual-payment'
export const dynamic = 'force-dynamic'
export const metadata = { title: 'Ma commande', robots: { index: false, follow: false }, referrer: 'no-referrer' as const }
export default async function OrderPage({ params, searchParams }: { params: Promise<{ reference: string }>; searchParams: Promise<{ email?: string }> }) {
  const [{ reference }, query] = await Promise.all([params, searchParams])
  const { order, token } = await ownedOrder(reference)
  const hasSixDigitRecoveryCode = /^\d{6}$/.test(token)
  const expired = order.status === 'pending' && Date.parse(order.expires_at) <= Date.now()
  const status = expired ? 'expired' : order.status
  const db = createAdminSupabase()
  const [ticketResult, itemResult, paymentResult] = await Promise.all([
    db.from('tickets').select('id,ticket_code,qr_token,public_reference,holder_name,status,is_test,supported_club,delivery_mode,artifact_status').eq('order_id', order.id).order('unit_number'),
    db.from('ticket_order_items').select('name').eq('order_id', order.id).single(),
    db.from('payment_transactions').select('contact,provider').eq('order_id', order.id).single(),
  ])
  if (ticketResult.error || itemResult.error || paymentResult.error) throw new Error('Billets indisponibles. Réessayez.')
  const tickets = ticketResult.data
  const contact = paymentResult.data.contact === 'youana' ? 'youana' : 'manuel'
  const renderedTickets = await Promise.all((tickets ?? []).map(async ticket => {
    try { await ensureTicketArtifacts(ticket.id); return { ...ticket, artifactReady: true } }
    catch { return { ...ticket, artifactReady: false } }
  }))
  return <main id="main-content" className="page-container"><PageHero eyebrow="MA COMMANDE" title={orderStatusLabels[status]} description={`${order.quantity} billet(s) · ${formatXaf(order.total_xaf)} · ${order.customer_name}`} />
    {order.is_test && <div className="test-banner">MODE TEST · Aucun paiement réel · Ne permet pas d’entrer à l’événement.</div>}
    {query.email === 'not_configured' && <p className="form-feedback error" role="status">Votre réservation est créée, mais l’e-mail de confirmation n’a pas pu être envoyé. Notez votre référence et votre code de récupération ci-dessous, puis continuez sur WhatsApp.</p>}
    {query.email === 'failed' && <p className="form-feedback error" role="status">Votre réservation est créée, mais l’envoi de l’e-mail a échoué. Notez votre référence et votre code de récupération ci-dessous, puis continuez sur WhatsApp.</p>}
    <p>{itemResult.data.name}</p><p className="order-reference">Référence : {order.reference}</p>
    <details className="recovery-details no-print"><summary>Conserver mon {hasSixDigitRecoveryCode ? 'code' : 'ancienne clé'} de récupération</summary><p>{hasSixDigitRecoveryCode ? 'Notez ce code à 6 chiffres avec votre référence dans un endroit privé. Ils permettent de retrouver vos billets sur un autre appareil.' : 'Conservez cette ancienne clé avec votre référence dans un endroit privé pour retrouver vos billets sur un autre appareil.'} Après confirmation du paiement, vos billets sont envoyés par e-mail si une adresse a été indiquée. Gardez aussi ces informations de récupération et ne les partagez pas sur WhatsApp.</p><code>{token}</code><Link href="/tickets/retrieve" className="text-link">Retrouver une commande →</Link></details>
    {status === 'pending' && <><p>Réservation valable jusqu’à {new Intl.DateTimeFormat('fr-CM', { timeStyle: 'short', timeZone: currentEdition.timezone }).format(new Date(order.expires_at))} (Douala).</p>{testTicketingEnabled() && <TestPaymentForm reference={reference} />}</>}
    {status === 'pending' && !order.is_test && <section className="payment-card content-section" aria-labelledby="payment-card-title"><div className="payment-card-heading"><span className={`payment-provider-badge provider-${contact}`} aria-hidden="true">{contact === 'manuel' ? 'MTN' : 'OM'}</span><div><span className="eyebrow">MOYEN DE PAIEMENT</span><h2 id="payment-card-title">{paymentContacts[contact].provider}</h2></div></div><div className="payment-card-details"><div><small>Montant à payer</small><strong>{formatXaf(order.total_xaf)}</strong></div><div><small>Référence</small><strong>{order.reference}</strong></div><div className="payment-number"><small>Numéro de paiement</small><strong>{formatPhone(paymentContacts[contact].paymentNumber ?? paymentContacts[contact].contactNumber)}</strong></div>{paymentContacts[contact].accountName && <div><small>Nom du compte</small><strong>{paymentContacts[contact].accountName}</strong></div>}</div><p className="payment-warning"><strong>Avant de valider, vérifiez que le nom du bénéficiaire affiché par {paymentContacts[contact].provider} correspond bien à celui confirmé par l’organisation.</strong></p><p>Effectuez le paiement au numéro affiché, puis envoyez votre référence à {paymentContacts[contact].name} sur WhatsApp. L’ouverture de WhatsApp ne confirme pas le paiement.</p><a className="button button-primary" href={paymentWhatsAppUrl(contact, order)}>Continuer le paiement sur WhatsApp avec {paymentContacts[contact].name} →</a><p>Après vérification par l’organisation, vos billets et leurs QR codes seront envoyés à votre adresse e-mail. Actualisez cette page pour les afficher ici.</p><a className="text-link" href={'/tickets/order/' + order.reference}>Actualiser ma commande →</a></section>}
    {status === 'expired' && !order.is_test && <p>Si vous avez déjà payé, contactez {paymentContacts[contact].name} avec cette référence pour vérifier le reçu et les places disponibles avant toute nouvelle commande. <a className="text-link" href={'https://wa.me/' + paymentContacts[contact].contactNumber}>Contacter sur WhatsApp →</a></p>}
    {['failed', 'expired'].includes(status) && <Link className="button button-primary" href="/tickets">Créer une nouvelle commande</Link>}
    {!!renderedTickets.length && <><PrintTickets /><div className="ticket-grid">{renderedTickets.map(ticket => <article className="issued-ticket-card" key={ticket.ticket_code}><h2>{ticket.ticket_code}</h2><p>{supportedClubLabels[ticket.supported_club]} · {itemResult.data.name} · {ticketStatusLabels[ticket.status]}</p>{ticket.artifactReady ? <img className="issued-ticket-preview" src={`/tickets/download/${ticket.public_reference}?token=${ticket.qr_token}&format=png`} alt={`Billet ${ticket.ticket_code}`} /> : <p role="status">Le fichier du billet est en cours de préparation. Actualisez cette page dans un instant.</p>}<div className="account-actions"><Link className="button button-primary" href={`/tickets/my/${ticket.public_reference}?token=${ticket.qr_token}`}>Ouvrir mon billet</Link><Link className="button button-outline" href={`/tickets/download/${ticket.public_reference}?token=${ticket.qr_token}&format=png&download=1`}>Télécharger PNG</Link><Link className="button button-outline" href={`/tickets/download/${ticket.public_reference}?token=${ticket.qr_token}&format=pdf&download=1`}>Télécharger PDF</Link></div>{ticket.is_test && <strong>BILLET DE TEST — SANS DROIT D’ENTRÉE</strong>}</article>)}</div></>}
  </main>
}
