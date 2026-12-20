'use client'

import { useState } from 'react'

export function MarkPrintBatchButton({ batchId }: { batchId: string }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  async function markPrinted() {
    setBusy(true)
    try {
      const response = await fetch(`/api/admin/tickets/print-batches/${batchId}/file`, { method: 'POST' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Mise à jour impossible.')
      setMessage('Lot marqué comme imprimé.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Mise à jour impossible.') }
    finally { setBusy(false) }
  }
  return <span><button className="button button-outline" type="button" disabled={busy} onClick={markPrinted}>{busy ? 'Mise à jour…' : 'Marquer comme imprimé'}</button>{message && <small role="status"> {message}</small>}</span>
}
