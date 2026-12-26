// @vitest-environment jsdom
import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { CLASSIC_THEME } from '../art/registry'
import { zoneTab } from '../geometry/zoneTab'
import type { ZoneTab } from '../geometry/zoneTab'
import { ZONE_WALLS_USUAL, zoneFrameDrawn, zoneWallStrength } from '../geometry/zoneWall'
import { createDocument, createNode } from '../model/defaults'
import { shapeFacePicture } from '../model/pictureFill'
import { cornerDrawn, CUT_CORNER, radiusDrawn } from '../model/radiusWord'
import type { ArchDocument, NodeItem, ShapeDash, ShapeKind, Size3 } from '../model/types'
import { BRACKETS, TAB, zoneFrame } from '../model/zoneWords'
import { standingSize } from '../scene/nodes/labelLayout'
import { buildFlatDiagram } from './flat/build'
import { FREEHAND_ROLE } from './flat/freehand'
import { readableParts } from './flat/parts'
import { flatten, pathBox, rotatePoint } from './flat/path'
import type { Box, Pt } from './flat/path'
import { BRACKETS_ROLE, DASHES_ROLE, symbolParts, TAB_ROLE, WALL_ROLE } from './flat/symbols'
import type { FlatPart, FlatShape } from './flat/types'
import { buildModel, GLB_SCALE } from './glb'
import type { LabelPainter } from './glb'
import { renderSvg } from './svg'
import { lettersOf, paintedInPdf, slideObjects } from './testing/filesRead'

/*
 * A zone whose style lays its title on a tab, in the files that a drawing is saved as: an SVG, a PDF and the 3D
 * model file draw the plate that the one rule of the tab answers (geometry/zoneTab.ts) under the title, in the
 * paint of the wall, before the floor of the zone. A zone without the word is saved as it was.
 */

// A stand-in of the shipped sets: Quill says that its lines are drawn by hand.
vi.mock('../art/shippedSets', async (original) => ({ ...(await original<typeof import('../art/shippedSets')>()), FREEHAND_SETS: new Set(['quill']) }))

const COURT = { width: 300, depth: 180 }
const TINT = '#9cc2a4'

interface Says {
  titleAs?: string
  frame?: string
  dash?: ShapeDash
  radius?: number
  corner?: string
  opacity?: number
  fill?: string
  picture?: string
  theme?: string
  size?: { width: number; depth: number }
  turn?: number
  label?: string
}

/** A drawing of one shape, "Court", of this kind, with what its style says. */
function court(says: Says = {}, kind: ShapeKind = 'zone'): ArchDocument {
  const doc = createDocument('Sports ground')
  doc.settings.shapeTheme = says.theme ?? CLASSIC_THEME
  const made = createNode({ id: 'n_court', layerId: doc.layers[0].id, kind, label: says.label ?? 'Court', size: says.size ?? COURT })
  const { theme: _theme, size: _size, turn, label: _label, ...words } = says
  doc.nodes.n_court = { ...made, rotation: turn ?? 0, style: { ...made.style, fill: TINT, ...words } as NodeItem['style'] }
  return doc
}

/** The same drawing, to the id of its layer, with the title of "Court" on a tab. */
function onTab(doc: ArchDocument): ArchDocument {
  const copy = structuredClone(doc)
  copy.nodes.n_court.style = { ...copy.nodes.n_court.style, titleAs: TAB } as NodeItem['style']
  return copy
}

const tabbed = (says: Says = {}, kind: ShapeKind = 'zone'): ArchDocument => onTab(court(says, kind))

const courtOf = (doc: ArchDocument): FlatShape => {
  const shape = buildFlatDiagram(doc).layers.flatMap((layer) => layer.shapes).find((one) => one.id === 'n_court')
  if (!shape) throw new Error('no flat shape of the court')
  return shape
}

const rolesOf = (shape: FlatShape): string[] => shape.parts.map((part) => part.role)

function partOf(shape: FlatShape, role: string): FlatPart {
  const part = shape.parts.find((one) => one.role === role)
  if (!part) throw new Error(`the shape has no part ${role}`)
  return part
}

