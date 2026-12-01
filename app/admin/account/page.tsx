import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Brain, CircleCheck, ClipboardList, KeyRound, LogOut, Settings, Shield, Ticket } from 'lucide-react'
import { signOut } from '../../auth/actions'
import { PasswordForm } from '../../../components/forms/password-form'
import { PageHero } from '../../../components/shared/page'
import { currentEdition } from '../../../data/current-edition'
import { getIdentity } from '../../../lib/auth'
import { supportedClubLabels } from '../../../lib/ticketing-validation'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Compte et profil', robots: { index: false, follow: false } }

const ticketSourceLabels: Record<string, string> = {
  admin_manual: 'Vente administrative', sponsor: 'Partenaire', staff: 'Équipe', complimentary: 'Invitation', purchase: 'Commande en ligne', import: 'Importé',
}
const checkinResultLabels: Record<string, string> = {
  accepted: 'Entrée acceptée', already_used: 'Déjà scanné', invalid: 'Code invalide', void: 'Billet annulé', cancelled: 'Billet annulé', refunded: 'Billet remboursé', wrong_mode: 'Mode incompatible',
}
const roleLabels: Record<string, string> = {
  admin: 'Administrateur', manager: 'Gestionnaire', support: 'Assistance', checkin: 'Contrôle d’accès', editor: 'Éditeur',
}

function dateLabel(value: string) {
  return new Intl.DateTimeFormat('fr-CM', { dateStyle: 'medium', timeStyle: 'short', timeZone: currentEdition.timezone }).format(new Date(value))
}

