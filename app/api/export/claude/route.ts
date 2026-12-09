import { createClient } from '@/lib/supabase/server'
import { sortGroups, toSend } from '@/lib/groups'
import { normalizeMd } from '@/lib/markdown'

const UUID = /^[0-9a-f-]{36}$/i
type Item = { title: string; description: string | null; body_markdown: string | null; release_date: string | null; service_group: string | null
  update_notes: string[] | null; source_payload: { categories?: string[]; services?: string[] } | null }

// The selected messages as a file for the "mc-dutch-onenote" skill in Claude, which translates them to Dutch
// and builds the OneNote page. Groups, order and -ToSend teams are decided here and travel with every message.
export async function GET(req: Request) {
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return new Response('Unauthorized', { status: 401 })
  const ids = [...new Set(new URL(req.url).searchParams.getAll('id'))].filter(i => UUID.test(i)).slice(0, 100)
  if (!ids.length) return new Response('Select at least one message.', { status: 400 })
  const { data } = await sb.from('update_records').select('title, description, body_markdown, release_date, service_group, update_notes, source_payload')
    .in('id', ids).order('release_date', { ascending: false, nullsFirst: false })
  const items = (data ?? []) as Item[]
  if (!items.length) return new Response('Not found', { status: 404 })

  const date = new Date().toLocaleDateString('nl-BE', { timeZone: 'Europe/Brussels', day: '2-digit', month: '2-digit', year: 'numeric' })
  const iso = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Brussels' })
  const byGroup = new Map<string, Item[]>()
  items.forEach(i => { const g = i.service_group ?? 'Others'; byGroup.set(g, [...(byGroup.get(g) ?? []), i]) })

  const out = {
    generated: date,
    title: `Microsoft Message Center - Update ${date} vanuit Team Workplace`,
    items: sortGroups([...byGroup.keys()]).flatMap(g => (byGroup.get(g) ?? []).map(i => ({
      mc: i.title.match(/^(MC\d+)/)?.[1] ?? '',
      title: i.title,
      group: g,
      to_send: toSend(g),
      services: [...(i.source_payload?.categories ?? []), ...(i.source_payload?.services ?? [])].map(s => s.trim()).filter(s => s && s !== 'Message Center'),
      notes: i.update_notes ?? [],
      body_markdown: i.body_markdown ? normalizeMd(i.body_markdown) : null,
      description: i.description,
      release_date: i.release_date,
    }))),
  }
  return new Response(JSON.stringify(out, null, 2), { headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Disposition': `attachment; filename="message-center-${iso}.json"` } })
}
