'use server'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { createServerSupabase } from '../../lib/supabase/server'
import { supabaseConfig } from '../../lib/supabase/config'
import { emailSchema } from '../../lib/validation'
import type { FormState } from '../../lib/forms'
import { currentEdition } from '../../data/current-edition'
import { sendOrganizerLoginCode, sendOrganizerPasswordReset } from '../../lib/auth/password-reset-email'

const authSchema = z.object({
  mode: z.enum(['password', 'send-code', 'verify-code', 'reset-password']),
  email: emailSchema,
  password: z.string().max(128).optional(),
  token: z.string().trim().optional(),
}).superRefine((value, ctx) => {
  if (value.mode === 'password' && (!value.password || value.password.length < 1)) {
    ctx.addIssue({ code: 'custom', path: ['password'], message: 'Indiquez votre mot de passe.' })
  }
  if (value.mode === 'verify-code' && !/^\d{8}$/.test(value.token ?? '')) {
    ctx.addIssue({ code: 'custom', path: ['token'], message: 'Indiquez le code reçu par e-mail.' })
  }
})

export async function authenticate(_previous: FormState, form: FormData): Promise<FormState> {
  const parsed = authSchema.safeParse(Object.fromEntries(form))
  if (!parsed.success) return { status: 'error', message: 'Vérifiez vos informations.', errors: z.flattenError(parsed.error).fieldErrors }
  if (!supabaseConfig()) return { status: 'error', message: 'La connexion aux comptes n’est pas encore disponible.' }
  const value = parsed.data
  let signedIn = false
  try {
    const supabase = await createServerSupabase()
    if (value.mode === 'reset-password') {
      const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL
      let redirectTo: string
      try {
        if (!configuredSiteUrl) throw new Error('Missing site URL')
        const siteUrl = new URL(configuredSiteUrl)
        if (siteUrl.protocol !== 'https:' && process.env.NODE_ENV === 'production') throw new Error('Invalid site URL')
        const callback = new URL('/auth/callback', siteUrl.origin)
        callback.searchParams.set('next', 'password-reset')
        redirectTo = callback.toString()
      } catch {
        return { status: 'error', message: 'Le lien de réinitialisation n’est pas configuré. Contactez l’équipe technique.' }
      }
      const sent = await sendOrganizerPasswordReset(value.email, redirectTo)
      if (!sent) return { status: 'error', message: 'Le lien n’a pas pu être envoyé. Vérifiez que Resend est configuré et que info@classicomboa.com est un expéditeur vérifié.' }
      return { status: 'success', message: 'Si un compte organisateur existe pour cette adresse, un lien de réinitialisation a été envoyé. Consultez aussi les courriers indésirables.' }
    }
    if (value.mode === 'send-code') {
      const codeResult = await sendOrganizerLoginCode(value.email)
      if (codeResult === 'not_configured' || codeResult === 'failed') return { status: 'error', message: 'Le code n’a pas pu être envoyé. Réessayez dans quelques instants ou connectez-vous avec votre mot de passe.' }
      // Identical response for unknown accounts and accepted requests prevents account enumeration.
      return { status: 'success', message: 'Si un compte existe pour cette adresse, un code de connexion sera envoyé. Consultez aussi les courriers indésirables.' }
    }
    const { error } = value.mode === 'verify-code'
      ? await supabase.auth.verifyOtp({ email: value.email, token: value.token!, type: 'magiclink' })
      : await supabase.auth.signInWithPassword({ email: value.email, password: value.password! })
    if (error) return { status: 'error', message: 'Connexion refusée. Vérifiez vos identifiants, la confirmation de votre e-mail ou la validité du code.' }
    const access = await supabase.rpc('has_edition_role', { p_edition: currentEdition.id, p_roles: ['admin', 'manager', 'support', 'checkin', 'editor'] })
    if (access.error || access.data !== true) {
      await supabase.auth.signOut({ scope: 'local' })
      return { status: 'error', message: 'Cet accès est réservé aux organisateurs autorisés pour cette édition.' }
    }
    signedIn = true
  } catch {
    return { status: 'error', message: 'Le service de connexion est momentanément indisponible.' }
  }
  if (signedIn) redirect('/admin')
  return { status: 'error', message: 'Connexion impossible pour le moment.' }
}

export async function completePasswordRecovery(form: FormData): Promise<void> {
  const parsed = z.object({ tokenHash: z.string().trim().regex(/^[a-zA-Z0-9_-]{16,256}$/) }).safeParse({ tokenHash: form.get('tokenHash') })
  if (!parsed.success || !supabaseConfig()) redirect('/auth/sign-in?error=confirmation')
  let supabase: Awaited<ReturnType<typeof createServerSupabase>>
  let verificationFailed = false
  try {
    supabase = await createServerSupabase()
    const { error } = await supabase.auth.verifyOtp({ token_hash: parsed.data.tokenHash, type: 'recovery' })
    verificationFailed = Boolean(error)
  } catch {
    redirect('/auth/sign-in?error=confirmation')
  }
  if (verificationFailed) redirect('/auth/sign-in?error=confirmation')
  const access = await supabase.rpc('has_edition_role', { p_edition: currentEdition.id, p_roles: ['admin', 'manager', 'support', 'checkin', 'editor'] })
  if (access.error || access.data !== true) {
    await supabase.auth.signOut({ scope: 'local' })
    redirect('/auth/sign-in?error=access')
  }
  redirect('/admin/security?recovery=1')
}

export async function signOut() {
  const supabase = await createServerSupabase()
  const { error } = await supabase.auth.signOut({ scope: 'local' })
  if (error) throw new Error('Déconnexion impossible. Réessayez.')
  redirect('/auth/sign-in')
}
