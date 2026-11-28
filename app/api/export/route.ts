import { createClient } from '@/lib/supabase/server'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const NL: Record<string, string> = { Critical: 'Kritiek', Important: 'Belangrijk', Moderate: 'Gematigd', Low: 'Laag', Informational: 'Informatief' }
const UUID = /^[0-9a-f-]{36}$/i
type Item = { title: string; severity: string; release_date: string | null; source_url: string | null; description: string | null
  source_changed: boolean; source_payload: { categories?: string[]; actionRequiredBy?: string | null } | null; update_sources: { name: string } | null }

export async function GET(req: Request) {
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return new Response('Unauthorized', { status: 401 })
  const id = new URL(req.url).searchParams.get('id') ?? ''
  if (!UUID.test(id)) return new Response('Bad request', { status: 400 })
  const { data } = await sb.from('update_records')
    .select('title, severity, release_date, source_url, description, source_changed, source_payload, update_sources(name)').eq('id', id).maybeSingle()
  if (!data) return new Response('Not found', { status: 404 })
  const u = data as unknown as Item

  const mcId = u.title.match(/^(MC\d+)/)?.[1] ?? 'Update'
  const topics = (u.source_payload?.categories ?? []).filter(c => c !== 'Message Center')
  const fmt = (d: string) => new Date(d).toLocaleDateString('nl-BE', { day: 'numeric', month: 'long', year: 'numeric' })
  const sender = user.email?.split('@')[0] ?? ''
  const cell = 'padding:6px 0;font:13px Segoe UI,Arial,sans-serif;'
  const meta = [
    ['Bron', u.update_sources?.name ?? 'Handmatig'],
    ['Datum', u.release_date ? fmt(u.release_date) : ''],
    ['Ernst', NL[u.severity] ?? u.severity],
    ['Onderwerpen', topics.join(', ')],
    ['Actie vereist voor', u.source_payload?.actionRequiredBy ? fmt(u.source_payload.actionRequiredBy) : ''],
  ].filter(([, v]) => v).map(([k, v]) => `<tr><td style="${cell}color:#5b6b85;width:150px">${k}</td><td style="${cell}color:#14213d">${esc(v)}</td></tr>`).join('')
  const desc = u.description ? esc(u.description.slice(0, 1500)) + (u.description.length > 1500 ? '…' : '') : 'Geen samenvatting beschikbaar. Zie de volledige melding.'

  const html = `<!DOCTYPE html><html lang="nl"><body style="margin:0;background:#f3f5f9">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f5f9"><tr><td align="center" style="padding:20px">
<table role="presentation" width="640" cellpadding="0" cellspacing="0" style="max-width:640px;background:#ffffff;border:1px solid #dde3ee">
<tr><td style="background:#0f6cbd;padding:20px 24px"><div style="font:12px Segoe UI,Arial,sans-serif;color:#dbeafe">Microsoft Message Center · ${esc(mcId)}</div>
<div style="font:600 19px Segoe UI,Arial,sans-serif;color:#ffffff;margin-top:4px">${esc(u.title.replace(/^MC\d+:\s*/, ''))}</div></td></tr>
<tr><td style="padding:20px 24px;font:14px Segoe UI,Arial,sans-serif;color:#14213d">Beste collega's,<br><br>Microsoft heeft een melding gepubliceerd die relevant kan zijn voor jullie team.${u.source_changed ? '<br><b style="color:#b46a00">Let op: Microsoft heeft deze melding recent gewijzigd.</b>' : ''}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:14px 0">${meta}</table>
<div style="font:600 13px Segoe UI,Arial,sans-serif;margin-bottom:4px">Samenvatting</div>
<div style="font:13px/1.55 Segoe UI,Arial,sans-serif;color:#14213d">${desc}</div>
${u.source_url ? `<p style="margin:20px 0 0"><a href="${esc(u.source_url)}" style="background:#0f6cbd;color:#ffffff;text-decoration:none;padding:9px 16px;font:600 13px Segoe UI,Arial,sans-serif;display:inline-block">Bekijk de volledige melding</a></p>` : ''}
<p style="margin:22px 0 0">Met vriendelijke groeten,<br>${esc(sender)}</p></td></tr>
</table></td></tr></table></body></html>`

  const subject = `[${mcId}] ${u.title.replace(/^MC\d+:\s*/, '')}`.slice(0, 150)
  const b64 = Buffer.from(html, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n')
  const eml = ['X-Unsent: 1', 'Subject: =?UTF-8?B?' + Buffer.from(subject, 'utf8').toString('base64') + '?=', 'MIME-Version: 1.0',
    'Content-Type: text/html; charset=utf-8', 'Content-Transfer-Encoding: base64', '', b64].join('\r\n')
  return new Response(eml, { headers: { 'Content-Type': 'message/rfc822', 'Content-Disposition': `attachment; filename="${mcId}.eml"` } })
}
