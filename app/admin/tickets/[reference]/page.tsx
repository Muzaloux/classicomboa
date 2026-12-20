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
import { ticketWhatsAppUrl } from '../../../../lib/tickets/share-links'
import { z } from 'zod'
import Link from 'next/link'
export const dynamic = 'force-dynamic'
export const metadata = { title: 'Détail de commande', robots: { index: false, follow: false } }
export default async function AdminOrder({ params, searchParams }: { params: Promise<{ reference: string }>; searchParams: Promise<{ email?: string; delivery?: string }> }) {
  const identity = await getRoleAccess(currentEdition.id, ['admin', 'manager'])
  if (!identity) notFound()
  const { reference } = await params
  const { email: emailStatus, delivery } = await searchParams
  const isTicketId = z.string().uuid().safeParse(reference).success
  if (!isTicketId && !referenceSchema.safeParse(reference).success) notFound()
  const ticketLookup = isTicketId ? await identity.supabase.from('tickets').select('order_id').eq('id', reference).eq('edition_id', currentEdition.id).maybeSingle() : null
  if (ticketLookup && (ticketLookup.error || !ticketLookup.data)) notFound()
  let orderQuery = identity.supabase.from('ticket_orders').select('id,reference,customer_name,customer_email,customer_phone,quantity,total_xaf,status,is_test,referral_sources').eq('edition_id', currentEdition.id)
  orderQuery = ticketLookup?.data ? orderQuery.eq('id', ticketLookup.data.order_id) : orderQuery.eq('reference', reference)
  const { data: order, error } = await orderQuery.maybeSingle()
  if (error) throw new Error('Commande indisponible.')
  if (!order) notFound()
  const [tickets, payments] = await Promise.all([identity.supabase.from('tickets').select('id,ticket_code,holder_name,status,checked_in_at,supported_club,delivery_mode,public_reference,qr_token,artifact_status,source,price_xaf,holder_email,holder_phone').eq('order_id', order.id).order('unit_number'), identity.supabase.from('payment_transactions').select('provider,amount_xaf,status,settled_at,contact,receipt_reference').eq('order_id', order.id)])
  if (tickets.error || payments.error) throw new Error('Détails indisponibles.')
  const scans = tickets.data.length ? await identity.supabase.from('ticket_checkins').select('ticket_id,result,gate,scanned_at').in('ticket_id', tickets.data.map(ticket => ticket.id)).order('scanned_at', { ascending: false }) : { data: [], error: null }
  if (scans.error) throw new Error('Historique de contrôle indisponible.')
  await Promise.all(tickets.data.map(ticket => ensureTicketArtifacts(ticket.id).catch(() => null)))
  const unassignedStockOrder = tickets.data.length > 0 && tickets.data.every(ticket => ticket.source === 'import' && !ticket.holder_name)
  return <main id="main-content" className="page-container admin-ticket-detail"><PageHero eyebrow={order.is_test ? 'COMMANDE DE TEST' : 'COMMANDE'} title={order.customer_name} description={`${order.quantity} billet(s) · ${formatXaf(order.total_xaf)} · ${orderStatusLabels[order.status]}`} /><AdminNav /><Link className="admin-ticket-back" href="/admin/tickets">← Retour à la billetterie</Link><p className="order-reference">Référence : {reference}</p><p>{order.customer_email && <>{order.customer_email} · </>}{order.customer_phone}</p>
    {delivery === 'whatsapp' && <p className="admin-ticket-delivery-notice" role="status">Billet créé. Ouvrez WhatsApp sur le billet ci-dessous et appuyez sur Envoyer pour le transmettre au titulaire.</p>}
    {emailStatus === 'sent' && <p role="status">Le billet a été envoyé par e-mail.</p>}
    {emailStatus === 'not_configured' && <p role="status">L’e-mail n’est pas configuré dans Netlify. Ajoutez RESEND_API_KEY et RESEND_FROM_EMAIL pour activer l’envoi.</p>}
    {emailStatus === 'failed' && <p role="status">L’envoi a échoué. Vérifiez la configuration Resend puis réessayez ci-dessous.</p>}
    {emailStatus === 'no_recipient' && <p role="status">Aucun e-mail n’était indiqué pour ce billet.</p>}
    <details className="admin-ticket-meta"><summary>Source de l’acheteur</summary><p>{order.referral_sources.length ? order.referral_sources.map(source => referralSourceLabels[source] ?? source).join(', ') : 'Non renseignée'}</p></details>
    <h2>Paiement</h2>{payments.data.map(payment => <p key={payment.provider}>{payment.provider === 'test' ? 'Simulation — aucun encaissement' : 'Mobile Money via WhatsApp'} · {payment.status === 'successful' ? 'Confirmé' : payment.status === 'pending' ? 'En attente de vérification' : payment.status} · {formatXaf(payment.amount_xaf)}{payment.contact && <> · {paymentContacts[payment.contact === 'youana' ? 'youana' : 'manuel'].name}</>}{payment.receipt_reference && <> · Reçu : {payment.receipt_reference}</>}</p>)}
    {!order.is_test && order.status === 'paid' && !unassignedStockOrder && <ResendTicketsForm reference={order.reference} email={order.customer_email} />}{!order.is_test && ['pending', 'expired'].includes(order.status) && <ConfirmPaymentForm reference={order.reference} amount={order.total_xaf} />}<h2>Billets</h2>{!tickets.data.length && <p>Aucun billet délivré.</p>}{tickets.data.map(ticket => { const unassignedStock = ticket.source === 'import' && !ticket.holder_name; const whatsappUrl = unassignedStock ? null : ticketWhatsAppUrl(ticket.holder_phone || order.customer_phone, ticket.holder_name || order.customer_name, ticket); return <article className="inquiry-card admin-ticket-detail-card" key={ticket.ticket_code}><div className="admin-ticket-detail-heading"><div><span className={`admin-ticket-status${ticket.status === 'valid' ? ' is-valid' : ''}`}>{ticketStatusLabels[ticket.status]}</span><h3>{ticket.ticket_code}</h3></div><span>{supportedClubLabels[ticket.supported_club]} · {ticket.delivery_mode === 'printed' ? 'Imprimé' : 'Numérique'} · {formatXaf(ticket.price_xaf)}</span></div><p>Émission : {ticket.source === 'import' && !ticket.holder_name ? 'Stock manuel · titulaire à compléter' : ticket.source} · Fichier : {ticket.artifact_status}</p>{ticket.holder_email && <p>{ticket.holder_email} · {ticket.holder_phone}</p>}<div className="admin-ticket-share-actions"><Link className="button button-outline" href={`/tickets/my/${ticket.public_reference}?token=${ticket.qr_token}`} target="_blank" rel="noreferrer">Aperçu du billet</Link><Link className="button button-outline" href={`/tickets/download/${ticket.public_reference}?token=${ticket.qr_token}&format=pdf&download=1`}>Télécharger PDF</Link>{whatsappUrl && <a className="button button-whatsapp" href={whatsappUrl} target="_blank" rel="noreferrer">Envoyer sur WhatsApp</a>}</div><img className="admin-ticket-preview" src={`/tickets/download/${ticket.public_reference}?token=${ticket.qr_token}&format=png`} alt={`Aperçu du billet ${ticket.ticket_code}`} /><details className="admin-ticket-scans"><summary>Historique des scans</summary>{scans.data.filter(scan => scan.ticket_id === ticket.id).length ? scans.data.filter(scan => scan.ticket_id === ticket.id).map((scan, index) => <p key={`${scan.scanned_at}-${index}`}>{scan.result} · {scan.gate} · {new Intl.DateTimeFormat('fr-CM', { dateStyle: 'short', timeStyle: 'short', timeZone: currentEdition.timezone }).format(new Date(scan.scanned_at))}</p>) : <p>Aucun scan enregistré.</p>}</details>{ticket.status === 'valid' && <VoidTicketForm code={ticket.ticket_code} />}</article> })}
  </main>
}
