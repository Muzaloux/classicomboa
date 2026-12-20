type TombolaFollowLink = { name: string; detail?: string; href: string }

export const tombolaSocialLinks: TombolaFollowLink[] = [
  {
    name: 'Instagram',
    detail: '@el_classico237',
    href: 'https://www.instagram.com/el_classico237?utm_source=qr&stkn=Ynk1cG9mazl5azUx',
  },
  {
    name: 'TikTok',
    detail: 'Classico Mboa',
    href: 'https://vm.tiktok.com/ZSqJo89mk/',
  },
] as const

// Add links here only after the official community invite and sponsor pages are confirmed.
export const tombolaWhatsAppGroup: TombolaFollowLink | null = null
export const tombolaSponsorLinks: TombolaFollowLink[] = []