export default async function AdminAccountPage({ searchParams }: { searchParams: Promise<{ recovery?: string }> }) {
  const { recovery } = await searchParams
  const identity = await getIdentity()
  if (!identity) redirect('/auth/sign-in')
  const { supabase, user } = identity
  const [profileResult, staffResult, inquiryResult] = await Promise.all([
    supabase.from('user_profiles').select('display_name,phone,city,status,preferred_locale').eq('id', user.id).maybeSingle(),
    supabase.from('edition_staff').select('role').eq('edition_id', currentEdition.id).eq('user_id', user.id),
    supabase.rpc('can_manage_inquiries', { target_edition: currentEdition.id }),
  ])
  if (profileResult.error || staffResult.error || inquiryResult.error) throw new Error('Impossible de charger les informations du compte.')
  const roles = staffResult.data.map(item => item.role)
  const canManage = roles.some(role => role === 'admin' || role === 'manager')
  const canCheckIn = canManage || roles.includes('checkin')
  const canManageInquiries = inquiryResult.data === true

  const [issuedResult, confirmedResult, scansResult] = canManage ? await Promise.all([
    supabase.from('tickets').select('ticket_code,holder_name,status,issued_at,source,supported_club').eq('edition_id', currentEdition.id).eq('created_by', user.id).order('issued_at', { ascending: false }).limit(10),
    supabase.from('audit_events').select('entity_id,created_at').eq('edition_id', currentEdition.id).eq('actor_id', user.id).eq('action', 'payment.manually_confirmed').order('created_at', { ascending: false }).limit(10),
    supabase.from('ticket_checkins').select('ticket_id,result,gate,scanned_at').eq('edition_id', currentEdition.id).eq('scanned_by', user.id).order('scanned_at', { ascending: false }).limit(10),
  ]) : [null, null, null]
  if (issuedResult?.error || confirmedResult?.error || scansResult?.error) throw new Error('Impossible de charger l’historique des billets du compte.')

  const confirmedIds = confirmedResult?.data.map(item => item.entity_id) ?? []
  const scanTicketIds = [...new Set((scansResult?.data ?? []).flatMap(item => item.ticket_id ? [item.ticket_id] : []))]
  const [ordersResult, scanTicketsResult] = canManage ? await Promise.all([
    confirmedIds.length ? supabase.from('ticket_orders').select('id,reference,customer_name,quantity,total_xaf,status').in('id', confirmedIds) : Promise.resolve({ data: [], error: null }),
    scanTicketIds.length ? supabase.from('tickets').select('id,ticket_code,holder_name').in('id', scanTicketIds) : Promise.resolve({ data: [], error: null }),
  ]) : [null, null]
  if (ordersResult?.error || scanTicketsResult?.error) throw new Error('Impossible de charger le détail de l’historique.')
  const orders = ordersResult?.data ?? []
  const scanTickets = scanTicketsResult?.data ?? []
  const orderById = new Map(orders.map(order => [order.id, order]))
  const ticketById = new Map(scanTickets.map(ticket => [ticket.id, ticket]))

  const adminLinks = [
    ...(canManage ? [
      { href: '/admin/tickets', title: 'Billetterie et catégories', detail: 'Commandes, émission et réglages des catégories', icon: Ticket },
      { href: '/admin/quiz', title: 'Quiz', detail: 'Questions, tentatives et résultats', icon: Brain },
    ] : []),
    ...(canCheckIn ? [{ href: '/admin/check-in', title: 'Contrôle des billets', detail: 'Scanner et vérifier les entrées', icon: CircleCheck }] : []),
    ...(canManageInquiries ? [{ href: '/admin/demandes', title: 'Demandes', detail: 'Contacts et réservations de stands', icon: ClipboardList }] : []),
  ]

  return <main id="main-content" className="page-container admin-account-page">
    <PageHero eyebrow={`COMPTE ORGANISATEUR · ÉDITION ${currentEdition.editionNumber}`} title="Compte et profil." description="Gérez la sécurité de votre compte, consultez votre activité sur les billets et accédez aux outils autorisés pour votre rôle." />

    <section className="admin-account-summary" aria-labelledby="account-summary-title">
      <span className="admin-account-avatar">{(profileResult.data?.display_name || user.email || 'O').slice(0, 1).toUpperCase()}</span>
      <div><span className="eyebrow" id="account-summary-title">PROFIL ORGANISATEUR</span><h2>{profileResult.data?.display_name || 'Compte organisateur'}</h2><p>{user.email}</p>{(profileResult.data?.phone || profileResult.data?.city) && <p>{[profileResult.data.phone, profileResult.data.city].filter(Boolean).join(' · ')}</p>}<div className="admin-account-badges"><span><Shield size={14} />{roles.length ? roles.map(role => roleLabels[role] ?? role).join(' · ') : 'Équipe organisatrice'}</span><span>{profileResult.data?.status === 'active' ? 'Compte actif' : profileResult.data?.status ? 'Compte inactif' : 'Statut non renseigné'}</span></div></div>
    </section>

    <div className="admin-account-grid">
      <section className="admin-account-panel" aria-labelledby="account-password-title">
        <div className="admin-account-panel-heading"><KeyRound size={18} /><div><span className="eyebrow">SÉCURITÉ</span><h2 id="account-password-title">Mot de passe</h2></div></div>
        {recovery === '1' && <p className="admin-account-notice">Lien vérifié. Choisissez un nouveau mot de passe pour votre compte.</p>}
        <PasswordForm />
      </section>
      <section className="admin-account-panel" aria-labelledby="account-admin-settings-title">
        <div className="admin-account-panel-heading"><Settings size={18} /><div><span className="eyebrow">OUTILS AUTORISÉS</span><h2 id="account-admin-settings-title">Administration</h2></div></div>
        <div className="admin-account-settings">{adminLinks.map(({ href, title, detail, icon: Icon }) => <Link href={href} key={href}><Icon size={18} /><span><strong>{title}</strong><small>{detail}</small></span></Link>)}</div>
      </section>
    </div>

    {canManage && <section className="admin-account-activity" aria-labelledby="account-activity-title">
      <div className="admin-account-section-title"><div><span className="eyebrow">MON ACTIVITÉ · ÉDITION {currentEdition.editionNumber}</span><h2 id="account-activity-title">Billets traités et émis</h2></div></div>
      <div className="admin-account-grid admin-account-grid-activity">
        <section className="admin-account-panel"><h3>Billets émis par moi</h3>{!issuedResult?.data.length ? <p className="admin-account-empty">Aucun billet émis directement par ce compte.</p> : <ul className="admin-account-list">{issuedResult.data.map(ticket => <li key={ticket.ticket_code}><div><strong>{ticket.ticket_code} · {ticket.holder_name}</strong><small>{supportedClubLabels[ticket.supported_club]} · {ticketSourceLabels[ticket.source] ?? ticket.source}</small></div><time dateTime={ticket.issued_at}>{dateLabel(ticket.issued_at)}</time></li>)}</ul>}</section>
        <section className="admin-account-panel"><h3>Paiements de billets confirmés</h3>{!confirmedResult?.data.length ? <p className="admin-account-empty">Aucun paiement de billet confirmé par ce compte.</p> : <ul className="admin-account-list">{confirmedResult.data.map(event => { const order = orderById.get(event.entity_id); return <li key={`${event.entity_id}-${event.created_at}`}><div><strong>{order ? `${order.reference} · ${order.customer_name}` : 'Commande confirmée'}</strong><small>{order ? `${order.quantity} billet(s) · ${order.status}` : 'Détail de commande indisponible'}</small></div><time dateTime={event.created_at}>{dateLabel(event.created_at)}</time></li> })}</ul>}</section>
        <section className="admin-account-panel"><h3>Contrôles effectués</h3>{!scansResult?.data.length ? <p className="admin-account-empty">Aucun scan effectué par ce compte.</p> : <ul className="admin-account-list">{scansResult.data.map((scan, index) => { const ticket = scan.ticket_id ? ticketById.get(scan.ticket_id) : null; return <li key={`${scan.scanned_at}-${index}`}><div><strong>{ticket ? `${ticket.ticket_code} · ${ticket.holder_name}` : 'Code contrôlé'}</strong><small>{checkinResultLabels[scan.result] ?? scan.result} · {scan.gate}</small></div><time dateTime={scan.scanned_at}>{dateLabel(scan.scanned_at)}</time></li> })}</ul>}</section>
      </div>
    </section>}

    <section className="admin-account-signout"><div><strong>Fin de session</strong><small>Déconnectez-vous lorsque vous avez terminé.</small></div><form action={signOut}><button type="submit" className="button button-outline"><LogOut size={16} /> Se déconnecter</button></form></section>
  </main>
}
