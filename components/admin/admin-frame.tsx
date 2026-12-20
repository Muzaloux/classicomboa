'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Activity, Bell, Brain, CalendarDays, ChevronLeft, ChevronRight, ClipboardList,
  Gift, Handshake, LayoutDashboard, Menu, QrCode, Search, Shield, Ticket, UserRound, UsersRound,
  WalletCards, X,
  type LucideIcon,
} from 'lucide-react'
import { currentEdition } from '../../data/current-edition'

type Capabilities = {
  canManage: boolean
  canCheckIn: boolean
  canManageInquiries: boolean
  canUseSecurity: boolean
}

type AdminLink = { label: string; href: string; icon: LucideIcon }
type AdminGroup = { label: string; items: AdminLink[] }

function groupsFor(capabilities: Capabilities): AdminGroup[] {
  const groups: AdminGroup[] = []
  if (capabilities.canManage) groups.push({ label: 'Vue générale', items: [{ label: 'Dashboard', href: '/admin', icon: LayoutDashboard }] })
  const sales: AdminLink[] = []
  if (capabilities.canManage) sales.push({ label: 'Billetterie', href: '/admin/tickets', icon: Ticket })
  if (capabilities.canCheckIn) sales.push({ label: 'Scanner', href: '/admin/check-in', icon: QrCode })
  if (sales.length) groups.push({ label: 'Ventes', items: sales })
  if (capabilities.canManage) groups.push({
    label: 'Engagement',
    items: [
      { label: 'Quiz', href: '/admin/quiz', icon: Brain },
      { label: 'Votes', href: '/admin/votes', icon: Activity },
      { label: 'Tombola', href: '/admin/tombola', icon: Gift },
    ],
  })
  if (capabilities.canManage) groups.push({
    label: 'Événement',
    items: [{ label: 'Joueurs', href: '/admin/players', icon: UsersRound }],
  })
  if (capabilities.canManageInquiries) groups.push({
    label: 'Relations',
    items: [{ label: 'Demandes', href: '/admin/demandes', icon: Handshake }],
  })
  if (capabilities.canUseSecurity) groups.push({
    label: 'Compte',
    items: [{ label: 'Compte et profil', href: '/admin/account', icon: Shield }],
  })
  return groups
}

const pageNames: Record<string, string> = {
  '/admin': 'Dashboard',
  '/admin/tickets': 'Billetterie',
  '/admin/check-in': 'Scanner',
  '/admin/quiz': 'Quiz',
  '/admin/votes': 'Votes',
  '/admin/tombola': 'Tombola',
  '/admin/players': 'Joueurs',
  '/admin/demandes': 'Demandes',
  '/admin/account': 'Compte et profil',
  '/admin/security': 'Compte et profil',
}

function PageTitle({ pathname }: { pathname: string }) {
  const match = Object.keys(pageNames).sort((a, b) => b.length - a.length).find((path) => path === pathname || (path !== '/admin' && pathname.startsWith(`${path}/`)))
  return <span>{match ? pageNames[match] : 'Espace organisateur'}</span>
}

function NavigationGroups({ groups, pathname, onNavigate, collapsed = false }: {
  groups: AdminGroup[]
  pathname: string
  onNavigate?: () => void
  collapsed?: boolean
}) {
  return <>{groups.map((group) => <section className="admin-nav-group" key={group.label}>
    {!collapsed && <h2>{group.label}</h2>}
    {group.items.map(({ label, href, icon: Icon }) => {
      const active = pathname === href || (href !== '/admin' && pathname.startsWith(`${href}/`))
      return <Link key={href} href={href} className={`admin-nav-link${active ? ' is-active' : ''}`} aria-current={active ? 'page' : undefined} title={collapsed ? label : undefined} onClick={onNavigate}>
        <Icon size={18} aria-hidden="true" /><span>{label}</span>
      </Link>
    })}
  </section>)}</>
}

