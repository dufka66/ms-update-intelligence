import type { SupabaseClient } from '@supabase/supabase-js'
import { admin } from '@/lib/supabase/admin'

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
  const results: { kind: string; ok: boolean; created?: number; changed?: number; scored?: number; error?: string }[] = []
  for (const s of sources ?? []) {
    if (s.kind === 'graph_service_comms' && !graphConfigured()) {
      await sb.from('update_sources').update({ status: 'needs_configuration' }).eq('id', s.id)
      results.push({ kind: s.kind, ok: true, created: 0, changed: 0 })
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
        const r = await upsert(sb, s.org_id, s.id, rows); seen = rows.length; created = r.created; changed = r.changed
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
