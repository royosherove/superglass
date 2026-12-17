import { createDocument, createEdge, createLayer, createNode, KINDS } from '../../model/defaults'
import { DEFAULT_FACTORY_DOC } from '../../model/factory'
import { clamp, footprintBounds, footprintUnion, rectCenter } from '../../model/geometry'
import { group } from '../../model/group'
import { cleanText, cutTo } from '../../model/line'
import { markNotMeantToRun } from '../../model/notMeantToRun'
import type { ArchDocument, EdgeItem, EdgeStyle, Layer, NodeItem, ShapeKind, Vec2 } from '../../model/types'
import { leaveOut, leftOutOf } from '../leftOut'
import type { Tally } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import type { LeftOut, Refused } from '../result'
import { holders } from './holding'
import { tiedTo } from './tying'

/** A shape of a file that says where it stands. */
export interface PlacedShape {
  /** Never 'zone': see `zone`. */
  kind: ShapeKind
  label: string
  /** The middle, in units. */
  x: number
  z: number
  width: number
  depth: number
  /** Degrees, clockwise seen from above. A zone gets none. */
  rotation?: number
  /** An index of `layers`. Absent: the first. */
  layer?: number
  /** Shapes of one number are one group. */
  group?: number
  /** True: a zone whatever it holds (a frame). False: never a zone. Absent: a zone where it holds another shape (holding.ts). */
  zone?: boolean
}

/** A line of such a file. */
export interface PlacedConnector {
  /** An index of `shapes`. Null: the file ties that end to nothing. */
  from: number | null
  to: number | null
  /** Where an end that is tied to nothing lies, so that it can be tied to the shape there (tying.ts). */
  fromAt?: Vec2
  toAt?: Vec2
  label?: string
  routing?: EdgeItem['routing']
  style?: Partial<Pick<EdgeStyle, 'arrowStart' | 'arrowEnd' | 'dash'>>
}

/** What a reader of such a file hands over: its shapes, its lines and its layers, in the order of the file. */
export interface Placed {
  shapes: readonly PlacedShape[]
  connectors: readonly PlacedConnector[]
  /** The lowest first. Absent or empty: one layer. */
  layers?: ReadonlyArray<{ name: string; hidden?: boolean; locked?: boolean }>
  /** Move the whole drawing so that its middle stands at the middle: its file lies anywhere on an endless sheet. */
  centre: boolean
}

/** The least turn that is kept, in degrees: a smaller one is the noise of a hand. */
const LEAST_TURN = 1

/** The name of a file without its ending. */
function withoutEnding(fileName: string): string {
  const ending = fileName.lastIndexOf('.')
  return ending < 0 ? fileName : fileName.slice(0, ending)
}

/** The name of the diagram of a file: the name of the file without its ending, cleaned as a name of the model is and cut at a whole letter. Nothing: the app's name for a new diagram. */
function nameOf(fileName: string): string | undefined {
  return cutTo(cleanText(withoutEnding(fileName), 'name'), IMPORT_LIMITS.name).trim() || undefined
}

/** Cleans every label as a label of the model is and cuts it to the characters that a diagram keeps of one, at a whole letter, and of all the labels of a file together: a later one is empty. */
function labelsWithin(tally: Tally): (label: string) => string {
  let room: number = IMPORT_LIMITS.labelCharactersInAll
  return (label) => {
    const clean = cleanText(label, 'label')
    const kept = cutTo(clean, Math.min(IMPORT_LIMITS.labelCharacters, room))
    if (kept.length < clean.length) leaveOut(tally, 'notRead')
    room -= kept.length
    return kept
  }
}

/** The layers of the diagram, the lowest first: as many as a diagram may have, each under its name, or under the name of its place where it has none. */
function layersOf(given: Placed['layers'], tally: Tally): Layer[] {
  const named = given?.length ? given : [{ name: '' }]
  leaveOut(tally, 'merged', named.length - IMPORT_LIMITS.layers)
  return named.slice(0, IMPORT_LIMITS.layers).map(({ name, hidden, locked }, at) => {
    const clean = cleanText(name, 'name').trim()
    const kept = cutTo(clean, IMPORT_LIMITS.name).trim()
    if (kept.length < clean.length) leaveOut(tally, 'notRead')
    return { ...createLayer(kept || `Layer ${at + 1}`, at, `l${at + 1}`), visible: !hidden, locked: Boolean(locked) }
  })
}

