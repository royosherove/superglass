import { describe, expect, it } from 'vitest'
import { findConcepts } from '../api/catalogue'
import { applyOps } from '../api/ops'
import { buildRelief } from '../art'
import { drawableConcepts } from '../art/grammar'
import { packArtwork, registerShapeTheme, shapeThemes } from '../art/registry'
import { nodeFootprint, pointInOutline, sideAnchor } from '../geometry/outline'
import { artFaceSpot } from '../scene/nodes/labelLayout'
import { fitScale, fontVariant, layoutText } from '../scene/nodes/textFit'
import { factoryFamilies } from '../ui/rail/families'
import { cloudMakers } from './cloudMakers'
import { linesPass } from './crossed'
import { contrast, inkFor, resolveStroke, resolveTextColor } from './colors'
import { BACKGROUNDS, conceptById, conceptLook, CONCEPTS, createDocument, createNode, KINDS, SHIPPED_PACKS } from './defaults'
import type { ConceptSpec } from './defaults'
import { resolveNodeFactory } from './factory'
import { footprintBounds } from './geometry'
import { restyleNode } from './themes'
import { parseDocument, serializeDocument } from './validate'

/**
 * The shapes of the pack "Threat modelling" (builtin/threat). Seven are plain: an external entity, a process, four
 * small marks (an asset, a security control, a threat actor, a kind of threat) and an attack step. In every icon set each is its
 * outline in its own colour, so a shape of a threat model holds its words whatever set the diagram uses. Five
 * the pack draws itself, a picture beside the shape's file: a multi-process, a data store, the two nodes of an
 * attack tree, AND and OR, and the Trust boundary line that flows cross. Two are zones, a region in every icon
 * set: the Trust boundary, a dashed red frame, and the legend, which holds other shapes. None takes part when a
 * diagram runs.
 */
/** A mark is a thin plate: it lies on the shape it marks. */
const MARK = { width: 56, depth: 28, height: 12 }
const SHAPES = [
  { id: 'threat-external-entity', name: 'External entity', label: 'External entity', kind: 'box', size: { width: 150, depth: 70 }, fill: '#667085' },
  { id: 'threat-process', name: 'Threat model process', label: 'Process', kind: 'ellipse', size: { width: 110, depth: 110 }, fill: '#45b6ff' },
  { id: 'threat-asset', name: 'Asset mark', label: 'A01', kind: 'box', size: MARK, fill: '#ffd23f' },
  { id: 'threat-control', name: 'Security control mark', label: 'C01', kind: 'box', size: MARK, fill: '#2fc55e' },
  { id: 'threat-actor', name: 'Threat actor mark', label: 'TA01', kind: 'box', size: MARK, fill: '#c92a2a' },
  { id: 'threat-stride', name: 'STRIDE mark', label: '?', kind: 'box', size: MARK, fill: '#7048e8' },
  { id: 'threat-step', name: 'Attack step', label: 'Step', kind: 'box', size: { width: 150, depth: 90 }, fill: '#dfe5ee' },
] as const
/** The four that the pack draws itself, each at the size of its picture, its name on its face. */
const DRAWN = [
  { id: 'threat-multi-process', name: 'Multi-process', label: 'Multi-process', size: { width: 120, depth: 120, height: 28 }, fill: '#45b6ff' },
  { id: 'threat-data-store', name: 'Threat model data store', label: 'Data store', size: { width: 170, depth: 60, height: 8 }, fill: '#dfe5ee' },
  { id: 'threat-and', name: 'AND node', label: 'AND', size: { width: 150, depth: 90, height: 28 }, fill: '#8fb0ff' },
  { id: 'threat-or', name: 'OR node', label: 'OR', size: { width: 150, depth: 90, height: 28 }, fill: '#2fc55e' },
] as const
const LEGEND = { id: 'threat-legend', name: 'Threat model legend', label: 'Legend' } as const
/** The frame around what is trusted alike: a zone with a dashed line in the red of a line and a faint wash of that red. */
const BOUNDARY = { id: 'threat-trust-boundary', name: 'Trust boundary', label: 'Trust boundary' } as const
const FRAME = { fill: '#e5383b', stroke: '#e5383b', dash: 'dashed', opacity: 0.05 } as const
/** The boundary that flows cross: a tall, thin arc of dashes in the red of a line. */
const LINE = { id: 'threat-trust-line', name: 'Trust boundary line', label: 'Boundary', size: { width: 40, depth: 260 }, fill: '#e5383b' } as const
const MARKS: readonly string[] = ['threat-asset', 'threat-control', 'threat-actor', 'threat-stride']
const PLAIN: readonly string[] = SHAPES.map((shape) => shape.id)
/** The fourteen in the order of their files: what a data flow diagram is drawn with, the boundary as a frame and as a line, the marks and their legend, then the nodes of an attack tree over its step. */
const IDS: readonly string[] = [
  'threat-external-entity',
  'threat-process',
  'threat-multi-process',
  'threat-data-store',
  BOUNDARY.id,
  LINE.id,
  ...MARKS,
  LEGEND.id,
  'threat-and',
  'threat-or',
  'threat-step',
]
/** The plain shapes and the drawn ones: every shape of the pack that carries its words on itself. */
const WORDED: readonly string[] = [...PLAIN, ...DRAWN.map((shape) => shape.id)]
const concept = (id: string): ConceptSpec => conceptById(id)!
const pack = () => SHIPPED_PACKS.find((taken) => taken.id === 'threat')
const DRAWING = createDocument()
const placed = (id: string) => createNode({ concept: id, layerId: DRAWING.layers[0].id })
/** What a new shape of a concept does in a run. */
const runOf = (id: string) => resolveNodeFactory(DRAWING, placed(id))
/** The picture that the pack draws for a shape. */
const pictureOf = (id: string) => packArtwork(`threat/${id}`)!
/** A picture as a set would bring it for a concept. */
const PICTURE = '<svg viewBox="0 0 100 100" data-height="20"><rect x="2" y="2" width="96" height="96" fill="#825cf6" data-role="body"/></svg>'
/** A set the app does not have: Icon tiles stands in for whatever such a set would draw. */
const AWAY = 'x-nowhere'
const everySet = () => [...shapeThemes().map((set) => set.id), AWAY]

