import { applyOps } from '../../api'
import { createDocument } from '../../model/defaults'
import { liveDiagrams } from '../../model/insideEnds'
import type { ArchDocument, AutoColor, IconMode, NodeItem } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { LOOKS, lookWrites } from '../palette'
import type { Look, LookAsked } from '../palette'

/**
 * Drawings made by chance from a seed, for the rows that hold a look there and back to the letter. No clock and
 * no Math.random: a drawing that goes red is named by its seed and is the same drawing at every run.
 *
 * The lists hold every kind of value that a look meets: stock colours, the same in capital letters, colours of
 * one's own that read on a dark canvas and that do not, colours typed by hand that a look writes itself, washes
 * of a zone that a look writes, an icon mode on a plain shape with and without a mark colour, shapes in shapes.
 */

/** A number from 0 to 1 at each call, the same row of numbers for the same seed. */
function numbers(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), state | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

const GROUNDS = ['#ffffff', '#f5f7fb', '#0b0e14', '#05060a', '#22262e']
const KINDS = ['box', 'box', 'roundedBox', 'note', 'zone', 'zone', 'text', 'person', 'image'] as const
const FILLS = ['#ffffff', '#dfe5ee', '#1d1f24', '#ff6b63', '#45b6ff', '#45B6FF', '#FFD23F', '#ffd23f', '#c0ffee', '#150a11', '#1b212d', '#0b0f17', '#d4a11e', '#123456']
const LINES: AutoColor[] = ['auto', 'auto', '#333333', '#1d1f24', '#ff9a3d', '#4cc9ff', '#e8fbff', '#FFC929', '#002200']
const WORDS: AutoColor[] = ['auto', 'auto', '#d00000', '#1d1f24', '#ffffff', '#003300']
const INKS: AutoColor[] = ['auto', 'auto', '#101060', '#3df5ff', '#3DF5FF', '#1d1f24', '#ff00aa']
const WASHES = [0.16, 0.16, 0.22, 0.3, 0.38, 0.46, 0.5]
const ICON_MODES: Array<IconMode | undefined> = [undefined, undefined, undefined, 'mono', 'outline']
const MARKS: Array<AutoColor | undefined> = [undefined, undefined, 'auto', '#ff00aa']

/** Every colour and wash that a look writes: a row that says so draws none of them by hand. */
const LOOK_WRITES = new Set<unknown>([...LOOKS.flatMap(lookWrites), 0.22, 0.3, 0.38, 0.46])
const ofALook = (value: unknown): boolean => LOOK_WRITES.has(typeof value === 'string' ? value.toLowerCase() : value)

/**
 * The drawing of a seed: four to twelve shapes with connectors between them, and two more inside the first box.
 * @param typed false for a drawing in which nobody typed a colour or a wash that a look writes
 */
export function drawingByChance(seed: number, typed = true): ArchDocument {
  const next = numbers(seed)
  const pick = <T>(list: readonly T[]): T => {
    const from = typed ? list : list.filter((value) => !ofALook(value))
    return from[Math.floor(next() * from.length)]
  }
  const shapes = Array.from({ length: 4 + Math.floor(next() * 9) }, (_, index) => ({ op: 'addShape', id: `s${index}`, kind: index === 0 ? 'box' : pick(KINDS), label: `Shape ${index}` }))
  const lines = shapes.slice(1).map((shape, index) => ({ op: 'connect', id: `c${index}`, from: `s${Math.floor(next() * (index + 1))}`, to: shape.id }))
  const inside = [
    { op: 'createSubDiagram', shape: 's0', name: 'Inside' },
    { op: 'addShape', id: 'in0', kind: pick(KINDS), label: 'Inner', diagram: 'Inside' },
    { op: 'addShape', id: 'in1', kind: 'box', label: 'Inner box', diagram: 'Inside' },
    { op: 'connect', id: 'inc', from: 'in0', to: 'in1', diagram: 'Inside' },
  ]
  const doc = structuredClone(applyOps(createDocument(`By chance ${seed}`), [...shapes, ...lines, ...inside]).doc)
  doc.settings.background = pick(GROUNDS)
  const colour = (node: NodeItem): void => {
    node.style.fill = pick(FILLS)
    node.style.stroke = pick(LINES)
    node.style.textColor = pick(WORDS)
    if (node.kind === 'zone') node.style.opacity = pick(WASHES)
    const iconMode = pick(ICON_MODES)
    const markColor = pick(MARKS)
    if (iconMode) node.style.iconMode = iconMode
    if (markColor) node.style.markColor = markColor
  }
  for (const { content } of liveDiagrams(doc)) {
    Object.values(content.nodes).forEach(colour)
    for (const edge of Object.values(content.edges)) edge.style.color = pick(INKS)
  }
  return doc
}