/** The turn of a shape as it is kept, from 0 to under 360 degrees: none where it is under a degree. Null: it is no number. */
function turnOf(rotation = 0): number | null {
  if (!Number.isFinite(rotation)) return null
  const turn = ((rotation % 360) + 360) % 360
  return turn < LEAST_TURN || turn > 360 - LEAST_TURN ? 0 : turn
}

/**
 * The word of its group for each shape, or none. A group is two or more shapes of one layer (src/model/group.ts),
 * so a number that one shape alone wears on its layer gives no word. The words are of our own make, in the order
 * in which the numbers are first met.
 */
function groupWords(shapes: readonly PlacedShape[], layerOf: (shape: PlacedShape) => number): Array<string | undefined> {
  const worn = new Map<number, Map<number, number>>()
  for (const shape of shapes) {
    if (shape.group === undefined) continue
    const onLayers = worn.get(shape.group) ?? new Map<number, number>()
    worn.set(shape.group, onLayers.set(layerOf(shape), (onLayers.get(layerOf(shape)) ?? 0) + 1))
  }
  const words = new Map<number, string>()
  return shapes.map((shape) => {
    if (shape.group === undefined || (worn.get(shape.group)?.get(layerOf(shape)) ?? 0) < 2) return undefined
    if (!words.has(shape.group)) words.set(shape.group, `g${words.size + 1}`)
    return words.get(shape.group)
  })
}

/**
 * The diagram of the shapes, lines and layers that a reader made of a file which says where everything stands:
 * every shape at its place and of its size, on its layer, turned as it was; containers as zones (holding.ts);
 * every line between its two shapes, a loose end tied to the one shape that it lies at (tying.ts). The diagram
 * is named as the file without its ending, wears the app's colours and carries the mark of a drawing that does
 * not run as a factory. Its ids are its own, in the order given: `n1`, `e1`, `l1`.
 *
 * Refused whole: more shapes or more lines than are opened, counted before one is made, and a file with no
 * shape. What a diagram cannot hold as written is held within its bounds and counted: a size or a place that is
 * no number or lies past a bound and a label or a name that is cut (`notRead`), a layer past the last that a
 * diagram may have (`merged`: what lies on it stands on the last), a line with an end that nothing ties, and a
 * line that comes to begin and end at one shape though the file does not tie both its ends to that shape
 * (`looseConnectors`: a loose line that lies near one shape is no loop).
 */
