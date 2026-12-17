import fs from 'node:fs/promises'
import QRCode from 'qrcode'
import sharp from 'sharp'
import { formatXaf } from '../formatting'
import { ticketCanvas, ticketRegions, ticketSponsorLogo, ticketSponsorRemoval, ticketTemplates, type TicketTemplateKey } from './ticket-template-config'

export type TicketRenderRecord = {
  id: string; edition_id: string; ticket_type_id: string; order_id: string
  ticket_code: string; qr_token: string; public_reference: string; holder_name: string
  supported_club: string; delivery_mode: string; price_xaf: number; status: string
  is_test: boolean; artifact_status: string; ticket_image_path: string | null; ticket_pdf_path: string | null
}
export type TicketRenderType = { name: string; price_xaf: number }
export type TicketRenderEdition = { edition_number: number; name: string; event_date: string; event_time: string | null; venue: string; city: string; timezone: string; season_label: string | null }

function xml(value: string) {
  return value.replace(/[<>&"']/g, character => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[character]!)
}

function fitFont(value: string, width: number, preferred: number, minimum = 17) {
  return Math.max(minimum, Math.min(preferred, Math.floor(width / Math.max(value.length * .58, 1))))
}

function eventDateText(edition: TicketRenderEdition) {
  const [year, month, day] = edition.event_date.split('-').map(Number)
  const date = new Intl.DateTimeFormat('fr-CM', { day: '2-digit', month: 'long', year: 'numeric', timeZone: edition.timezone || 'Africa/Douala' }).format(new Date(Date.UTC(year, month - 1, day, 12)))
  const time = edition.event_time?.slice(0, 5)
  return `${date}${time ? ` — ${time}` : ''}`.toLocaleUpperCase('fr-CM')
}

function overlaySvg(ticket: TicketRenderRecord, type: TicketRenderType, edition: TicketRenderEdition) {
  const region = ticketRegions
  const accent = ticketTemplates[ticket.supported_club as TicketTemplateKey].accent
  const eventTitle = edition.name.toLocaleUpperCase('fr-CM')
  const date = eventDateText(edition)
  const venue = `${edition.venue}${edition.city ? `, ${edition.city}` : ''}`.toLocaleUpperCase('fr-CM')
  const holder = ticket.holder_name.toLocaleUpperCase('fr-CM')
  const price = formatXaf(ticket.price_xaf)
  const code = ticket.ticket_code
  const cover = (r: { x: number; y: number; width: number; height: number }) => `<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" fill="#fff"/>`
  const text = (value: string, x: number, baseline: number, width: number, preferred: number, weight = 800) => `<text x="${x}" y="${baseline}" fill="#10151d" font-family="Arial,Helvetica,sans-serif" font-size="${fitFont(value, width, preferred)}" font-weight="${weight}" textLength="${width}" lengthAdjust="spacingAndGlyphs">${xml(value)}</text>`
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${ticketCanvas.width}" height="${ticketCanvas.height}" viewBox="0 0 ${ticketCanvas.width} ${ticketCanvas.height}">
    ${cover(region.eventTitle)}${text(eventTitle, 100, region.eventTitle.baseline, 680, 40)}
    ${cover(region.eventDate)}${text(date, 165, region.eventDate.baseline, 630, 32)}
    ${cover(region.venue)}${text(venue, 165, region.venue.baseline, 630, 32)}
    ${cover(region.holder)}${text(holder, 153, region.holder.baseline, 278, 31)}
    ${cover(region.basePrice)}${text(price, 863, region.basePrice.baseline, 238, 30)}
    <rect x="${region.ticketType.x}" y="${region.ticketType.y}" width="${region.ticketType.width}" height="${region.ticketType.height}" rx="18" fill="${accent}"/>
    <text x="${region.ticketType.x + region.ticketType.width / 2}" y="${region.ticketType.baseline}" fill="#050505" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="${fitFont(type.name.toLocaleUpperCase('fr-CM'), region.ticketType.width - 24, 31)}" font-weight="900">${xml(type.name.toLocaleUpperCase('fr-CM'))}</text>
    <rect x="${region.totalPrice.x}" y="${region.totalPrice.y}" width="${region.totalPrice.width}" height="${region.totalPrice.height}" rx="18" fill="${accent}"/>
    <text x="${region.totalPrice.x + region.totalPrice.width / 2}" y="${region.totalPrice.baseline}" fill="#050505" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="${fitFont(price, region.totalPrice.width - 20, 30)}" font-weight="900">${xml(price)}</text>
    <rect x="${region.qr.x}" y="${region.qr.y}" width="${region.qr.width}" height="${region.qr.height}" fill="#fff"/>
    <rect x="${region.ticketCode.x}" y="${region.ticketCode.y}" width="${region.ticketCode.width}" height="${region.ticketCode.height}" rx="11" fill="#111820"/>
    <text x="${region.ticketCode.x + region.ticketCode.width / 2}" y="${region.ticketCode.baseline}" fill="#fff" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="${fitFont(code, region.ticketCode.width - 24, 30)}" font-weight="900">${xml(code)}</text>
  </svg>`)
}

async function makeSponsorRemovalPatch(background: Buffer) {
  const { data, info } = await sharp(background).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const { left, right, top, height } = ticketSponsorRemoval
  const channels = info.channels
  const patch = Buffer.alloc((right - left) * height * channels)
  const sampleWidth = 6
  for (let y = 0; y < height; y++) {
    const sourceY = top + y
    for (let x = left; x < right; x++) {
      const amount = (x - left) / (right - left - 1)
      const patchOffset = (y * (right - left) + x - left) * channels
      for (let channel = 0; channel < channels; channel++) {
        let leftColor = 0, rightColor = 0
        for (let sample = 0; sample < sampleWidth; sample++) {
          leftColor += data[(sourceY * info.width + left - sampleWidth + sample) * channels + channel]
          rightColor += data[(sourceY * info.width + right + sample) * channels + channel]
        }
        leftColor /= sampleWidth
        rightColor /= sampleWidth
        patch[patchOffset + channel] = Math.round(leftColor * (1 - amount) + rightColor * amount)
      }
    }
  }
  return { input: patch, raw: { width: right - left, height, channels }, top, left }
}

async function cleanMyStoreArtwork(source: Buffer) {
  const { data, info } = await sharp(source).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const centerX = (info.width - 1) / 2
  const centerY = (info.height - 1) / 2
  const clearRadius = Math.min(info.width, info.height) * .466
  const fadeRadius = clearRadius - 8
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
    const offset = (y * info.width + x) * info.channels
    const distance = Math.hypot(x - centerX, y - centerY)
    if (distance >= clearRadius) data[offset + 3] = 0
    else if (distance > fadeRadius) data[offset + 3] = Math.round(data[offset + 3] * (clearRadius - distance) / (clearRadius - fadeRadius))
  }
  return sharp(data, { raw: info }).png().toBuffer()
}

export function makeTicketPdf(jpeg: Buffer, width: number, height: number) {
  const pageWidth = 841.89
  const pageHeight = pageWidth * height / width
  const content = Buffer.from(`q\n${pageWidth} 0 0 ${pageHeight} 0 0 cm\n/Im0 Do\nQ\n`)
  const objects = [
    Buffer.from('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n'),
    Buffer.from('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n'),
    Buffer.from(`3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>\nendobj\n`),
    Buffer.concat([Buffer.from(`4 0 obj\n<< /Length ${content.length} >>\nstream\n`), content, Buffer.from('endstream\nendobj\n')]),
    Buffer.concat([Buffer.from(`5 0 obj\n<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`), jpeg, Buffer.from('\nendstream\nendobj\n')]),
  ]
  const header = Buffer.from('%PDF-1.4\n%âãÏÓ\n', 'binary')
  const chunks = [header]
  const offsets = [0]
  let length = header.length
  for (const object of objects) { offsets.push(length); chunks.push(object); length += object.length }
  const xrefOffset = length
  const xref = [`xref\n0 ${objects.length + 1}\n`, '0000000000 65535 f \n', ...offsets.slice(1).map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`), `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`].join('')
  chunks.push(Buffer.from(xref))
  return Buffer.concat(chunks)
}

