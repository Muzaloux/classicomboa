import 'server-only'
import { createHash } from 'node:crypto'
import { createAdminSupabase } from '../supabase/admin'
import { currentEdition } from '../../data/current-edition'

const organizerRoles = ['admin', 'manager', 'support', 'checkin', 'editor']

export type OrganizerCodeResult = 'sent' | 'not_organizer' | 'not_configured' | 'failed'

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!)
}

export async function sendOrganizerPasswordReset(email: string, callbackUrl: string) {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) return false
  const from = process.env.RESEND_AUTH_FROM_EMAIL || 'Classico Mboa <info@classicomboa.com>'

  try {
    const admin = createAdminSupabase()
    const { data: generated, error: linkError } = await admin.auth.admin.generateLink({
      type: 'recovery',
      email,
      options: { redirectTo: callbackUrl },
    })
    if (linkError || !generated?.user?.id || !generated.properties?.action_link) {
      console.error('Password recovery link generation failed', linkError?.status, linkError?.code)
      return false
    }

    const [{ data: staff, error: staffError }, { data: profile, error: profileError }] = await Promise.all([
      admin.from('edition_staff').select('role').eq('edition_id', currentEdition.id).eq('user_id', generated.user.id).in('role', organizerRoles),
      admin.from('user_profiles').select('status,display_name').eq('id', generated.user.id).maybeSingle(),
    ])
    if (staffError || profileError) {
      console.error('Password recovery organizer lookup failed', staffError?.code, profileError?.code)
      return false
    }
    if (!staff?.length || profile?.status !== 'active') return true

    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://classicomboa.com'
    const greeting = profile.display_name ? `Bonjour ${escapeHtml(profile.display_name)},` : 'Bonjour,'
    const resetUrl = new URL('/auth/recovery', new URL(callbackUrl).origin)
    resetUrl.searchParams.set('token_hash', generated.properties.hashed_token)
    resetUrl.searchParams.set('type', 'recovery')
    const actionLink = escapeHtml(resetUrl.toString())
    const html = `<!doctype html><html lang="fr"><body style="margin:0;padding:28px 12px;background:#f1f3f7;font-family:Arial,Helvetica,sans-serif;color:#17202a"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden"><tr><td style="background:#0b1830;padding:22px 26px;border-bottom:4px solid #d3ad59"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="padding-right:12px"><img src="${escapeHtml(siteUrl.replace(/\/$/, ''))}/classico-mboa-logo-transparent.png" width="42" height="44" alt="" style="display:block;object-fit:contain"></td><td style="color:#fff;font-size:17px;font-weight:bold;letter-spacing:1px">EL CLASSICO <span style="color:#e0bd6d">MBOA</span><div style="color:#bac5d6;font-size:10px;letter-spacing:1.5px;margin-top:4px">ESPACE ORGANISATEUR</div></td></tr></table></td></tr><tr><td style="padding:30px 28px"><div style="font-size:11px;letter-spacing:1.5px;color:#97762f;font-weight:bold">SÉCURITÉ DU COMPTE</div><h1 style="font-size:25px;line-height:1.25;color:#10213d;margin:9px 0 18px">Réinitialiser votre mot de passe</h1><p style="font-size:15px;line-height:1.65">${greeting}</p><p style="font-size:15px;line-height:1.65">Nous avons reçu une demande de réinitialisation du mot de passe de votre compte organisateur. Utilisez le bouton ci-dessous pour continuer et choisir un nouveau mot de passe.</p><p style="margin:26px 0"><a href="${actionLink}" style="display:inline-block;background:#c8f169;color:#172314;text-decoration:none;font-weight:bold;font-size:15px;padding:15px 22px;border-radius:7px">Continuer la réinitialisation</a></p><p style="font-size:13px;line-height:1.6;color:#586274">Le lien est à usage unique et expire selon les règles de sécurité du compte. Sur la page qui s’ouvre, confirmez la demande pour accéder au formulaire du nouveau mot de passe. Si vous n’avez pas demandé cette réinitialisation, ignorez cet e-mail.</p><p style="font-size:12px;line-height:1.6;color:#7a8494;word-break:break-all">Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :<br>${actionLink}</p></td></tr><tr><td style="padding:16px 28px;background:#f6f7f9;color:#8993a2;font-size:11px;line-height:1.5">Classico Mboa · Douala, Cameroun<br>Message automatique de sécurité envoyé par info@classicomboa.com.</td></tr></table></body></html>`
    const text = `${greeting}\n\nNous avons reçu une demande de réinitialisation du mot de passe de votre compte organisateur Classico Mboa.\n\nContinuez la réinitialisation ici : ${resetUrl.toString()}\n\nSur la page, confirmez la demande pour accéder au formulaire du nouveau mot de passe. Ce lien est à usage unique. Si vous n’avez pas demandé cette réinitialisation, ignorez cet e-mail.`
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          // Each recovery token produces a different email body, so retries must use a matching unique key.
          'Idempotency-Key': `organizer-password-reset-${createHash('sha256').update(email.toLowerCase()).update(generated.properties.hashed_token).digest('hex')}`,
        },
      body: JSON.stringify({
        from,
        to: [email],
        subject: 'Réinitialisation du mot de passe · Classico Mboa',
        html,
        text,
      }),
      signal: AbortSignal.timeout(15_000),
    })
    if (!response.ok) {
      console.error('Password recovery email provider rejected request', response.status, await response.text().catch(() => ''))
      return false
    }
    return true
  } catch (error) {
    console.error('Password recovery email delivery failed', error)
    return false
  }
}

