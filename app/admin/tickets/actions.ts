'use server'
import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { getRoleAccess } from '../../../lib/auth'
import { currentEdition } from '../../../data/current-edition'
import { normalizeCameroonPhone } from '../../../lib/validation'
import { redirect } from 'next/navigation'
import type { FormState } from '../../../lib/forms'
import { sendTicketDeliveryEmail } from '../../../lib/tickets/email-delivery'

const typeSchema = z.object({ id: z.string().uuid(), name: z.string().trim().min(2).max(100), price: z.coerce.number().int().min(0).max(10000000), capacity: z.coerce.number().int().min(0).max(1000000), status: z.enum(['draft', 'active', 'paused', 'closed']) })
const issueSchema = z.object({ type: z.string().uuid(), name: z.string().trim().min(2).max(100), phone: z.string().max(30).transform(value => normalizeCameroonPhone(value)).pipe(z.string().min(1)), email: z.string().trim().max(254).optional().default(''), deliveryChannel: z.enum(['email','whatsapp']), supportedClub: z.enum(['real_mboa','barca_mboa']), deliveryMode: z.enum(['digital','printed']), source: z.enum(['admin_manual','sponsor','staff','complimentary']) })

export async function issueTicket(_state: FormState, form: FormData): Promise<FormState> {
  const identity = await getRoleAccess(currentEdition.id, ['admin', 'manager'])
  if (!identity) return { status: 'error', message: 'Accès refusé.' }
  const parsed = issueSchema.safeParse(Object.fromEntries(form))
  if (!parsed.success) return { status: 'error', message: 'Vérifiez le nom, le téléphone, le type, le club et le format.' }
  const v = parsed.data
  if (v.deliveryChannel === 'email' && !v.email) return { status: 'error', message: 'Indiquez l’adresse e-mail du titulaire pour lui envoyer son billet.' }
  if (v.email && !z.email().safeParse(v.email).success) return { status: 'error', message: 'Vérifiez l’adresse e-mail.' }
  const { data, error } = await identity.supabase.rpc('issue_admin_ticket', {
    p_edition: currentEdition.id, p_type: v.type, p_holder_name: v.name, p_holder_phone: v.phone,
    p_holder_email: v.email || null, p_supported_club: v.supportedClub, p_delivery_mode: v.deliveryMode, p_source: v.source,
  })
  if (error || !data || typeof data !== 'object' || !('id' in data)) {
    const message = error?.message.includes('SOLD_OUT') ? 'La capacité de cette catégorie ou de l’édition est atteinte.' : 'Le billet n’a pas pu être délivré. Vérifiez la catégorie et réessayez.'
    return { status: 'error', message }
  }
  const result = data as { id: string; order_reference?: string }
  const { data: ticket } = await identity.supabase.from('tickets').select('id,ticket_code,holder_name,holder_email,public_reference,qr_token,ticket_pdf_path').eq('id', result.id).maybeSingle()
  const emailResult = v.deliveryChannel === 'email'
    ? ticket?.holder_email ? await sendTicketDeliveryEmail(ticket.holder_email, ticket.holder_name, [ticket], `admin-ticket-${ticket.id}`) : 'no_recipient'
    : 'skipped'
  revalidatePath('/admin/tickets', 'layout')
  redirect(`/admin/tickets/${result.id}?email=${emailResult}&delivery=${v.deliveryChannel}`)
}
export async function confirmManualPayment(_state: FormState, form: FormData): Promise<FormState> {
  const identity = await getRoleAccess(currentEdition.id, ['admin', 'manager'])
  if (!identity) return { status: 'error', message: 'Accès refusé.' }
  const parsed = z.object({ reference: z.string().regex(/^(CM-[a-f0-9]{32}|[A-HJ-NP-Z2-9]{6})$/), amount: z.coerce.number().int().nonnegative(), receipt: z.string().trim().min(6).max(100), deliveryChannel: z.enum(['email','whatsapp']), confirmed: z.literal('on') }).safeParse(Object.fromEntries(form))
  if (!parsed.success) return { status: 'error', message: 'Indiquez le montant reçu, la référence de transaction et confirmez la vérification du compte destinataire.' }
  const { data: orderBefore } = await identity.supabase.from('ticket_orders').select('id,status').eq('edition_id', currentEdition.id).eq('reference', parsed.data.reference).maybeSingle()
  const { data, error } = await identity.supabase.rpc('confirm_manual_payment', { p_edition: currentEdition.id, p_reference: parsed.data.reference, p_amount: parsed.data.amount, p_receipt: parsed.data.receipt })
  if (error || data !== 'paid') return { status: 'error', message: error?.message.includes('AMOUNT_MISMATCH') ? 'Le montant reçu ne correspond pas à la commande.' : error?.message.includes('SOLD_OUT') ? 'Plus assez de places : ne délivrez pas de billet. Contactez le client pour résoudre ce paiement.' : error?.code === '23505' ? 'Ce reçu a déjà été utilisé pour une autre commande.' : 'Confirmation impossible. Vérifiez la commande et le reçu.' }
  let emailMessage = ''
  if (orderBefore && orderBefore.status !== 'paid') {
    const [{ data: order }, { data: tickets }] = await Promise.all([
      identity.supabase.from('ticket_orders').select('customer_name,customer_email').eq('id', orderBefore.id).single(),
      identity.supabase.from('tickets').select('id,ticket_code,holder_name,holder_email,public_reference,qr_token,ticket_pdf_path').eq('order_id', orderBefore.id).order('unit_number'),
    ])
    if (parsed.data.deliveryChannel === 'whatsapp') {
      emailMessage = ' Ouvrez le bouton WhatsApp sous le billet pour le transmettre au titulaire.'
    } else {
      const delivery = await sendTicketDeliveryEmail(order?.customer_email ?? null, order?.customer_name ?? '', tickets ?? [], `paid-order-${orderBefore.id}`)
      emailMessage = delivery === 'sent' ? ` Le billet a été envoyé à ${order?.customer_email}.` : delivery === 'not_configured' ? ' L’e-mail n’est pas encore configuré ; envoyez-le par WhatsApp depuis le billet.' : delivery === 'no_recipient' ? ' Aucun e-mail client n’est enregistré ; envoyez-le par WhatsApp depuis le billet.' : ' L’envoi a échoué ; envoyez-le par WhatsApp depuis le billet ou réessayez par e-mail.'
    }
  }
  revalidatePath('/admin/tickets', 'layout'); revalidatePath('/tickets', 'layout')
  return { status: 'success', message: `Paiement confirmé et billets délivrés.${emailMessage} Le client peut actualiser sa commande.` }
}

