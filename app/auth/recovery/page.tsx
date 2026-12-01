import type { Metadata } from 'next'
import { PageHero } from '../../../components/shared/page'
import { completePasswordRecovery } from '../actions'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Confirmer la réinitialisation', robots: { index: false, follow: false }, referrer: 'no-referrer' }

export default async function PasswordRecoveryPage({ searchParams }: { searchParams: Promise<{ token_hash?: string; type?: string }> }) {
  const { token_hash: tokenHash, type } = await searchParams
  const validToken = type === 'recovery' && Boolean(tokenHash && /^[a-zA-Z0-9_-]{16,256}$/.test(tokenHash))
  return <main id="main-content" className="page-container">
    <PageHero eyebrow="ORGANISATION · SÉCURITÉ" title="Réinitialiser votre mot de passe." description="Confirmez votre demande pour ouvrir le formulaire sécurisé de nouveau mot de passe." />
    <section className="platform-form" aria-labelledby="recovery-confirm-title">
      <h2 id="recovery-confirm-title">Confirmer la réinitialisation</h2>
      {validToken ? <><p className="muted">Cette étape vérifie votre lien et ouvre une session sécurisée pour enregistrer le nouveau mot de passe.</p><form action={completePasswordRecovery}><input type="hidden" name="tokenHash" value={tokenHash} /><button type="submit" className="button button-primary">Continuer et choisir un nouveau mot de passe</button></form></> : <p role="alert">Ce lien est incomplet ou invalide. Demandez un nouveau lien depuis la page de connexion.</p>}
    </section>
  </main>
}
