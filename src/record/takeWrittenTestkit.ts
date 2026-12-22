import { applyOps } from '../api/ops'
import { createDocument } from '../model/defaults'
import { flattenToRoot, trailOf } from '../model/diagrams'
import type { ArchDocument, CameraPose, ID } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { openAlong } from '../remote/glide'
import { stateAt } from './take'
import type { At, Take, TakeLook } from './take'
import type { LookRest } from './takeLooking'
import { readTake, writeTake } from './takeWritten'

/** What the rows of a written take stand on: a drawing with a diagram inside a shape, takes of it, and what a take shows. */

export const poseAt = (x: number): CameraPose => ({ position: [x, 40, 0.5], target: [x, 0, -2], projection: 'orthographic', zoom: 1.25 })

/** A drawing of three shapes; the shape `shed` opens a diagram of two. */
export function yard(): ArchDocument {
  return applyOps(createDocument('Yard'), [
    { op: 'addShape', id: 'crane', kind: 'box', label: 'Crane' },
    { op: 'addShape', id: 'dock', kind: 'box', label: 'Dock' },
    { op: 'addShape', id: 'shed', kind: 'box', label: 'Shed' },
    { op: 'createSubDiagram', shape: 'shed', name: 'In the shed' },
    { op: 'addShape', diagram: 'In the shed', id: 'shelf', kind: 'box', label: 'Shelf' },
    { op: 'addShape', diagram: 'In the shed', id: 'bench', kind: 'box', label: 'Bench' },
  ]).doc
}

/** The drawing with one shape of the stage somewhere else and of another size: every other object is the one it was, as after a step of the store. */
export function placed(doc: ArchDocument, shape: ID, x: number, z: number, grown = 0): ArchDocument {
  const was = doc.nodes[shape]
  const size = { width: was.size.width + grown, depth: was.size.depth, height: was.size.height + grown }
  return { ...doc, nodes: { ...doc.nodes, [shape]: { ...was, position: { x, z }, lift: grown / 2, size } } }
}

/** The drawing with shapes more on the stage, each like its first shape, and every other object the one it was. */
export function withShapes(doc: ArchDocument, ids: readonly ID[]): ArchDocument {
  const like = Object.values(doc.nodes)[0]
  const more = Object.fromEntries(ids.map((id, at) => [id, { ...like, id, label: `Shape ${id}`, position: { x: 200 * (at + 1), z: 300 } }]))
  return { ...doc, nodes: { ...doc.nodes, ...more } }
}

export const withShape = (doc: ArchDocument, id: ID): ArchDocument => withShapes(doc, [id])

/** The same drawing with the diagram inside a shape of its main diagram on the stage, and with the main diagram on the stage again. */
export const into = (doc: ArchDocument, shape: ID): ArchDocument => openAlong(doc, [shape])
export const out = (doc: ArchDocument): ArchDocument => flattenToRoot(doc)

/**
 * A drawing of diagrams in one another, `deep` of them: the shape `n0` of the main diagram opens the first, whose
 * shape `n1` opens the next, and so on; and the way from the main diagram into the innermost.
 */
export function nested(deep: number): { drawing: ArchDocument; way: ID[] } {
  const raw = JSON.parse(serializeDocument(withShape(createDocument('Nest'), 'n0'), { compact: true }))
  const [layer] = raw.layers
  const [like] = Object.values<object>(raw.nodes)
  const shape = (at: number, layerId: ID): object => ({ ...like, id: `n${at}`, layerId, explodesTo: `g${at}` })
  raw.nodes = { n0: shape(0, layer.id) }
  raw.diagrams = Object.fromEntries(
    Array.from({ length: deep }, (_, at) => {
      const inside = at + 1 < deep ? { [`n${at + 1}`]: shape(at + 1, `l${at}`) } : {}
      return [`g${at}`, { id: `g${at}`, name: `Level ${at + 1}`, layers: [{ ...layer, id: `l${at}` }], groundLayerId: `l${at}`, nodes: inside, edges: {}, views: [] }]
    }),
  )
  return { drawing: parseDocument(raw).doc, way: Array.from({ length: deep }, (_, at) => `n${at}`) }
}

/** The shapes gone through to the diagram on the stage. */
export const wayOf = (doc: ArchDocument): ID[] => trailOf(doc).map((frame) => frame.viaNodeId)

export const REST: Record<'press' | 'phase' | 'focus', LookRest> = {
  press: { phaseAt: null, phaseHolds: null, shownNodeIds: null, shownBy: null, focusLayerIds: [] },
  phase: { phaseAt: 'spring', phaseHolds: { phase: 'spring', shapes: ['crane'], gone: ['rope'] }, shownNodeIds: ['crane'], shownBy: 'phase', focusLayerIds: [] },
  focus: { phaseAt: null, phaseHolds: null, shownNodeIds: ['dock', 'crane'], shownBy: 'person', focusLayerIds: ['quay'] },
}

/** The times of the rich take's states, by what each is. */
export const RICH = { dragged: 100, draggedOn: 133.5, more: 200, inside: 300, movedInside: 333, moreInside: 366, outside: 450 } as const

/**
 * A take of 600 ms in the light theme with readable names off: a shape is dragged twice, a shape is added, the
 * diagram inside the shed is entered, a shape in it is moved and one is added, and the diagram is left. The
 * camera moves twice and the way of looking turns twice.
 */
