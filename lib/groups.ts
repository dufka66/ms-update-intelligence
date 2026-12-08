export const OTHERS = 'Others'
export const MULTI = 'Microsoft 365 apps'
export const MINOR = 'Minder belangrijke kaartjes / onderwerpen'

// Several Microsoft services are merged into one group. The first matching rule wins, so the order matters.
// A service that matches no rule keeps its own name as a group.
const RULES: [RegExp, string][] = [
  [/copilot|clipchamp/i, 'Copilot'],
  [/^power apps|power automate|power platform|power bi|dataverse/i, 'Power Platform'],
  [/^windows/i, 'Windows'],
  [/intune/i, 'Intune'],
  [/teams/i, 'Teams'],
  [/exchange/i, 'Exchange'],
  [/sharepoint/i, 'SharePoint'],
  [/viva|yammer/i, 'Viva/Yammer'],
  [/defender/i, 'Defender'],
  [/dynamics/i, 'Dynamics'],
  [/purview/i, 'Purview'],
  [/microsoft 365|planner|onedrive|entra|project for the web/i, MULTI],
]
export const serviceGroup = (service: string): string => RULES.find(([re]) => re.test(service))?.[1] ?? service

// Display order of the groups. Anything not listed follows alphabetically, then Others, then the minor cards.
const ORDER = ['Windows', 'Intune', MULTI, 'Teams', 'Copilot', 'Exchange', 'SharePoint', 'Viva/Yammer', 'Defender', 'Dynamics', 'Purview', 'Power Platform']

export function sortGroups(names: string[]): string[] {
  const rank = (g: string) => (g === MINOR ? 3000 : g === OTHERS ? 2000 : ORDER.indexOf(g) >= 0 ? ORDER.indexOf(g) : 1000)
  return [...names].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
}

const TO_SEND: Record<string, string> = {
  'Windows': 'Team Workplace',
  'Intune': 'Team Workplace',
  [MULTI]: 'Team M365 (team CDO)',
  'Teams': 'Team Workplace',
  'Copilot': 'Team Copilot',
  'Exchange': 'Team Copilot',
  'SharePoint': 'Team Kenniscentrum',
  'Viva/Yammer': 'Team HR',
  'Defender': 'Team SOC & Team Security(M365)',
  'Purview': 'Team Purview',
}

// Who a message goes to. null = no -ToSend line at all, '' = an empty line to fill in by hand.
export function toSend(group: string): string | null {
  if (group === MINOR || group === 'Dynamics') return null
  return TO_SEND[group] ?? ''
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
  const groups = [...new Set(services.map(serviceGroup))]
  const notes = i.notes ?? []
  // Every update note is about the timeline, and no recorded text change touches anything but dates and timing.
  const onlyTimeline = notes.length > 0 && notes.every(n => /timeline/i.test(n))
  const textChanged = (i.changes ?? []).some(c => c.field === 'Message text' && [...(c.added ?? []), ...(c.removed ?? [])].some(l => !l.startsWith('![') && !TIMING.test(l)))
  if (onlyTimeline && !textChanged) return MINOR
  if (groups.length > 1) return MULTI
  if (groups.length === 1) return groups[0]
  return i.classification === 'Security Update' ? 'Security updates' : OTHERS
}
