import { createClient } from '@/lib/supabase/server'
import { sortGroups, MULTI } from '@/lib/groups'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const UUID = /^[0-9a-f-]{36}$/i
type Item = { title: string; description: string | null; release_date: string | null; service_group: string | null; update_notes: string[] | null
  source_payload: { categories?: string[]; services?: string[] } | null }

// Formatted text for pasting into OneNote: one heading per service, then one block per message.
export async function GET(req: Request) {
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return new Response('Unauthorized', { status: 401 })
  const ids = [...new Set(new URL(req.url).searchParams.getAll('id'))].filter(i => UUID.test(i)).slice(0, 100)
  if (!ids.length) return new Response('Select at least one message.', { status: 400 })
  const { data } = await sb.from('update_records').select('title, description, release_date, service_group, update_notes, source_payload')
    .in('id', ids).order('release_date', { ascending: false, nullsFirst: false })
  const items = (data ?? []) as Item[]
  if (!items.length) return new Response('Not found', { status: 404 })

  const date = new Date().toLocaleDateString('nl-BE', { timeZone: 'Europe/Brussels', day: '2-digit', month: '2-digit', year: 'numeric' })
  const byGroup = new Map<string, Item[]>()
  items.forEach(i => { const g = i.service_group ?? 'Others'; byGroup.set(g, [...(byGroup.get(g) ?? []), i]) })

  const block = (g: string, i: Item) => {
    const m = i.title.match(/^(MC\d+):?\s*(.*)$/)
    const head = m ? `<b>${esc(m[1])}</b>${m[2] ? ' - ' + esc(m[2]) : ''}` : `<b>${esc(i.title)}</b>`
    const services = [...(i.source_payload?.categories ?? []), ...(i.source_payload?.services ?? [])].map(s => s.trim()).filter(s => s && s !== 'Message Center')
    return `<p>${head}</p>`
      + (g === MULTI && services.length ? `<p><i>Services: ${esc(services.join(', '))}</i></p>` : '')
      + (i.update_notes ?? []).map(n => `<p><i>${esc(n)}</i></p>`).join('')
      + (i.description ? `<p>${esc(i.description.slice(0, 1500)).replace(/\r?\n/g, '<br>')}</p>` : '')
  }
  const html = `<h1>Microsoft Message Center - Update ${date} vanuit Team Workplace</h1>`
    + sortGroups([...byGroup.keys()]).map(g => `<h2>${esc(g)}</h2>` + (byGroup.get(g) ?? []).map(i => block(g, i)).join('')).join('')
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
}
