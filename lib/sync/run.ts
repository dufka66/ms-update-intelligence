import type { SupabaseClient } from '@supabase/supabase-js'
import { admin } from '@/lib/supabase/admin'

type Row = {
  external_id: string; title: string; classification: string; severity: string
  release_date: string | null; source_url: string | null; description: string | null
  source_modified_at: string | null; source_payload: Record<string, unknown>
}
const strip = (h: string) => h.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 4000)
const ms = (s?: string | null) => (s ? new Date(s).getTime() : 0)

async function fetchMsrc(): Promise<Row[]> {
  const r = await fetch('https://api.msrc.microsoft.com/cvrf/v3.0/updates', { headers: { Accept: 'application/json' }, cache: 'no-store' })
  if (!r.ok) throw new Error('MSRC returned HTTP ' + r.status)
  const j = (await r.json()) as { value: { ID: string; DocumentTitle?: string; InitialReleaseDate: string; CurrentReleaseDate: string; CvrfUrl: string }[] }
  return [...j.value].sort((a, b) => a.InitialReleaseDate.localeCompare(b.InitialReleaseDate)).slice(-6).map(u => ({
    external_id: 'msrc:' + u.ID,
    title: u.DocumentTitle || 'Security updates ' + u.ID,
    classification: 'Security Update', severity: 'Informational',
    release_date: u.InitialReleaseDate.slice(0, 10),
    source_url: 'https://msrc.microsoft.com/update-guide/releaseNote/' + u.ID,
    description: 'Monthly Microsoft security release. Open the source for the CVEs and KB articles.',
    source_modified_at: u.CurrentReleaseDate, source_payload: { cvrfUrl: u.CvrfUrl },
  }))
}

type Msg = { id: string; title: string; category?: string; severity?: string; isMajorChange?: boolean; startDateTime?: string
  lastModifiedDateTime?: string; actionRequiredByDateTime?: string | null; services?: string[]; body?: { content?: string } }

