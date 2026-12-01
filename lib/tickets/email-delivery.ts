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
    const mainLogoAttachment = {
      filename: 'classico-mboa-logo.png',
      content: (await fs.readFile(path.join(process.cwd(), 'public/classico-mboa-logo-transparent.png'))).toString('base64'),
      content_id: 'classico-mboa-logo',
      content_type: 'image/png',
    }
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
    const ticketHtml = ticketLinks.map(({ ticket, url }, index) => `<tr><td style="padding:0 0 14px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e2e7ef;border-radius:10px;background:#fff"><tr><td style="padding:18px 20px"><div style="font-size:11px;letter-spacing:1.5px;color:#697586;font-weight:bold">BILLET ${String(index + 1).padStart(2, '0')}</div><div style="font-size:20px;line-height:1.35;font-weight:bold;color:#10213d;margin:6px 0 14px">${escapeHtml(ticket.ticket_code)}</div><a href="${escapeHtml(url)}" style="display:inline-block;background:#d3ad59;color:#101827;text-decoration:none;font-weight:bold;font-size:14px;padding:12px 18px;border-radius:6px">Afficher mon billet&nbsp; →</a><div style="font-size:12px;line-height:1.5;color:#697586;margin-top:12px">Le billet PDF est joint à cet e-mail.</div></td></tr></table></td></tr>`).join('')
    const sponsorCells = sponsors.map(sponsor => `<td align="center" style="padding:12px 14px"><img src="cid:${escapeHtml(sponsor.id)}" alt="${escapeHtml(sponsor.name)}" width="130" style="display:block;width:130px;max-width:100%;height:auto;max-height:58px;object-fit:contain"></td>`).join('')
    const html = `<!doctype html><html lang="fr"><body style="margin:0;padding:24px 10px;background:#f1f3f7;font-family:Arial,Helvetica,sans-serif;color:#17202a"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;margin:0 auto;background:#fff;border-radius:14px;overflow:hidden"><tr><td style="background:#0b1830;padding:24px 28px;border-bottom:4px solid #d3ad59"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="vertical-align:middle;padding-right:14px"><img src="cid:classico-mboa-logo" width="52" height="54" alt="" style="display:block;width:52px;height:54px;object-fit:contain"></td><td style="vertical-align:middle"><div style="color:#fff;font-size:18px;line-height:1.2;font-weight:bold;letter-spacing:1px">EL CLASSICO <span style="color:#e0bd6d">MBOA</span></div><div style="color:#bac5d6;font-size:11px;letter-spacing:2px;margin-top:5px">FOOTBALL · CULTURE · COMMUNAUTÉ</div></td></tr></table></td></tr><tr><td style="padding:30px 28px 16px"><div style="font-size:11px;letter-spacing:1.6px;color:#97762f;font-weight:bold">COMMANDE CONFIRMÉE</div><h1 style="font-size:26px;line-height:1.2;color:#10213d;margin:9px 0 14px">Vos billets sont prêts.</h1><p style="font-size:15px;line-height:1.65;margin:0 0 18px">Bonjour ${escapeHtml(holderName)}, votre commande pour <strong>${escapeHtml(currentEdition.name)}</strong> est confirmée. Retrouvez vos billets ci-dessous.</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px;background:#f6f7f9;border-radius:8px"><tr><td style="padding:14px 16px;font-size:14px;line-height:1.6;color:#344054"><strong style="color:#10213d">${escapeHtml(date)}</strong><br>${escapeHtml(currentEdition.venue)}, ${escapeHtml(currentEdition.city)}</td></tr></table><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${ticketHtml}</table><div style="margin:10px 0 8px;padding:15px 16px;background:#fff8e8;border-left:3px solid #d3ad59;font-size:13px;line-height:1.6;color:#514323"><strong>À l’entrée</strong><br>Présentez le QR code affiché sur chaque billet. Chaque billet ne peut être scanné qu’une seule fois.</div></td></tr><tr><td style="padding:10px 28px 24px"><div style="height:1px;background:#e7eaf0"></div><div style="padding-top:18px;text-align:center;color:#697586;font-size:10px;letter-spacing:1.5px;font-weight:bold">AVEC LE SOUTIEN DE NOS PARTENAIRES</div><table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin:2px auto 0"><tr>${sponsorCells}</tr></table><div style="text-align:center;color:#8993a2;font-size:11px;line-height:1.5">Classico Mboa · Douala, Cameroun<br><a href="${escapeHtml(siteUrl)}" style="color:#59677d;text-decoration:underline">${escapeHtml(siteUrl.replace(/^https?:\/\//, ''))}</a></div></td></tr></table></body></html>`
    const text = `CLASSICO MBOA — ${currentEdition.name}\n\nBonjour ${holderName}, votre commande est confirmée.\n${date} — ${currentEdition.venue}, ${currentEdition.city}.\n\n${ticketLinks.map(({ ticket, url }, index) => `BILLET ${String(index + 1).padStart(2, '0')} · ${ticket.ticket_code}\nAfficher mon billet : ${url}\nLe billet PDF est joint à cet e-mail.`).join('\n\n')}\n\nÀ l’entrée, présentez le QR code de chaque billet. Chaque billet ne peut être scanné qu’une seule fois.\n\nAvec le soutien de nos partenaires.\n${siteUrl}`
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
          mainLogoAttachment,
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