export function AdminFrame({ children, email, capabilities }: { children: ReactNode; email: string; capabilities: Capabilities }) {
  const pathname = usePathname() ?? '/admin'
  const groups = groupsFor(capabilities)
  const links = groups.flatMap(({ items }) => items)
  const [collapsed, setCollapsed] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const drawerCloseRef = useRef<HTMLButtonElement>(null)
  const drawerRef = useRef<HTMLElement>(null)
  const [panel, setPanel] = useState<'search' | 'notifications' | 'actions' | null>(null)
  const [query, setQuery] = useState('')
  useEffect(() => {
    if (!drawerOpen) return
    const previousOverflow = document.body.style.overflow
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    document.body.style.overflow = 'hidden'
    requestAnimationFrame(() => drawerCloseRef.current?.focus())
    const manageDialogKeys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDrawerOpen(false)
        return
      }
      if (event.key !== 'Tab') return
      const focusable = drawerRef.current?.querySelectorAll<HTMLElement>('a[href],button:not([disabled])')
      if (!focusable?.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', manageDialogKeys)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', manageDialogKeys)
      if (previousFocus?.isConnected) previousFocus.focus()
    }
  }, [drawerOpen])
  const filteredLinks = query.trim()
    ? links.filter(({ label, href }) => `${label} ${href}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
    : []
  const editionDate = new Intl.DateTimeFormat('fr-CM', { dateStyle: 'medium', timeZone: currentEdition.timezone }).format(new Date(`${currentEdition.eventDate}T12:00:00+01:00`))
  const quickActions = [
    ...(capabilities.canCheckIn ? [{ label: 'Scanner un billet', href: '/admin/check-in', icon: QrCode }] : []),
    ...(capabilities.canManage ? [
      { label: 'Ajouter un joueur', href: '/admin/players', icon: UserRound },
      { label: 'Gérer les questions du quiz', href: '/admin/quiz/questions', icon: Brain },
      { label: 'Ouvrir la billetterie', href: '/admin/tickets', icon: Ticket },
      { label: 'Gérer la tombola', href: '/admin/tombola', icon: Gift },
    ] : []),
    ...(capabilities.canManageInquiries ? [{ label: 'Examiner les demandes', href: '/admin/demandes', icon: ClipboardList }] : []),
  ]

  return <div className={`admin-app${collapsed ? ' is-collapsed' : ''}`}>
    <aside className="admin-sidebar" aria-label="Navigation organisateur">
      <div className="admin-brand"><span className="admin-brand-mark">CM</span><span className="admin-brand-copy"><strong>CLASSICO MBOA</strong><small>EVENT CONTROL</small></span></div>
      <nav className="admin-sidebar-nav"><NavigationGroups groups={groups} pathname={pathname} collapsed={collapsed} /></nav>
      <div className="admin-sidebar-footer">
        <button type="button" onClick={() => setCollapsed((value) => !value)} aria-label={collapsed ? 'Développer le menu' : 'Réduire le menu'} title={collapsed ? 'Développer le menu' : 'Réduire le menu'}>
          {collapsed ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}<span>Réduire le menu</span>
        </button>
      </div>
    </aside>

    <div className="admin-workspace">
      <header className="admin-topbar">
        <button ref={menuButtonRef} className="admin-mobile-menu" type="button" onClick={() => setDrawerOpen(true)} aria-label="Ouvrir le menu organisateur" aria-expanded={drawerOpen}><Menu size={21} /></button>
        <div className="admin-page-heading"><span className="admin-page-eyebrow">ESPACE ORGANISATEUR</span><h1><PageTitle pathname={pathname} /></h1></div>
        <div className="admin-edition-context" aria-label={`Édition actuelle : ${currentEdition.name}, ${editionDate}`}>
          <CalendarDays size={17} aria-hidden="true" /><span><strong>{currentEdition.editionNumber}e édition</strong><small>{editionDate}</small></span>
        </div>
        <div className="admin-toolbar-actions">
          <button type="button" className={panel === 'search' ? 'is-open' : ''} aria-label="Rechercher un espace administrateur" aria-expanded={panel === 'search'} onClick={() => setPanel(panel === 'search' ? null : 'search')}><Search size={18} /></button>
          <button type="button" className={panel === 'notifications' ? 'is-open' : ''} aria-label="Ouvrir les raccourcis de suivi" aria-expanded={panel === 'notifications'} onClick={() => setPanel(panel === 'notifications' ? null : 'notifications')}><Bell size={18} /></button>
          <button type="button" className="admin-quick-action" aria-expanded={panel === 'actions'} onClick={() => setPanel(panel === 'actions' ? null : 'actions')}><span>+</span> Action rapide</button>
          <Link href="/admin/account" className="admin-profile-button" aria-label="Ouvrir mon compte et mon profil"><span className="admin-avatar">{email.slice(0, 1).toUpperCase() || 'O'}</span><span className="admin-profile-email">Mon compte</span></Link>
        </div>
        {panel && <div className={`admin-popover admin-popover-${panel}`}>
          <button className="admin-popover-close" type="button" aria-label="Fermer" onClick={() => setPanel(null)}><X size={16} /></button>
          {panel === 'search' && <div className="admin-popover-content"><label htmlFor="admin-nav-search">Rechercher une page organisateur</label><div className="admin-search-field"><Search size={17} /><input id="admin-nav-search" autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Billetterie, quiz, demandes…" /></div><ul>{filteredLinks.map(({ label, href, icon: Icon }) => <li key={href}><Link href={href} onClick={() => { setPanel(null); setQuery('') }}><Icon size={17} />{label}</Link></li>)}{query && filteredLinks.length === 0 && <li className="admin-search-empty">Aucune page autorisée ne correspond.</li>}</ul><small>Recherche parmi les espaces auxquels votre rôle donne accès.</small></div>}
          {panel === 'notifications' && <div className="admin-popover-content"><strong>Suivi opérationnel</strong><p>Accédez aux espaces qui nécessitent une vérification.</p><ul>{capabilities.canManageInquiries && <li><Link href="/admin/demandes" onClick={() => setPanel(null)}><ClipboardList size={17} />Demandes entrantes</Link></li>}{capabilities.canManage && <><li><Link href="/admin/tickets" onClick={() => setPanel(null)}><WalletCards size={17} />Commandes et paiements</Link></li><li><Link href="/admin/quiz" onClick={() => setPanel(null)}><Brain size={17} />État du quiz</Link></li></>}</ul></div>}
          {panel === 'actions' && <div className="admin-popover-content"><strong>Actions rapides</strong><ul>{quickActions.map(({ label, href, icon: Icon }) => <li key={href}><Link href={href} onClick={() => setPanel(null)}><Icon size={17} />{label}</Link></li>)}</ul></div>}
        </div>}
      </header>
      <div className="admin-content">{children}</div>
    </div>

    {drawerOpen && <div className="admin-drawer-layer">
      <button type="button" className="admin-drawer-backdrop" aria-label="Fermer le menu" onClick={() => setDrawerOpen(false)} />
      <aside ref={drawerRef} className="admin-mobile-drawer" role="dialog" aria-modal="true" aria-labelledby="admin-drawer-title">
        <div className="admin-drawer-heading"><span className="admin-brand-mark">CM</span><strong id="admin-drawer-title">Navigation</strong><button ref={drawerCloseRef} type="button" aria-label="Fermer le menu" onClick={() => setDrawerOpen(false)}><X size={20} /></button></div>
        <nav><NavigationGroups groups={groups} pathname={pathname} onNavigate={() => setDrawerOpen(false)} /></nav>
      </aside>
    </div>}

    <nav className="admin-mobile-nav" aria-label="Accès rapides organisateur">
      {capabilities.canManage && <Link href="/admin" aria-current={pathname === '/admin' ? 'page' : undefined}><LayoutDashboard size={19} /><span>Accueil</span></Link>}
      {capabilities.canManage && <Link href="/admin/tickets" aria-current={pathname.startsWith('/admin/tickets') ? 'page' : undefined}><Ticket size={19} /><span>Billets</span></Link>}
      {capabilities.canCheckIn && <Link href="/admin/check-in" aria-current={pathname.startsWith('/admin/check-in') ? 'page' : undefined}><QrCode size={19} /><span>Scanner</span></Link>}
      {capabilities.canManageInquiries && <Link href="/admin/demandes" aria-current={pathname.startsWith('/admin/demandes') ? 'page' : undefined}><Handshake size={19} /><span>Demandes</span></Link>}
      <button type="button" aria-expanded={drawerOpen} onClick={() => setDrawerOpen(true)}><Menu size={19} /><span>Plus</span></button>
    </nav>
  </div>
}