async function fetchMessageCenter(): Promise<Row[]> {
  const { MS_TENANT_ID: t, MS_CLIENT_ID: c, MS_CLIENT_SECRET: s } = process.env
  if (!t || !c || !s) throw new Error('MS_TENANT_ID, MS_CLIENT_ID and MS_CLIENT_SECRET are not set')
  const tr = await fetch(`https://login.microsoftonline.com/${t}/oauth2/v2.0/token`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: c, client_secret: s, scope: 'https://graph.microsoft.com/.default', grant_type: 'client_credentials' }),
  })
  if (!tr.ok) throw new Error('Microsoft token request failed (HTTP ' + tr.status + ')')
  const token = ((await tr.json()) as { access_token: string }).access_token
  const out: Row[] = []
  let url: string | undefined = 'https://graph.microsoft.com/v1.0/admin/serviceAnnouncement/messages?$top=100'
  for (let i = 0; i < 3 && url; i++) {
    const r: Response = await fetch(url, { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store' })
    if (!r.ok) throw new Error('Graph returned HTTP ' + r.status)
    const j = (await r.json()) as { value: Msg[]; '@odata.nextLink'?: string }
    for (const m of j.value) out.push({
      external_id: 'mc:' + m.id, title: `${m.id}: ${m.title}`, classification: 'Service Announcement',
      severity: m.severity === 'critical' ? 'Critical' : m.severity === 'high' ? 'Important' : 'Informational',
      release_date: m.startDateTime ? m.startDateTime.slice(0, 10) : null,
      source_url: 'https://admin.microsoft.com/#/MessageCenter/:/messages/' + m.id,
      description: m.body?.content ? strip(m.body.content) : null,
      source_modified_at: m.lastModifiedDateTime ?? null,
      source_payload: { category: m.category, isMajorChange: m.isMajorChange, services: m.services, actionRequiredBy: m.actionRequiredByDateTime },
    })
    url = j['@odata.nextLink']
  }
  return out
}

const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&amp;/g, '&')
const tag = (s: string, t: string): string | null => {
  const m = s.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`))
  return m ? decode(m[1].replace(/<!\[CDATA\[|\]\]>/g, '').trim()) : null
}

async function fetchArchive(): Promise<Row[]> {
  const r = await fetch('https://mc.merill.net/rss.xml', { cache: 'no-store' })
  if (!r.ok) throw new Error('Archive returned HTTP ' + r.status)
  const xml = await r.text()
  return xml.split('<item>').slice(1).map(it => {
    const title = tag(it, 'title') ?? 'Untitled'
    const link = tag(it, 'link')
    const pub = tag(it, 'pubDate')
    const date = pub && !isNaN(new Date(pub).getTime()) ? new Date(pub).toISOString() : null
    const desc = tag(it, 'description')
    return {
      external_id: 'mca:' + (title.match(/^(MC\d+)/)?.[1] ?? link ?? title),
      title, classification: 'Service Announcement', severity: 'Informational',
      release_date: date ? date.slice(0, 10) : null, source_url: link,
      description: desc ? strip(desc) : null, source_modified_at: date,
      source_payload: { categories: [...it.matchAll(/<category>([^<]*)<\/category>/g)].map(c => decode(c[1])) },
    }
  })
}

async function upsert(sb: SupabaseClient, orgId: string, sourceId: string, rows: Row[]) {
  if (!rows.length) return { created: 0, changed: 0 }
  const { data: ex } = await sb.from('update_records').select('external_id, source_modified_at, review_state, source_changed')
    .eq('org_id', orgId).eq('source_id', sourceId).in('external_id', rows.map(r => r.external_id))
  const seen = new Map((ex ?? []).map((e: { external_id: string; source_modified_at: string | null; review_state: string; source_changed: boolean }) => [e.external_id, e]))
  let created = 0, changed = 0
  const now = new Date().toISOString()
  const batch = rows.map(r => {
    const e = seen.get(r.external_id)
    const isChanged = !!e && ms(r.source_modified_at) > 0 && ms(e.source_modified_at) !== ms(r.source_modified_at)
    if (!e) created++
    if (isChanged) changed++
    return { org_id: orgId, source_id: sourceId, source_type: 'imported', verification_status: 'unverified', source_retrieved_at: now, ...r,
      review_state: isChanged ? 'new' : e?.review_state ?? 'new', source_changed: isChanged ? true : e?.source_changed ?? false }
  })
  const { error } = await sb.from('update_records').upsert(batch, { onConflict: 'org_id,source_id,external_id' })
  if (error) throw new Error(error.message)
  return { created, changed }
}

export async function runSync(trigger: 'schedule' | 'manual', orgId?: string) {
  const sb = admin()
  let q = sb.from('update_sources').select('id, org_id, kind').in('kind', ['msrc', 'graph_service_comms', 'other']).eq('enabled', true)
  if (orgId) q = q.eq('org_id', orgId)
  const { data: sources } = await q
  const results: { kind: string; ok: boolean; created?: number; changed?: number; error?: string }[] = []
  for (const s of sources ?? []) {
    const started = new Date().toISOString()
    await sb.from('update_sources').update({ last_attempt_at: started }).eq('id', s.id)
    const { data: log } = await sb.from('source_sync_logs').insert({ org_id: s.org_id, source_id: s.id, status: 'running', trigger }).select('id').single()
    try {
      const rows = s.kind === 'msrc' ? await fetchMsrc() : s.kind === 'graph_service_comms' ? await fetchMessageCenter() : await fetchArchive()
      const { created, changed } = await upsert(sb, s.org_id, s.id, rows)
      await sb.from('update_sources').update({ last_success_at: new Date().toISOString(), status: 'verified', last_error: null }).eq('id', s.id)
      if (log) await sb.from('source_sync_logs').update({ status: 'success', finished_at: new Date().toISOString(), records_seen: rows.length, records_created: created, records_updated: changed }).eq('id', log.id)
      results.push({ kind: s.kind, ok: true, created, changed })
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      await sb.from('update_sources').update({ status: s.kind === 'graph_service_comms' ? 'needs_configuration' : 'error', last_error: msg }).eq('id', s.id)
      if (log) await sb.from('source_sync_logs').update({ status: 'failed', finished_at: new Date().toISOString(), error: msg }).eq('id', log.id)
      results.push({ kind: s.kind, ok: false, error: msg })
    }
  }
  return results
}
