import { currentEdition } from '../data/current-edition'
import { formatEventDate } from './formatting'
type PaymentContact = { accountName: string | undefined; provider: string; name: string; label: string; paymentNumber: string | undefined; contactNumber: string; logo: string }

export const paymentContacts: Record<'manuel' | 'youana', PaymentContact> = {
  manuel: { accountName: 'Ekane Manoel', provider: 'MTN Mobile Money', name: 'Ekane Manoel', label: 'MTN Mobile Money', paymentNumber: '237682750811', contactNumber: '237658846124', logo: 'https://cdn.simpleicons.org/mtn/ffcc00' },
  youana: { accountName: 'Ekane Manoel', provider: 'Orange Money', name: 'Ekane Manoel', label: 'Orange Money', paymentNumber: '237658846124', contactNumber: '237658846124', logo: 'https://cdn.simpleicons.org/orange/ff7900' },
}
export const formatPhone = (digits: string) => `+${digits.slice(0, 3)} ${digits.slice(3, 4)} ${digits.slice(4, 6)} ${digits.slice(6, 8)} ${digits.slice(8, 10)} ${digits.slice(10)}`.trim()
export function paymentWhatsAppUrl(contact: keyof typeof paymentContacts, order: { reference: string; quantity: number; total_xaf: number; customer_name: string }) {
  const recipient = paymentContacts[contact]
  const text = `Bonjour ${recipient.name}, je souhaite payer par ${recipient.provider} ma commande Classico Mboa du ${formatEventDate(currentEdition.eventDate)}.\nRéférence : ${order.reference}\nNom : ${order.customer_name}\nBillets : ${order.quantity}\nMontant : ${order.total_xaf} XAF\nMerci de me communiquer les instructions de paiement et de confirmer la réception pour délivrer mes billets.`
  return `https://wa.me/${recipient.contactNumber}?text=${encodeURIComponent(text)}`
}
