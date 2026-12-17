/**
 * Which page starts on an empty drawing of the person's own, where every other page starts on the first-run
 * example: the rule, apart from whoever gathers its facts and whoever chooses the drawing by it.
 */

/** Three facts of a page load, each known before its drawing is chosen. */
export interface StartFacts {
  /**
   * The simple UI is this browser's own interface: it keeps that choice, or it keeps nothing of the app (a first
   * run). What the address asks for is not counted: a link to the simple UI makes it nobody's own.
   */
  simpleIsOwn: boolean
  /** No drawing came back: no practice session, no example from a link, nothing that this browser kept. */
  nothingCameBack: boolean
  /** The options of the page's address. */
  address: URLSearchParams
}

/**
 * The options that leave an address plain, each with the words it may say. An allowed list, because every other
 * option is read against the drawing on the stage (a view, a scenario, a lens, a moment of a run), names a
 * drawing itself, or is laid after the drawing is chosen (the theme, which an empty drawing takes its paper
 * from): with one of them, or with an option that nobody thought of, the page starts on the example.
 */
const PLAIN: ReadonlyMap<string, readonly string[]> = new Map([
  ['shell', ['lean']],
  ['mode', ['2d', '3d']],
  ['agent', ['native']],
])

/** Every option is on the allowed list with a word of its own, and stands once. */
function isPlain(address: URLSearchParams): boolean {
  const met = new Set<string>()
  let plain = true
  address.forEach((word, option) => {
    if (met.has(option) || PLAIN.get(option)?.includes(word) !== true) plain = false
    met.add(option)
  })
  return plain
}

/** Whether the page starts on an empty drawing: all three facts hold. Pure. */
export function startsEmpty({ simpleIsOwn, nothingCameBack, address }: StartFacts): boolean {
  return simpleIsOwn && nothingCameBack && isPlain(address)
}
