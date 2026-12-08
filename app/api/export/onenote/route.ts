import { createClient } from '@/lib/supabase/server'
import { sortGroups, toSend, MULTI, MINOR } from '@/lib/groups'
import { normalizeMd } from '@/lib/markdown'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const UUID = /^[0-9a-f-]{36}$/i
const BLANK = '<p>&nbsp;</p>'
type Item = { title: string; description: string | null; body_markdown: string | null; release_date: string | null; service_group: string | null
  update_notes: string[] | null; source_payload: { categories?: string[]; services?: string[] } | null }

// One line of Markdown to HTML. Everything is escaped first. Only screenshots from Microsoft's support site and https links
// become elements, and they are set aside while bold and italic are applied, so image addresses are never touched.
function inline(s: string): string {
  const slots: string[] = []
  const keep = (html: string) => `\u0000${slots.push(html) - 1}\u0000`
  const t = esc(s)
    .replace(/!\[([^\]]*)\]\((https:\/\/support\.microsoft\.com\/[^)\s]+)\)/g, (_m, alt: string, url: string) => keep(`<img src="${url}" alt="${alt || 'Screenshot'}" />`))
    .replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, (_m, text: string, url: string) => keep(`<a href="${url}">${text}</a>`))
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[^\w])_([^_]+)_(?!\w)/g, '$1<i>$2</i>')
  return t.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => slots[Number(i)])
}

function bodyHtml(md: string): string {
  const out: string[] = []
  let list: string[] = []
  const flush = () => { if (list.length) { out.push('<ul>' + list.map(l => `<li>${l}</li>`).join('') + '</ul>'); list = [] } }
  for (const raw of normalizeMd(md).slice(0, 8000).split('\n')) {
    const line = raw.trim()
    if (!line) { flush(); continue }
    const li = line.match(/^[-*]\s+(.*)$/)
    if (li) { list.push(inline(li[1])); continue }
    flush()
    const h = line.match(/^#{1,6}\s+(.*)$/)
    out.push(h ? `<p><b>${inline(h[1])}</b></p>` : `<p>${inline(line)}</p>`)
  }
  flush()
  return out.join('')
}

const split = (title: string) => {
  const m = title.match(/^(MC\d+):?\s*(.*)$/)
  return m ? `<b>${esc(m[1])}</b>${m[2] ? ' - ' + esc(m[2]) : ''}` : `<b>${esc(title)}</b>`
}

// Formatted text for pasting into OneNote: one heading per service, then one block per message, with a blank line
// after every message and every section and a "Group:" line that says where the message belongs.
// The minor cards only get their number, title and update note, and no ToSend line. Dynamics has none either.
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
  const byGroup = new Map<string, Item[]>()
  items.forEach(i => { const g = i.service_group ?? 'Others'; byGroup.set(g, [...(byGroup.get(g) ?? []), i]) })

  const block = (g: string, i: Item) => {
    const services = [...(i.source_payload?.categories ?? []), ...(i.source_payload?.services ?? [])].map(s => s.trim()).filter(s => s && s !== 'Message Center')
    const text = i.body_markdown
      ? bodyHtml(i.body_markdown)
      : i.description ? `<p>${esc(i.description.slice(0, 1500)).replace(/\r?\n/g, '<br>')}</p>` : ''
    return `<p>${split(i.title)}</p>`
      + (i.update_notes ?? []).map(n => `<p><i>${esc(n)}</i></p>`).join('')
      + text
      + (g === MULTI && services.length ? `<p><i>Services: ${esc(services.join(', '))}</i></p>` : '')
      + `<p><b>Group:</b> ${esc(g)}</p>`
      + (toSend(g) === null ? '' : `<p><b>-ToSend</b> ${esc(toSend(g) ?? '')}&nbsp;</p>`)
      + BLANK
  }
  // Minor cards: number, title and only the update note(s), so it is clear what was updated.
  const minor = (i: Item) => {
    const notes = (i.update_notes ?? []).map(n => `<p><i>${esc(n)}</i></p>`).join('')
    return `<p>${split(i.title)}</p>` + notes + (notes ? BLANK : '')
  }
  const html = `<h1>Microsoft Message Center - Update ${date} vanuit Team Workplace</h1>${BLANK}`
    + sortGroups([...byGroup.keys()]).map(g => `<h2>${esc(g)}</h2>`
      + (byGroup.get(g) ?? []).map(i => (g === MINOR ? minor(i) : block(g, i))).join('') + BLANK).join('')
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
}