/** The ways there and back that a row walks: each ends as drawn. */
export const THERE_AND_BACK: readonly (readonly LookAsked[])[] = [
  ['dark', 'none'],
  ['neon', 'none'],
  ['dark', 'neon', 'none'],
]

/** A drawing written and read again; the lines that the reader said of it. */
export function writtenAndRead(doc: ArchDocument): { doc: ArchDocument; said: string[] } {
  const read = parseDocument(JSON.parse(serializeDocument(doc)))
  return { doc: read.doc, said: read.repairs === 0 ? read.warnings : [...read.warnings, `${read.repairs} repairs`] }
}

/**
 * Every way there and back, each twice over, by `lay`: the written text of the drawing wherever it should be as
 * drawn again, and whatever the reader said on the way where the drawing is written and read between two turns.
 */
export function walked(doc: ArchDocument, lay: (doc: ArchDocument, look: LookAsked) => ArchDocument, reads: boolean): { texts: string[]; said: string[] } {
  const texts: string[] = []
  const said: string[] = []
  for (const way of THERE_AND_BACK) {
    let now = doc
    for (const look of [...way, ...way]) {
      now = lay(now, look)
      if (reads) {
        const read = writtenAndRead(now)
        said.push(...read.said)
        now = read.doc
      }
      if (look === 'none') texts.push(serializeDocument(now))
    }
  }
  return { texts, said }
}

/** Colours and washes that a person chooses while a look stands: none is one that a look writes. */
const HAND_COLOURS = ['#222222', '#111111', '#fefefe', '#00ff00', '#123456', '#abcdef', '#ff0000', '#0000ff', '#777777', '#e8e8e8', '#000000', '#c0ffee', '#ffffff', '#dfe5ee'].filter((colour) => !ofALook(colour))
const HAND_WASHES = [0.5, 0.7, 0.05, 1].filter((wash) => !ofALook(wash))
const ADDED_KINDS = ['box', 'roundedBox', 'note', 'zone', 'text', 'ellipse', 'cylinder', 'actor'] as const

/** One step of a walk through a look: a look laid, a change by hand, or the drawing written and read again. */
export interface HandStep {
  /** The look that is laid, laid again or switched to. */
  look?: Look
  /** A canvas colour that is set in the same turn as the look. */
  background?: string
  /** A change by hand, as operations. */
  ops?: readonly unknown[]
  /** Where the change wrote one value of a shape or connector of the first diagram: a row can write it by a step of its own. */
  wrote?: { in: 'nodes' | 'edges'; id: string; field: string }
  /** True where the drawing is written and read again. */
  read?: true
}

/**
 * The walk of a seed over the drawing of that seed: four to twelve steps, the first a look, then a look laid
 * again or switched, changes by hand, and the drawing written and read. The changes by hand touch one value of
 * a shape or connector (a fill, a line, a text colour, a wash, a width), the canvas, every shape at once, or add
 * a shape; they reach the diagram inside the first box too.
 */
