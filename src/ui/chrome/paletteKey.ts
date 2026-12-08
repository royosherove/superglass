/**
 * Which key the screen names for the command palette: the status bar ("Press / for commands", in AI factory
 * "Press / for commands and shapes") and Build's card on an empty drawing (`usePaletteChord.ts`).
 *
 * The palette has two: Mod+K, and the slash, which is the one worth teaching because it is one key. But in the
 * AI factory interface the row of digits is read by its place (docs/design/ai-factory-core.md, section 11,
 * row 10), and Shift+7 there makes a scenario from what is here (`scenario.fromHere`). On a keyboard that
 * types its slash with Shift+7 (German, Nordic, Spanish, Italian, Swiss) the slash therefore never opens the
 * palette in AI factory, and a bar that says "Press /" would be teaching a key that does something else.
 *
 * Which keyboard is in front of the person cannot be asked; it shows the first time they type a slash. From
 * then on, in AI factory, the bar names the palette's other key. In Basic the slash opens the palette on every
 * keyboard, and nothing changes there.
 */

/** True for a key press that types a slash from the row of digits: the keyboard has its slash behind Shift there. */
export function typesSlashOnDigitRow(event: Pick<KeyboardEvent, 'key' | 'code'>): boolean {
  return event.key === '/' && /^Digit\d$/.test(event.code)
}

/**
 * The chord to name, of the palette command's own: the slash when it is bound, else the first; and in AI
 * factory on a keyboard whose slash is on the digit row, the first that is not the slash.
 */
export function paletteChord(keys: readonly string[], where: { factory: boolean; slashOnDigitRow: boolean }): string | undefined {
  const slash = keys.find((chord) => chord === '/')
  if (slash === undefined) return keys[0]
  if (where.factory && where.slashOnDigitRow) return keys.find((chord) => chord !== '/') ?? slash
  return slash
}

/** A key press has shown that this keyboard types its slash on the digit row. Known for the session. */
let seen = false
const listeners = new Set<() => void>()

function onKeyDown(event: KeyboardEvent): void {
  if (seen || !typesSlashOnDigitRow(event)) return
  seen = true
  for (const listener of [...listeners]) listener()
}

export function slashIsOnDigitRow(): boolean {
  return seen
}

/** Calls `listener` when a key press first shows where the slash is. Returns a function that stops listening. */
export function onSlashFound(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener('keydown', onKeyDown, true)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) window.removeEventListener('keydown', onKeyDown, true)
  }
}

/** For tests: as if no key had been pressed yet. */
export function forgetSlash(): void {
  seen = false
}
