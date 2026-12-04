// The archive's pages put a line break between "![](" and the image address, which breaks the image.
// Repair that, so screenshots load in the app and in the OneNote copy.
export function normalizeMd(md: string): string {
  return md.replace(/\]\(\s+/g, '](').replace(/(https?:\/\/[^\s)]+)\s+\)/g, '$1)')
}
