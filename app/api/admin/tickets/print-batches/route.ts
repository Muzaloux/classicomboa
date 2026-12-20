import { PDFDocument } from 'pdf-lib'
import { currentEdition } from '../../../../../data/current-edition'
import { getRoleAccess } from '../../../../../lib/auth'
import { createAdminSupabase } from '../../../../../lib/supabase/admin'
import { ensureTicketArtifacts } from '../../../../../lib/tickets/generate-ticket'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const PAGE_W = 841.89
const PAGE_H = 595.28
const HORIZONTAL_GUTTER = 2.83 // 1 mm

export async function POST(request: Request) {
  const identity = await getRoleAccess(currentEdition.id, ['admin', 'manager'])
  if (!identity) return Response.json({ error: 'Accès refusé.' }, { status: 403 })
  let input: unknown
  try { input = await request.json() } catch { return Response.json({ error: 'Requête incorrecte.' }, { status: 400 }) }
  const ids = input && typeof input === 'object' && 'ticketIds' in input && Array.isArray(input.ticketIds)
    ? [...new Set(input.ticketIds.filter((id): id is string => typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id)))] : []
  if (!ids.length || ids.length > 500) return Response.json({ error: 'Sélectionnez entre 1 et 500 billets.' }, { status: 400 })

  const db = createAdminSupabase()
  const batchDb = db as unknown as { from: (table: string) => any }
  const { data: tickets, error: ticketError } = await db.from('tickets')
    .select('id,edition_id,ticket_code,status,is_test,delivery_mode,supported_club,ticket_types!inner(name)')
    .eq('edition_id', currentEdition.id).eq('is_test', false).eq('status', 'valid').in('id', ids)
  if (ticketError || !tickets || tickets.length !== ids.length) return Response.json({ error: 'Un ou plusieurs billets ne sont plus valides ou sont introuvables.' }, { status: 400 })
  const ordered = [...tickets].sort((a, b) => {
    const club = (a.supported_club === 'real_mboa' ? 0 : 1) - (b.supported_club === 'real_mboa' ? 0 : 1)
    if (club) return club
    const aType = Array.isArray(a.ticket_types) ? a.ticket_types[0]?.name ?? '' : a.ticket_types.name
    const bType = Array.isArray(b.ticket_types) ? b.ticket_types[0]?.name ?? '' : b.ticket_types.name
    return aType.localeCompare(bType) || a.ticket_code.localeCompare(b.ticket_code)
  })
  const count = ordered.length
  const pages = Math.ceil(count / 6)
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: currentEdition.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()).replaceAll('-', '')
  const reference = `CM${currentEdition.editionNumber}-PRINT-${day}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`
  const { data: batch, error: batchError } = await batchDb.from('ticket_print_batches').insert({ edition_id: currentEdition.id, batch_reference: reference, created_by: identity.user.id, ticket_count: count, page_count: pages, status: 'generating' }).select('id').single()
  if (batchError || !batch) return Response.json({ error: 'Impossible de créer le lot. Appliquez la migration ticket_print_batches.' }, { status: 503 })
  await db.from('audit_events').insert({ edition_id: currentEdition.id, actor_id: identity.user.id, entity_id: batch.id, action: 'ticket.print_batch.created', new_status: 'generating' })

  try {
    const pdf = await PDFDocument.create()
    pdf.setTitle('Classico Mboa — Printed Tickets')
    pdf.setSubject(`Edition ${currentEdition.editionNumber} · ${reference}`)
    pdf.setKeywords(['Classico Mboa', 'tickets', reference])
    pdf.setCreator(identity.user.email ?? 'Classico Mboa Admin')
    pdf.setProducer('Classico Mboa ticket print system')
    pdf.setCreationDate(new Date())
    const bucket = db.storage.from('issued-tickets')
    const itemRows: { batch_id: string; ticket_id: string; page_number: number; slot_number: number }[] = []
    const cellW = (PAGE_W - HORIZONTAL_GUTTER) / 2
    const cellH = PAGE_H / 3
    for (let pageIndex = 0; pageIndex < pages; pageIndex++) {
      const page = pdf.addPage([PAGE_W, PAGE_H])
      for (let slot = 0; slot < 6; slot++) {
        const ticket = ordered[pageIndex * 6 + slot]
        if (!ticket) continue
        const row = Math.floor(slot / 2)
        const col = slot % 2
        const { imagePath } = await ensureTicketArtifacts(ticket.id)
        const { data, error } = await bucket.download(imagePath)
        if (error || !data) throw new Error('TICKET_ARTIFACT_UNAVAILABLE')
        const image = await pdf.embedPng(Buffer.from(await data.arrayBuffer()))
        const scale = Math.min(cellW / image.width, cellH / image.height)
        const width = image.width * scale
        const height = image.height * scale
        const x = (PAGE_W - (2 * width + HORIZONTAL_GUTTER)) / 2 + col * (width + HORIZONTAL_GUTTER)
        const y = PAGE_H - (row + 1) * cellH + (cellH - height) / 2
        page.drawImage(image, { x, y, width, height })
        itemRows.push({ batch_id: batch.id, ticket_id: ticket.id, page_number: pageIndex + 1, slot_number: slot + 1 })
      }
    }
    const bytes = await pdf.save({ useObjectStreams: true })
    const path = `${currentEdition.id}/${reference}.pdf`
    const { error: uploadError } = await db.storage.from('ticket-print-batches').upload(path, Buffer.from(bytes), { contentType: 'application/pdf', upsert: false, cacheControl: '0' })
    if (uploadError) throw new Error('BATCH_PDF_UPLOAD_FAILED')
    const { error: itemsError } = await batchDb.from('ticket_print_batch_items').insert(itemRows)
    if (itemsError) throw new Error('BATCH_ITEMS_SAVE_FAILED')
    const { error: updateError } = await batchDb.from('ticket_print_batches').update({ pdf_path: path, status: 'ready' }).eq('id', batch.id)
    if (updateError) throw new Error('BATCH_STATUS_SAVE_FAILED')
    await db.from('audit_events').insert({ edition_id: currentEdition.id, actor_id: identity.user.id, entity_id: batch.id, action: 'ticket.print_batch.generated', new_status: 'ready' })
    return Response.json({ reference, count, pages, downloadUrl: `/api/admin/tickets/print-batches/${batch.id}/file` })
  } catch {
    await batchDb.from('ticket_print_batches').update({ status: 'failed' }).eq('id', batch.id)
    await db.from('audit_events').insert({ edition_id: currentEdition.id, actor_id: identity.user.id, entity_id: batch.id, action: 'ticket.print_batch.failed', new_status: 'failed' })
    return Response.json({ error: 'La génération a échoué. Aucun billet ni QR n’a été modifié.' }, { status: 500 })
  }
}
