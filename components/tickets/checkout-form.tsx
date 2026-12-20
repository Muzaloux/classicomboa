'use client'
import { useActionState, useState } from 'react'
import { reserveOrder, retrieveOrder, simulatePayment } from '../../app/tickets/actions'
import { initialFormState } from '../../lib/forms'
import { FormFeedback } from '../forms/form-feedback'
import { formatXaf } from '../../lib/formatting'
import { formatPhone, paymentContacts } from '../../lib/manual-payment'
import { referralSourceLabels, referralSourceKeys } from '../../lib/ticketing-validation'

export function CheckoutForm({ type, request, access, test = true }: { type: { id: string; name: string; price_xaf: number; available: number }; request: string; access: string; test?: boolean }) {
  const [state, action, pending] = useActionState(reserveOrder, initialFormState)
  const maxQty = Math.max(1, Math.min(100, type.available))
  const [qty, setQty] = useState(1)
  const safeQty = Number.isFinite(qty) ? Math.min(maxQty, Math.max(1, qty)) : 1
  return <form action={action} onReset={event => event.preventDefault()} className="platform-form">
    <h2>{type.name} · {formatXaf(type.price_xaf)} / billet</h2>
    <p>Réservation pendant {test ? '15 minutes' : '2 heures'}. Aucun compte nécessaire.</p>
    {!test && <p>Après réservation, vous serez redirigé vers une carte de paiement avec le montant, la référence et les coordonnées du moyen choisi. Vos billets seront disponibles après vérification du paiement par l’organisation.</p>}
    <input type="hidden" name="type" value={type.id} /><input type="hidden" name="request" value={request} /><input type="hidden" name="access" value={access} />
    <fieldset disabled={pending}>
      <label>Nombre de billets<input name="quantity" type="number" inputMode="numeric" min={1} max={maxQty} step={1} value={Number.isNaN(qty) ? "" : qty} onChange={event => setQty(event.target.valueAsNumber)} onBlur={() => setQty(safeQty)} required /></label>
      <p className="ticket-total" aria-live="polite">Total à payer : <strong>{formatXaf(safeQty * type.price_xaf)}</strong></p>
      <label>Nom complet<input name="name" autoComplete="name" required minLength={2} maxLength={100} /></label>
      <label>Adresse e-mail pour recevoir le billet<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
      <label>Téléphone camerounais<input name="phone" type="tel" autoComplete="tel" placeholder="+237 6XX XXX XXX" required maxLength={30} /></label>
      <fieldset className="referral-options"><legend>Quel club soutenez-vous ?</legend><label className="referral-option"><input type="radio" name="supportedClub" value="real_mboa" required />Real Mboa</label><label className="referral-option"><input type="radio" name="supportedClub" value="barca_mboa" required />Barça Mboa</label></fieldset>
      <fieldset className="referral-options"><legend>Format du billet</legend><label className="referral-option"><input type="radio" name="deliveryMode" value="digital" defaultChecked required />Billet numérique</label><label className="referral-option"><input type="radio" name="deliveryMode" value="printed" required />Billet imprimé</label><small>Les deux formats sont officiels et contrôlés par le même QR code.</small></fieldset>
      <fieldset className="referral-options">
        <legend>How did you hear about this event? (Select all that apply)</legend>
        <div className="referral-choice-grid">{referralSourceKeys.slice(0, 4).map(source => <label className="referral-option" key={source}><input type="checkbox" name="referralSources" value={source} />{referralSourceLabels[source]}</label>)}</div>
        <p className="referral-category">Influencer</p>
        <div className="referral-choice-grid">{referralSourceKeys.slice(4).map(source => <label className="referral-option" key={source}><input type="checkbox" name="referralSources" value={source} />{referralSourceLabels[source]}</label>)}</div>
      </fieldset>
      {!test && <fieldset className="payment-options"><legend>Choisissez votre moyen de paiement</legend>{Object.entries(paymentContacts).map(([key, contact], index) => <label className="payment-option" key={key}><input type="radio" name="contact" value={key} defaultChecked={index === 0} /><span className="payment-option-card"><span className={`payment-provider-badge provider-${key}`} aria-hidden="true">{key === 'manuel' ? 'MTN' : 'OM'}</span><span><strong>{contact.provider}</strong><small>Nom du compte : {contact.accountName}</small><small>Numéro de paiement : {formatPhone(contact.paymentNumber!)}</small></span></span></label>)}</fieldset>}
      <div className="form-honeypot" aria-hidden="true"><label>Site web<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      <label className="checkbox-label"><input name="consent" type="checkbox" required />J’accepte l’utilisation de mes coordonnées pour cette commande{test ? ' de test' : ' et l’envoi des détails de réservation à mon e-mail, ainsi que la transmission de ma référence et du montant à mon contact de paiement'}.</label>
      <button className="button button-primary" disabled={type.available < 1}>{pending ? 'Enregistrement…' : test ? 'Réserver mes billets de test' : 'Enregistrer et continuer le paiement'}</button>
    </fieldset><FormFeedback state={state} />
  </form>
}
export function TestPaymentForm({ reference }: { reference: string }) {
  const [state, action, pending] = useActionState(simulatePayment, initialFormState)
  return <form action={action} className="platform-form"><input name="reference" type="hidden" value={reference} /><h2>Simuler le paiement</h2><p>Aucun paiement réel. Ces billets ne donnent pas accès à l’événement.</p><fieldset disabled={pending} className="account-actions"><button className="button button-primary" name="outcome" value="successful">{pending ? 'Traitement…' : 'Simuler une réussite'}</button><button className="button button-outline" name="outcome" value="failed">Simuler un refus</button></fieldset><FormFeedback state={state} /></form>
}
export function RetrieveOrderForm() {
  const [state, action, pending] = useActionState(retrieveOrder, initialFormState)
  return <form action={action} className="platform-form"><fieldset disabled={pending}><label>Référence de commande<input name="reference" required placeholder="ABC123" autoComplete="off" maxLength={35} /></label><label>Code de récupération à 6 chiffres<input name="access" type="password" inputMode="numeric" autoComplete="one-time-code" placeholder="123456" required maxLength={64} /></label><small>Les anciennes commandes peuvent encore utiliser leur clé de récupération précédente.</small><button className="button button-primary">{pending ? 'Recherche…' : 'Retrouver ma commande'}</button></fieldset><FormFeedback state={state} /></form>
}
export function PrintTickets() { return <button className="button button-outline no-print" onClick={() => window.print()}>Imprimer / Enregistrer en PDF</button> }
