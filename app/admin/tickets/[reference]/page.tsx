import { notFound } from 'next/navigation'
import { getRoleAccess } from '../../../../lib/auth'
import { currentEdition } from '../../../../data/current-edition'
import { referenceSchema, orderStatusLabels, referralSourceLabels, ticketStatusLabels, supportedClubLabels } from '../../../../lib/ticketing-validation'
import { formatXaf } from '../../../../lib/formatting'
import { PageHero } from '../../../../components/shared/page'
import { AdminNav } from '../../../../components/shared/admin-nav'
import { VoidTicketForm, ConfirmPaymentForm, ResendTicketsForm } from '../../../../components/tickets/admin-forms'
import { paymentContacts } from '../../../../lib/manual-payment'
import { ensureTicketArtifacts } from '../../../../lib/tickets/generate-ticket'
import { z } from 'zod'
import Link from 'next/link'
export const dynamic = 'force-dynamic'
export const metadata = { title: 'Détail de commande', robots: { index: false, follow: false } }
export default async function AdminOrder({ params, searchParams }: { params: Promise<{ reference: string }>; searchParams: Promise<{ email?: string }> }) {
  const identity = await getRoleAccess(currentEdition.id, ['admin', 'manager'])
  if (!identity) notFound()
  const { reference } = await params
  const { email: emailStatus } = await searchParams
  const isTicketId = z.string().uuid().safeParse(reference).success
  if (!isTicketId && !referenceSchema.safeParse(reference).success) notFound()
  const ticketLookup = isTicketId ? await identity.supabase.from('tickets').select('order_id').eq('id', reference).eq('edition_id', currentEdition.id).maybeSingle() : null
  if (ticketLookup && (ticketLookup.error || !ticketLookup.data)) notFound()
  let orderQuery = identity.supabase.from('ticket_orders').select('id,reference,customer_name,customer_email,customer_phone,quantity,total_xaf,status,is_test,referral_sources').eq('edition_id', currentEdition.id)
  orderQuery = ticketLookup?.data ? orderQuery.eq('id', ticketLookup.data.order_id) : orderQuery.eq('reference', reference)
  const { data: order, error } = await orderQuery.maybeSingle()
  if (error) throw new Error('Commande indisponible.')
  if (!order) notFound()
  const [tickets, payments] = await Promise.all([identity.supabase.from('tickets').select('id,ticket_code,status,checked_in_at,supported_club,delivery_mode,public_reference,qr_token,artifact_status,source,price_xaf,holder_email,holder_phone').eq('order_id', order.id).order('unit_number'), identity.supabase.from('payment_transactions').select('provider,amount_xaf,status,settled_at,contact,receipt_reference').eq('order_id', order.id)])
  if (tickets.error || payments.error) throw new Error('Détails indisponibles.')
  const scans = tickets.data.length ? await identity.supabase.from('ticket_checkins').select('ticket_id,result,gate,scanned_at').in('ticket_id', tickets.data.map(ticket => ticket.id)).order('scanned_at', { ascending: false }) : { data: [], error: null }
  if (scans.error) throw new Error('Historique de contrôle indisponible.')
  await Promise.all(tickets.data.map(ticket => ensureTicketArtifacts(ticket.id).catch(() => null)))
  return <main id="main-content" className="page-container"><PageHero eyebrow={order.is_test ? 'COMMANDE DE TEST' : 'COMMANDE'} title={order.customer_name} description={`${order.quantity} billet(s) · ${formatXaf(order.total_xaf)} · ${orderStatusLabels[order.status]}`} /><AdminNav /><p className="order-reference">{reference}</p><p>{order.customer_email && <>{order.customer_email} · </>}{order.customer_phone}</p>
    {emailStatus === 'sent' && <p role="status">Le billet a été envoyé par e-mail.</p>}
    {emailStatus === 'not_configured' && <p role="status">L’e-mail n’est pas configuré dans Netlify. Ajoutez RESEND_API_KEY et RESEND_FROM_EMAIL pour activer l’envoi.</p>}
    {emailStatus === 'failed' && <p role="status">L’envoi a échoué. Vérifiez la configuration Resend puis réessayez ci-dessous.</p>}
    {emailStatus === 'no_recipient' && <p role="status">Aucun e-mail n’était indiqué pour ce billet.</p>}
    <h2>How they heard about the event</h2><p>{order.referral_sources.length ? order.referral_sources.map(source => referralSourceLabels[source] ?? source).join(', ') : 'Not specified'}</p>
    <h2>Paiement</h2>{payments.data.map(payment => <p key={payment.provider}>{payment.provider === 'test' ? 'Simulation — aucun encaissement' : 'Mobile Money via WhatsApp'} · {payment.status === 'successful' ? 'Confirmé' : payment.status === 'pending' ? 'En attente de vérification' : payment.status} · {formatXaf(payment.amount_xaf)}{payment.contact && <> · {paymentContacts[payment.contact === 'youana' ? 'youana' : 'manuel'].name}</>}{payment.receipt_reference && <> · Reçu : {payment.receipt_reference}</>}</p>)}
    {!order.is_test && order.status === 'paid' && <ResendTicketsForm reference={order.reference} email={order.customer_email} />}{!order.is_test && ['pending', 'expired'].includes(order.status) && <ConfirmPaymentForm reference={order.reference} amount={order.total_xaf} />}<h2>Billets</h2>{!tickets.data.length && <p>Aucun billet délivré.</p>}{tickets.data.map(ticket => <article className="inquiry-card" key={ticket.ticket_code}><h3>{ticket.ticket_code}</h3><p>{supportedClubLabels[ticket.supported_club]} · {ticket.delivery_mode === 'printed' ? 'Imprimé' : 'Numérique'} · {ticketStatusLabels[ticket.status]} · {formatXaf(ticket.price_xaf)}</p><p>Émission : {ticket.source} · Artefact : {ticket.artifact_status}</p>{ticket.holder_email && <p>{ticket.holder_email} · {ticket.holder_phone}</p>}<img className="admin-ticket-preview" src={`/tickets/download/${ticket.public_reference}?token=${ticket.qr_token}&format=png`} alt={`Aperçu du billet ${ticket.ticket_code}`} /><div className="account-actions"><Link className="text-link" href={`/tickets/my/${ticket.public_reference}?token=${ticket.qr_token}`} target="_blank" rel="noreferrer">Ouvrir le billet</Link><Link className="text-link" href={`/tickets/download/${ticket.public_reference}?token=${ticket.qr_token}&format=pdf&download=1`}>Télécharger PDF</Link></div><h4>Historique des scans</h4>{scans.data.filter(scan => scan.ticket_id === ticket.id).length ? scans.data.filter(scan => scan.ticket_id === ticket.id).map((scan, index) => <p key={`${scan.scanned_at}-${index}`}>{scan.result} · {scan.gate} · {new Intl.DateTimeFormat('fr-CM', { dateStyle: 'short', timeStyle: 'short', timeZone: currentEdition.timezone }).format(new Date(scan.scanned_at))}</p>) : <p>Aucun scan enregistré.</p>}{ticket.status === 'valid' && <VoidTicketForm code={ticket.ticket_code} />}</article>)}
  </main>
}
