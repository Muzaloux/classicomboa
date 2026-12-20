import 'server-only'
import { formatPhone, paymentContacts, paymentWhatsAppUrl } from '../manual-payment'
import { formatXaf } from '../formatting'

type OrderConfirmation = {
  reference: string
  accessCode: string
  name: string
  email: string
  typeName: string
  quantity: number
  totalXaf: number
  contact: keyof typeof paymentContacts
}

export type OrderEmailResult = 'sent' | 'not_configured' | 'failed'

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!)
}

export async function sendOrderConfirmationEmail(order: OrderConfirmation): Promise<OrderEmailResult> {
  const apiKey = process.env.RESEND_API_KEY
  const from = process.env.RESEND_FROM_EMAIL
  if (!apiKey || !from) return 'not_configured'

  const contact = paymentContacts[order.contact]
  const whatsappUrl = paymentWhatsAppUrl(order.contact, {
    reference: order.reference,
    quantity: order.quantity,
    total_xaf: order.totalXaf,
    customer_name: order.name,
  })
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://classicomboa.com').replace(/\/$/, '')
  const subject = `Finalisez votre commande ${order.reference} · Classico Mboa`
  const paymentDetails = `${contact.provider} · ${contact.accountName} · ${contact.paymentNumber ? formatPhone(contact.paymentNumber) : `Contact WhatsApp ${formatPhone(contact.contactNumber)}`}`
  const html = `<!doctype html><html lang="fr"><body style="margin:0;padding:24px 10px;background:#f1f3f7;font-family:Arial,Helvetica,sans-serif;color:#17202a"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden"><tr><td style="padding:22px 26px;background:#0b1830;border-bottom:4px solid #d3ad59;color:#fff;font-size:18px;font-weight:bold;letter-spacing:1px">CLASSICO <span style="color:#e0bd6d">MBOA</span><div style="margin-top:5px;color:#bac5d6;font-size:10px;letter-spacing:1.5px">BILLETTERIE · COMMANDE ENREGISTRÉE</div></td></tr><tr><td style="padding:28px"><h1 style="margin:0 0 12px;color:#10213d;font-size:23px">Bonjour ${escapeHtml(order.name)},</h1><p style="font-size:14px;line-height:1.65">Votre réservation est enregistrée. Pour terminer votre achat, effectuez le paiement puis envoyez votre référence à ${escapeHtml(contact.name)} sur WhatsApp.</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0;background:#f6f7f9;border-radius:8px"><tr><td style="padding:16px;font-size:13px;line-height:1.8"><strong>Commande :</strong> ${escapeHtml(order.reference)}<br><strong>Catégorie :</strong> ${escapeHtml(order.typeName)}<br><strong>Billets :</strong> ${order.quantity}<br><strong>Montant :</strong> ${escapeHtml(formatXaf(order.totalXaf))}<br><strong>Paiement :</strong> ${escapeHtml(paymentDetails)}</td></tr></table><p style="font-size:13px;line-height:1.6">Votre code privé pour retrouver cette commande : <strong style="font-size:19px;letter-spacing:3px;color:#10213d">${escapeHtml(order.accessCode)}</strong><br>Gardez ce code avec votre référence. Vos billets et leurs QR codes seront envoyés après vérification du paiement par l’organisation.</p><p style="margin:24px 0"><a href="${escapeHtml(whatsappUrl)}" style="display:inline-block;padding:13px 18px;border-radius:6px;background:#25d366;color:#073b1c;text-decoration:none;font-weight:bold;font-size:14px">Continuer sur WhatsApp avec ${escapeHtml(contact.name)} →</a></p><p style="font-size:11px;line-height:1.6;color:#697586">Si le bouton ne s’ouvre pas, copiez la référence <strong>${escapeHtml(order.reference)}</strong> et contactez ${escapeHtml(contact.name)} au +${escapeHtml(contact.contactNumber)}. L’ouverture de WhatsApp ne confirme pas le paiement.</p></td></tr><tr><td style="padding:16px 28px;background:#f6f7f9;color:#8993a2;font-size:11px">Classico Mboa · Douala, Cameroun<br><a href="${escapeHtml(siteUrl)}" style="color:#59677d">${escapeHtml(siteUrl.replace(/^https?:\/\//, ''))}</a></td></tr></table></body></html>`
  const text = `CLASSICO MBOA — RÉSERVATION ENREGISTRÉE\n\nBonjour ${order.name},\n\nVotre réservation est enregistrée. Pour terminer votre achat, effectuez le paiement puis envoyez votre référence à ${contact.name} sur WhatsApp.\n\nCommande : ${order.reference}\nCatégorie : ${order.typeName}\nBillets : ${order.quantity}\nMontant : ${formatXaf(order.totalXaf)}\nPaiement : ${paymentDetails}\n\nCode privé pour retrouver cette commande : ${order.accessCode}\nGardez ce code avec votre référence. Vos billets et leurs QR codes seront envoyés après vérification du paiement par l’organisation.\n\nContinuer sur WhatsApp avec ${contact.name} : ${whatsappUrl}\nL’ouverture de WhatsApp ne confirme pas le paiement.\n\n${siteUrl}`

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `ticket-order-${order.reference}` },
      body: JSON.stringify({ from, to: [order.email], subject, html, text }),
      signal: AbortSignal.timeout(15_000),
    })
    if (!response.ok) {
      console.error('Ticket order email provider rejected request', response.status, await response.text().catch(() => ''))
      return 'failed'
    }
    return 'sent'
  } catch (error) {
    console.error('Ticket order email delivery failed', error)
    return 'failed'
  }
}
