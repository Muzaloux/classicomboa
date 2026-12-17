import path from 'node:path'

export type TicketTemplateKey = 'real_mboa' | 'barca_mboa'

export const ticketTemplates: Record<TicketTemplateKey, { file: string; accent: string }> = {
  real_mboa: { file: path.join(process.cwd(), 'assets/tickets/templates/real-mboa/ticket-reference.png'), accent: '#ffc400' },
  barca_mboa: { file: path.join(process.cwd(), 'assets/tickets/templates/barca-mboa/ticket-reference.png'), accent: '#ffc400' },
}

export const ticketTemplateVersion = 'v5'
export const ticketSponsorLogo = {
  file: path.join(process.cwd(), 'public/images/sponsors/my-store.png'),
  logo: { x: 566, y: 780, width: 90, height: 86 },
}
export const ticketSponsorRemoval = { left: 520, right: 730, top: 778, height: 84 }

// Coordinates are measured on the supplied approved 1671 × 941 templates.
// They cover only the example ticket data and place values back inside the
// same printed regions; sponsor artwork, brand marks and the ticket frame stay intact.
export const ticketCanvas = { width: 1671, height: 941 }
export const ticketRegions = {
  eventTitle: { x: 96, y: 327, width: 700, height: 62, baseline: 378 },
  eventDate: { x: 161, y: 437, width: 650, height: 53, baseline: 479 },
  venue: { x: 160, y: 530, width: 650, height: 54, baseline: 572 },
  holder: { x: 149, y: 660, width: 290, height: 48, baseline: 697 },
  basePrice: { x: 855, y: 344, width: 253, height: 45, baseline: 381 },
  ticketType: { x: 852, y: 456, width: 248, height: 54, baseline: 493 },
  totalPrice: { x: 852, y: 600, width: 248, height: 68, baseline: 645 },
  qr: { x: 1151, y: 301, width: 300, height: 269, imageSize: 258 },
  ticketCode: { x: 1151, y: 627, width: 320, height: 65, baseline: 669 },
}