export function placedDocument(fileName: string, placed: Placed): { doc: ArchDocument; leftOut: LeftOut[] } | { refused: Refused } {
  const { shapes, connectors } = placed
  if (shapes.length > IMPORT_LIMITS.ofEach || connectors.length > IMPORT_LIMITS.ofEach) {
    return { refused: { kind: 'tooMany', shapes: shapes.length, connectors: connectors.length, most: IMPORT_LIMITS.ofEach } }
  }
  if (shapes.length === 0) return { refused: { kind: 'nothingDrawn' } }

  const tally: Tally = new Map()
  const labelOf = labelsWithin(tally)
  const doc = createDocument(nameOf(fileName))
  doc.layers = layersOf(placed.layers, tally)
  doc.groundLayerId = doc.layers[0].id
  doc.factory = { scenarios: [], kinds: [], office: { ...DEFAULT_FACTORY_DOC.office }, kept: [] }
  markNotMeantToRun(doc.factory, true)

  /** The shapes whose numbers are not kept as the file writes them: each is counted once. */
  const notAsWritten = new Set<PlacedShape>()
  const layers = placed.layers?.length || 1
  const layerOf = (shape: PlacedShape): number => {
    if (shape.layer === undefined) return 0
    if (Number.isInteger(shape.layer) && shape.layer >= 0 && shape.layer < layers) return Math.min(shape.layer, doc.layers.length - 1)
    notAsWritten.add(shape)
    return 0
  }
  const groups = groupWords(shapes, layerOf)
  const labels = shapes.map((shape) => labelOf(shape.label))

  /** The shape as a diagram holds it, at the place that the file says: as a zone, or as the kind that it was given. */
  const made = (at: number, asZone: boolean): NodeItem => {
    const shape = shapes[at]
    const kind = asZone ? 'zone' : shape.kind
    const place = (value: number): number => {
      if (Number.isFinite(value)) return value
      notAsWritten.add(shape)
      return 0
    }
    const side = (value: number, usually: number): number => {
      if (value >= IMPORT_LIMITS.leastSide && value <= IMPORT_LIMITS.mostSide) return value
      notAsWritten.add(shape)
      return Number.isFinite(value) && value > IMPORT_LIMITS.mostSide ? IMPORT_LIMITS.mostSide : usually
    }
    const turn = turnOf(shape.rotation)
    if (turn === null) notAsWritten.add(shape)
    const node = createNode({
      id: `n${at + 1}`,
      layerId: doc.layers[layerOf(shape)].id,
      kind,
      label: labels[at],
      x: place(shape.x),
      z: place(shape.z),
      rotation: kind === 'zone' ? 0 : (turn ?? 0),
      size: { width: side(shape.width, KINDS[kind].size.width), depth: side(shape.depth, KINDS[kind].size.depth) },
    })
    return node
  }

  const nodes = shapes.map((shape, at) => made(at, shape.zone === true))
  const mayHold = (at: number): boolean => (nodes[at].kind === 'box' || nodes[at].kind === 'roundedBox') && shapes[at].zone === undefined && nodes[at].rotation === 0
  const standing = nodes.map((node, at) => ({ bounds: footprintBounds(node), layer: layerOf(shapes[at]) }))
  for (const at of holders(standing, mayHold)) nodes[at] = made(at, true)

  // The lines, in the places of the file: the drawing is moved round the middle after its loose ends are tied.
  const shapeAt = (index: number | null, lies: Vec2 | undefined): number | null => {
    if (index !== null && nodes[index]) return index
    return lies && Number.isFinite(lies.x) && Number.isFinite(lies.z) ? tiedTo(lies, nodes, IMPORT_LIMITS.tieWithin) : null
  }
  let lines = 0
  for (const connector of connectors) {
    const from = shapeAt(connector.from, connector.fromAt)
    const to = shapeAt(connector.to, connector.toAt)
    // A loop is kept only where the file itself ties both ends to the one shape.
    const loopByNearness = from !== null && from === to && !(connector.from === from && connector.to === to)
    if (from === null || to === null || loopByNearness) {
      leaveOut(tally, 'looseConnectors')
      continue
    }
    const id = `e${++lines}`
    doc.edges[id] = createEdge({ id, source: nodes[from].id, target: nodes[to].id, label: labelOf(connector.label ?? ''), routing: connector.routing, style: connector.style })
  }

  const drawn = placed.centre ? footprintUnion(nodes) : null
  const middle = drawn ? rectCenter(drawn) : { x: 0, z: 0 }
  nodes.forEach((node, at) => {
    const moved = { x: node.position.x - middle.x, z: node.position.z - middle.z }
    node.position = { x: clamp(moved.x, -IMPORT_LIMITS.place, IMPORT_LIMITS.place), z: clamp(moved.z, -IMPORT_LIMITS.place, IMPORT_LIMITS.place) }
    if (node.position.x !== moved.x || node.position.z !== moved.z) notAsWritten.add(shapes[at])
    doc.nodes[node.id] = node
  })
  // The groups, by the one writer of their word (src/model/group.ts): the shapes of one word on one layer.
  const grouped = new Map<string, { word: string; ids: string[] }>()
  groups.forEach((word, at) => {
    if (word === undefined) return
    const key = `${word} ${nodes[at].layerId}`
    grouped.set(key, { word, ids: [...(grouped.get(key)?.ids ?? []), nodes[at].id] })
  })
  for (const { word, ids } of grouped.values()) group(doc, ids, word)
  leaveOut(tally, 'notRead', notAsWritten.size)
  return { doc, leftOut: leftOutOf(tally) }
}