/** The plate that the one rule answers for a zone as it stands, with the title as a writer measured it. */
function ruled(node: NodeItem, stands: Size3, block: { width: number; height: number }, rotation = node.rotation): ZoneTab {
  const { kind, style } = node
  const tab = zoneTab(
    {
      size: stands,
      rotation,
      fontSize: style.fontSize,
      signWidth: 0,
      radius: radiusDrawn(kind, stands, style),
      cut: cornerDrawn(kind, stands, style)?.cut ?? false,
      lineWidth: style.strokeWidth,
      walls: ZONE_WALLS_USUAL,
      frame: zoneFrame(kind, style),
    },
    block,
  )
  if (!tab) throw new Error('the rule answers no tab')
  return tab
}

/** The plate of the rule for the court of a drawing, with the title as its flat shape says it. */
function ruledFor(doc: ArchDocument, shape = courtOf(doc)): ZoneTab {
  if (!shape.label) throw new Error('the court has no title')
  return ruled(doc.nodes.n_court, standingSize(doc.nodes.n_court), shape.label)
}

/** The four sides of a plate, from the middle of a zone of that size. */
const sidesFrom = (tab: ZoneTab, { width, depth }: { width: number; depth: number }): Box => ({ minX: tab.west - width / 2, minY: tab.north - depth / 2, maxX: tab.east - width / 2, maxY: tab.south - depth / 2 })

function expectBox(box: Box | null, wanted: Box, digits = 6): void {
  if (!box) throw new Error('the path has no box')
  for (const side of ['minX', 'minY', 'maxX', 'maxY'] as const) expect(box[side]).toBeCloseTo(wanted[side], digits)
}

const boxOf = (points: readonly Pt[]): Box => ({ minX: Math.min(...points.map((p) => p.x)), minY: Math.min(...points.map((p) => p.y)), maxX: Math.max(...points.map((p) => p.x)), maxY: Math.max(...points.map((p) => p.y)) })

const curvesOf = (part: FlatPart): number => part.path.filter((command) => command.op === 'C').length

