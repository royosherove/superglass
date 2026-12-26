import { createHash } from 'node:crypto'
import type * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { hearingWhatIsLeftOut } from '../art/drawn'
import { cornerRadius } from '../geometry/outline'
import { nodeParts } from '../geometry/shapes3d'
import { ZONE_WALLS_USUAL } from '../geometry/zoneWall'
import { createDocument, createEdge, createNode } from '../model/defaults'
import { withFillRun } from '../model/fillRun'
import { cornerHanded } from '../model/radiusWord'
import type { ArchDocument, NodeStyle, ShapeKind } from '../model/types'
import { EXTENT } from '../model/validate'
import { buildModel, GLB_SCALE, writeGlb } from './glb'
import { readGlb, withCanvas, withFileReader } from './testing/glbFile'

/*
 * A box, a rounded box and a zone whose style says that their corners are cut, saved as a 3D model file: the
 * body of the file ends at the straight line across each corner, as the body of the stage does.
 */

const SIZE = { width: 220, depth: 140 }
const CUT = 36
/** The three kinds that answer the word. */
const ANSWER: ShapeKind[] = ['box', 'roundedBox', 'zone']

type Point = [x: number, y: number, z: number]
interface Laid {
  name: string
  kind: ShapeKind
  style?: Partial<NodeStyle>
  size?: { width: number; depth: number }
  rotation?: number
}

/** A drawing of the shapes in a row, n_0, n_1 and so on, each under its own name. */
function drawing(shapes: Laid[]): ArchDocument {
  const doc = createDocument('Joinery')
  shapes.forEach(({ name, kind, style, size = SIZE, rotation }, at) => {
    doc.nodes[`n_${at}`] = createNode({ id: `n_${at}`, layerId: doc.layers[0].id, kind, x: at * 700, z: 0, label: name, size, style, rotation })
  })
  return doc
}

const cutBy = (radius: number | undefined): Partial<NodeStyle> => ({ ...(radius !== undefined && { radius }), corner: 'cut' })

function bodyOf(root: THREE.Object3D, name: string): THREE.Mesh {
  const body = root.getObjectByName(`${name} shape`) as THREE.Mesh | undefined
  if (!body) throw new Error(`no body of ${name}`)
  return body
}

/** The points of each primitive of the body of a shape in a built model (the fill, the border, the details), in the units of the drawing, about the middle of the shape. */
function bodyPieces(root: THREE.Object3D, name: string): Point[][] {
  const { geometry } = bodyOf(root, name)
  const at = geometry.getAttribute('position')
  const index = geometry.getIndex()
  const groups = geometry.groups.length > 0 ? geometry.groups : [{ start: 0, count: index ? index.count : at.count }]
  return groups.map(({ start, count }) => {
    const points: Point[] = []
    for (let corner = start; corner < start + count; corner++) {
      const vertex = index ? index.getX(corner) : corner
      points.push([at.getX(vertex) / GLB_SCALE, at.getY(vertex) / GLB_SCALE, at.getZ(vertex) / GLB_SCALE])
    }
    return points
  })
}

/** How far a point lies past the straight line across the corner of its quarter, for corners cut by `cut`: nought on the line, less within. */
const past = ([x, , z]: Point, size: { width: number; depth: number }, cut: number): number => (Math.abs(x) + Math.abs(z) - (size.width / 2 + size.depth / 2 - cut)) * Math.SQRT1_2

const farthestPast = (points: Point[], size: { width: number; depth: number }, cut: number): number => points.reduce((most, point) => Math.max(most, past(point, size, cut)), -Infinity)

/** In how many of the four corners a point of the piece lies on the line across it, to a hundredth. */
function cornersOnLine(points: Point[], size: { width: number; depth: number }, cut: number): number {
  const corners = new Set<string>()
  for (const point of points) if (Math.abs(past(point, size, cut)) <= 0.01) corners.add(`${Math.sign(point[0])} ${Math.sign(point[2])}`)
  return corners.size
}

async function fileOf(doc: ArchDocument): Promise<Uint8Array> {
  const blob = await withCanvas(() => writeGlb(buildModel(doc)))
  return new Uint8Array(await blob.arrayBuffer())
}

/** A file as its length and sixteen letters that change with any byte of it. */
const lengthAndHash = (bytes: Uint8Array): string => `${bytes.length} ${createHash('sha256').update(bytes).digest('hex').slice(0, 16)}`

/** How many bodies of shapes the file holds: each set of points once, however many shapes stand in it. */
function bodiesInFile(bytes: Uint8Array): number {
  const { json } = readGlb(bytes)
  const bodies = json.nodes.filter((node) => node.name?.endsWith(' shape') && node.mesh !== undefined)
  return new Set(bodies.map((node) => json.meshes[node.mesh as number].primitives.map((primitive) => primitive.attributes.POSITION).join(' '))).size
}

