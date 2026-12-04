export const OTHERS = 'Others'
export const MULTI = 'Microsoft 365 apps'
export const MINOR = 'Minder belangrijke kaartjes / onderwerpen'

// Shown first, in this order. Every other service follows alphabetically, then Others, then the minor cards.
const FIRST = ['Microsoft Teams', 'Windows', 'Microsoft Purview', 'SharePoint Online', 'Exchange Online', 'Microsoft Intune', 'Microsoft Defender XDR', 'Dynamics 365 Apps', 'Microsoft Viva', MULTI]

export function sortGroups(names: string[]): string[] {
  const rank = (g: string) => (g === MINOR ? 3000 : g === OTHERS ? 2000 : FIRST.indexOf(g) >= 0 ? FIRST.indexOf(g) : 1000)
  return [...names].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
}

// A line that only talks about dates and rollout timing.
const TIMING = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b|\b20\d\d\b|\b(roll(?:ing|out)?|timeline|general availability|targeted release|worldwide|gcc|dod|begin|beginning|complete|completion|start|starting|expected|delay|delayed|postpone|postponed|pushed|schedule[d]?)\b/i

export type GroupInput = {
  categories?: string[]; services?: string[]; classification?: string; notes?: string[]
  changes?: { field: string; added?: string[]; removed?: string[] }[]
}

// Decides which group a message belongs to.
export function groupFor(i: GroupInput): string {
  const services = [...new Set([...(i.categories ?? []), ...(i.services ?? [])].map(s => s.trim()).filter(s => s && s !== 'Message Center'))]
  const notes = i.notes ?? []
  // Every update note is about the timeline, and no recorded text change touches anything but dates and timing.
  const onlyTimeline = notes.length > 0 && notes.every(n => /timeline/i.test(n))
  const textChanged = (i.changes ?? []).some(c => c.field === 'Message text' && [...(c.added ?? []), ...(c.removed ?? [])].some(l => !l.startsWith('![') && !TIMING.test(l)))
  if (onlyTimeline && !textChanged) return MINOR
  if (services.length > 1) return MULTI
  if (services.length === 1) return services[0]
  return i.classification === 'Security Update' ? 'Security updates' : OTHERS
}
