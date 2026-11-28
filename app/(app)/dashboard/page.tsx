import { createClient } from '@/lib/supabase/server'
const weekAgo = () => new Date(Date.now() - 7 * 864e5).toISOString()
export default async function Dashboard() {
  const sb = await createClient()
  const count = async (table: string, f?: (q: any) => any) => {
    let q: any = sb.from(table).select('*', { count: 'exact', head: true })
    if (f) q = f(q)
    const { count: c, error } = await q
    return error ? null : (c ?? 0)
  }
  const [total, week, crit, imp, cves, kev, assess, approval, reports, sent] = await Promise.all([
    count('update_records'),
    count('update_records', q => q.gte('discovered_at', weekAgo())),
    count('update_records', q => q.eq('severity', 'Critical').eq('classification', 'Security Update')),
    count('update_records', q => q.eq('severity', 'Important').eq('classification', 'Security Update')),
    count('cve_records', q => q.neq('remediation_status', 'completed')),
    count('cve_records', q => q.eq('known_exploited', true)),
    count('deployment_records', q => q.in('status', ['Not Reviewed', 'Under Assessment'])),
    count('weekly_reports', q => q.eq('status', 'pending_approval')),
    count('weekly_reports'),
    count('sent_emails', q => q.eq('status', 'sent')),
  ])
  const kpis: [string, number | null][] = [['Total updates', total], ['Discovered this week', week], ['Critical security', crit], ['Important security', imp], ['Open CVEs', cves], ['Actively exploited', kev], ['Need assessment', assess], ['Awaiting approval', approval], ['Reports generated', reports], ['Emails sent', sent]]
  return (
    <>
      <div className="grid grid-cols-5 gap-3">
        {kpis.map(([label, n]) => (
          <div key={label} className="rounded border bg-white p-3"><b className="block text-2xl font-semibold">{n ?? '–'}</b><span className="text-xs text-slate-500">{label}</span></div>
        ))}
      </div>
      {total === 0 && <p className="mt-4 rounded border bg-white p-4 text-sm text-slate-600">No updates yet. Figures come straight from the database.</p>}
    </>
  )
}
