import { createAdminSupabase } from '../../../../lib/supabase/admin'
import { ensureTicketArtifacts, findPublicTicket } from '../../../../lib/tickets/generate-ticket'

export const dynamic = 'force-dynamic'

export async function GET(request: Request, { params }: { params: Promise<{ reference: string }> }) {
  const { reference } = await params
  const url = new URL(request.url)
  const token = url.searchParams.get('token') ?? ''
  const format = url.searchParams.get('format') === 'pdf' ? 'pdf' : 'png'
  const download = url.searchParams.get('download') === '1'
  const ticket = await findPublicTicket(reference, token)
  if (!ticket) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' } })
  let artifacts
  try { artifacts = await ensureTicketArtifacts(ticket.id) }
  catch { return new Response('Ticket file unavailable', { status: 503, headers: { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' } }) }
  const db = createAdminSupabase()
  let path = format === 'pdf' ? artifacts.pdfPath : artifacts.imagePath
  let { data, error } = await db.storage.from('issued-tickets').download(path)
  if (error || !data) {
    try {
      artifacts = await ensureTicketArtifacts(ticket.id, true)
      path = format === 'pdf' ? artifacts.pdfPath : artifacts.imagePath
      const retriedDownload = await db.storage.from('issued-tickets').download(path)
      data = retriedDownload.data
      error = retriedDownload.error
    } catch { /* Return a retryable response below. */ }
  }
  if (error || !data) return new Response('Ticket file unavailable', { status: 503, headers: { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' } })
  if (download) await db.from('tickets').update({ downloaded_at: new Date().toISOString() }).eq('id', ticket.id)
  const filename = `${ticket.ticket_code}.${format}`
  return new Response(Buffer.from(await data.arrayBuffer()), { headers: {
    'Content-Type': format === 'pdf' ? 'application/pdf' : 'image/png',
    'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${filename}"`,
    'Cache-Control': 'private, no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  } })
}
