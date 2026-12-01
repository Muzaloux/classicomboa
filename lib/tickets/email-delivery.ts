import 'server-only'
import fs from 'node:fs/promises'
import path from 'node:path'
import { currentEdition } from '../../data/current-edition'
import { sponsors } from '../../data/sponsors'
import { createAdminSupabase } from '../supabase/admin'
import { ensureTicketArtifacts } from './generate-ticket'

type TicketForEmail = {
  id: string
  ticket_code: string
  holder_name: string
  holder_email: string | null
  public_reference: string
  qr_token: string
  ticket_pdf_path: string | null
}

export type TicketEmailResult = 'sent' | 'not_configured' | 'no_recipient' | 'failed'

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!)
}

export async function sendTicketDeliveryEmail(recipient: string | null, holderName: string, tickets: TicketForEmail[], idempotencyKey: string): Promise<TicketEmailResult> {
  const apiKey = process.env.RESEND_API_KEY
  const from = process.env.RESEND_FROM_EMAIL
  if (!apiKey || !from) return 'not_configured'
  if (!recipient || !tickets.length) return 'no_recipient'

  try {
    const db = createAdminSupabase()
    const artifacts = await Promise.all(tickets.map(async ticket => {
      const generated = await ensureTicketArtifacts(ticket.id)
      const { data, error } = await db.storage.from('issued-tickets').download(generated.pdfPath)
      if (error || !data) throw new Error('TICKET_PDF_DOWNLOAD_FAILED')
      return { ticket, pdf: Buffer.from(await data.arrayBuffer()) }
    }))
    const logoAttachments = await Promise.all(sponsors.map(async sponsor => ({
      filename: path.basename(sponsor.image),
      content: (await fs.readFile(path.join(process.cwd(), 'public', sponsor.image))).toString('base64'),
      content_id: sponsor.id,
      content_type: 'image/png',
    })))
    const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://classicomboa.com').replace(/\/$/, '')
    const ticketLinks = artifacts.map(({ ticket }) => ({
      ticket,
      url: `${siteUrl}/tickets/my/${ticket.public_reference}?token=${ticket.qr_token}`,
    }))
    const date = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full', timeZone: currentEdition.timezone }).format(new Date(`${currentEdition.eventDate}T12:00:00Z`))
    const ticketHtml = ticketLinks.map(({ ticket, url }) => `<li style="margin:0 0 18px"><strong>${escapeHtml(ticket.ticket_code)}</strong><br><a href="${escapeHtml(url)}" style="display:inline-block;margin-top:8px;padding:12px 18px;background:#142a50;color:#fff;text-decoration:none;border-radius:6px">Ouvrir mon billet</a><br><span style="color:#555">Le PDF est également joint à cet e-mail.</span></li>`).join('')
    const logos = sponsors.map(sponsor => `<img src="cid:${escapeHtml(sponsor.id)}" alt="${escapeHtml(sponsor.name)}" style="max-width:180px;max-height:64px;object-fit:contain;margin:8px 16px">`).join('')
    const html = `<div style="font-family:Arial,sans-serif;max-width:640px;margin:auto;color:#17202a"><h1 style="color:#142a50">Vos billets Classico Mboa</h1><p>Bonjour ${escapeHtml(holderName)},</p><p>Votre commande est confirmée. Voici vos billets pour <strong>${escapeHtml(currentEdition.name)}</strong>.</p><p><strong>${escapeHtml(date)}</strong><br>${escapeHtml(currentEdition.venue)}, ${escapeHtml(currentEdition.city)}</p><ul style="padding-left:22px">${ticketHtml}</ul><p>Présentez le QR code de chaque billet à l’entrée. Chaque billet ne peut être scanné qu’une seule fois.</p><hr style="border:0;border-top:1px solid #ddd;margin:28px 0"><div style="text-align:center">${logos}</div></div>`
    const text = `Bonjour ${holderName},\n\nVotre commande est confirmée pour ${currentEdition.name}.\n${date} — ${currentEdition.venue}, ${currentEdition.city}.\n\n${ticketLinks.map(({ ticket, url }) => `${ticket.ticket_code}: ${url} (PDF joint)`).join('\n')}\n\nPrésentez le QR code à l’entrée. Chaque billet ne peut être scanné qu’une seule fois.`
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey.slice(0, 256) },
      body: JSON.stringify({
        from,
        to: [recipient],
        subject: `Vos billets Classico Mboa — ${currentEdition.name}`,
        html,
        text,
        attachments: [
          ...artifacts.map(({ ticket, pdf }) => ({ filename: `${ticket.ticket_code}.pdf`, content: pdf.toString('base64'), content_type: 'application/pdf' })),
          ...logoAttachments,
        ],
      }),
      signal: AbortSignal.timeout(15_000),
    })
    if (!response.ok) {
      console.error('Ticket email provider rejected request', response.status, await response.text().catch(() => ''))
      return 'failed'
    }
    return 'sent'
  } catch (error) {
    console.error('Ticket email delivery failed', error)
    return 'failed'
  }
}
