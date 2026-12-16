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

/** Colours and washes that a person chooses while a look stands: among them a dark fill of each look, lines of Neon, its connector colour and washes of a look. */
const HAND_COLOURS = ['#222222', '#111111', '#fefefe', '#00ff00', '#123456', '#abcdef', '#ff0000', '#0000ff', '#777777', '#e8e8e8', '#000000', '#c0ffee', '#ffffff', '#dfe5ee', '#1b212d', '#0b0f17', '#4cc9ff', '#e8fbff', '#39ff88', '#3df5ff']
const HAND_WASHES = [0.5, 0.7, 0.05, 1, 0.22, 0.3]
/** What a shape becomes while a look stands: a ready-made shape, a plain shape again, another outline. */
const OTHER_SORTS = [{ concept: 'database' }, { concept: 'database' }, { concept: null }, { kind: 'zone' }, { kind: 'box' }, { kind: 'note' }, { kind: 'roundedBox' }, { kind: 'ellipse' }] as const
const ADDED_KINDS = ['box', 'roundedBox', 'note', 'zone', 'text', 'ellipse', 'cylinder', 'actor'] as const

/** One step of a walk through a look: a look laid, a change by hand, or the drawing written and read again. */
export interface HandStep {
  /** The look that is laid, laid again or switched to. */
  look?: Look
  /** A canvas colour that is set in the same turn as the look. */
  background?: string
  /** A change by hand that comes in one batch with the look, before it. */
  before?: HandStep
  /** A change by hand that comes in one batch with the look, after it. */
  after?: HandStep
  /** A change by hand, as operations. */
  ops?: readonly unknown[]
  /** Where the change wrote one value of a shape or connector of the first diagram: a row can write it by a step of its own. */
  wrote?: { in: 'nodes' | 'edges'; id: string; field: string }
  /** The shape that the change adds to the first diagram: a row can add it by a step of its own. */
  added?: string
  /** True where the drawing is written and read again. */
  read?: true
}

/**
 * The walk of a seed over the drawing of that seed: four to twelve steps, the first a look, then a look laid
 * again or switched (one in four with a canvas colour, one in three with a change by hand in its batch, before
 * it, after it or both), changes by hand, and the drawing written and read. The changes by hand touch one value
 * of a shape or connector (a fill, a line, a text colour, a wash, a width), the canvas, every shape at once, add
 * a shape (in colours of its own or in colours and a wash that a look writes, alone or in the batch of a look,
 * before the look or after it, some written on in the batch that adds them), or make a shape another sort of
 * shape (a ready-made one, a plain one again, another outline; some with a colour in the same operation or in
 * the next one of the batch); they reach the diagram inside the first box too.
 */
export function handSteps(seed: number): HandStep[] {
  const next = numbers(seed + 0x5eed)
  const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)]
  // The same count of shapes as `drawingByChance` makes for this seed: its first number says it.
  const shapes = 4 + Math.floor(numbers(seed)() * 9)
  let added = 0
  const steps: HandStep[] = []
  const count = 4 + Math.floor(next() * 9)
  const onAShape = (): HandStep => {
    const field = pick(['fill', 'fill', 'stroke', 'textColor', 'opacity', 'strokeWidth'])
    const value = field === 'opacity' ? pick(HAND_WASHES) : field === 'strokeWidth' ? pick([1, 3]) : pick(HAND_COLOURS)
    if (next() < 0.15) return { ops: [{ op: 'updateShape', shape: pick(['in0', 'in1']), diagram: 'Inside', style: { [field]: value } }] }
    const id = `s${Math.floor(next() * shapes)}`
    return { ops: [{ op: 'updateShape', shape: id, style: { [field]: value } }], wrote: { in: 'nodes', id, field } }
  }
  const onAConnector = (): HandStep => {
    const id = `c${Math.floor(next() * (shapes - 1))}`
    const field = pick(['color', 'color', 'width'])
    return { ops: [{ op: 'updateConnector', connector: id, style: { [field]: field === 'width' ? pick([1, 4]) : pick(HAND_COLOURS) } }], wrote: { in: 'edges', id, field } }
  }
  const aNewShape = (): HandStep => {
    const id = `a${added++}`
    const kind = pick(ADDED_KINDS)
    const style = {
      ...(next() < 0.6 ? { fill: pick(HAND_COLOURS) } : {}),
      ...(next() < 0.4 ? { stroke: pick(HAND_COLOURS) } : {}),
      ...(next() < 0.4 ? { textColor: pick(HAND_COLOURS) } : {}),
      ...(kind === 'zone' && next() < 0.5 ? { opacity: pick(HAND_WASHES) } : {}),
    }
    const add = next() < 0.15 ? { op: 'addShape', id, concept: 'database', label: id, style } : { op: 'addShape', id, kind, label: id, style }
    // One in three is written on in the batch that adds it.
    return { ops: next() < 0.33 ? [add, { op: 'updateShape', shape: id, style: { [pick(['fill', 'stroke'])]: pick(HAND_COLOURS) } }] : [add], added: id }
  }
  const inTheBatch = (): HandStep => {
    const what = next()
    return what < 0.55 ? onAShape() : what < 0.75 ? onAConnector() : aNewShape()
  }
  while (steps.length < count) {
    const what = next()
    if (steps.length === 0 || what < 0.22) {
      const step: HandStep = next() < 0.25 ? { look: pick(['dark', 'neon'] as const), background: pick(HAND_COLOURS) } : { look: pick(['dark', 'neon'] as const) }
      if (next() < 0.33) {
        const where = next()
        if (where < 0.7) step.before = inTheBatch()
        if (where > 0.3) step.after = inTheBatch()
      }
      steps.push(step)
    } else if (what < 0.55) {
      steps.push(onAShape())
    } else if (what < 0.67) {
      steps.push(onAConnector())
    } else if (what < 0.77) {
      steps.push(aNewShape())
    } else if (what < 0.83) {
      steps.push({ ops: [{ op: 'setSettings', background: pick(HAND_COLOURS) }] })
    } else if (what < 0.9) {
      steps.push({ ops: [{ op: 'updateShape', shapes: 'all', style: { strokeWidth: pick([1, 3]) } }] })
    } else if (what < 0.96) {
      const id = `s${1 + Math.floor(next() * (shapes - 1))}`
      const sort = { op: 'updateShape', shape: id, ...pick(OTHER_SORTS) }
      const style = { [pick(['fill', 'stroke'])]: pick(HAND_COLOURS) }
      // Half of them with a colour: in the operation that changes the sort, or in the next one of its batch.
      const how = next()
      steps.push({ ops: how < 0.5 ? [sort] : how < 0.75 ? [{ ...sort, style }] : [sort, { op: 'updateShape', shape: id, style }] })
    } else steps.push({ read: true })
  }
  return steps
}

