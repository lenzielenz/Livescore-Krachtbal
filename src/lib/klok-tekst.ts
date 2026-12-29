/** mm:ss, geklemd op nul — dezelfde opmaak overal waar een klok getoond wordt. */
export function fmtClock(total: number): string {
  const s = Math.max(0, Math.floor(total))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}
