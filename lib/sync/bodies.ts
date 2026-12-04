import TurndownService from 'turndown'
import type { SupabaseClient } from '@supabase/supabase-js'
import { groupFor } from '@/lib/groups'
import { normalizeMd } from '@/lib/markdown'

const td = new TurndownService({ headingStyle: 'atx', bulletListMarker: '-', codeBlockStyle: 'fenced' })
td.remove((node: HTMLElement) => ['SCRIPT', 'STYLE', 'NAV', 'FOOTER', 'HEADER', 'NOSCRIPT', 'SVG'].includes(node.nodeName))

const NOTE = /^\W*updated?\s+(?:on\s+)?[A-Za-z]+\.?\s+\d{1,2},?\s+\d{4}\b/i
const lines = (s: string) => s.split('\n').map(x => x.trim()).filter(Boolean)
const allowed = (u: string | null): u is string => { try { const x = new URL(u ?? ''); return x.protocol === 'https:' && x.hostname === 'mc.merill.net' } catch { return false } }

// Turns the archive's detail page into the message text plus the "Updated <date>: ..." notes Microsoft puts on top.
export function parseDetail(html: string): { body: string; notes: string[] } | null {
  const md = td.turndown(html)
  const m = md.match(/#{2,4}\s*More information\s*\n([\s\S]*?)\n#{2,4}\s*(?:Discussion|Version history)\b/i)
  const body = m?.[1] ? normalizeMd(m[1]).trim() : undefined
  if (!body) return null
  const notes: string[] = []
  for (const line of lines(body).slice(0, 10)) {
    if (NOTE.test(line)) notes.push(line.replace(/\*\*|__/g, '').trim().slice(0, 600))
    else if (notes.length) break
  }
  return { body, notes }
}

type Payload = { categories?: string[]; services?: string[] }
type Row = { id: string; title: string; source_url: string | null; source_modified_at: string | null; update_notes: string[] | null; classification: string; source_payload: Payload | null }
type Change = { field: string; added?: string[]; removed?: string[] }

async function one(sb: SupabaseClient, orgId: string, r: Row): Promise<boolean> {
  const done = () => sb.from('update_records').update({ body_fetched_at: new Date().toISOString() }).eq('id', r.id)
  if (!allowed(r.source_url)) { await done(); return false }
  let html: string
  try {
    const res = await fetch(r.source_url, { cache: 'no-store', signal: AbortSignal.timeout(15000) })
    if (res.status === 404) { await done(); return false }
    if (!res.ok) return false // temporary problem, try again next run
    html = await res.text()
  } catch {
    return false
  }
  const p = parseDetail(html)
  if (!p) { await done(); return false }

  const { data: prev } = await sb.from('update_versions').select('version_no, body_markdown').eq('update_id', r.id).order('version_no', { ascending: false }).limit(1)
  const last = prev?.[0] as { version_no: number; body_markdown: string } | undefined
  if (!last || normalizeMd(last.body_markdown).trim() !== p.body.trim()) {
    await sb.from('update_versions').insert({ org_id: orgId, update_id: r.id, version_no: (last?.version_no ?? 0) + 1, source_modified_at: r.source_modified_at, title: r.title, body_markdown: p.body })
    if (last) {
      const had = new Set(lines(last.body_markdown)), has = new Set(lines(p.body))
      const added = lines(p.body).filter(x => !had.has(x)).slice(0, 40), removed = lines(last.body_markdown).filter(x => !has.has(x)).slice(0, 40)
      const newNotes = p.notes.filter(n => !(r.update_notes ?? []).includes(n))
      const changes: Change[] = []
      if (newNotes.length) changes.push({ field: 'Microsoft update note', added: newNotes })
      changes.push({ field: 'Message text', added, removed })
      await sb.from('update_changes').insert({ org_id: orgId, update_id: r.id, summary: newNotes[0] ? newNotes[0].slice(0, 200) : `Changed: Message text (+${added.length} / -${removed.length} lines)`,
        changes, old_modified_at: null, new_modified_at: r.source_modified_at })
    }
  }
  const { data: hist } = await sb.from('update_changes').select('changes').eq('update_id', r.id)
  const group = groupFor({ categories: r.source_payload?.categories, services: r.source_payload?.services, classification: r.classification, notes: p.notes,
    changes: ((hist ?? []) as { changes: Change[] }[]).flatMap(h => h.changes ?? []) })
  await sb.from('update_records').update({ body_markdown: p.body, update_notes: p.notes, body_fetched_at: new Date().toISOString(), service_group: group }).eq('id', r.id)
  return true
}

// Fetches the full text of messages that are new or were changed by Microsoft, newest first, until the time budget is used.
export async function enrichBodies(sb: SupabaseClient, orgId: string, deadline: number): Promise<number> {
  const { data } = await sb.from('update_records').select('id, title, source_url, source_modified_at, update_notes, classification, source_payload')
    .eq('org_id', orgId).like('external_id', 'mca:MC%').is('body_fetched_at', null).order('release_date', { ascending: false, nullsFirst: false }).limit(80)
  const rows = (data ?? []) as Row[]
  let n = 0
  for (let i = 0; i < rows.length && Date.now() < deadline; i += 5) {
    const res = await Promise.all(rows.slice(i, i + 5).map(r => one(sb, orgId, r)))
    n += res.filter(Boolean).length
  }
  return n
}

// Gives every message that has no group yet one, based on its services (new messages and non-archive sources).
export async function fillGroups(sb: SupabaseClient, orgId: string): Promise<void> {
  const { data } = await sb.from('update_records').select('id, classification, source_payload, update_notes').eq('org_id', orgId).is('service_group', null).limit(500)
  const byGroup = new Map<string, string[]>()
  for (const r of (data ?? []) as { id: string; classification: string; source_payload: Payload | null; update_notes: string[] | null }[]) {
    const g = groupFor({ categories: r.source_payload?.categories, services: r.source_payload?.services, classification: r.classification, notes: r.update_notes ?? [] })
    byGroup.set(g, [...(byGroup.get(g) ?? []), r.id])
  }
  for (const [g, ids] of byGroup) await sb.from('update_records').update({ service_group: g }).in('id', ids)
}