/**
 * How a row walks: how it lays a look, how it makes a change by hand (by the operations of the step where it
 * says nothing), and how it runs a look with the changes of its batch as one batch (each a step of its own where
 * it says nothing).
 */
export interface Walker {
  lay: (doc: ArchDocument, look: LookAsked, background?: string) => ArchDocument
  hand?: (doc: ArchDocument, step: HandStep, twin: ArchDocument) => ArchDocument
  batch?: (doc: ArchDocument, ops: readonly unknown[]) => ArchDocument
}

/**
 * True where a change by hand writes the very values that stand: it is no change, in a look or out of one. Of a
 * change in several operations the last one is asked, on the drawing as the ones before it leave it. An
 * operation that adds a shape or makes one another sort is a change whatever style it says.
 */
function standsAlready(drawing: ArchDocument, step: HandStep): boolean {
  const ops = step.ops ?? []
  const op = ops.at(-1) as { op?: string; kind?: unknown; concept?: unknown; shape?: string; connector?: string; diagram?: string; style?: Record<string, unknown> } | undefined
  if (!op?.style || op.op === 'addShape' || op.kind !== undefined || op.concept !== undefined) return false
  const doc = ops.length > 1 ? applyOps(drawing, ops.slice(0, -1)).doc : drawing
  const content = op.diagram ? Object.values(doc.diagrams ?? {}).find((sub) => sub.name === op.diagram) : doc
  const item = op.connector !== undefined ? content?.edges[op.connector] : content?.nodes[op.shape ?? '']
  return item !== undefined && Object.entries(op.style).every(([field, value]) => (item.style as object as Record<string, unknown>)[field] === value)
}

/**
 * A drawing walked through looks with changes by hand between them, then taken out of its look, beside its twin:
 * the same drawing with the same changes that never was in a look. The written text of both, whatever the
 * reader said on the way, and how many changes by hand were left out for both: each wrote the very value that
 * stood in the look, which is no change.
 */
export function walkedWithTwin(doc: ArchDocument, steps: readonly HandStep[], { lay, hand, batch }: Walker): { lit: string; twin: string; said: string[]; leftOut: number } {
  let lit = doc
  let twin = doc
  let leftOut = 0
  const said: string[] = []
  const byHand = (step: HandStep): void => {
    twin = applyOps(twin, step.ops ?? []).doc
    lit = hand ? hand(lit, step, twin) : applyOps(lit, step.ops ?? []).doc
  }
  /** The change where it is one: counted and left out where it writes what stands in `on`. */
  const change = (step: HandStep | undefined, on: ArchDocument): HandStep | undefined => {
    if (!step || !standsAlready(on, step)) return step
    leftOut += 1
    return undefined
  }
  for (const step of steps) {
    if (step.look) {
      const canvas = step.background === undefined ? [] : [{ op: 'setSettings', background: step.background }]
      const before = change(step.before, lit)
      const found = before ? applyOps(lit, before.ops ?? []).doc : lit
      const after = change(step.after, step.after ? lay(found, step.look, step.background) : found)
      if (batch && (before || after)) {
        const around = (middle: readonly unknown[]): unknown[] => [...(before?.ops ?? []), ...middle, ...(after?.ops ?? [])]
        lit = batch(lit, around([{ op: 'setSettings', palette: step.look, ...(step.background === undefined ? {} : { background: step.background }) }]))
        twin = applyOps(twin, around(canvas)).doc
        continue
      }
      if (before) byHand(before)
      lit = lay(lit, step.look, step.background)
      if (canvas.length > 0) twin = applyOps(twin, canvas).doc
      if (after) byHand(after)
    } else if (step.ops) {
      const one = change(step, lit)
      if (one) byHand(one)
    } else {
      const read = writtenAndRead(lit)
      said.push(...read.said)
      lit = read.doc
    }
  }
  return { lit: serializeDocument(lay(lit, 'none')), twin: serializeDocument(twin), said, leftOut }
}