export function richTake(): Take {
  const press = yard()
  const dragged = placed(press, 'crane', 12, 3)
  const draggedOn = placed(dragged, 'crane', 24.25, -6, 8)
  const more = withShape(draggedOn, 'gate')
  const inside = into(more, 'shed')
  const movedInside = placed(inside, 'shelf', -40, 15)
  const moreInside = withShape(movedInside, 'rack')
  const outside = out(moreInside)
  return {
    head: { theme: 'light', names: false },
    drawing: press,
    pose: poseAt(0),
    look: { flat: true, projection: 'perspective', rest: REST.press },
    states: [
      { ms: RICH.dragged, is: dragged },
      { ms: RICH.draggedOn, is: draggedOn },
      { ms: RICH.more, is: more },
      { ms: RICH.inside, is: inside },
      { ms: RICH.movedInside, is: movedInside },
      { ms: RICH.moreInside, is: moreInside },
      { ms: RICH.outside, is: outside },
    ],
    poses: [
      { ms: 150, is: poseAt(4) },
      { ms: 500, is: { ...poseAt(9), projection: 'perspective' } },
    ],
    looks: [
      { ms: 120, is: { flat: true, projection: 'perspective', rest: REST.phase } },
      { ms: 250, is: { flat: false, projection: 'orthographic', rest: REST.focus } },
    ],
    length: 600,
    full: false,
  }
}

/** A take with nothing but its drawing at the press: what the rows that turn a written text start from. */
export function stillTake(drawing: ArchDocument = yard()): Take {
  return { drawing, pose: null, look: { flat: true, projection: 'perspective' }, states: [], poses: [], looks: [], length: 1000, full: false }
}

/** A way of drawing numbers that gives the same numbers for the same seed. */
function seeded(seed: number): (below: number) => number {
  let state = seed >>> 0
  return (below) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return Math.floor((state / 4294967296) * below)
  }
}

/**
 * A take of `steps` changes at times drawn by a seed, some of them at the same time and some between two whole
 * milliseconds: drags, shapes added, the diagram inside the shed entered and left, poses and ways of looking.
 */
export function seededTake(seed: number, steps: number): Take {
  const next = seeded(seed)
  const press = yard()
  const states: Array<At<ArchDocument>> = []
  const poses: Array<At<CameraPose>> = []
  const looks: Array<At<TakeLook>> = []
  let now = press
  let ms = 0
  for (let step = 0; step < steps; step += 1) {
    ms += next(4) === 0 ? 0 : next(60) / 2
    const does = next(10)
    if (does < 5) {
      const shapes = Object.keys(now.nodes)
      now = placed(now, shapes[next(shapes.length)], next(2000) - 1000 + next(8) / 8, next(2000) - 1000, next(3) === 0 ? next(40) : 0)
      states.push({ ms, is: now })
    } else if (does === 5) {
      now = withShape(now, `s${step}`)
      states.push({ ms, is: now })
    } else if (does === 6) {
      now = wayOf(now).length > 0 ? out(now) : into(now, 'shed')
      states.push({ ms, is: now })
    } else if (does < 9) {
      poses.push({ ms, is: { ...poseAt(next(500)), projection: next(2) === 0 ? 'perspective' : 'orthographic' } })
    } else {
      looks.push({ ms, is: { flat: next(2) === 0, projection: 'perspective', rest: [REST.press, REST.phase, REST.focus][next(3)] } })
    }
  }
  return { head: { theme: 'dark', names: true }, drawing: press, pose: poseAt(0), look: { flat: false, projection: 'perspective', rest: REST.press }, states, poses, looks, length: ms + 50, full: false }
}

/** A drawing as a take shows it: the file that the app writes of it, and the way into the diagram on the stage. */
export const shownOf = (doc: ArchDocument): { file: string; way: ID[] } => ({ file: serializeDocument(doc, { compact: true }), way: wayOf(doc) })

/** Everything that a take shows, entry by entry, with the times. */
export function filmOf(take: Take) {
  return {
    head: take.head,
    press: { ...shownOf(take.drawing), pose: take.pose, look: take.look },
    states: take.states.map(({ ms, is }) => ({ ms, ...shownOf(is) })),
    poses: take.poses,
    looks: take.looks,
    length: take.length,
    full: take.full,
  }
}

/** Which entry of each track a take shows at a time: 0 is what stood at the press. */
export function entriesAt(take: Take, ms: number): [state: number, pose: number, look: number] {
  const shown = stateAt(take, ms)
  return [take.states.findIndex((entry) => entry.is === shown.state) + 1, take.poses.findIndex((entry) => entry.is === shown.pose) + 1, take.looks.findIndex((entry) => entry.is === shown.look) + 1]
}

/* ------------------------------------------------------------------ a take as a text, and a text as a take */

export type Raw = Record<string, unknown>

/** When the takes of the rows were made. */
export const MADE = Date.UTC(2031, 4, 17, 9, 30)

/** The text of a take that is written; a row that expects a refusal asks `writeTake` itself. */
export function written(take: Take, stage?: { width: number; height: number }): string {
  const answer = writeTake(take, { made: MADE, stage })
  if (!answer.ok) throw new Error(answer.why)
  return answer.text
}

/** A written take with something of it turned, as a text again. */
export function turned(take: Take, turn: (raw: Raw) => void): string {
  const raw = JSON.parse(written(take)) as Raw
  turn(raw)
  return JSON.stringify(raw)
}

/** The sentence with which a text is refused. */
export function refusal(text: string): string {
  const answer = readTake(text)
  return answer.ok ? 'it was read' : answer.why
}

/** The take of a text that is read. */
export function taken(text: string): Take {
  const answer = readTake(text)
  if (!answer.ok) throw new Error(answer.why)
  return answer.take
}

/** The name that every object has for what it was made from, by its code points: a key that only a text can hold as its own. */
export const PROTO = String.fromCodePoint(95, 95, 112, 114, 111, 116, 111, 95, 95)
