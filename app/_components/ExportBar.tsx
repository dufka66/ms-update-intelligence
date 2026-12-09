'use client'
import { useEffect, useState } from 'react'
import { bulkRead, bulkDone, bulkReopen } from '@/app/(app)/updates/review'

const boxes = () => Array.from(document.querySelectorAll<HTMLInputElement>('input[form="exportForm"]'))

// The checkboxes live in the list and point at this form through their form="exportForm" attribute.
export default function ExportBar({ state, canMark }: { state: string; canMark: boolean }) {
  const [n, setN] = useState(0)
  const [msg, setMsg] = useState('')
  useEffect(() => {
    const update = () => setN(boxes().filter(b => b.checked).length)
    document.addEventListener('change', update)
    update()
    return () => document.removeEventListener('change', update)
  }, [])
  const setAll = (v: boolean) => { boxes().forEach(b => { b.checked = v }); setN(v ? boxes().length : 0) }
  const copyOneNote = async () => {
    const ids = boxes().filter(b => b.checked).map(b => 'id=' + encodeURIComponent(b.value)).join('&')
    setMsg('Preparing…')
    try {
      const res = await fetch('/api/export/onenote?' + ids)
      if (!res.ok) throw new Error(await res.text())
      const html = await res.text()
      const text = new DOMParser().parseFromString(html, 'text/html').body.innerText
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })])
      setMsg('Copied. Paste it into a OneNote page.')
    } catch {
      setMsg('Could not copy. Allow clipboard access for this site and try again.')
    }
  }
  const btn = 'rounded-md px-3 py-1.5 font-semibold disabled:cursor-not-allowed disabled:opacity-40'
  return (
    <form id="exportForm" action="/api/export" method="get" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-white px-3 py-2 text-sm shadow-sm">
      <input type="hidden" name="back" value={state} />
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => setAll(true)} className="rounded-md border px-2.5 py-1 hover:bg-slate-50">Select all on this page</button>
        <button type="button" onClick={() => setAll(false)} className="rounded-md border px-2.5 py-1 hover:bg-slate-50">Clear</button>
        <span className="text-slate-500">{n} selected</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {canMark && <>
          <button type="submit" formAction={bulkRead} disabled={n === 0} className={btn + ' border hover:bg-slate-50'}>Mark read</button>
          <button type="submit" formAction={bulkDone} disabled={n === 0} className={btn + ' bg-emerald-600 text-white hover:bg-emerald-700'}>Mark done</button>
          <button type="submit" formAction={bulkReopen} disabled={n === 0} className={btn + ' border hover:bg-slate-50'}>Reopen</button>
        </>}
        {msg && <span className="text-xs text-slate-500">{msg}</span>}
        <button type="button" onClick={copyOneNote} disabled={n === 0} className={btn + ' border border-violet-300 text-violet-800 hover:bg-violet-50'}>Copy for OneNote</button>
        <button type="submit" formAction="/api/export/claude" disabled={n === 0} className={btn + ' border border-emerald-300 text-emerald-800 hover:bg-emerald-50'}>Download for Claude</button>
        <button type="submit" disabled={n === 0} className={btn + ' bg-ms text-white hover:bg-blue-800'}>Export selected to Outlook</button>
      </div>
    </form>
  )
}
