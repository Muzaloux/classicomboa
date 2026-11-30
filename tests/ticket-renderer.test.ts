import assert from 'node:assert/strict'
import { access } from 'node:fs/promises'
import { test } from 'node:test'
import sharp from 'sharp'
import { BinaryBitmap, HybridBinarizer, QRCodeReader, RGBLuminanceSource } from '@zxing/library'
import { renderTicketArtwork, type TicketRenderEdition, type TicketRenderRecord } from '../lib/tickets/ticket-renderer'
import { ticketRegions, ticketTemplates } from '../lib/tickets/ticket-template-config'

const edition: TicketRenderEdition = { edition_number: 8, name: 'CLASSICO MBOA · 8E ÉDITION', event_date: '2026-12-20', event_time: '13:00:00', venue: 'STADE ANNEXE BEPANDA', city: 'DOUALA', timezone: 'Africa/Douala', season_label: '2026/2027' }
const baseTicket: TicketRenderRecord = {
  id: '00000000-0000-4000-8000-000000000001', edition_id: 'edition-8', ticket_type_id: '00000000-0000-4000-8000-000000000002', order_id: '00000000-0000-4000-8000-000000000003',
  ticket_code: 'CM8-RM-000001', qr_token: 'a'.repeat(64), public_reference: 'b'.repeat(32), holder_name: 'TEST VISITOR', supported_club: 'real_mboa', delivery_mode: 'digital', price_xaf: 1000, status: 'valid', is_test: false,
  artifact_status: 'pending', ticket_image_path: null, ticket_pdf_path: null,
}

test('approved Real Mboa and Barça Mboa templates render a print PDF with the ticket QR token', async () => {
  for (const club of ['real_mboa', 'barca_mboa'] as const) {
    await access(ticketTemplates[club].file)
    const templateMetadata = await sharp(ticketTemplates[club].file).metadata()
    const ticket = { ...baseTicket, supported_club: club, ticket_code: club === 'real_mboa' ? 'CM8-RM-000001' : 'CM8-BM-000001', public_reference: club === 'real_mboa' ? 'b'.repeat(32) : 'c'.repeat(32) }
    const { png, pdf } = await renderTicketArtwork(ticket, { name: 'VIP', price_xaf: 2000 }, edition)
    const metadata = await sharp(png).metadata()
    assert.equal(metadata.width, templateMetadata.width)
    assert.equal(metadata.height, templateMetadata.height)
    assert.equal(pdf.subarray(0, 8).toString(), '%PDF-1.4')
    assert.ok(pdf.toString('latin1').endsWith('%%EOF\n'))

    const left = ticketRegions.qr.x + Math.round((ticketRegions.qr.width - ticketRegions.qr.imageSize) / 2)
    const top = ticketRegions.qr.y + Math.round((ticketRegions.qr.height - ticketRegions.qr.imageSize) / 2)
    const qrPixels = await sharp(png).extract({ left, top, width: ticketRegions.qr.imageSize, height: ticketRegions.qr.imageSize }).greyscale().raw().toBuffer({ resolveWithObject: true })
    const source = new RGBLuminanceSource(new Uint8ClampedArray(qrPixels.data), qrPixels.info.width, qrPixels.info.height)
    const decoded = new QRCodeReader().decode(new BinaryBitmap(new HybridBinarizer(source))).getText()
    assert.equal(decoded, `https://classicomboa.com/tickets/my/${ticket.public_reference}?token=${ticket.qr_token}`)
  }
})