export async function renderTicketArtwork(ticket: TicketRenderRecord, type: TicketRenderType, edition: TicketRenderEdition) {
  const template = ticketTemplates[ticket.supported_club as TicketTemplateKey]
  if (!template) throw new Error('UNKNOWN_TICKET_CLUB')
  const [background, sponsorLogoSource] = await Promise.all([
    fs.readFile(template.file),
    fs.readFile(ticketSponsorLogo.file),
  ])
  const sponsorRemoval = await makeSponsorRemovalPatch(background)
  const cleanSponsorLogo = await cleanMyStoreArtwork(sponsorLogoSource)
  const qrContent = `https://classicomboa.com/tickets/my/${ticket.public_reference}?token=${ticket.qr_token}`
  const qr = await QRCode.toBuffer(qrContent, { type: 'png', width: 640, margin: 3, errorCorrectionLevel: 'Q', color: { dark: '#000000', light: '#ffffff' } })
  const qrPng = await sharp(qr).resize(ticketRegions.qr.imageSize, ticketRegions.qr.imageSize, { fit: 'contain' }).png().toBuffer()
  const sponsorLogo = await sharp(cleanSponsorLogo).resize(ticketSponsorLogo.logo.width, ticketSponsorLogo.logo.height).png().toBuffer()
  const png = await sharp(background).composite([
    sponsorRemoval,
    { input: sponsorLogo, top: ticketSponsorLogo.logo.y, left: ticketSponsorLogo.logo.x },
    { input: overlaySvg(ticket, type, edition), top: 0, left: 0 },
    { input: qrPng, top: ticketRegions.qr.y + Math.round((ticketRegions.qr.height - ticketRegions.qr.imageSize) / 2), left: ticketRegions.qr.x + Math.round((ticketRegions.qr.width - ticketRegions.qr.imageSize) / 2) },
  ]).png().toBuffer()
  const meta = await sharp(png).metadata()
  if (!meta.width || !meta.height) throw new Error('TICKET_IMAGE_METADATA_MISSING')
  const jpeg = await sharp(png).flatten({ background: '#ffffff' }).jpeg({ quality: 96, chromaSubsampling: '4:4:4' }).toBuffer()
  return { png, pdf: makeTicketPdf(jpeg, meta.width, meta.height) }
}
