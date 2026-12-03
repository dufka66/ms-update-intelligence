'use client'
import { usePathname } from 'next/navigation'
const TITLES: [string, string][] = [['/dashboard', 'Dashboard'], ['/inbox', 'Message Center'], ['/cves', 'CVE intelligence'], ['/reports', 'Weekly reports'], ['/profile', 'My profile'], ['/admin/users', 'Users']]
export default function PageTitle() {
  const path = usePathname()
  return <h1 className="text-lg font-semibold">{TITLES.find(([p]) => path.startsWith(p))?.[1] ?? ''}</h1>
}
