/**
 * Whether an SVG's own element is the first thing of a text: only XML declarations, comments and doctypes may
 * stand before it, with white space between them. A page that holds a drawing somewhere is a page.
 *
 * The first bytes of any file a person is handed are asked here on the page's own thread, so the work grows with
 * the length of the text alone, whatever the text is: one walk from the left, which never starts again. Pure.
 */

/** What stands before the element and ends at a mark of its own: a declaration or an instruction, and a comment. */
const ENDS_AT_ITS_MARK = [
  { opens: '<?', closes: '?>' },
  { opens: '<!--', closes: '-->' },
] as const

const DOCTYPE = '<!doctype'
const ELEMENT = '<svg'

const isSpace = (letter: string | undefined): boolean => letter !== undefined && letter.trim() === ''

function afterSpace(text: string, at: number): number {
  while (isSpace(text[at])) at++
  return at
}

/** Whether `word`, written in small letters, stands at `at` in letters of either case. */
const standsAt = (text: string, word: string, at: number): boolean => text.slice(at, at + word.length).toLowerCase() === word

/** Whether the element opens at `at`: its name, then white space or the end of its tag. */
function elementAt(text: string, at: number): boolean {
  const next = text[at + ELEMENT.length]
  return standsAt(text, ELEMENT, at) && (next === '>' || isSpace(next))
}

export function svgIsFirst(text: string): boolean {
  // 1 at each place where the element, or one more thing before it, may begin: the start, and wherever such a thing has ended.
  const begins = new Uint8Array(text.length + 1)
  begins[0] = 1
  // A thing may end at any later mark of its kind, not only at the first: a doctype's bracketed part may hold
  // `]>` in quotes. So the ends of a kind are marked once, from where that kind first opened: one that opens
  // later can end nowhere the earlier one cannot.
  const marked = new Set<string>()
  const markEnds = (closes: string, from: number, placeAfter: (mark: number) => number): void => {
    if (marked.has(closes)) return
    marked.add(closes)
    for (let mark = text.indexOf(closes, from); mark !== -1; mark = text.indexOf(closes, mark + 1)) {
      const place = placeAfter(mark + closes.length)
      if (place !== -1) begins[place] = 1
    }
  }
  /** The place after the `>` that ends a doctype whose bracketed part closed just before `at`; -1 where something else follows. */
  const afterTagEnd = (at: number): number => {
    const tagEnd = afterSpace(text, at)
    return text[tagEnd] === '>' ? tagEnd + 1 : -1
  }

  for (let place = 0; place < text.length; place++) {
    if (begins[place] === 0) continue
    const at = afterSpace(text, place)
    if (elementAt(text, at)) return true
    for (const { opens, closes } of ENDS_AT_ITS_MARK) {
      if (text.startsWith(opens, at)) markEnds(closes, at + opens.length, (after) => after)
    }
    if (!standsAt(text, DOCTYPE, at)) continue
    // A doctype ends at its first `>`; where a `[` comes before that, after its bracketed part.
    let stop = at + DOCTYPE.length
    while (stop < text.length && text[stop] !== '>' && text[stop] !== '[') stop++
    if (text[stop] === '>') begins[stop + 1] = 1
    else if (text[stop] === '[') markEnds(']', stop + 1, afterTagEnd)
  }
  return false
}