export async function resendOrderTickets(_state: FormState, form: FormData): Promise<FormState> {
  const identity = await getRoleAccess(currentEdition.id, ['admin', 'manager'])
  if (!identity) return { status: 'error', message: 'Accès refusé.' }
  const reference = z.string().regex(/^(CM-[a-f0-9]{32}|[A-HJ-NP-Z2-9]{6})$/).safeParse(form.get('reference'))
  if (!reference.success) return { status: 'error', message: 'Référence de commande incorrecte.' }
  const { data: order } = await identity.supabase.from('ticket_orders').select('id,customer_name,customer_email,status,is_test').eq('edition_id', currentEdition.id).eq('reference', reference.data).maybeSingle()
  if (!order || order.is_test || order.status !== 'paid') return { status: 'error', message: 'Commande payée introuvable.' }
  const { data: tickets, error } = await identity.supabase.from('tickets').select('id,ticket_code,holder_name,holder_email,public_reference,qr_token,ticket_pdf_path').eq('order_id', order.id).order('unit_number')
  if (error || !tickets?.length) return { status: 'error', message: 'Aucun billet délivré pour cette commande.' }
  const delivery = await sendTicketDeliveryEmail(order.customer_email, order.customer_name, tickets, `resent-order-${order.id}-${Date.now()}`)
  return delivery === 'sent'
    ? { status: 'success', message: `Billets renvoyés à ${order.customer_email}.` }
    : { status: 'error', message: delivery === 'not_configured' ? 'Configurez d’abord RESEND_API_KEY et RESEND_FROM_EMAIL dans Netlify.' : delivery === 'no_recipient' ? 'Aucune adresse e-mail n’est enregistrée pour cette commande.' : 'L’envoi a échoué. Vérifiez l’expéditeur Resend puis réessayez.' }
}
export async function saveTicketType(_state: FormState, form: FormData): Promise<FormState> {
  const identity = await getRoleAccess(currentEdition.id, ['admin', 'manager'])
  if (!identity) return { status: 'error', message: 'Accès refusé.' }
  const parsed = typeSchema.safeParse(Object.fromEntries(form))
  if (!parsed.success) return { status: 'error', message: 'Vérifiez le nom, le tarif, la capacité et le statut.' }
  const v = parsed.data
  const { error } = await identity.supabase.rpc('configure_ticket_type', { p_id: v.id, p_edition: currentEdition.id, p_name: v.name, p_price: v.price, p_capacity: v.capacity, p_status: v.status })
  if (error) return { status: 'error', message: error.message.includes('CAPACITY_BELOW_ALLOCATED') ? 'La capacité ne peut pas être inférieure aux places déjà réservées ou vendues.' : 'Modification impossible. Réessayez.' }
  revalidatePath('/admin/tickets'); revalidatePath('/tickets')
  return { status: 'success', message: 'Catégorie mise à jour. Les commandes existantes conservent leur tarif.' }
}
export async function cancelTicket(_state: FormState, form: FormData): Promise<FormState> {
  const identity = await getRoleAccess(currentEdition.id, ['admin', 'manager'])
  if (!identity || form.get('confirm') !== 'on') return { status: 'error', message: 'Confirmez l’annulation avec un compte autorisé.' }
  const code = z.string().regex(/^(?:TKT-[A-F0-9]{16}|CM\d+-(?:RM|BM)-\d{6})$/).safeParse(form.get('code'))
  if (!code.success) return { status: 'error', message: 'Code incorrect.' }
  const { error } = await identity.supabase.rpc('void_ticket', { p_code: code.data, p_edition: currentEdition.id })
  if (error) return { status: 'error', message: error.message.includes('ALREADY_USED') ? 'Un billet déjà utilisé ne peut pas être annulé.' : 'Annulation impossible.' }
  revalidatePath('/admin/tickets', 'layout'); revalidatePath('/tickets', 'layout')
  return { status: 'success', message: 'Billet annulé. Aucun remboursement automatique ni remise en stock.' }
}
export async function scanTicket(_state: FormState, form: FormData): Promise<FormState> {
  const identity = await getRoleAccess(currentEdition.id, ['admin', 'manager', 'checkin'])
  if (!identity) return { status: 'error', message: 'Accès refusé.' }
  const parsed = z.object({ code: z.string().trim().min(1).max(400), gate: z.string().trim().max(60), mode: z.enum(['test', 'live']) }).safeParse(Object.fromEntries(form))
  if (!parsed.success) return { status: 'error', message: 'Indiquez le code, la porte et le mode de contrôle.' }
  const { data, error } = await identity.supabase.rpc('check_in_ticket', { p_edition: currentEdition.id, p_input: parsed.data.code, p_gate: parsed.data.gate || 'Entrée principale', p_test: parsed.data.mode === 'test' })
  if (error) return { status: 'error', message: error.message.includes('RATE_LIMITED') ? 'Trop de tentatives. Patientez une minute.' : 'Contrôle impossible. N’autorisez pas l’entrée sans validation ; réessayez.' }
  const result = data as { result: string; holder_name?: string; ticket_code?: string }
  const messages: Record<string, string> = { accepted: 'Billet validé', already_used: 'REFUSÉ — billet déjà utilisé', invalid: 'REFUSÉ — billet introuvable', void: 'REFUSÉ — billet invalidé', cancelled: 'REFUSÉ — billet annulé', refunded: 'REFUSÉ — billet remboursé', wrong_mode: 'REFUSÉ — billet incompatible avec le mode choisi' }
  revalidatePath('/admin/tickets')
  return { status: result.result === 'accepted' ? 'success' : 'error', message: `${parsed.data.mode === 'test' ? '[TEST — aucune entrée réelle] ' : ''}${messages[result.result] ?? 'Contrôle refusé'}${result.ticket_code ? ' · ' + result.ticket_code : ''}${result.holder_name ? ' · ' + result.holder_name : ''}` }
}
