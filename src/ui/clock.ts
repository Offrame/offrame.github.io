/** Seconds as a clock says them: 0:07, 1:30. */
export function clock(fSeconds: number): string {
  const iSeconds = Math.max(0, Math.round(fSeconds))
  return `${Math.floor(iSeconds / 60)}:${String(iSeconds % 60).padStart(2, '0')}`
}
