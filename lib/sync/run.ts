import type { SupabaseClient } from '@supabase/supabase-js'
import { admin } from '@/lib/supabase/admin'
import { enrichBodies, fillGroups } from './bodies'

type Row = {
  external_id: string; title: string; classification: string; severity: string
  release_date: string | null; source_url: string | null; description: string | null
  source_modified_at: string | null; source_payload: Record<string, unknown>
}
const strip = (h: string) => h.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 4000)
const ms = (s?: string | null) => (s ? new Date(s).getTime() : 0)
const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&amp;/g, '&')
const tag = (s: string, t: string): string | null => {
  const m = s.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`))
  return m ? decode(m[1].replace(/<!\[CDATA\[|\]\]>/g, '').trim()) : null
}

async function fetchMsrc(): Promise<Row[]> {
  const r = await fetch('https://api.msrc.microsoft.com/cvrf/v3.0/updates', { headers: { Accept: 'application/json' }, cache: 'no-store' })
  if (!r.ok) throw new Error('MSRC returned HTTP ' + r.status)
  const j = (await r.json()) as { value: { ID: string; DocumentTitle?: string; InitialReleaseDate: string; CurrentReleaseDate: string; CvrfUrl: string }[] }
  return [...j.value].sort((a, b) => a.InitialReleaseDate.localeCompare(b.InitialReleaseDate)).slice(-6).map(u => ({
    external_id: 'msrc:' + u.ID, title: u.DocumentTitle || 'Security updates ' + u.ID,
    classification: 'Security Update', severity: 'Informational',
    release_date: u.InitialReleaseDate.slice(0, 10),
    source_url: 'https://msrc.microsoft.com/update-guide/releaseNote/' + u.ID,
    description: 'Monthly Microsoft security release. Open the source for the CVEs and KB articles.',
    source_modified_at: u.CurrentReleaseDate, source_payload: { cvrfUrl: u.CvrfUrl },
  }))
}

type Msg = { id: string; title: string; category?: string; severity?: string; isMajorChange?: boolean; startDateTime?: string
  lastModifiedDateTime?: string; actionRequiredByDateTime?: string | null; services?: string[]; body?: { content?: string } }

const graphConfigured = () => !!(process.env.MS_TENANT_ID && process.env.MS_CLIENT_ID && process.env.MS_CLIENT_SECRET)

async function fetchMessageCenter(): Promise<Row[]> {
  const { MS_TENANT_ID: t, MS_CLIENT_ID: c, MS_CLIENT_SECRET: s } = process.env
  const tr = await fetch(`https://login.microsoftonline.com/${t}/oauth2/v2.0/token`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: c!, client_secret: s!, scope: 'https://graph.microsoft.com/.default', grant_type: 'client_credentials' }),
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
      description: m.body?.content ? strip(m.body.content) : null, source_modified_at: m.lastModifiedDateTime ?? null,
      source_payload: { category: m.category, isMajorChange: m.isMajorChange, services: m.services, actionRequiredBy: m.actionRequiredByDateTime },
    })
    url = j['@odata.nextLink']
  }
  return out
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

type Existing = { external_id: string; title: string; description: string | null; severity: string; release_date: string | null
  source_modified_at: string | null; review_state: string; source_changed: boolean }
type Change = { field: string; old?: string; new?: string; added?: string[]; removed?: string[] }
const sentences = (s: string | null) => (s ?? '').split(/(?<=[.!?])\s+|\n+/).map(x => x.trim()).filter(Boolean)

