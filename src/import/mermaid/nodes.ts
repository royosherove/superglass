import type { ShapeKind } from '../../model/types'
import { leaveOut } from '../leftOut'
import type { Tally } from '../leftOut'
import { MERMAID_LIMITS } from './limits'
import { blanks, endsLine, isBlank, moveTo, pastSpace, quoted, wordsUpTo } from './signs'
import type { Place } from './signs'
import { labelOfWords } from './words'

/** A node as one place of a statement writes it: its id, and its kind and words where it writes them. */
export interface Mention {
  id: string
  kind?: ShapeKind
  label?: string
  /** Its details say only how something is shown: written alone, it draws nothing. */
  aside?: true
}

/** How a bracket form closes, and what it draws. `other`: the app has no such shape, so it is a plain one, counted. */
interface Close {
  mark: string
  kind: ShapeKind
  other?: true
}

/** The bracket forms, the longer opening before the shorter that begins it. */
const FORMS: ReadonlyArray<{ open: string; closes: readonly Close[] }> = [
  { open: '(((', closes: [{ mark: ')))', kind: 'ellipse', other: true }] },
  { open: '((', closes: [{ mark: '))', kind: 'ellipse' }] },
  { open: '([', closes: [{ mark: '])', kind: 'roundedBox' }] },
  { open: '(-', closes: [{ mark: '-)', kind: 'ellipse' }] },
  { open: '(', closes: [{ mark: ')', kind: 'roundedBox' }] },
  { open: '[[', closes: [{ mark: ']]', kind: 'box', other: true }] },
  { open: '[(', closes: [{ mark: ')]', kind: 'cylinder' }] },
  { open: '[/', closes: [{ mark: '/]', kind: 'parallelogram' }, { mark: '\\]', kind: 'box', other: true }] }, // prettier-ignore
  { open: '[\\', closes: [{ mark: '\\]', kind: 'parallelogram' }, { mark: '/]', kind: 'box', other: true }] }, // prettier-ignore
  { open: '[', closes: [{ mark: ']', kind: 'box' }] },
  { open: '{{', closes: [{ mark: '}}', kind: 'hexagon' }] },
  { open: '{', closes: [{ mark: '}', kind: 'diamond' }] },
  { open: '>', closes: [{ mark: ']', kind: 'box', other: true }] },
]

const NEVER_IN_AN_ID: ReadonlySet<string> = new Set([' ', '\t', '\n', '\r', ';', '&', '|', '"', '@', '<', '>', '=', '~', '[', ']', '(', ')', '{', '}'])
const CLASS = ':::'

/** Whether the sign at a place can stand in an id: any sign that parts nothing, begins no bracket form, no class and no link. */
function inId(text: string, at: number): boolean {
  const sign = text[at]
  if (sign === undefined || NEVER_IN_AN_ID.has(sign)) return false
  if (sign === ':') return !text.startsWith(CLASS, at)
  return sign !== '-' || (text[at + 1] !== '-' && text[at + 1] !== '.')
}

/** How many signs of an id stand at a place of the statement. */
export function idLength(place: Place, from = place.at): number {
  let at = from
  while (at < place.stop && inId(place.text, at)) at++
  return at - from
}

/** The shapes that the details of a node name and the app has, each with its kind. A name that is not here is a plain box, counted. */
const SHAPES: ReadonlyMap<string, ShapeKind> = new Map([
  ['rect', 'box'],
  ['rounded', 'roundedBox'],
  ['stadium', 'roundedBox'],
  ['diamond', 'diamond'],
  ['circle', 'ellipse'],
  ['hex', 'hexagon'],
  ['lean-r', 'parallelogram'],
  ['lean-l', 'parallelogram'],
  ['cyl', 'cylinder'],
  ['h-cyl', 'pipe'],
  ['cloud', 'cloud'],
  ['person', 'person'],
  ['text', 'text'],
])

/** The details of a node that a diagram does not carry, each with the kind that it is counted as. */
const NOT_CARRIED: ReadonlyMap<string, string> = new Map([['img', 'pictures'], ['icon', 'icons']]) // prettier-ignore

/**
 * What the details of a node say (`@{ key: value, … }`), stepped over to their `}` or to the end of the text: the
 * label is kept, the shape is its kind by the table, a picture and an icon are counted. Details with none of them
 * are a style, counted once.
 */
function details(place: Place, mention: Mention, said: Tally): void {
  const { text } = place
  let at = place.at + 2
  let ofANode = false
  for (;;) {
    at = pastSpace(text, at)
    if (at >= text.length) break
    if (text[at] === '}') {
      at++
      break
    }
    const from = at
    while (at < text.length && text[at] !== ':' && text[at] !== ',' && text[at] !== '}' && !endsLine(text[at]) && !isBlank(text[at])) at++
    const key = text.slice(from, at)
    at = pastSpace(text, at)
    let value = ''
    if (text[at] === ':') {
      at = pastSpace(text, at + 1)
      if (text[at] === '"') {
        place.at = at
        value = quoted(place)
        at = place.at
      } else {
        const begins = at
        while (at < text.length && text[at] !== ',' && text[at] !== '}' && !endsLine(text[at])) at++
        value = text.slice(begins, at).trim()
      }
    }
    if (text[at] === ',' || at === from) at++
    const counted = NOT_CARRIED.get(key)
    if (key === 'label') mention.label = labelOfWords(value, said)
    else if (key === 'shape') {
      mention.kind = SHAPES.get(value) ?? 'box'
      if (!SHAPES.has(value)) leaveOut(said, 'otherShapes')
    } else if (counted !== undefined) leaveOut(said, counted)
    else continue
    ofANode = true
  }
  if (!ofANode) {
    mention.aside = true
    leaveOut(said, 'styles')
  }
  moveTo(place, at)
}

/** The bracket form that opens at the place, with its words: the kind that it draws and its label. Undefined where none opens there; null where one opens and is not read. */
export function formAt(place: Place, said: Tally): Required<Pick<Mention, 'kind' | 'label'>> | null | undefined {
  const form = FORMS.find(({ open }) => place.text.startsWith(open, place.at))
  if (!form) return undefined
  place.at += form.open.length
  const read = wordsUpTo(place, form.closes.map((close) => close.mark)) // prettier-ignore
  const close = read && form.closes.find((one) => one.mark === read.mark)
  if (!read || !close) return null
  const label = labelOfWords(read.words, said)
  if (close.other) leaveOut(said, 'otherShapes')
  return { kind: close.kind, label }
}

/** The node at the place: an id, then nothing, one bracket form with its words or its details, and a class or none. Null where none is read. */
export function nodeAt(place: Place, said: Tally): Mention | null {
  const { text } = place
  const length = idLength(place)
  if (length === 0 || length > MERMAID_LIMITS.id) return null
  const mention: Mention = { id: text.slice(place.at, place.at + length) }
  place.at += length
  if (text.startsWith('@{', place.at)) details(place, mention, said)
  else {
    const form = formAt(place, said)
    if (form === null) return null
    if (form) Object.assign(mention, form)
  }
  if (text.startsWith(CLASS, place.at)) {
    place.at += CLASS.length
    place.at += idLength(place)
    leaveOut(said, 'styles')
  }
  return mention
}

/** The nodes at the place, parted by `&`. Null where one of them is not read. */
export function nodesAt(place: Place, said: Tally): Mention[] | null {
  const nodes: Mention[] = []
  for (;;) {
    const node = nodeAt(place, said)
    if (!node) return null
    nodes.push(node)
    blanks(place)
    if (place.text[place.at] !== '&' || place.at >= place.stop) return nodes
    place.at++
    blanks(place)
  }
}
