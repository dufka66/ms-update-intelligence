import { createClient } from '@/lib/supabase/server'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const NL: Record<string, string> = { Critical: 'Kritiek', Important: 'Belangrijk', Moderate: 'Gematigd', Low: 'Laag', Informational: 'Informatief' }
const COLOR: Record<string, string> = { Critical: '#c4262e', Important: '#b46a00', Moderate: '#8a7300', Low: '#0f6cbd', Informational: '#5b6b85' }
function isoWeek(d: Date) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  const n = t.getUTCDay() || 7
  t.setUTCDate(t.getUTCDate() + 4 - n)
  return Math.ceil(((t.getTime() - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7)
}

type Item = { title: string; severity: string; release_date: string | null; source_url: string | null; description: string | null; source_changed: boolean; update_sources: { name: string } | null }

export async function GET(req: Request) {
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return new Response('Unauthorized', { status: 401 })
  const state = new URL(req.url).searchParams.get('state') ?? 'new'
  let q = sb.from('update_records').select('title, severity, release_date, source_url, description, source_changed, update_sources(name)')
    .order('release_date', { ascending: false, nullsFirst: false }).limit(50)
  if (['new', 'read', 'done'].includes(state)) q = q.eq('review_state', state)
  const items = ((await q).data ?? []) as unknown as Item[]

  const now = new Date(), week = isoWeek(now)
  const mon = new Date(now); mon.setDate(now.getDate() - ((now.getDay() + 6) % 7))
  const sun = new Date(mon); sun.setDate(mon.getDate() + 6)
  const fmt = (d: Date) => d.toLocaleDateString('nl-BE', { day: 'numeric', month: 'long', year: 'numeric' })
  const n = (f: (i: Item) => boolean) => items.filter(f).length
  const sender = user.email?.split('@')[0] ?? ''

  const rows = items.map(i => `<tr>
<td style="padding:8px 10px;border-bottom:1px solid #dde3ee;font:600 12px Segoe UI,Arial,sans-serif;color:${COLOR[i.severity] ?? '#5b6b85'}">${esc(NL[i.severity] ?? i.severity)}</td>
<td style="padding:8px 10px;border-bottom:1px solid #dde3ee;font:13px Segoe UI,Arial,sans-serif;color:#14213d">${esc(i.title)}${i.source_changed ? ' <span style="color:#b46a00;font-size:11px">(gewijzigd)</span>' : ''}${i.description ? `<div style="color:#5b6b85;font-size:12px;margin-top:2px">${esc(i.description.slice(0, 220))}${i.description.length > 220 ? '…' : ''}</div>` : ''}</td>
<td style="padding:8px 10px;border-bottom:1px solid #dde3ee;font:12px Segoe UI,Arial,sans-serif;color:#5b6b85;white-space:nowrap">${esc(i.release_date ?? '')}</td>
<td style="padding:8px 10px;border-bottom:1px solid #dde3ee;font:12px Segoe UI,Arial,sans-serif">${i.source_url ? `<a href="${esc(i.source_url)}" style="color:#0f6cbd">Bron</a>` : ''}</td></tr>`).join('')

  const html = `<!DOCTYPE html><html lang="nl"><body style="margin:0;background:#f3f5f9">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f5f9"><tr><td align="center" style="padding:20px">
<table role="presentation" width="680" cellpadding="0" cellspacing="0" style="max-width:680px;background:#ffffff;border:1px solid #dde3ee">
<tr><td style="background:#0f6cbd;padding:22px 24px"><div style="font:600 20px Segoe UI,Arial,sans-serif;color:#ffffff">Microsoft updates, week ${week}</div>
<div style="font:13px Segoe UI,Arial,sans-serif;color:#dbeafe;margin-top:4px">Periode: ${fmt(mon)} t/m ${fmt(sun)}</div></td></tr>
<tr><td style="padding:20px 24px;font:14px Segoe UI,Arial,sans-serif;color:#14213d">Beste collega's,<br><br>Hieronder het overzicht van de Microsoft-updates en aankondigingen van deze week.
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:16px 0"><tr>
<td style="padding-right:24px"><div style="font:600 22px Segoe UI,Arial,sans-serif">${items.length}</div><div style="font:12px Segoe UI,Arial,sans-serif;color:#5b6b85">Totaal</div></td>
<td style="padding-right:24px"><div style="font:600 22px Segoe UI,Arial,sans-serif;color:#c4262e">${n(i => i.severity === 'Critical')}</div><div style="font:12px Segoe UI,Arial,sans-serif;color:#5b6b85">Kritiek</div></td>
<td style="padding-right:24px"><div style="font:600 22px Segoe UI,Arial,sans-serif;color:#b46a00">${n(i => i.severity === 'Important')}</div><div style="font:12px Segoe UI,Arial,sans-serif;color:#5b6b85">Belangrijk</div></td>
<td><div style="font:600 22px Segoe UI,Arial,sans-serif">${n(i => i.source_changed)}</div><div style="font:12px Segoe UI,Arial,sans-serif;color:#5b6b85">Gewijzigd</div></td></tr></table></td></tr>
<tr><td style="padding:0 24px 8px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">
<tr style="background:#f3f5f9"><th align="left" style="padding:8px 10px;font:600 11px Segoe UI,Arial,sans-serif;color:#5b6b85">ERNST</th><th align="left" style="padding:8px 10px;font:600 11px Segoe UI,Arial,sans-serif;color:#5b6b85">UPDATE</th><th align="left" style="padding:8px 10px;font:600 11px Segoe UI,Arial,sans-serif;color:#5b6b85">DATUM</th><th></th></tr>
${rows || '<tr><td colspan="4" style="padding:16px 10px;font:13px Segoe UI,Arial,sans-serif;color:#5b6b85">Geen updates in deze selectie.</td></tr>'}</table></td></tr>
<tr><td style="padding:16px 24px 24px;font:14px Segoe UI,Arial,sans-serif;color:#14213d">Met vriendelijke groeten,<br>${esc(sender)}</td></tr>
</table></td></tr></table></body></html>`

  const b64 = Buffer.from(html, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n')
  const eml = ['X-Unsent: 1', `Subject: Microsoft updates, week ${week}`, 'MIME-Version: 1.0', 'Content-Type: text/html; charset=utf-8', 'Content-Transfer-Encoding: base64', '', b64].join('\r\n')
  return new Response(eml, { headers: { 'Content-Type': 'message/rfc822', 'Content-Disposition': `attachment; filename="microsoft-updates-week-${week}.eml"` } })
}