export function handSteps(seed: number): HandStep[] {
  const next = numbers(seed + 0x5eed)
  const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)]
  // The same count of shapes as `drawingByChance` makes for this seed: its first number says it.
  const shapes = 4 + Math.floor(numbers(seed)() * 9)
  let added = 0
  const steps: HandStep[] = []
  const count = 4 + Math.floor(next() * 9)
  while (steps.length < count) {
    const what = next()
    if (steps.length === 0 || what < 0.22) {
      steps.push(next() < 0.1 ? { look: pick(['dark', 'neon'] as const), background: pick(HAND_COLOURS) } : { look: pick(['dark', 'neon'] as const) })
    } else if (what < 0.55) {
      const field = pick(['fill', 'fill', 'stroke', 'textColor', 'opacity', 'strokeWidth'])
      const value = field === 'opacity' ? pick(HAND_WASHES) : field === 'strokeWidth' ? pick([1, 3]) : pick(HAND_COLOURS)
      if (next() < 0.15) steps.push({ ops: [{ op: 'updateShape', shape: pick(['in0', 'in1']), diagram: 'Inside', style: { [field]: value } }] })
      else {
        const id = `s${Math.floor(next() * shapes)}`
        steps.push({ ops: [{ op: 'updateShape', shape: id, style: { [field]: value } }], wrote: { in: 'nodes', id, field } })
      }
    } else if (what < 0.67) {
      const id = `c${Math.floor(next() * (shapes - 1))}`
      const field = pick(['color', 'color', 'width'])
      steps.push({ ops: [{ op: 'updateConnector', connector: id, style: { [field]: field === 'width' ? pick([1, 4]) : pick(HAND_COLOURS) } }], wrote: { in: 'edges', id, field } })
    } else if (what < 0.77) {
      const id = `a${added++}`
      const style = { ...(next() < 0.6 ? { fill: pick(HAND_COLOURS) } : {}), ...(next() < 0.4 ? { stroke: pick(HAND_COLOURS) } : {}), ...(next() < 0.4 ? { textColor: pick(HAND_COLOURS) } : {}) }
      steps.push({ ops: [next() < 0.15 ? { op: 'addShape', id, concept: 'database', label: id, style } : { op: 'addShape', id, kind: pick(ADDED_KINDS), label: id, style }] })
    } else if (what < 0.83) {
      steps.push({ ops: [{ op: 'setSettings', background: pick(HAND_COLOURS) }] })
    } else if (what < 0.9) {
      steps.push({ ops: [{ op: 'updateShape', shapes: 'all', style: { strokeWidth: pick([1, 3]) } }] })
    } else steps.push({ read: true })
  }
  return steps
}

/** How a row walks: how it lays a look, and how it makes a change by hand (by the operations of the step where it says nothing). */
export interface Walker {
  lay: (doc: ArchDocument, look: LookAsked, background?: string) => ArchDocument
  hand?: (doc: ArchDocument, step: HandStep, twin: ArchDocument) => ArchDocument
}

/**
 * A drawing walked through looks with changes by hand between them, then taken out of its look, beside its twin:
 * the same drawing with the same changes that never was in a look. The written text of both, and whatever the
 * reader said on the way.
 */
export function walkedWithTwin(doc: ArchDocument, steps: readonly HandStep[], { lay, hand }: Walker): { lit: string; twin: string; said: string[] } {
  let lit = doc
  let twin = doc
  const said: string[] = []
  for (const step of steps) {
    if (step.look) {
      lit = lay(lit, step.look, step.background)
      if (step.background) twin = applyOps(twin, [{ op: 'setSettings', background: step.background }]).doc
    } else if (step.ops) {
      twin = applyOps(twin, step.ops).doc
      lit = hand ? hand(lit, step, twin) : applyOps(lit, step.ops).doc
    } else {
      const read = writtenAndRead(lit)
      said.push(...read.said)
      lit = read.doc
    }
  }
  return { lit: serializeDocument(lay(lit, 'none')), twin: serializeDocument(twin), said }
}
