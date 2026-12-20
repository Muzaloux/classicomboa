import type { Metadata } from 'next'
import { AuthForm } from '../../../components/forms/auth-form'
import { supabaseConfig } from '../../../lib/supabase/config'

export const metadata: Metadata = { title: 'Connexion', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'
export default async function SignInPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams
  return <main id="main-content" className="admin-auth-page">
    <section className="admin-auth-intro"><a className="admin-auth-brand" href="/" aria-label="Classico Mboa, accueil"><span>CM</span> CLASSICO MBOA</a><div className="admin-auth-intro-copy"><span>ESPACE ORGANISATEUR</span><h1>Le match se prépare aussi en coulisses.</h1><p>Retrouvez vos outils pour organiser l’événement, suivre les ventes et accueillir le public.</p></div><div className="admin-auth-edition"><span className="admin-auth-live-dot" /> ÉDITION 2026 <span>·</span> CAMEROUN</div></section>
    <section className="admin-auth-main"><div className="admin-auth-mobile-brand"><span>CM</span> CLASSICO MBOA</div><div className="admin-auth-welcome"><span>BIENVENUE</span><h2>Votre espace, simplement.</h2><p>Choisissez comment vous souhaitez vous connecter.</p></div>
      {error && <p className="admin-auth-alert" role="alert">{error === 'access' ? 'Cet accès est réservé aux organisateurs autorisés pour cette édition.' : 'Lien invalide ou expiré. Réessayez la connexion ou demandez un nouveau code.'}</p>}
      <AuthForm enabled={Boolean(supabaseConfig())} />
      <p className="admin-auth-help">Besoin d’aide ? Contactez l’équipe organisatrice.</p>
    </section>
  </main>
}