describe('the flat shape of a zone whose style lays its title on a tab', () => {
  it('has the tab as its first part, before its wall and its floor, and the title where it lies without the word', () => {
    const plain = court()
    const [withTab, without] = [courtOf(onTab(plain)), courtOf(plain)]
    expect(rolesOf(without)).toEqual([WALL_ROLE, 'body'])
    expect(rolesOf(withTab)).toEqual([TAB_ROLE, WALL_ROLE, 'body'])
    expect(withTab.parts.slice(1)).toEqual(without.parts)
    expect({ ...withTab, parts: [] }).toEqual({ ...without, parts: [] })
  })

  it('paints the tab as the wall of the zone is painted: the colour of the zone at the strength of its wall, with no line', () => {
    for (const opacity of [undefined, 0.5, 1]) {
      const shape = courtOf(tabbed(opacity === undefined ? {} : { opacity }))
      const [tab, wall] = [partOf(shape, TAB_ROLE), partOf(shape, WALL_ROLE)]
      expect({ ...tab, path: [] }).toEqual({ ...wall, role: TAB_ROLE, path: [] })
      expect(tab.fill).toBe(TINT)
      expect(tab.fillOpacity).toBe(zoneWallStrength(opacity ?? shape.fillOpacity))
      expect([tab.stroke, tab.strokeWidth, tab.dash]).toEqual([null, 0, null])
    }
  })

  it('draws the four sides that the rule answers for the title as the file lays it, round where the rule says a corner round', () => {
    const doc = tabbed()
    const shape = courtOf(doc)
    const rule = ruledFor(doc)
    expect(rule.cut).toBeUndefined()
    const tab = partOf(shape, TAB_ROLE)
    expectBox(pathBox(tab.path), sidesFrom(rule, COURT))
    expect(curvesOf(tab)).toBe(Object.values(rule.corners).filter((radius) => radius > 0).length)
    expect(tab.path.at(-1)).toEqual({ op: 'Z' })
    // The plate begins at the free edge of the floor inside the wall and goes on past the title, east and south.
    const label = shape.label!
    expect(rule.west).toBe(zoneFrameDrawn({ ...COURT, height: 0 }, doc.nodes.n_court.style.strokeWidth).inset)
    expect(rule.east - COURT.width / 2).toBeGreaterThan(label.x + label.width)
    expect(rule.south - COURT.depth / 2).toBeGreaterThan(label.y + label.height)
  })

  it('is as wide as a longer title and as high as a title of several lines', () => {
    const [short, long] = [courtOf(tabbed()), courtOf(tabbed({ label: 'Court of the ninth and the tenth class, and of every guest of the school who plays here on a holiday' }))]
    expect(long.label!.lines.length).toBeGreaterThan(1)
    const [small, large] = [pathBox(partOf(short, TAB_ROLE).path)!, pathBox(partOf(long, TAB_ROLE).path)!]
    expect(large.maxX).toBeGreaterThan(small.maxX)
    expect(large.maxY - small.maxY).toBeCloseTo(long.label!.height - short.label!.height, 6)
  })

  it.each([
    ['dashes', { dash: 'dashed' as const }, DASHES_ROLE],
    ['dots', { dash: 'dotted' as const }, DASHES_ROLE],
    ['corner brackets', { frame: BRACKETS }, BRACKETS_ROLE],
  ])('lies before the floor of a zone with %s and begins inside their kerb', (_frame, says, role) => {
    const plain = court(says)
    const shape = courtOf(onTab(plain))
    expect(rolesOf(shape)).toEqual([TAB_ROLE, 'body', role])
    expect(shape.parts.slice(1)).toEqual(courtOf(plain).parts)
    const box = pathBox(partOf(shape, TAB_ROLE).path)!
    const kerb = partOf(shape, role).strokeWidth
    expect(box.minX).toBeCloseTo(kerb - COURT.width / 2, 6)
    expect(box.minY).toBeCloseTo(kerb - COURT.depth / 2, 6)
    // The title begins past the kerb: it lies on the plate whole.
    expect(box.minX).toBeLessThan(shape.label!.x)
    expect(box.minY).toBeLessThan(shape.label!.y)
  })

  it.each([
    ['a zone with a large corner radius', { radius: 60 }],
    ['a pill', { radius: 90, size: { width: 420, depth: 180 } }],
    ['a circle', { radius: 120, size: { width: 240, depth: 240 } }],
  ])('on %s is the outline that the rule cuts to the round floor, corner for corner', (_what, says) => {
    const doc = tabbed(says)
    const shape = courtOf(doc)
    const rule = ruledFor(doc)
    const tab = partOf(shape, TAB_ROLE)
    expect(rule.cut!.length).toBeGreaterThan(4)
    expect(curvesOf(tab)).toBe(0)
    const [outline, ...more] = flatten(tab.path)
    expect(more).toHaveLength(0)
    expect(outline).toHaveLength(rule.cut!.length)
    outline.forEach((p, at) => {
      expect(p.x).toBeCloseTo(rule.cut![at].x - shape.width / 2, 6)
      expect(p.y).toBeCloseTo(rule.cut![at].z - shape.height / 2, 6)
    })
  })

  it.each([90, 180, 270, -90])('of a zone turned by %i degrees lies level under the title, at the corner of the zone as it stands', (turn) => {
    const doc = tabbed({ turn })
    const shape = courtOf(doc)
    expect(shape.rotation).toBe(turn)
    const stands = standingSize(doc.nodes.n_court)
    const level = flatten(partOf(shape, TAB_ROLE).path)[0].map((p) => rotatePoint(p, shape.rotation))
    expectBox(boxOf(level), sidesFrom(ruledFor(doc), stands))
    const label = shape.label!
    const box = boxOf(level)
    expect(box.maxX).toBeGreaterThan(label.x + label.width)
    expect(box.maxY).toBeGreaterThan(label.y + label.height)
  })

  it('is exact under a set that draws its lines by hand, as the wall is, and lies under the line of the pen', () => {
    const [byHand, exact] = [courtOf(tabbed({ theme: 'quill' })), courtOf(tabbed())]
    expect(rolesOf(byHand)).toEqual([TAB_ROLE, WALL_ROLE, 'body', FREEHAND_ROLE])
    expect(partOf(byHand, TAB_ROLE)).toEqual(partOf(exact, TAB_ROLE))
    expect(partOf(byHand, WALL_ROLE)).toEqual(partOf(exact, WALL_ROLE))
  })

  it('is the same tab on a zone whose floor wears a picture: a file draws no picture on a floor', () => {
    const plain = tabbed()
    const worn = structuredClone(plain)
    worn.nodes.n_court.style = { ...worn.nodes.n_court.style, picture: 'f_lawn' } as NodeItem['style']
    worn.files = { f_lawn: { name: 'lawn.png', type: 'image/png', bytes: 68, hash: 'a'.repeat(64) } }
    expect(shapeFacePicture(worn, worn.nodes.n_court)).toBeDefined()
    expect(courtOf(worn)).toEqual(courtOf(plain))
  })
})

