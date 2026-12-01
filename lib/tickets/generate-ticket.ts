import 'server-only'
import { createAdminSupabase } from '../supabase/admin'
import { renderTicketArtwork, type TicketRenderEdition, type TicketRenderRecord, type TicketRenderType } from './ticket-renderer'
import { ticketTemplateVersion } from './ticket-template-config'

export async function ensureTicketArtifacts(ticketId: string, force = false) {
  const db = createAdminSupabase()
  const { data: ticket, error: ticketError } = await db.from('tickets').select('id,edition_id,ticket_type_id,order_id,ticket_code,qr_token,public_reference,holder_name,supported_club,delivery_mode,price_xaf,status,is_test,artifact_status,ticket_image_path,ticket_pdf_path,template_version').eq('id', ticketId).maybeSingle()
  if (ticketError || !ticket) throw new Error('TICKET_NOT_FOUND')
  if (!force && ticket.artifact_status === 'generated' && ticket.ticket_image_path && ticket.ticket_pdf_path && ticket.template_version === ticketTemplateVersion) return { imagePath: ticket.ticket_image_path, pdfPath: ticket.ticket_pdf_path }
  try {
    const [typeResult, editionResult] = await Promise.all([
      db.from('ticket_types').select('name,price_xaf').eq('id', ticket.ticket_type_id).single(),
      db.from('event_editions').select('edition_number,name,event_date,event_time,venue,city,timezone,season_label').eq('id', ticket.edition_id).single(),
    ])
    if (typeResult.error || editionResult.error) throw new Error('TICKET_RENDER_DATA_UNAVAILABLE')
    const artifacts = await renderTicketArtwork(ticket as TicketRenderRecord, typeResult.data as TicketRenderType, editionResult.data as TicketRenderEdition)
    const imagePath = `${ticket.edition_id}/${ticket.ticket_code}.png`
    const pdfPath = `${ticket.edition_id}/${ticket.ticket_code}.pdf`
    const storage = db.storage.from('issued-tickets')
    const [pngUpload, pdfUpload] = await Promise.all([
      storage.upload(imagePath, artifacts.png, { contentType: 'image/png', upsert: true, cacheControl: '0' }),
      storage.upload(pdfPath, artifacts.pdf, { contentType: 'application/pdf', upsert: true, cacheControl: '0' }),
    ])
    if (pngUpload.error || pdfUpload.error) throw new Error('TICKET_ARTIFACT_UPLOAD_FAILED')
    const { error: updateError } = await db.from('tickets').update({ artifact_status: 'generated', ticket_image_path: imagePath, ticket_pdf_path: pdfPath, template_version: ticketTemplateVersion, updated_at: new Date().toISOString() }).eq('id', ticket.id)
    if (updateError) throw new Error('TICKET_ARTIFACT_SAVE_FAILED')
    return { imagePath, pdfPath }
  } catch (error) {
    await db.from('tickets').update({ artifact_status: 'failed', updated_at: new Date().toISOString() }).eq('id', ticket.id)
    throw error
  }
}

export async function findPublicTicket(publicReference: string, token: string) {
  if (!/^[a-f0-9]{32}$/.test(publicReference) || !/^[a-f0-9]{64}$/.test(token)) return null
  const { data, error } = await createAdminSupabase().from('tickets')
    .select('id,edition_id,ticket_type_id,order_id,ticket_code,public_reference,qr_token,holder_name,holder_phone,holder_email,supported_club,delivery_mode,price_xaf,status,is_test,artifact_status,ticket_image_path,ticket_pdf_path,issued_at,checked_in_at,source')
    .eq('public_reference', publicReference).eq('qr_token', token).maybeSingle()
  if (error) throw new Error('TICKET_LOOKUP_FAILED')
  return data
}