// Works out what Microsoft actually changed, so nobody has to compare the old and new text by hand.
function diffRow(old: Existing, r: Row): { summary: string; changes: Change[] } {
  const changes: Change[] = []
  if (old.title !== r.title) changes.push({ field: 'Title', old: old.title, new: r.title })
  if (old.severity !== r.severity) changes.push({ field: 'Severity', old: old.severity, new: r.severity })
  if ((old.release_date ?? '') !== (r.release_date ?? '')) changes.push({ field: 'Publish date', old: old.release_date ?? '-', new: r.release_date ?? '-' })
  const before = sentences(old.description), next = sentences(r.description)
  const had = new Set(before), has = new Set(next)
  const added = next.filter(x => !had.has(x)).slice(0, 30), removed = before.filter(x => !has.has(x)).slice(0, 30)
  if (added.length || removed.length) changes.push({ field: 'Description', added, removed })
  const parts = changes.map(c => (c.field === 'Description' ? `Description (+${c.added?.length ?? 0} / -${c.removed?.length ?? 0} sentences)` : c.field))
  return { summary: parts.length ? 'Changed: ' + parts.join(', ') : 'Only the modified date changed, the text is identical', changes }
}

// MSRC lists a short note for every revision of a monthly release. Those notes are what actually changed.
async function fetchRevisions(url: string, since: string | null): Promise<string[]> {
  try {
    const r = await fetch(url, { headers: { Accept: 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(20000) })
    if (!r.ok) return []
    const j = (await r.json()) as { DocumentTracking?: { RevisionHistory?: { Number?: string; Date?: string; Description?: { Value?: string } }[] } }
    return (j.DocumentTracking?.RevisionHistory ?? [])
      .filter(h => !since || ms(h.Date) > ms(since))
      .map(h => `${(h.Date ?? '').slice(0, 10)} (revision ${h.Number ?? '?'}): ${strip(h.Description?.Value ?? '')}`.slice(0, 1200))
      .slice(-10)
  } catch {
    return []
  }
}

async function upsert(sb: SupabaseClient, orgId: string, sourceId: string, rows: Row[], trackChanges = true) {
  if (!rows.length) return { created: 0, changed: 0 }
  const { data: ex } = await sb.from('update_records').select('external_id, title, description, severity, release_date, source_modified_at, review_state, source_changed')
    .eq('org_id', orgId).eq('source_id', sourceId).in('external_id', rows.map(r => r.external_id))
  const seen = new Map((ex ?? []).map((e: Existing) => [e.external_id, e] as [string, Existing]))
  let created = 0, changed = 0
  const now = new Date().toISOString()
  const diffs = new Map<string, { summary: string; changes: Change[]; oldAt: string | null; newAt: string | null }>()
  const batch = rows.map(r => {
    const e = seen.get(r.external_id)
    const isChanged = !!e && ms(r.source_modified_at) > 0 && ms(e.source_modified_at) !== ms(r.source_modified_at)
    if (!e) created++
    if (isChanged && e) { changed++; diffs.set(r.external_id, { ...diffRow(e, r), oldAt: e.source_modified_at, newAt: r.source_modified_at }) }
    return { org_id: orgId, source_id: sourceId, source_type: 'imported', verification_status: 'unverified', source_retrieved_at: now, ...r,
      review_state: isChanged ? 'new' : e?.review_state ?? 'new', source_changed: isChanged ? true : e?.source_changed ?? false }
  })
  let looked = 0
  for (const r of rows) {
    const d = diffs.get(r.external_id)
    const url = r.source_payload.cvrfUrl as string | undefined
    if (!d || !url || looked >= 4) continue
    looked++
    const notes = await fetchRevisions(url, d.oldAt)
    if (notes.length) {
      const others = d.changes.map(c => c.field)
      d.changes.unshift({ field: 'Revision notes from Microsoft', added: notes })
      d.summary = 'Changed: Revision notes (' + notes.length + ')' + (others.length ? ', ' + others.join(', ') : '')
    } else if (d.summary.startsWith('Only the modified date')) {
      d.summary = 'Microsoft revised this release, but no revision notes could be retrieved'
    }
  }
  const { data: saved, error } = await sb.from('update_records').upsert(batch, { onConflict: 'org_id,source_id,external_id' }).select('id, external_id')
  if (error) throw new Error(error.message)
  if (diffs.size) {
    // Changed messages get their full text fetched again.
    const again = (saved ?? []).filter((s: { external_id: string }) => diffs.has(s.external_id)).map((s: { id: string }) => s.id)
    if (again.length) await sb.from('update_records').update({ body_fetched_at: null }).in('id', again)
  }
  if (trackChanges && diffs.size) {
    const ids = new Map((saved ?? []).map((s: { id: string; external_id: string }) => [s.external_id, s.id] as [string, string]))
    const list = [...diffs].flatMap(([ext, d]) => (ids.get(ext) ? [{ org_id: orgId, update_id: ids.get(ext), summary: d.summary, changes: d.changes, old_modified_at: d.oldAt, new_modified_at: d.newAt }] : []))
    if (list.length) await sb.from('update_changes').insert(list)
  }
  return { created, changed }
}

type Kev = { cveID: string; vendorProject: string; product: string; vulnerabilityName: string; dateAdded: string; shortDescription: string
  requiredAction: string; dueDate: string; knownRansomwareCampaignUse: string }

async function syncKev(sb: SupabaseClient, orgId: string) {
  const r = await fetch('https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json', { cache: 'no-store' })
  if (!r.ok) throw new Error('CISA returned HTTP ' + r.status)
  const j = (await r.json()) as { vulnerabilities: Kev[] }
  const list = j.vulnerabilities.filter(v => /microsoft/i.test(v.vendorProject))
  const { data: ex } = await sb.from('cve_records').select('cve_id').eq('org_id', orgId)
  const have = new Set((ex ?? []).map((e: { cve_id: string }) => e.cve_id))
  const now = new Date().toISOString()
  const batch = list.map(v => ({
    org_id: orgId, cve_id: v.cveID, title: v.vulnerabilityName, description: v.shortDescription,
    known_exploited: true, cisa_kev: true, cisa_kev_added: v.dateAdded,
    exploitation_status: v.knownRansomwareCampaignUse === 'Known' ? 'Exploited in the wild, used in ransomware campaigns' : 'Exploited in the wild',
    msrc_advisory_url: 'https://msrc.microsoft.com/update-guide/vulnerability/' + v.cveID,
    sources: [{ name: 'CISA KEV', product: v.product, requiredAction: v.requiredAction, dueDate: v.dueDate }], source_retrieved_at: now,
  }))
  for (let i = 0; i < batch.length; i += 200) {
    const { error } = await sb.from('cve_records').upsert(batch.slice(i, i + 200), { onConflict: 'org_id,cve_id' })
    if (error) throw new Error(error.message)
  }
  return { seen: list.length, created: list.filter(v => !have.has(v.cveID)).length }
}

type NvdMetric = { type?: string; baseSeverity?: string; cvssData: { version: string; vectorString: string; baseScore: number; baseSeverity?: string } }
type NvdCve = { published?: string; lastModified?: string; metrics?: Record<string, NvdMetric[]> }
const titleCase = (s?: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : null)

// Adds CVSS scores from the NVD API. NVD allows about 5 requests per 30 seconds without a key, 50 with NVD_API_KEY,
// so each run scores as many CVEs as fit in the time budget and the rest follow on the next run.
async function enrichCvss(sb: SupabaseClient, orgId: string, deadline: number): Promise<number> {
  const key = process.env.NVD_API_KEY
  const gap = key ? 800 : 6500
  const stale = new Date(Date.now() - 14 * 864e5).toISOString()
  const { data } = await sb.from('cve_records').select('id, cve_id').eq('org_id', orgId).is('cvss_score', null)
    .or(`nvd_checked_at.is.null,nvd_checked_at.lt.${stale}`).order('cisa_kev_added', { ascending: false }).limit(60)
  let done = 0
  for (const row of (data ?? []) as { id: string; cve_id: string }[]) {
    if (Date.now() + gap > deadline) break
    const r = await fetch('https://services.nvd.nist.gov/rest/json/cves/2.0?cveId=' + encodeURIComponent(row.cve_id), { headers: key ? { apiKey: key } : {}, cache: 'no-store' }).catch(() => null)
    if (!r || r.status === 403 || r.status === 429 || r.status >= 500) break
    if (r.ok) {
      const j = (await r.json()) as { vulnerabilities?: { cve: NvdCve }[] }
      const cve = j.vulnerabilities?.[0]?.cve
      const m = cve?.metrics ?? {}
      const pick = (['cvssMetricV31', 'cvssMetricV30', 'cvssMetricV40', 'cvssMetricV2'] as const).map(k => m[k]).find(a => a && a.length)
      const metric = pick?.find(x => x.type === 'Primary') ?? pick?.[0]
      await sb.from('cve_records').update({
        nvd_checked_at: new Date().toISOString(),
        ...(metric ? { cvss_score: metric.cvssData.baseScore, cvss_version: metric.cvssData.version, cvss_vector: metric.cvssData.vectorString, severity: titleCase(metric.cvssData.baseSeverity ?? metric.baseSeverity) } : {}),
        ...(cve?.published ? { published_at: cve.published } : {}), ...(cve?.lastModified ? { last_modified_at: cve.lastModified } : {}),
      }).eq('id', row.id)
      if (metric) done++
    } else {
      await sb.from('cve_records').update({ nvd_checked_at: new Date().toISOString() }).eq('id', row.id)
    }
    await new Promise(res => setTimeout(res, gap))
  }
  return done
}

export async function runSync(trigger: 'schedule' | 'manual', orgId?: string) {
  const t0 = Date.now()
  const sb = admin()
  let q = sb.from('update_sources').select('id, org_id, kind').in('kind', ['msrc', 'graph_service_comms', 'other', 'cisa_kev']).eq('enabled', true)
  if (orgId) q = q.eq('org_id', orgId)
  const { data: sources } = await q
  const results: { kind: string; ok: boolean; created?: number; changed?: number; scored?: number; skipped?: boolean; error?: string }[] = []
  for (const s of sources ?? []) {
    if (s.kind === 'graph_service_comms' && !graphConfigured()) {
      await sb.from('update_sources').update({ status: 'needs_configuration' }).eq('id', s.id)
      results.push({ kind: s.kind, ok: true, created: 0, changed: 0, skipped: true })
      continue
    }
    await sb.from('update_sources').update({ last_attempt_at: new Date().toISOString() }).eq('id', s.id)
    const { data: log } = await sb.from('source_sync_logs').insert({ org_id: s.org_id, source_id: s.id, status: 'running', trigger }).select('id').single()
    try {
      let seen = 0, created = 0, changed = 0, scored: number | undefined
      if (s.kind === 'cisa_kev') {
        const r = await syncKev(sb, s.org_id); seen = r.seen; created = r.created
        scored = await enrichCvss(sb, s.org_id, t0 + 45000)
      } else {
        const rows = s.kind === 'msrc' ? await fetchMsrc() : s.kind === 'graph_service_comms' ? await fetchMessageCenter() : await fetchArchive()
        const r = await upsert(sb, s.org_id, s.id, rows, s.kind !== 'other'); seen = rows.length; created = r.created; changed = r.changed
        if (s.kind === 'other') await enrichBodies(sb, s.org_id, t0 + 30000)
        await fillGroups(sb, s.org_id)
      }
      await sb.from('update_sources').update({ last_success_at: new Date().toISOString(), status: 'verified', last_error: null }).eq('id', s.id)
      if (log) await sb.from('source_sync_logs').update({ status: 'success', finished_at: new Date().toISOString(), records_seen: seen, records_created: created, records_updated: changed }).eq('id', log.id)
      results.push({ kind: s.kind, ok: true, created, changed, scored })
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      await sb.from('update_sources').update({ status: 'error', last_error: msg }).eq('id', s.id)
      if (log) await sb.from('source_sync_logs').update({ status: 'failed', finished_at: new Date().toISOString(), error: msg }).eq('id', log.id)
      results.push({ kind: s.kind, ok: false, error: msg })
    }
  }
  return results
}