describe('a zone that draws no tab on the stage', () => {
  it.each([
    ['with corners that are cut', { corner: CUT_CORNER, radius: 30 }, 'zone' as const],
    ['turned by no quarter turn', { turn: 30 }, 'zone' as const],
    ['with a name of blanks alone', { label: '   ' }, 'zone' as const],
    ['that says another word for its title', { titleAs: 'flag' }, 'zone' as const],
    ['that is a box and no zone', {}, 'box' as const],
  ])('%s is saved as the same zone without the word', (_what, says, kind) => {
    const { titleAs: word = TAB, ...rest }: Says = says
    const plain = court(rest, kind)
    const worded = structuredClone(plain)
    worded.nodes.n_court.style = { ...worded.nodes.n_court.style, titleAs: word } as NodeItem['style']
    expect(courtOf(worded)).toEqual(courtOf(plain))
    expect(renderSvg(worded).svg).toBe(renderSvg(plain).svg)
  })
})

describe('a saved SVG of a zone with its title on a tab', () => {
  /** The paths of the shape of the court, in the order of the file. */
  const pathsOf = (svg: string): string[] => svg.slice(svg.indexOf('data-id="n_court"')).match(/<path[^>]*>/g) ?? []

  it('writes the tab as the first path of the zone, filled in its colour at the strength of the wall, and nothing else new', () => {
    const plain = court()
    const [withTab, without] = [pathsOf(renderSvg(onTab(plain)).svg), pathsOf(renderSvg(plain).svg)]
    expect(withTab.slice(1)).toEqual(without)
    expect(withTab[0]).toMatch(new RegExp(`^<path d="M[^"]*Z" fill="${TINT}" fill-opacity="${zoneWallStrength(courtOf(tabbed()).fillOpacity)}"/>$`))
    expect(withTab[0]).not.toContain('stroke')
  })

  it('turns the tab with a zone that is turned a quarter, in the group of its parts', () => {
    const svg = renderSvg(tabbed({ turn: 90 })).svg
    const turned = svg.slice(svg.indexOf('<g transform="rotate(90)">'))
    expect(turned.indexOf('fill-opacity')).toBeLessThan(turned.indexOf('</g>'))
  })

  it('writes a colour of the file that is no colour as the colour of the kind, never as it came', () => {
    // A fill that closes the attribute and opens an element, made from code points.
    const hostile = String.fromCodePoint(0x22, 0x3e, 0x3c, 0x73, 0x63, 0x72, 0x69, 0x70, 0x74, 0x3e)
    const svg = renderSvg(tabbed({ fill: hostile })).svg
    expect(svg).not.toContain(hostile.slice(1))
    expect(pathsOf(svg)[0]).toMatch(/ fill="#[0-9a-f]{6}" fill-opacity="[0-9.]+"\/>$/)
  })
})

describe('a saved PDF of a zone with its title on a tab', () => {
  it('fills one outline more than the PDF of the same zone without the word, and strokes as many', async () => {
    const [withTab, without] = [await paintedInPdf(tabbed()), await paintedInPdf(court())]
    expect(withTab.filled - without.filled).toBe(1)
    expect(withTab.stroked).toBe(without.stroked)
  })
})

describe('a deck of a zone with its title on a tab', () => {
  it('lays the plate before the objects of the same zone without the word, and the title as a text box of its own after them', async () => {
    const plain = court()
    const [withTab, without] = [await slideObjects(onTab(plain)), await slideObjects(plain)]
    const ofCourt = (objects: typeof withTab) => objects.filter(({ name }) => name.startsWith('Court'))
    expect(ofCourt(withTab).map(({ name }) => name)).toEqual([`Court (${TAB_ROLE})`, ...ofCourt(without).map(({ name }) => name), 'Court (label)'])
    // The wall is written to the letter as without the word.
    expect(lettersOf(ofCourt(withTab)[1])).toBe(lettersOf(ofCourt(without)[0]))
  })
})

