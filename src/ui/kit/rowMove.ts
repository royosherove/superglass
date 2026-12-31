/**
 * The row that a key takes the keyboard to in a list of `rows` rows, or null where the key moves nothing. At either
 * end it stays there, and the key is still taken, so the page behind does not scroll (`gridMove` answers that
 * nothing moves there; `stepIndex` of the shapes' list goes round).
 */
export function rowMove(key: string, from: number, rows: number): number | null {
  if (key === 'ArrowDown') return Math.min(from + 1, rows - 1)
  if (key === 'ArrowUp') return Math.max(from - 1, 0)
  if (key === 'Home') return 0
  return key === 'End' ? rows - 1 : null
}
