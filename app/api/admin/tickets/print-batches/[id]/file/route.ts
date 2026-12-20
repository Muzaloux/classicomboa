import { currentEdition } from '../../../../../../../data/current-edition'
import { getRoleAccess } from '../../../../../../../lib/auth'
import { createAdminSupabase } from '../../../../../../../lib/supabase/admin'

export const dynamic = 'force-dynamic'

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const identity = await getRoleAccess(currentEdition.id, ['admin', 'manager'])
  if (!identity) return new Response('Forbidden', { status: 403 })
  const { id } = await params
  const db = createAdminSupabase()
  const batchDb = db as unknown as { from: (table: string) => any }
  const { data: batch } = await batchDb.from('ticket_print_batches').select('id,batch_reference,pdf_path,status,ticket_count').eq('id', id).eq('edition_id', currentEdition.id).maybeSingle()
  if (!batch || batch.status !== 'ready' || !batch.pdf_path) return new Response('Not found', { status: 404 })
  const { data, error } = await db.storage.from('ticket-print-batches').download(batch.pdf_path)
  if (error || !data) return new Response('PDF unavailable', { status: 503 })
  await db.from('audit_events').insert({ edition_id: currentEdition.id, actor_id: identity.user.id, entity_id: batch.id, action: 'ticket.print_batch.downloaded', new_status: batch.status })
  return new Response(Buffer.from(await data.arrayBuffer()), { headers: {
    'Content-Type': 'application/pdf',
    'Content-Disposition': `attachment; filename="Classico-Mboa-${batch.batch_reference}.pdf"`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  } })
}

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const identity = await getRoleAccess(currentEdition.id, ['admin', 'manager'])
  if (!identity) return Response.json({ error: 'Accès refusé.' }, { status: 403 })
  const { id } = await params
  const db = createAdminSupabase()
  const batchDb = db as unknown as { from: (table: string) => any }
  const { data: batch } = await batchDb.from('ticket_print_batches').select('id,batch_reference,status').eq('id', id).eq('edition_id', currentEdition.id).maybeSingle()
  if (!batch || !['ready', 'printed'].includes(batch.status)) return Response.json({ error: 'Lot introuvable ou non prêt.' }, { status: 404 })
  const printedAt = new Date().toISOString()
  const { error } = await batchDb.from('ticket_print_batches').update({ status: 'printed', printed_at: printedAt }).eq('id', batch.id)
  if (error) return Response.json({ error: 'Impossible de mettre à jour le lot.' }, { status: 500 })
  await db.from('audit_events').insert({ edition_id: currentEdition.id, actor_id: identity.user.id, entity_id: batch.id, action: 'ticket.print_batch.marked_printed', old_status: batch.status, new_status: 'printed' })
  return Response.json({ status: 'printed', printedAt })
}
