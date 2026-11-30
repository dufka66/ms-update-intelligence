'use client'
import { useEffect, useState } from 'react'

const boxes = () => Array.from(document.querySelectorAll<HTMLInputElement>('input[form="exportForm"]'))

// The checkboxes live in the list and point at this form through their form="exportForm" attribute.
export default function ExportBar() {
  const [n, setN] = useState(0)
  useEffect(() => {
    const update = () => setN(boxes().filter(b => b.checked).length)
    document.addEventListener('change', update)
    update()
    return () => document.removeEventListener('change', update)
  }, [])
  const setAll = (v: boolean) => { boxes().forEach(b => { b.checked = v }); setN(v ? boxes().length : 0) }
  return (
    <form id="exportForm" action="/api/export" method="get" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-white px-3 py-2 text-sm shadow-sm">
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => setAll(true)} className="rounded-md border px-2.5 py-1 hover:bg-slate-50">Select all on this page</button>
        <button type="button" onClick={() => setAll(false)} className="rounded-md border px-2.5 py-1 hover:bg-slate-50">Clear</button>
        <span className="text-slate-500">{n} selected</span>
      </div>
      <button type="submit" disabled={n === 0} className="rounded-md bg-ms px-3 py-1.5 font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-40">Export selected to Outlook</button>
    </form>
  )
}
