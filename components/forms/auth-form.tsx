'use client'
import { useActionState, useEffect, useRef, useState } from 'react'
import { KeyRound, Mail } from 'lucide-react'
import { authenticate } from '../../app/auth/actions'
import { initialFormState } from '../../lib/forms'
import { FormFeedback } from './form-feedback'

type Mode = 'password' | 'send-code' | 'verify-code' | 'reset-password'

export function AuthForm({ enabled }: { enabled: boolean }) {
  const [mode, setMode] = useState<Mode>('password')
  const [email, setEmail] = useState('')
  const [state, action, pending] = useActionState(authenticate, initialFormState)
  const previousState = useRef(state)

  useEffect(() => {
    const justSentCode = previousState.current.status !== 'success' && state.status === 'success'
    previousState.current = state
    if (mode === 'send-code' && justSentCode) setMode('verify-code')
  }, [mode, state])

  const codeMode = mode === 'send-code' || mode === 'verify-code'
  const title = mode === 'password' ? 'Connexion par mot de passe' : mode === 'reset-password' ? 'Réinitialiser le mot de passe' : mode === 'verify-code' ? 'Saisir le code reçu' : 'Connexion par e-mail'

  return <section className="admin-auth-card" aria-labelledby="auth-card-title">
    <div className="admin-auth-card-heading">
      <span className="admin-auth-step">{mode === 'verify-code' ? 'ÉTAPE 2 SUR 2' : 'ACCÈS SÉCURISÉ'}</span>
      <h2 id="auth-card-title">{title}</h2>
      <p>{mode === 'password' ? 'Retrouvez votre espace organisateur.' : mode === 'verify-code' ? <>Un code a été envoyé à <strong>{email}</strong>. Saisissez-le pour terminer la connexion.</> : mode === 'send-code' ? 'Recevez un code à usage unique dans votre boîte e-mail.' : 'Recevez un lien sécurisé pour choisir un nouveau mot de passe.'}</p>
    </div>

    {mode !== 'reset-password' ? <div className="admin-auth-options" aria-label="Choisir une méthode de connexion">
      <button type="button" aria-pressed={mode === 'password'} onClick={() => setMode('password')}><span className="admin-auth-option-icon"><KeyRound size={16} /></span><span><strong>Mot de passe</strong><small>Connexion classique</small></span></button>
      <button type="button" aria-pressed={codeMode} onClick={() => setMode('send-code')}><span className="admin-auth-option-icon"><Mail size={16} /></span><span><strong>Code e-mail</strong><small>Sans mot de passe</small></span></button>
    </div> : <button className="admin-auth-back" type="button" onClick={() => setMode('password')}>← Retour à la connexion</button>}

    <form action={action} className="admin-auth-form">
      <input type="hidden" name="mode" value={mode} />
      <fieldset disabled={!enabled || pending}>
        {mode !== 'verify-code' && <label>Adresse e-mail<input type="email" name="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" maxLength={254} placeholder="vous@exemple.com" /></label>}
        {mode === 'verify-code' && <><input type="hidden" name="email" value={email} /><label>Code à 8 chiffres<input className="admin-auth-code" name="token" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{8}" minLength={8} maxLength={8} placeholder="00000000" /></label></>}
        {mode === 'password' && <label>Mot de passe<input type="password" name="password" required minLength={1} maxLength={128} autoComplete="current-password" placeholder="Votre mot de passe" /></label>}
        {mode === 'reset-password' && <p className="admin-auth-note">Un lien sécurisé sera envoyé si cette adresse est associée à un compte organisateur.</p>}
        <button className="admin-auth-submit" type="submit">{pending ? 'Veuillez patienter…' : mode === 'password' ? 'Se connecter' : mode === 'send-code' ? 'Recevoir mon code' : mode === 'verify-code' ? 'Valider le code' : 'Envoyer le lien'}</button>
      </fieldset>
      {mode === 'password' && <button className="admin-auth-forgot" type="button" onClick={() => setMode('reset-password')}>Mot de passe oublié ?</button>}
      {mode === 'verify-code' && <button className="admin-auth-forgot" type="button" onClick={() => setMode('send-code')}>Renvoyer un code</button>}
      {!enabled && <p className="form-feedback error" role="status">La connexion organisateur n’est pas configurée pour le moment.</p>}
      <FormFeedback state={state.status === 'success' && mode !== 'verify-code' && mode !== 'reset-password' ? initialFormState : state} />
    </form>
    <div className="admin-auth-footnote"><span aria-hidden="true">◈</span> Accès réservé à l’équipe organisatrice</div>
  </section>
}
