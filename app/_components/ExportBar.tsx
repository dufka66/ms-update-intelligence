'use client'
import { useEffect, useState } from 'react'
import { bulkRead, bulkDone, bulkReopen } from '@/app/(app)/updates/review'

const boxes = () => Array.from(document.querySelectorAll<HTMLInputElement>('input[form="exportForm"]'))

// The checkboxes live in the list and point at this form through their form="exportForm" attribute.
export default function ExportBar({ state, canMark }: { state: string; canMark: boolean }) {
  const [n, setN] = useState(0)
  useEffect(() => {
    const update = () => setN(boxes().filter(b => b.checked).length)
    document.addEventListener('change', update)
    update()
    return () => document.removeEventListener('change', update)
  }, [])
  const setAll = (v: boolean) => { boxes().forEach(b => { b.checked = v }); setN(v ? boxes().length : 0) }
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
        <button type="submit" disabled={n === 0} className={btn + ' bg-ms text-white hover:bg-blue-800'}>Export selected to Outlook</button>
      </div>
    </form>
  )
}