export async function sendOrganizerLoginCode(email: string): Promise<OrganizerCodeResult> {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) return 'not_configured'
  const from = process.env.RESEND_AUTH_FROM_EMAIL || 'Classico Mboa <info@classicomboa.com>'

  try {
    const admin = createAdminSupabase()
    let authUser: { id: string; email?: string } | null = null
    for (let page = 1; page <= 20; page += 1) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 })
      if (error) {
        console.error('Organizer code user lookup failed', error.status, error.code)
        return 'failed'
      }
      authUser = data.users.find(user => user.email?.toLowerCase() === email.toLowerCase()) ?? null
      if (authUser || data.users.length < 1000) break
    }
    if (!authUser) return 'not_organizer'

    const [{ data: staff, error: staffError }, { data: profile, error: profileError }] = await Promise.all([
      admin.from('edition_staff').select('role').eq('edition_id', currentEdition.id).eq('user_id', authUser.id).in('role', organizerRoles),
      admin.from('user_profiles').select('display_name,status').eq('id', authUser.id).maybeSingle(),
    ])
    if (staffError || profileError) {
      console.error('Organizer code role lookup failed', staffError?.code, profileError?.code)
      return 'failed'
    }
    if (!staff?.length || profile?.status !== 'active') return 'not_organizer'

    const { data: generated, error: linkError } = await admin.auth.admin.generateLink({ type: 'magiclink', email })
    if (linkError || !generated?.properties?.email_otp || !generated.properties.hashed_token) {
      console.error('Organizer login code generation failed', linkError?.status, linkError?.code)
      return 'failed'
    }
    const greeting = profile.display_name ? `Bonjour ${escapeHtml(profile.display_name)},` : 'Bonjour,'
    const html = `<!doctype html><html lang="fr"><body style="margin:0;padding:28px 12px;background:#f1f3f7;font-family:Arial,Helvetica,sans-serif;color:#17202a"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden"><tr><td style="background:#0b1830;padding:22px 26px;border-bottom:4px solid #d3ad59"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="padding-right:12px"><img src="https://classicomboa.com/classico-mboa-logo-transparent.png" width="42" height="44" alt="" style="display:block;object-fit:contain"></td><td style="color:#fff;font-size:17px;font-weight:bold;letter-spacing:1px">EL CLASSICO <span style="color:#e0bd6d">MBOA</span><div style="color:#bac5d6;font-size:10px;letter-spacing:1.5px;margin-top:4px">ESPACE ORGANISATEUR</div></td></tr></table></td></tr><tr><td style="padding:30px 28px"><div style="font-size:11px;letter-spacing:1.5px;color:#97762f;font-weight:bold">CONNEXION SÉCURISÉE</div><h1 style="font-size:25px;line-height:1.25;color:#10213d;margin:9px 0 18px">Votre code de connexion</h1><p style="font-size:15px;line-height:1.65">${greeting} utilisez ce code à usage unique pour vous connecter à l’espace organisateur :</p><p style="margin:24px 0;padding:18px;background:#f6f7f9;border:1px solid #e2e7ef;border-radius:8px;text-align:center;font-size:32px;letter-spacing:8px;font-weight:bold;color:#10213d">${escapeHtml(generated.properties.email_otp)}</p><p style="font-size:13px;line-height:1.6;color:#586274">Ce code expire dans une heure. Si vous n’avez pas demandé de code, ignorez cet e-mail.</p></td></tr><tr><td style="padding:16px 28px;background:#f6f7f9;color:#8993a2;font-size:11px;line-height:1.5">Classico Mboa · Douala, Cameroun<br>Message de sécurité envoyé par info@classicomboa.com.</td></tr></table></body></html>`
    const text = `${greeting}\n\nVotre code de connexion à l’espace organisateur Classico Mboa : ${generated.properties.email_otp}\n\nCe code expire dans une heure et ne doit être partagé avec personne. Si vous n’avez pas demandé de code, ignorez cet e-mail.`
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `organizer-login-code-${createHash('sha256').update(email.toLowerCase()).update(generated.properties.hashed_token).digest('hex')}`,
      },
      body: JSON.stringify({ from, to: [email], subject: 'Votre code de connexion · Classico Mboa', html, text }),
      signal: AbortSignal.timeout(15_000),
    })
    if (!response.ok) {
      console.error('Organizer login code email rejected', response.status, await response.text().catch(() => ''))
      return 'failed'
    }
    return 'sent'
  } catch (error) {
    console.error('Organizer login code email failed', error)
    return 'failed'
  }
}