describe('a part of a large drawing that keeps a piece of a zone', () => {
  /** A zone far wider than a page, with crates along it. */
  function hall(says: Says): ArchDocument {
    const doc = createDocument('Long hall')
    doc.settings.shapeTheme = says.theme ?? CLASSIC_THEME
    const layerId = doc.layers[0].id
    const zone = createNode({ id: 'n_hall', kind: 'zone', layerId, label: 'Hall of the long tables', x: 2200, z: 0, size: { width: 5000, depth: 700 } })
    const { theme: _theme, ...words } = says
    doc.nodes.n_hall = { ...zone, style: { ...zone.style, ...words } as NodeItem['style'] }
    for (let at = 0; at < 12; at++) doc.nodes[`n_crate${at}`] = createNode({ id: `n_crate${at}`, kind: 'box', layerId, label: `Crate ${at}`, x: 400 * at, z: 0 })
    return doc
  }
  const piecesOf = (doc: ArchDocument): FlatShape[] =>
    readableParts(buildFlatDiagram(doc), { width: 12.4, height: 6.15 }, 6 / (15 * 72))
      .flatMap((part) => part.layers.flatMap((layer) => layer.shapes))
      .filter((shape) => shape.id === 'n_hall' && shape.width < 5000)

  /** The outline that a zone of the size of the piece has for a part of that role. */
  const outlineOf = (piece: FlatShape, role: string, radius?: number) => symbolParts('zone', piece.width, piece.height, undefined, radius).find((part) => part.role === role)!.path

  it.each([
    ['a wall', {}, [WALL_ROLE, 'body']],
    ['a wall and its title on a tab', { titleAs: TAB }, [TAB_ROLE, WALL_ROLE, 'body']],
    ['a wall under a set that draws by hand', { theme: 'quill' }, [WALL_ROLE, 'body', FREEHAND_ROLE]],
    ['a tab under a set that draws by hand', { titleAs: TAB, theme: 'quill' }, [TAB_ROLE, WALL_ROLE, 'body', FREEHAND_ROLE]],
  ])('with %s keeps the path of the floor for its floor and of the wall for its wall', (_what, says, roles) => {
    const pieces = piecesOf(hall(says))
    expect(pieces.length).toBeGreaterThan(1)
    for (const piece of pieces) {
      expect(rolesOf(piece)).toEqual(roles)
      expect(partOf(piece, 'body').path).toEqual(outlineOf(piece, 'body'))
      expect(partOf(piece, WALL_ROLE).path).toEqual(outlineOf(piece, WALL_ROLE))
      if (roles.includes(FREEHAND_ROLE)) expect(partOf(piece, FREEHAND_ROLE).path).toEqual(outlineOf(piece, 'body'))
    }
  })

  it('asks the tab anew for what is left of the zone, with the title as it is laid there', () => {
    const doc = hall({ titleAs: TAB, radius: 90 })
    const pieces = piecesOf(doc)
    expect(pieces.length).toBeGreaterThan(1)
    const whole = courtlessTab(buildFlatDiagram(doc))
    for (const piece of pieces) {
      const stands = { width: piece.width, depth: piece.height, height: 0 }
      const rule = ruled(doc.nodes.n_hall, stands, piece.label!, 0)
      const tab = partOf(piece, TAB_ROLE)
      expect({ ...tab, path: [] }).toEqual({ ...whole, path: [] })
      if (rule.cut) expectBox(pathBox(tab.path), boxOf(rule.cut.map(({ x, z }) => ({ x: x - piece.width / 2, y: z - piece.height / 2 }))))
      else expectBox(pathBox(tab.path), sidesFrom(rule, stands))
      for (const p of flatten(tab.path).flat()) {
        expect(Math.abs(p.x)).toBeLessThan(piece.width / 2)
        expect(Math.abs(p.y)).toBeLessThan(piece.height / 2)
      }
    }
  })

  /** The tab of the hall in the whole drawing. */
  function courtlessTab(flat: ReturnType<typeof buildFlatDiagram>): FlatPart {
    return partOf(flat.layers.flatMap((layer) => layer.shapes).find((shape) => shape.id === 'n_hall')!, TAB_ROLE)
  }
})

