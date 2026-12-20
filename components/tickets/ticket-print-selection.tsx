'use client'

import { useMemo, useState } from 'react'

type Ticket = { id: string; code: string; holder: string; club: string; type: string; issuedAt: string; status: string; delivery: string }

export function TicketPrintSelection({ tickets }: { tickets: Ticket[] }) {
  const [selected, setSelected] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [result, setResult] = useState<{ reference: string; count: number; pages: number; downloadUrl: string } | null>(null)
  const [club, setClub] = useState('all')
  const [type, setType] = useState('all')
  const [delivery, setDelivery] = useState('all')
  const [issuedFrom, setIssuedFrom] = useState('')
  const [issuedTo, setIssuedTo] = useState('')
  const [codeFrom, setCodeFrom] = useState('')
  const [codeTo, setCodeTo] = useState('')
  const visible = useMemo(() => tickets.filter(ticket => (club === 'all' || ticket.club === club) && (type === 'all' || ticket.type === type)
    && (delivery === 'all' || ticket.delivery === delivery)
    && (!issuedFrom || ticket.issuedAt.slice(0, 10) >= issuedFrom) && (!issuedTo || ticket.issuedAt.slice(0, 10) <= issuedTo)
    && (!codeFrom || ticket.code.localeCompare(codeFrom, undefined, { numeric: true }) >= 0)
    && (!codeTo || ticket.code.localeCompare(codeTo, undefined, { numeric: true }) <= 0)), [tickets, club, type, delivery, issuedFrom, issuedTo, codeFrom, codeTo])
  const selectedSet = new Set(selected)
  const toggleAll = () => setSelected(current => visible.every(ticket => current.includes(ticket.id))
    ? current.filter(id => !visible.some(ticket => ticket.id === id))
    : [...new Set([...current, ...visible.map(ticket => ticket.id)])])

  async function generate() {
    if (!selected.length || busy) return
    setBusy(true); setMessage('Génération du PDF en cours…'); setResult(null)
    try {
      const response = await fetch('/api/admin/tickets/print-batches', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ticketIds: selected }) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || 'La génération a échoué.')
      setResult(body); setMessage('Lot généré avec succès.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'La génération a échoué.') }
    finally { setBusy(false) }
  }

  return <section className="ticket-print-selection">
    <div className="ticket-print-controls">
      <label>Club <select value={club} onChange={event => setClub(event.target.value)}><option value="all">Tous les clubs</option><option value="real_mboa">Real Mboa</option><option value="barca_mboa">Barça Mboa</option></select></label>
      <label>Type <select value={type} onChange={event => setType(event.target.value)}><option value="all">Tous les types</option>{[...new Set(tickets.map(ticket => ticket.type))].map(value => <option key={value}>{value}</option>)}</select></label>
      <label>Format <select value={delivery} onChange={event => setDelivery(event.target.value)}><option value="all">Tous</option><option value="printed">Imprimé</option><option value="digital">Numérique</option></select></label>
      <label>Émis depuis <input type="date" value={issuedFrom} onChange={event => setIssuedFrom(event.target.value)} /></label>
      <label>Émis jusqu’au <input type="date" value={issuedTo} onChange={event => setIssuedTo(event.target.value)} /></label>
      <label>Code de <input value={codeFrom} onChange={event => setCodeFrom(event.target.value.toUpperCase())} placeholder="CM8-RM-000001" /></label>
      <label>Code à <input value={codeTo} onChange={event => setCodeTo(event.target.value.toUpperCase())} placeholder="CM8-RM-000100" /></label>
      <button type="button" className="button button-outline" onClick={toggleAll}>{visible.length && visible.every(ticket => selectedSet.has(ticket.id)) ? 'Désélectionner les visibles' : 'Sélectionner les visibles'}</button>
      <span>{selected.length} sélectionné(s) · {Math.ceil(selected.length / 6)} page(s)</span>
      <button type="button" className="button button-primary" disabled={!selected.length || busy} onClick={generate}>{busy ? 'Génération…' : 'Générer le PDF'}</button>
    </div>
    {message && <p role="status" className="ticket-print-message">{message}</p>}
    {result && <section className="ticket-print-result"><h2>Lot {result.reference}</h2><p>{result.count} billet(s) · {result.pages} page(s) A4</p><a className="button button-primary" href={result.downloadUrl}>Télécharger le PDF</a></section>}
    {!tickets.length ? <p>Aucun billet valide à imprimer.</p> : <div className="ticket-print-list">
      {visible.map(ticket => <label key={ticket.id} className="ticket-print-row"><input type="checkbox" checked={selectedSet.has(ticket.id)} onChange={() => setSelected(current => selectedSet.has(ticket.id) ? current.filter(id => id !== ticket.id) : [...current, ticket.id])} /><span><strong>{ticket.code}</strong> · {ticket.holder}</span><span>{ticket.club === 'real_mboa' ? 'Real Mboa' : 'Barça Mboa'} · {ticket.type}</span></label>)}
      {!visible.length && <p>Aucun billet ne correspond à ces filtres.</p>}
    </div>}
  </section>
}