describe('a shape that says cut corners, in a 3D model file', () => {
  withFileReader()

  it.each(ANSWER)('a %s ends at the line across each of its four corners, where its round twin reaches past it', (kind) => {
    const { root, dispose } = buildModel(drawing([{ name: 'Mitre', kind, style: cutBy(CUT) }, { name: 'Dowel', kind, style: { radius: CUT } }]))
    const cut = bodyPieces(root, 'Mitre')
    // A zone is its floor, the line on its wall and its wall; a box its fill and its border.
    expect(cut.length).toBe(kind === 'zone' ? 3 : 2)
    for (const piece of cut) {
      expect(farthestPast(piece, SIZE, CUT)).toBeLessThanOrEqual(0.01)
      expect(cornersOnLine(piece, SIZE, CUT)).toBe(4)
    }
    for (const piece of bodyPieces(root, 'Dowel')) expect(farthestPast(piece, SIZE, CUT)).toBeGreaterThan(CUT * 0.25)
    dispose()
  })

  it.each(ANSWER)('the body of a cut %s is, point for point, the parts that the geometry answers for the corners that its style says', (kind) => {
    const doc = drawing([{ name: 'Mitre', kind, style: cutBy(CUT) }])
    const { style, size } = doc.nodes.n_0
    const radius = cornerHanded(kind, size, style)
    const parts = nodeParts(kind, size, Math.max(0, style.strokeWidth), ZONE_WALLS_USUAL, style.dash, undefined, radius)
    const answered = [parts.fill, parts.rim, parts.trim].flatMap((part) => (part && part.getAttribute('position').count > 0 ? Array.from(part.getAttribute('position').array) : []))

    const { root, dispose } = buildModel(doc)
    const inFile = bodyOf(root, 'Mitre').geometry.getAttribute('position').array
    expect(inFile.length).toBe(answered.length)
    let apart = 0
    for (let at = 0; at < answered.length; at++) apart = Math.max(apart, Math.abs(inFile[at] - answered[at] * GLB_SCALE))
    expect(apart).toBeLessThan(1e-6)
    dispose()
  })

  it.each<ShapeKind>(['ellipse', 'note', 'hexagon'])('a shape of a kind that does not answer the word, a %s, is to the byte the file of the same shape without it', async (kind) => {
    const said = await fileOf(drawing([{ name: 'Mallet', kind, style: cutBy(CUT) }]))
    const unsaid = await fileOf(drawing([{ name: 'Mallet', kind, style: { radius: CUT } }]))
    expect(lengthAndHash(said)).toBe(lengthAndHash(unsaid))
  })

  it('a box whose word for its corners is another word is to the byte the file of the box with its radius alone', async () => {
    const other = await fileOf(drawing([{ name: 'Mallet', kind: 'box', style: { radius: CUT, corner: 'scalloped' } }]))
    const round = await fileOf(drawing([{ name: 'Mallet', kind: 'box', style: { radius: CUT } }]))
    expect(lengthAndHash(other)).toBe(lengthAndHash(round))
    const cut = await fileOf(drawing([{ name: 'Mallet', kind: 'box', style: cutBy(CUT) }]))
    expect(lengthAndHash(cut)).not.toBe(lengthAndHash(round))
  })

  it.each<ShapeKind>(['roundedBox', 'zone'])('a %s that says cut and no radius is cut by the corner that its kind has by itself', (kind) => {
    const own = cornerRadius(kind, SIZE.width, SIZE.depth)
    expect(own).toBe(kind === 'zone' ? 14 : 16)
    const { root, dispose } = buildModel(drawing([{ name: 'Mitre', kind, style: cutBy(undefined) }, { name: 'Dowel', kind }]))
    for (const piece of bodyPieces(root, 'Mitre')) {
      expect(farthestPast(piece, SIZE, own)).toBeLessThanOrEqual(0.01)
      expect(cornersOnLine(piece, SIZE, own)).toBe(4)
    }
    for (const piece of bodyPieces(root, 'Dowel')) expect(farthestPast(piece, SIZE, own)).toBeGreaterThan(own * 0.25)
    dispose()
  })

  it('a plain box that says cut and no radius is the square box: its file is to the byte the file of the box with no word', async () => {
    const said = await fileOf(drawing([{ name: 'Mallet', kind: 'box', style: cutBy(undefined) }]))
    const unsaid = await fileOf(drawing([{ name: 'Mallet', kind: 'box' }]))
    expect(lengthAndHash(said)).toBe(lengthAndHash(unsaid))
  })

  it('the dashes of a zone that says cut go round the cut, and its body is not the body of the round dashed zone', () => {
    const { root, dispose } = buildModel(
      drawing([
        { name: 'Mitre', kind: 'zone', style: { ...cutBy(CUT), dash: 'dashed' } },
        { name: 'Dowel', kind: 'zone', style: { radius: CUT, dash: 'dashed' } },
      ]),
    )
    const cut = bodyPieces(root, 'Mitre')
    const round = bodyPieces(root, 'Dowel')
    const dashes = cut[cut.length - 1]
    expect(farthestPast(dashes, SIZE, CUT)).toBeLessThanOrEqual(0.01)
    expect(cornersOnLine(dashes, SIZE, CUT)).toBe(4)
    expect(farthestPast(round[round.length - 1], SIZE, CUT)).toBeGreaterThan(CUT * 0.25)
    expect(bodyOf(root, 'Mitre').geometry).not.toBe(bodyOf(root, 'Dowel').geometry)
    dispose()
  })

  it('two cut boxes of one size and one cut are one body in the file, as two round ones are, and a cut box and a round box of one radius are two', async () => {
    const cut: Laid = { name: 'Mitre', kind: 'box', style: cutBy(CUT) }
    const round: Laid = { name: 'Dowel', kind: 'box', style: { radius: CUT } }
    expect(bodiesInFile(await fileOf(drawing([cut, { ...cut, name: 'Tenon' }])))).toBe(1)
    expect(bodiesInFile(await fileOf(drawing([round, { ...round, name: 'Peg' }])))).toBe(1)
    expect(bodiesInFile(await fileOf(drawing([cut, round])))).toBe(2)
  })

  const HONEST: Array<[what: string, shape: Laid]> = [
    ['a cut of half the short side on a square box', { name: 'Mitre', kind: 'box', size: { width: 60, depth: 60 }, style: cutBy(30) }],
    ['a cut past half the short side', { name: 'Mitre', kind: 'box', style: cutBy(4000) }],
    ['a cut under a hundredth', { name: 'Mitre', kind: 'box', style: cutBy(0.004) }],
    ['a cut of 50,000 on a shape as wide as a drawing reaches', { name: 'Mitre', kind: 'roundedBox', size: { width: EXTENT, depth: EXTENT }, style: cutBy(50_000) }],
    ['a zone of 1 by 1', { name: 'Mitre', kind: 'zone', size: { width: 1, depth: 1 }, style: cutBy(CUT) }],
    ['a zone with dashes and a border of no width', { name: 'Mitre', kind: 'zone', style: { ...cutBy(CUT), dash: 'dotted', strokeWidth: 0 } }],
    ['a box that is turned', { name: 'Mitre', kind: 'box', style: cutBy(CUT), rotation: 33 }],
  ]

  it.each(HONEST)('%s is written: every number of its body is finite and the body has triangles', async (_what, shape) => {
    const doc = drawing([shape])
    const { root, dispose } = buildModel(doc)
    const pieces = bodyPieces(root, 'Mitre')
    expect(pieces.length).toBeGreaterThan(0)
    for (const piece of pieces) {
      expect(piece.length).toBeGreaterThanOrEqual(3)
      expect(piece.every((point) => point.every(Number.isFinite))).toBe(true)
    }
    dispose()
    const { json, binaryLength } = readGlb(await fileOf(doc))
    expect(json.nodes.some((node) => node.name === 'Mitre shape')).toBe(true)
    expect(binaryLength).toBeGreaterThan(0)
  })

  it('a cut box with a fill that runs is the cut body in one colour, and the file says so as it does of the round box', async () => {
    const running = (style: Partial<NodeStyle>): ArchDocument => {
      const doc = drawing([{ name: 'Mitre', kind: 'box', style }])
      doc.nodes.n_0.style = withFillRun(doc.nodes.n_0.style, { from: '#24566b', to: '#e9c46a', direction: 'right' })
      return doc
    }
    let pieces: Point[][] = []
    const cut = await hearingWhatIsLeftOut(async () => {
      const { root, dispose } = buildModel(running(cutBy(CUT)))
      pieces = bodyPieces(root, 'Mitre')
      expect([bodyOf(root, 'Mitre').material].flat()).toHaveLength(pieces.length)
      dispose()
    })
    const round = await hearingWhatIsLeftOut(async () => buildModel(running({ radius: CUT })).dispose())
    for (const piece of pieces) expect(farthestPast(piece, SIZE, CUT)).toBeLessThanOrEqual(0.01)
    expect(cut.leftOut).not.toBe('')
    expect(cut.leftOut).toBe(round.leftOut)
  })

  it('a connector that leaves a cut box on the diagonal begins where the body of the file ends', () => {
    const square = { width: 100, depth: 100 }
    const doc = drawing([{ name: 'Mitre', kind: 'box', size: square, style: cutBy(CUT) }])
    doc.nodes.n_far = createNode({ id: 'n_far', layerId: doc.layers[0].id, kind: 'box', x: 400, z: 400, label: 'Bench', size: square })
    doc.edges.e_glue = createEdge({ id: 'e_glue', source: 'n_0', target: 'n_far', routing: 'straight', style: { arrowStart: 'none' } })
    const { root, dispose } = buildModel(doc)
    // The tube of a line begins with the middle of its first ring: where the line starts, seen from above.
    const line = (root.getObjectByName('Mitre to Bench line') as THREE.Mesh).geometry.getAttribute('position')
    const start = (line.getX(0) + line.getZ(0)) / GLB_SCALE / Math.SQRT2
    // How far the body reaches along the same diagonal, from the middle of the shape.
    const reach = bodyPieces(root, 'Mitre')
      .flat()
      .reduce((most, [x, , z]) => Math.max(most, (x + z) / Math.SQRT2), -Infinity)
    expect(Math.abs(start - reach)).toBeLessThan(0.1)
    dispose()
  })
})