describe('the 3D model file of a zone with its title on a tab', () => {
  // A painter that stands in: every title is a picture 80 wide and 24 high, its words 76 by 20 in it.
  const BLOCK = { width: 76, height: 20 }
  const paint: LabelPainter = () => ({ image: {} as HTMLCanvasElement, width: 80, height: 24, padX: 2, padY: 2, textHeight: BLOCK.height })

  /** The tab of the court in the model of a drawing, where it has one: its box in the units of the drawing, from the middle of the zone. */
  function inModel(doc: ArchDocument, painter: LabelPainter | null = paint) {
    const { root, dispose } = buildModel(doc, {}, painter)
    try {
      const tab = root.getObjectByName('Court tab') as THREE.Mesh | undefined
      if (!tab) return null
      const title = root.getObjectByName('Court label') as THREE.Mesh
      const box = new THREE.Box3().setFromBufferAttribute(tab.geometry.getAttribute('position') as THREE.BufferAttribute)
      const material = tab.material as THREE.MeshStandardMaterial
      return {
        box: { minX: box.min.x / GLB_SCALE, minY: box.min.z / GLB_SCALE, maxX: box.max.x / GLB_SCALE, maxY: box.max.z / GLB_SCALE },
        thick: (box.max.y - box.min.y) / GLB_SCALE,
        height: tab.position.y / GLB_SCALE,
        title: title.position.y / GLB_SCALE,
        before: tab.parent!.children.indexOf(tab) < tab.parent!.children.indexOf(title),
        paint: { colour: `#${material.color.getHexString()}`, strength: material.opacity, seeThrough: material.transparent },
        up: (tab.geometry.getAttribute('normal') as THREE.BufferAttribute).getY(0),
      }
    } finally {
      dispose()
    }
  }

  it('lays a flat plate under the title, between the floor and the words, by the rule for the words as they were painted', () => {
    const doc = tabbed()
    const node = doc.nodes.n_court
    const tab = inModel(doc)!
    expectBox(tab.box, sidesFrom(ruled(node, node.size, BLOCK), COURT), 3)
    expect(tab.thick).toBeCloseTo(0, 9)
    expect(tab.up).toBeCloseTo(1, 6)
    expect(tab.height).toBeGreaterThan(node.size.height)
    expect(tab.height).toBeLessThan(tab.title)
    expect(tab.before).toBe(true)
  })

  it('paints it in the colour of the zone at the strength of its wall', () => {
    for (const opacity of [0.2, 0.6]) {
      const tab = inModel(tabbed({ opacity }))!
      expect(tab.paint).toEqual({ colour: TINT, strength: zoneWallStrength(opacity), seeThrough: true })
    }
  })

  it('cuts the plate to the floor of a round zone', () => {
    const doc = tabbed({ radius: 120, size: { width: 240, depth: 240 } })
    const node = doc.nodes.n_court
    const rule = ruled(node, node.size, BLOCK)
    expectBox(inModel(doc)!.box, boxOf(rule.cut!.map(({ x, z }) => ({ x: x - 120, y: z - 120 }))), 3)
  })

  it('turns the plate with the zone, as the title of the file turns: it lies at the corner of the zone as it is sized', () => {
    const doc = tabbed({ turn: 90 })
    const node = doc.nodes.n_court
    expectBox(inModel(doc)!.box, sidesFrom(ruled(node, node.size, BLOCK), COURT), 3)
  })

  it.each([
    ['without the word', court()],
    ['with corners that are cut', tabbed({ corner: CUT_CORNER, radius: 30 })],
    ['turned by no quarter turn', tabbed({ turn: 30 })],
    ['that says another word for its title', court({ titleAs: 'flag' })],
  ])('lays none for a zone %s', (_what, doc) => {
    expect(inModel(doc)).toBeNull()
  })

  it('lays none where the file has no painter of words: it has no title then', () => {
    expect(inModel(tabbed(), null)).toBeNull()
  })
})
