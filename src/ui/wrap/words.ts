import { readingOrder } from '../../commands/navigate'
import { conceptById, KINDS } from '../../model/defaults'
import { labelWords } from '../../model/noteDocPlain'
import type { DiagramContent, ID, NodeItem } from '../../model/types'

/**
 * Every sentence the wrap says: in its dialog, in its toasts and where it is refused. Pure, so that a test
 * holds each of them and nothing else of the seat writes words of its own.
 */

/** "3 connectors", "1 connector". */
export function count(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`
}

/** What a shape is called: its words on one line (../../model/noteDocPlain.ts), else the name of its kind. */
export function shapeName(node: NodeItem): string {
  const label = labelWords(node).replace(/\s+/g, ' ').trim()
  return label || conceptById(node.concept)?.name || KINDS[node.kind]?.name || 'Shape'
}

/** The shapes as a person reads them: the top layer first, on a layer row by row from the north-west. */
export function asRead(content: Pick<DiagramContent, 'layers' | 'nodes'>, ids: readonly ID[]): NodeItem[] {
  const picked = new Set(ids)
  // One pass over the shapes: each goes to the others of its layer, as the diagram holds them.
  const onLayer = new Map<ID, NodeItem[]>(content.layers.map((layer) => [layer.id, []]))
  // A shape on a layer the diagram does not have (never, after the validator) is still named, once, after the others.
  const astray = new Set<NodeItem>()
  for (const node of Object.values(content.nodes)) {
    if (!picked.has(node.id)) continue
    const beside = onLayer.get(node.layerId)
    if (beside) beside.push(node)
    else astray.add(node)
  }
  return [...[...content.layers].reverse().flatMap((layer) => readingOrder(onLayer.get(layer.id) ?? [])), ...astray]
}

/** "A, B and C", "A and B", "A". */
export function listed(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/** How many names a sentence says before it says "and {n} more". */
export const NAMED = 3

/** Three names, then "and {n} more"; `rest` is every name, for the tooltip of "and {n} more", or null when all are said. */
export function someNames(names: readonly string[], named = NAMED): { text: string; rest: string | null } {
  if (names.length <= named) return { text: listed(names), rest: null }
  return { text: `${names.slice(0, named).join(', ')} and ${names.length - named} more`, rest: names.join(', ') }
}

export function dialogTitle(shapes: number): string {
  return `Wrap ${count(shapes, 'shape')} in a new shape`
}

/**
 * The head of the dialog: what goes in, and what the plan counts. `before` ends where "and {n} more" begins
 * and `more` is those words, so that the dialog can hang every name on them as a tooltip. A connector that
 * will end at the new shape says the shape it led to (`EdgeEnd.inside`), and the head says so.
 */
export function headWords(names: readonly string[], between: number, crossing: number): { before: string; more: string; after: string; everyName: string | null } {
  const shown = names.length <= NAMED ? names : names.slice(0, NAMED)
  const more = names.length > NAMED ? `${names.length - NAMED} more` : ''
  const before = more ? `${shown.join(', ')} and ` : listed(shown)
  const with_ = between === 0 ? '' : between === 1 ? ', with the connector between them' : `, with the ${between} connectors between them`
  const end =
    crossing === 0
      ? ''
      : crossing === 1
        ? ' 1 connector to another shape will end at it, and still leads to the shape it led to.'
        : ` ${crossing} connectors to other shapes will end at it, and each still leads to the shape it led to.`
  return { before, more, after: ` become the diagram inside it${with_}.${end}`, everyName: more ? names.join(', ') : null }
}

/** The head as one run of text. */
export function headSentence(names: readonly string[], between: number, crossing: number): string {
  const head = headWords(names, between, crossing)
  return `${head.before}${head.more}${head.after}`
}

/** Under "It stands on": what becomes of the layers. */
export function layersSentence(shapes: number, layers: number): string {
  return `All ${count(shapes, 'shape')} go inside it. Inside they stand on ${count(layers, 'layer')} of its own, named as these.`
}

export function noMatch(text: string): string {
  return `No shape is called “${text.trim()}”.`
}

/**
 * After a wrap. `open` and `undo` are the chords as the registry prints them, when the commands have one;
 * `besides` is what the model says of the loops that were let go and of the Sankeys (`homeLoopsLetGoSentence`,
 * `sankeysLeftSentence`), empty when there is nothing to say.
 */
export function wrappedToast(shapes: number, name: string, crossing: number, open: string | undefined, undo: string | undefined, besides = ''): string {
  const ends = crossing === 0 ? '' : crossing === 1 ? ' 1 connector now ends at it.' : ` ${crossing} connectors now end at it.`
  const opens = open ? `${open} opens it, ` : ''
  const back = undo ? `${undo} puts everything back.` : 'Undo puts everything back.'
  const way = opens ? `${opens}${back}` : back
  return `Wrapped ${count(shapes, 'shape')} in “${name}”.${ends}${besides ? ` ${besides}` : ''} ${way}`
}

/**
 * Why these shapes cannot be wrapped as they are, or null: a locked shape among them, or one on a locked
 * layer. Said in a toast, and no dialog opens.
 */
export function lockedRefusal(content: Pick<DiagramContent, 'layers' | 'nodes'>, ids: readonly ID[]): string | null {
  const nodes = asRead(content, ids)
  const locked = nodes.filter((node) => node.locked)
  if (locked.length === 1) return `${shapeName(locked[0])} is locked: unlock it to wrap it.`
  if (locked.length > 1) return `${locked.length} of these shapes are locked: unlock them to wrap them.`
  for (const layer of [...content.layers].reverse()) {
    if (layer.locked && nodes.some((node) => node.layerId === layer.id)) return `${layer.name} is locked: unlock it to wrap what is on it.`
  }
  return null
}

export const REASON = 'Select two shapes or more first'

/* ------------------------------------------------------- ways that were lost */

/**
 * After an edit that left connectors without the shape inside they said (it was deleted, or its diagram left
 * the shape): how many, of which shape, and the way back. `ends`: each end that lost what it said, with its
 * connector and the shape it is at (as one text each, so that two of one diagram are told apart from two of
 * two) and that shape's name.
 */
export function lostWaysToast(ends: ReadonlyArray<{ connector: string; end: 'source' | 'target'; shape: string; name: string }>, undo: string | undefined): string {
  const connectors = new Set(ends.map((one) => one.connector)).size
  const shapes = new Set(ends.map((one) => one.shape))
  const of = shapes.size === 1 ? ` of “${ends[0].name}”` : ''
  const where = whereWords(connectors, ends.some((one) => one.end === 'target'), ends.some((one) => one.end === 'source'))
  return `${count(connectors, 'connector')}${of} no longer ${connectors === 1 ? 'says' : 'say'} ${where}. ${undo ?? 'Undo'} brings that back.`
}

/** "where it goes in", "where it comes out", "where they go in or come out": what a connector says with a shape inside. */
function whereWords(connectors: number, goesIn: boolean, comesOut: boolean): string {
  if (connectors !== 1) return 'where they go in or come out'
  return goesIn && comesOut ? 'where it goes in or comes out' : goesIn ? 'where it goes in' : 'where it comes out'
}

/* ------------------------------------------------------------------ Unwrap */

export const UNWRAP_REASON = 'Select one shape that has a diagram inside first'

/** What an Unwrap did, as its toast counts it. */
export interface Unwrapped {
  /** How many shapes came out. */
  shapes: number
  /** Whether they stand beside where the shape stood, and not at the places they had. */
  moved: boolean
  /** The connectors that said no shape inside: how many arrived and how many left, and the two shapes they end and start at now. */
  arriving: number
  leaving: number
  entry: string
  exit: string
  /**
   * The connectors that came out at a shape with a diagram inside and say no shape inside it, where nobody knows
   * that they said none before: a way is one level deep, so a wrap round such a shape forgets what its connectors
   * said inside it, and only the session that wrapped can give that back. How many, by which ends, and the
   * shape's name when it is one shape.
   */
  unsaidInside?: { connectors: number; goesIn: boolean; comesOut: boolean; shape: string | null }
  /**
   * The connectors of the diagram above that went in at or came out of the shape that was unwrapped (an Unwrap
   * inside a shape's diagram), where nobody could give them the shape they said before a wrap: a way is one
   * level deep, so they go in at the way in and come out of the way out now. How many, by which ends, the name
   * of the shape above when it is one shape, and the two shapes' names.
   */
  above?: { connectors: number; goesIn: boolean; comesOut: boolean; shape: string | null; entry: string; exit: string }
  /** How many stories have steps that cannot happen since the Unwrap (a story that went through the shape in one step has none for what came out). */
  stories?: number
  /** How many connectors the wrap gave to the app to choose a side for (this session's wrap): not given back. */
  sides?: number
  /** How many shapes stand on the shape's own layer because the diagram holds no more layers, and that layer's name. */
  crowded?: { shapes: number; layer: string }
  /** What the model says of the loops that were let go and of those that went with the shape (`homeLoopsUnwrappedSentence`): empty when there was neither. */
  homeLoops?: string
  /** What the model says of the Sankeys beside that they came out (`sankeysLeftSentence`): empty when there is nothing. */
  sankeysSaid?: string
}

/**
 * After an Unwrap: what came out and where it stands; then, only where it is so, the connectors that said no
 * shape inside with the two shapes they end and start at now (so nothing is guessed in silence), the connectors
 * of the diagram above with the shapes they go in at and come out of now, the connectors that say no shape
 * inside a shape that came out, the sides that were not given back, the layers that did not fit, the loops
 * that were let go or went with the shape, and the stories that cannot tell every step now; last the way back. `undo` is the chord as the registry prints it.
 */
export function unwrappedToast(name: string, did: Unwrapped, undo: string | undefined): string {
  const where = did.moved ? `${did.shapes === 1 ? 'is' : 'are'} on this diagram, beside where it stood` : `${did.shapes === 1 ? 'is' : 'are'} back on this diagram`
  const out = [`Unwrapped “${name}”: ${count(did.shapes, 'shape')} ${where}.`]
  const unsaid = did.arriving + did.leaving
  if (unsaid > 0) {
    const one = unsaid === 1
    const ends = did.arriving > 0 ? `${one ? 'ends' : 'end'} at ${did.entry}` : ''
    const starts = did.leaving > 0 ? `${one ? 'starts' : 'start'} at ${did.exit}` : ''
    out.push(`${count(unsaid, 'connector')} that said no shape inside now ${[ends, starts].filter(Boolean).join(' and ')}.`)
  }
  const up = did.above
  if (up && up.connectors > 0 && (up.goesIn || up.comesOut)) {
    const one = up.connectors === 1
    const goes = up.goesIn ? `${one ? 'goes' : 'go'} in at ${up.entry}` : ''
    const comes = up.comesOut ? `${one ? 'comes' : 'come'} out of ${up.exit}` : ''
    out.push(`${count(up.connectors, 'connector')}${up.shape ? ` of “${up.shape}”` : ''} now ${[goes, comes].filter(Boolean).join(' and ')}.`)
  }
  const silent = did.unsaidInside
  if (silent && silent.connectors > 0) {
    const of = silent.shape ? ` of “${silent.shape}”` : ''
    out.push(`${count(silent.connectors, 'connector')}${of} ${silent.connectors === 1 ? 'does' : 'do'} not say ${whereWords(silent.connectors, silent.goesIn, silent.comesOut)}.`)
  }
  if (did.sides) out.push(`${count(did.sides, 'connector')} did not get ${did.sides === 1 ? 'its' : 'their'} side back.`)
  if (did.crowded && did.crowded.shapes > 0) out.push(`A diagram holds no more layers, so ${count(did.crowded.shapes, 'shape')} ${did.crowded.shapes === 1 ? 'stands' : 'stand'} on ${did.crowded.layer}.`)
  if (did.homeLoops) out.push(did.homeLoops)
  if (did.sankeysSaid) out.push(did.sankeysSaid)
  if (did.stories) out.push(`${count(did.stories, 'story', 'stories')} ${did.stories === 1 ? 'has' : 'have'} steps that cannot happen now.`)
  out.push(undo ? `${undo} wraps ${did.shapes === 1 ? 'it' : 'them'} again.` : `Undo wraps ${did.shapes === 1 ? 'it' : 'them'} again.`)
  return out.join(' ')
}