describe('the shapes of the pack "Threat modelling"', () => {
  it('are the files of the pack, in its order: External entity, Process, Multi-process, Data store, the Trust boundary, the Trust boundary line, the marks of an asset, a security control, a threat actor and a kind of threat, the legend, AND node, OR node, Attack step', () => {
    expect(pack()?.name).toBe('Threat modelling')
    expect(pack()?.shapes.map((shape) => shape.id).sort()).toEqual([...IDS].sort())
    expect(CONCEPTS.filter((spec) => spec.id.startsWith('threat-')).map((spec) => spec.id)).toEqual(IDS)
  })

  it('come with a pack that says what it is, when to use it and how its fourteen shapes go together', () => {
    expect(pack()?.about).toBe('The shapes of a threat model: data flow diagrams with trust boundaries, process flow diagrams and attack trees.')
    expect(pack()?.use).toBe('To find what can go wrong in a system: where data crosses a trust boundary and how an attacker could reach a goal. For a freer drawing, see Architecture.')
    expect(pack()?.together).toBe('Flows join Processes, Data stores and External entities and cross a Trust boundary, a dashed frame, or a Trust boundary line. Marks stand on shapes; the Legend explains them. An attack tree\'s goal needs all under it (AND) or any one (OR).')
  })

  it('come in a pack that stays off the left bar and names no maker: it says no notice', () => {
    expect([pack()?.bar, pack()?.notice]).toEqual([false, undefined])
    expect(cloudMakers().map((maker) => maker.id)).not.toContain('threat')
  })

  it('stand in Architecture right after the shapes of the pack Data platforms, the last that came before them, each under its name and its label with the outline, the size and the colour its file says', () => {
    for (const { id, name, label, kind, size, fill } of SHAPES) expect(concept(id), id).toMatchObject({ name, label, group: 'Architecture', kind, size, style: { fill } })
    for (const { id, name, label, fill } of DRAWN) expect(concept(id), id).toMatchObject({ name, label, group: 'Architecture', style: { fill } })
    expect(concept(LEGEND.id)).toMatchObject({ ...LEGEND, group: 'Architecture', kind: 'zone' })
    expect(concept(BOUNDARY.id)).toMatchObject({ ...BOUNDARY, group: 'Architecture', kind: 'zone', style: FRAME })
    const architecture = CONCEPTS.filter((spec) => spec.group === 'Architecture').map((spec) => spec.id)
    expect(architecture.slice(architecture.indexOf('edelbyte-lake-table') + 1).slice(0, IDS.length)).toEqual(IDS)
  })

  it('are no shape of a family of the left bar: the pack stays off the bar, and no button of the bar holds one of the fourteen', () => {
    expect(factoryFamilies().flatMap((family) => family.concepts.map((spec) => spec.id)).filter((id) => IDS.includes(id))).toEqual([])
  })

  it('the words on a new shape, plain or drawn by the pack, stand out from its colour by 4.5 to 1 or more, on every one of the five backgrounds of a drawing', () => {
    expect(BACKGROUNDS).toHaveLength(5)
    for (const id of WORDED) {
      const shape = placed(id)
      for (const { color } of BACKGROUNDS) expect(contrast(resolveTextColor(shape, color), shape.style.fill), `${id} on ${color}`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('a new mark is a small chip that carries letters to be typed over: A01 an asset, C01 a security control, TA01 a threat actor and a question mark a kind of threat, in yellow, green, red and violet', () => {
    expect(MARKS.map((id) => placed(id).label)).toEqual(['A01', 'C01', 'TA01', '?'])
    expect(MARKS.map((id) => placed(id).style.fill)).toEqual(['#ffd23f', '#2fc55e', '#c92a2a', '#7048e8'])
    expect(MARKS.map((id) => concept(id).size)).toEqual(MARKS.map(() => expect.objectContaining(MARK)))
  })

  it('none takes part when a diagram runs: every file says so, and a run gives no work to any of the fourteen', () => {
    for (const shape of pack()?.shapes ?? []) expect(shape.run, shape.id).toEqual({ role: 'none' })
    for (const id of IDS) expect(runOf(id), id).toEqual({ ...runOf(IDS[0]), role: 'none' })
  })

  it('say a size or a plain outline in no file of a zone, a style in the file of the Trust boundary alone, and a sign in no file at all', () => {
    const [legend, boundary] = [LEGEND.id, BOUNDARY.id].map((id) => pack()?.shapes.find((shape) => shape.id === id))
    expect([legend?.plain, legend?.size, legend?.style]).toEqual([undefined, undefined, undefined])
    expect([boundary?.plain, boundary?.size, boundary?.style]).toEqual([undefined, undefined, FRAME])
    expect(IDS.filter((id) => concept(id).glyph !== undefined)).toEqual([])
  })

  it('are found by an agent that asks the catalogue, each among the first three by its whole name', () => {
    for (const id of IDS) expect(findConcepts(concept(id).name).slice(0, 3).map((one) => one.id), id).toContain(id)
  })

  it('are saved in a drawing and opened again as the same drawing, with nothing mended', () => {
    const drawn = applyOps(createDocument('A small threat model'), IDS.map((id) => ({ op: 'addShape', concept: id })))
    expect(drawn.results).toHaveLength(IDS.length)
    const opened = parseDocument(JSON.parse(serializeDocument(drawn.doc)))
    expect(opened.repairs).toBe(0)
    const shapes = (doc: typeof drawn.doc) => Object.values(doc.nodes).map((node) => ({ concept: node.concept, label: node.label, kind: node.kind, fill: node.style.fill, bold: node.style.bold, stroke: node.style.stroke, dash: node.style.dash }))
    expect(shapes(opened.doc)).toEqual(shapes(drawn.doc))
    expect(shapes(opened.doc).map((one) => one.label)).toEqual(IDS.map((id) => concept(id).label))
  })
})

describe('the Trust boundary line', () => {
  it('is the drawing that its pack brings, in every icon set and in a set the app does not have: 40 by 260, in the red of a line, its name under its foot', () => {
    const art = `threat/${LINE.id}`
    expect(concept(LINE.id)).toMatchObject({ name: LINE.name, label: LINE.label, group: 'Architecture', style: { fill: LINE.fill } })
    for (const set of everySet()) expect(conceptLook(concept(LINE.id), set), set).toMatchObject({ kind: 'art', art, size: LINE.size })
    expect(placed(LINE.id)).toMatchObject({ kind: 'art', art, size: LINE.size, style: { fill: LINE.fill } })
    expect(packArtwork(art)).toMatchObject({ width: LINE.size.width, depth: LINE.size.depth, bodyFill: LINE.fill, label: 'below' })
  })

  it('lies across after a quarter turn, and lines pass it as they pass it upright', () => {
    const across = createNode({ concept: LINE.id, rotation: 90, layerId: DRAWING.layers[0].id })
    const { minX, maxX, minZ, maxZ } = footprintBounds(across)
    expect([Math.round(maxX - minX), Math.round(maxZ - minZ)]).toEqual([LINE.size.depth, LINE.size.width])
    expect([linesPass(across), linesPass(placed(LINE.id)), linesPass(placed('threat-process'))]).toEqual([true, true, false])
  })
})

describe('the Trust boundary', () => {
  it('is a new zone with a dashed line in the red of a line and a faint wash of that red, its name bold at its corner in the ink of the canvas', () => {
    const frame = placed(BOUNDARY.id)
    expect(frame).toMatchObject({ kind: 'zone', concept: BOUNDARY.id, label: BOUNDARY.label, size: KINDS.zone.size, style: { ...FRAME, bold: true, textColor: 'auto' } })
    for (const { color } of BACKGROUNDS) expect(resolveTextColor(frame, color), color).toBe(inkFor(color))
  })

  it('has a line that stands out from each of the five backgrounds of a drawing by 3 to 1 or more', () => {
    const frame = placed(BOUNDARY.id)
    for (const { color } of BACKGROUNDS) expect(contrast(resolveStroke(frame, color), color), color).toBeGreaterThanOrEqual(3)
  })

  it('has a wash so faint that three frames inside one another lay less colour than one usual zone', () => {
    expect(1 - (1 - FRAME.opacity) ** 3).toBeLessThan(KINDS.zone.style.opacity!)
  })
})

describe.each([LEGEND.id, BOUNDARY.id])('the zone %s of a threat model', (zone) => {
  it('is a region in every icon set and in a set the app does not have', () => {
    for (const theme of everySet()) {
      const look = conceptLook(concept(zone), theme)
      expect({ kind: look.kind, art: look.art }, theme).toEqual({ kind: 'zone', art: undefined })
    }
  })
})

describe('a shape of a threat model that the pack draws itself', () => {
  it('is that picture at its own size and in its own colour in every icon set, in Classic shapes and in a set the app does not have, its name on its face', () => {
    for (const { id, size, fill } of DRAWN) {
      for (const theme of everySet()) expect(conceptLook(concept(id), theme), `${id} in ${theme}`).toMatchObject({ kind: 'art', art: `threat/${id}`, size, style: { fill } })
      expect(pictureOf(id).label, id).toBe('face')
    }
  })

  it('is left as it is when the diagram changes its icon set', () => {
    const sets = shapeThemes().map((set) => set.id)
    for (const { id } of DRAWN) {
      const node = createNode({ id: 'n', layerId: 'l', concept: id, theme: sets[0] })
      for (const to of sets) expect(restyleNode(node, sets[0], to), `${id} to ${to}`).toBe(node)
    }
  })

  it('a Data store is a band with a rail along each long side and nothing at its two ends: the rails are its mark, as wide as the band, and the name has its room between them', () => {
    const store = placed('threat-data-store')
    const [band, ...rails] = pictureOf('threat-data-store').elements
    expect([band.role, band.geometry]).toEqual(['body', { x: '0', y: '0', width: '170', height: '60' }])
    expect(rails.map((rail) => [rail.tag, rail.role, rail.geometry.x, rail.geometry.width, rail.geometry.height])).toEqual([1, 2].map(() => ['rect', 'mark', '0', '170', '4']))
    const [upper, lower] = rails.map((rail) => Number(rail.geometry.y) - store.size.depth / 2)
    const spot = artFaceSpot(buildRelief(pictureOf('threat-data-store'), store.size), store.size, store.style.fontSize)
    expect(spot.z - spot.maxHeight / 2).toBeGreaterThanOrEqual(upper + 4)
    expect(spot.z + spot.maxHeight / 2).toBeLessThanOrEqual(lower)
  })

  it('a Multi-process is a disc with a second ring just inside its edge, raised as its mark, and its name has room inside the ring', () => {
    const [disc, ring] = pictureOf('threat-multi-process').elements
    expect([disc.tag, disc.role, disc.geometry]).toEqual(['circle', 'body', { cx: '60', cy: '60', r: '60' }])
    expect([ring.role, ring.fillRule, ring.raise]).toEqual(['mark', 'evenodd', 1])
    const node = placed('threat-multi-process')
    const spot = artFaceSpot(buildRelief(pictureOf('threat-multi-process'), node.size), node.size, node.style.fontSize)
    const block = layoutText(node.label, node.style.fontSize, spot.maxWidth, fontVariant(node.style.bold === true, false))
    const INSIDE_THE_RING = 53
    expect(Math.hypot(block.width / 2, block.height / 2)).toBeLessThan(INSIDE_THE_RING)
    // The name lies on the disc, not lifted onto the ring.
    expect(spot.y).toBe(node.size.height)
  })

  it('a line ends on the outline of the picture: on the round edge of a Multi-process, on the band of a Data store, on the flat foot of an AND node and where the foot of an OR node arches up', () => {
    const outline = (id: string) => nodeFootprint(placed(id))
    for (const point of outline('threat-multi-process')) expect(Math.hypot(point.x, point.z)).toBeCloseTo(60, 0)
    expect(['w', 'e', 'n', 's'].map((side) => sideAnchor(outline('threat-data-store'), side as 'n'))).toEqual([{ x: -85, z: 0 }, { x: 85, z: 0 }, { x: 0, z: -30 }, { x: 0, z: 30 }].map((point) => ({ x: expect.closeTo(point.x, 0), z: expect.closeTo(point.z, 0) })))
    expect(sideAnchor(outline('threat-and'), 's').z).toBeCloseTo(45, 0)
    expect(sideAnchor(outline('threat-or'), 's').z).toBeCloseTo(31, 0)
    for (const id of ['threat-and', 'threat-or']) expect(Math.abs(sideAnchor(outline(id), 'n').z + 45), id).toBeLessThan(1)
  })
})

describe('the two nodes of an attack tree', () => {
  const GATES = ['threat-and', 'threat-or'] as const
  const outline = (id: string) => nodeFootprint(placed(id))

  it('are told by their outlines alone, with the colour taken away: each is one body and no sign, the foot of AND is flat and the foot of OR arches up between two feet', () => {
    for (const id of GATES) expect(pictureOf(id).elements.map((element) => element.role), id).toEqual(['body'])
    const underTheFoot = { x: 0, z: 40 }
    expect(GATES.map((id) => pointInOutline(outline(id), underTheFoot))).toEqual([true, false])
    for (const foot of [-68, 68]) expect(GATES.map((id) => pointInOutline(outline(id), { x: foot, z: 36 })), `${foot}`).toEqual([true, true])
  })

  it('have a top that the box of the shape does not fill: round on AND, drawn to a point on OR', () => {
    for (const corner of [-70, 70]) expect(GATES.map((id) => pointInOutline(outline(id), { x: corner, z: -40 })), `${corner}`).toEqual([false, false])
    const besideTheTop = { x: 20, z: -41 }
    expect(GATES.map((id) => pointInOutline(outline(id), besideTheTop))).toEqual([true, false])
  })

  it('carry "Get password from user" whole on the face at the size of a new shape: no word is cut, nothing shrinks, and every corner of the words lies on the picture', () => {
    for (const id of GATES) {
      const node = placed(id)
      const spot = artFaceSpot(buildRelief(pictureOf(id), node.size), node.size, node.style.fontSize)
      const variant = fontVariant(node.style.bold === true, false)
      expect(fitScale('Get password from user', node.style.fontSize, spot.maxWidth, spot.maxHeight, variant), id).toBe(1)
      const block = layoutText('Get password from user', node.style.fontSize, spot.maxWidth, variant)
      expect(block.wideWords, id).toBe(0)
      for (const x of [-1, 1]) for (const z of [-1, 1]) expect(pointInOutline(outline(id), { x: spot.x + (x * block.width) / 2, z: spot.z + (z * block.height) / 2 }), `${id} ${x} ${z}`).toBe(true)
    }
  })
})

describe('a plain shape of a threat model', () => {
  it('is its outline in its colour and its size in every icon set, and in a set the app does not have', () => {
    for (const theme of everySet()) {
      for (const { id, kind, size, fill } of SHAPES) {
        const look = conceptLook(concept(id), theme)
        expect({ kind: look.kind, art: look.art, fill: look.style.fill }, `${id} in ${theme}`).toEqual({ kind, art: undefined, fill })
        expect(look.size, `${id} in ${theme}`).toMatchObject(size)
      }
    }
  })

  it('is its outline in a set that brings a picture of it', () => {
    const giveBack = registerShapeTheme({ id: 'x-drawn', name: 'Drawn', description: '' }, { 'threat-process': PICTURE, service: PICTURE })
    try {
      expect(conceptLook(concept('service'), 'x-drawn')).toMatchObject({ kind: 'art', art: 'x-drawn/service' })
      expect(conceptLook(concept('threat-process'), 'x-drawn')).toEqual(conceptLook(concept('threat-process'), 'classic'))
    } finally {
      giveBack()
    }
  })

  it('is left as it is when the diagram changes its icon set, and so is the legend', () => {
    const sets = shapeThemes().map((set) => set.id)
    for (const id of IDS) {
      for (const from of sets) {
        const node = createNode({ id: 'n', layerId: 'l', concept: id, theme: from })
        for (const to of sets) expect(restyleNode(node, from, to), `${id} from ${from} to ${to}`).toBe(node)
      }
    }
  })

  it('is none of the concepts that a set can draw', () => {
    expect(PLAIN.map((id) => concept(id).plain)).toEqual(PLAIN.map(() => true))
    expect(drawableConcepts().filter((spec) => spec.id.startsWith('threat-'))).toEqual([])
  })
})
