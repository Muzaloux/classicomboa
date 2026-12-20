type ShareableTicket = {
  ticket_code: string
  public_reference: string
  qr_token: string
}

export function ticketWhatsAppUrl(phone: string | null, name: string, ticket: ShareableTicket) {
  if (!phone) return null
  const digits = phone.replace(/\D/g, '')
  const number = digits.startsWith('237') ? digits : digits.length === 9 ? `237${digits}` : ''
  if (!/^2376\d{8}$/.test(number)) return null
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://classicomboa.com').replace(/\/$/, '')
  const ticketUrl = `${siteUrl}/tickets/my/${ticket.public_reference}?token=${ticket.qr_token}`
  const greeting = name.trim() ? `Bonjour ${name.trim()},` : 'Bonjour,'
  const message = `${greeting} voici votre billet Classico Mboa.\nCode billet : ${ticket.ticket_code}\nOuvrir mon billet et afficher le QR code : ${ticketUrl}\nPrésentez ce QR code à l’entrée. Ne partagez pas ce lien.`
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`
}
