// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { CLASSIC_THEME } from '../art/registry'
import { bodyOutlines, offsetOutline } from '../geometry/shapes3d'
import { zoneBrackets, zoneDashPaint, zoneDashThick } from '../geometry/zoneWall'
import { createDocument, createNode } from '../model/defaults'
import { cornerHanded, CUT_CORNER } from '../model/radiusWord'
import type { ArchDocument, NodeItem, ShapeDash, ShapeKind } from '../model/types'
import { BRACKETS } from '../model/zoneWords'
import { buildFlatDiagram } from './flat/build'
import { readableParts } from './flat/parts'
import { flatten } from './flat/path'
import type { Pt } from './flat/path'
import { BRACKETS_ROLE, DASHES_ROLE, WALL_ROLE } from './flat/symbols'
import type { FlatPart, FlatShape } from './flat/types'
import { renderSvg } from './svg'
import { lettersOf, paintedInPdf, slideObjects } from './testing/filesRead'
import { drawnInPdf } from './testing/pdfDrawn'

/*
 * A zone whose style says corner brackets, in the files that a drawing is saved as: an SVG, a PDF and a deck
 * draw four brackets round its corners in the place of its wall, by the runs that the geometry answers.
 */

// A stand-in of the shipped sets: Quill says that its lines are drawn by hand.
vi.mock('../art/shippedSets', async (original) => ({ ...(await original<typeof import('../art/shippedSets')>()), FREEHAND_SETS: new Set(['quill']) }))

const YARD = { width: 260, depth: 150 }
const TINT = '#a8c4dc'

interface Says {
  frame?: string
  dash?: ShapeDash
  radius?: number
  corner?: string
  theme?: string
  size?: { width: number; depth: number }
}

/** A drawing of one shape, "Yard", of this kind, with what its style says. */
function yard(says: Says = {}, kind: ShapeKind = 'zone'): ArchDocument {
  const doc = createDocument('Depot')
  doc.settings.shapeTheme = says.theme ?? CLASSIC_THEME
  const made = createNode({ id: 'n_yard', layerId: doc.layers[0].id, kind, label: 'Yard', size: says.size ?? YARD })
  const { theme: _theme, size: _size, ...words } = says
  doc.nodes.n_yard = { ...made, style: { ...made.style, fill: TINT, ...words } as NodeItem['style'] }
  return doc
}

const bracketed = (says: Says = {}): ArchDocument => yard({ frame: BRACKETS, ...says })

/** The same drawing, to the id of its layer, with these words more in the style of "Yard". */
function saying(doc: ArchDocument, words: Says): ArchDocument {
  const copy = structuredClone(doc)
  copy.nodes.n_yard.style = { ...copy.nodes.n_yard.style, ...words } as NodeItem['style']
  return copy
}

const yardOf = (doc: ArchDocument): FlatShape => {
  const shape = buildFlatDiagram(doc).layers.flatMap((layer) => layer.shapes).find((one) => one.id === 'n_yard')
  if (!shape) throw new Error('no flat shape of the yard')
  return shape
}

const rolesOf = (shape: FlatShape): string[] => shape.parts.map((part) => part.role)

function partOf(shape: FlatShape, role: string): FlatPart {
  const part = shape.parts.find((one) => one.role === role)
  if (!part) throw new Error(`the shape has no part ${role}`)
  return part
}

/** How wide the kerb of the brackets of a zone of this size is. */
const kerbOf = (shape: { width: number; height: number }, lineWidth: number): number => zoneDashThick({ width: shape.width, depth: shape.height, height: 0 }, lineWidth)

/** The middle of the kerb of every bracket that the geometry answers for a zone of this size: each a run of points. */
function runsOfGeometry(shape: Pick<FlatShape, 'width' | 'height' | 'radius'>, wide: number): Pt[][] {
  const { outline, gaps } = zoneBrackets(bodyOutlines('zone', shape.width, shape.height, shape.radius)[0])
  const middle = offsetOutline(outline, wide / 2)
  const runs: Pt[][] = []
  gaps.forEach((gap, k) => {
    if (gap) return
    const from = { x: middle[k].x, y: middle[k].z }
    const next = middle[(k + 1) % middle.length]
    const run = runs.find((one) => Math.hypot(one[one.length - 1].x - from.x, one[one.length - 1].y - from.y) < 1e-9)
    if (run) run.push({ x: next.x, y: next.z })
    else runs.push([from, { x: next.x, y: next.z }])
  })
  // A run that goes over the first point of the outline was begun twice: its second half is laid before its first.
  const [first] = runs
  const last = runs[runs.length - 1]
  if (runs.length > 4 && Math.hypot(last[last.length - 1].x - first[0].x, last[last.length - 1].y - first[0].y) < 1e-9) runs.splice(0, 1, [...runs.pop()!, ...first.slice(1)])
  return runs
}

/** The length of a line through these points. */
const lengthOf = (run: readonly Pt[]): number => run.slice(1).reduce((sum, p, k) => sum + Math.hypot(p.x - run[k].x, p.y - run[k].y), 0)

/** The runs in an order that does not depend on where the outline begins: by the place of their first point. */
const sorted = (runs: Pt[][]): Pt[][] => [...runs].sort((a, b) => a[0].x - b[0].x || a[0].y - b[0].y)

function expectTheRunsOfTheGeometry(shape: FlatShape, lineWidth: number): void {
  const part = partOf(shape, BRACKETS_ROLE)
  const drawn = sorted(flatten(part.path))
  const answered = sorted(runsOfGeometry(shape, kerbOf(shape, lineWidth)))
  expect(drawn).toHaveLength(4)
  expect(answered).toHaveLength(4)
  drawn.forEach((run, at) => {
    expect(run).toHaveLength(answered[at].length)
    run.forEach((p, k) => {
      expect(p.x).toBeCloseTo(answered[at][k].x, 9)
      expect(p.y).toBeCloseTo(answered[at][k].y, 9)
    })
  })
}

describe('the flat shape of a zone whose style says corner brackets', () => {
  it('is its floor and four open lines with no wall, no dashes and no line of its own', () => {
    const shape = yardOf(bracketed())
    expect(rolesOf(shape)).toEqual(['body', BRACKETS_ROLE])
    expect(shape.stroke).toBeNull()
    expect(shape.dash).toBeUndefined()
    const { path } = partOf(shape, BRACKETS_ROLE)
    expect(path.filter((command) => command.op === 'M')).toHaveLength(4)
    expect(path.filter((command) => command.op === 'Z' || command.op === 'C')).toHaveLength(0)
  })

  it('paints them as the stage paints the kerb of the dashes: as wide, in that colour, as strong, with no fill and no pattern', () => {
    const doc = bracketed()
    const { style } = doc.nodes.n_yard
    const part = partOf(yardOf(doc), BRACKETS_ROLE)
    const paint = zoneDashPaint(style.fill, style.opacity, doc.settings.background)
    expect(part).toMatchObject({ fill: null, stroke: paint.color, strokeWidth: kerbOf({ width: YARD.width, height: YARD.depth }, style.strokeWidth), dash: null, strokeOpacity: paint.strength })
    const dashes = partOf(yardOf(yard({ dash: 'dashed' })), DASHES_ROLE)
    expect({ stroke: part.stroke, strokeWidth: part.strokeWidth, strokeOpacity: part.strokeOpacity }).toEqual({ stroke: dashes.stroke, strokeWidth: dashes.strokeWidth, strokeOpacity: dashes.strokeOpacity })
  })

  it.each<[string, Says]>([
    ['of the usual size', {}],
    ['that is long and thin', { size: { width: 900, depth: 120 } }],
    ['that is small', { size: { width: 60, depth: 40 } }],
    ['with a radius of half its short side', { radius: 75 }],
    ['with a radius of 60', { radius: 60 }],
    ['with its corners cut', { radius: 34, corner: CUT_CORNER }],
  ])('lays each bracket of a zone %s along the middle of the kerb of the run that the geometry answers', (_what, says) => {
    const doc = bracketed(says)
    expectTheRunsOfTheGeometry(yardOf(doc), doc.nodes.n_yard.style.strokeWidth)
  })

  it('gives a long zone longer arms along its long side, and leaves the middle of every side open', () => {
    const long = sorted(flatten(partOf(yardOf(bracketed({ size: { width: 900, depth: 120 } })), BRACKETS_ROLE).path))
    for (const run of long) {
      const [from, to] = [run[0], run[run.length - 1]]
      const [along, across] = [Math.abs(to.x - from.x), Math.abs(to.y - from.y)]
      expect(along).toBeGreaterThan(across * 2)
      expect(along).toBeLessThan(900 / 2)
      expect(across).toBeLessThan(120 / 2)
    }
    const whole = 2 * (900 + 120)
    expect(long.reduce((sum, run) => sum + lengthOf(run), 0)).toBeLessThan(whole / 2)
  })

  it('goes along the chords of corners that are cut, with no curve', () => {
    const shape = yardOf(bracketed({ radius: 34, corner: CUT_CORNER }))
    for (const run of flatten(partOf(shape, BRACKETS_ROLE).path)) expect(run.length).toBeLessThanOrEqual(4)
    expect(rolesOf(shape)).toEqual(['body', BRACKETS_ROLE])
  })

  it.each(['dashed', 'dotted'] satisfies ShapeDash[])('draws brackets where its style also says %s, as the stage does', (dash) => {
    const both = yardOf(bracketed({ dash }))
    expect(both.parts).toEqual(yardOf(bracketed()).parts)
    expect(both.dash).toBeUndefined()
  })

  it('draws them at a border width of 0 too: a kerb is no line of the zone', () => {
    const doc = bracketed()
    doc.nodes.n_yard.style.strokeWidth = 0
    expect(rolesOf(yardOf(doc))).toEqual(['body', BRACKETS_ROLE])
  })

  it('keeps its title, its size and its corners where a zone with its wall has them', () => {
    const walled = yard({ radius: 40 })
    const { parts: _parts, ...withBrackets } = yardOf(saying(walled, { frame: BRACKETS }))
    const { parts: _walled, stroke: _stroke, strokeWidth: _width, ...withWall } = yardOf(walled)
    expect(withBrackets).toEqual({ ...withWall, stroke: null, strokeWidth: 0 })
  })

  it('is drawn by a set that draws its lines by hand with the same brackets: the pen draws no line of such a zone', () => {
    expect(yardOf(bracketed({ theme: 'quill' })).parts).toEqual(yardOf(bracketed()).parts)
  })
})

describe('a word for the frame that draws nothing', () => {
  it.each(['box', 'roundedBox', 'ellipse'] satisfies ShapeKind[])('a %s that says brackets is saved as one that does not', (kind) => {
    const plain = yard({}, kind)
    expect(renderSvg(saying(plain, { frame: BRACKETS })).svg).toBe(renderSvg(plain).svg)
  })

  it.each(['whole', 'Brackets', 'bracket'])('a zone that says "%s" is saved with its wall', (frame) => {
    expect(rolesOf(yardOf(yard({ frame })))).toEqual([WALL_ROLE, 'body'])
    const walled = yard()
    expect(renderSvg(saying(walled, { frame })).svg).toBe(renderSvg(walled).svg)
  })

  it('a zone that says another word and a dash is saved with its dashes', () => {
    const dashed = yard({ dash: 'dashed' })
    expect(renderSvg(saying(dashed, { frame: 'whole' })).svg).toBe(renderSvg(dashed).svg)
  })
})

describe('a saved SVG of a zone with corner brackets', () => {
  /** The paths of the SVG that are lines alone. */
  const linesOf = (svg: string): string[] => svg.match(/<path[^>]*fill="none"[^>]*>/g) ?? []

  it('draws them as one path of four open lines with no pattern, as wide as the kerb', () => {
    const doc = bracketed()
    const [line, ...more] = linesOf(renderSvg(doc).svg)
    expect(more).toHaveLength(0)
    expect(line.match(/M/g)).toHaveLength(4)
    expect(line).not.toMatch(/[ZC]|stroke-dasharray/)
    expect(line).toContain(`stroke-width="${kerbOf({ width: YARD.width, height: YARD.depth }, doc.nodes.n_yard.style.strokeWidth)}"`)
  })

  it('draws no wall and is written shorter than the same zone with its wall', () => {
    const [withBrackets, withWall] = [renderSvg(bracketed()).svg, renderSvg(yard()).svg]
    expect(linesOf(withWall)).toHaveLength(0)
    expect(withBrackets.match(/<path/g)!.length).toBe(withWall.match(/<path/g)!.length)
    expect(withBrackets).not.toContain('fill-rule')
  })
})

describe('a saved PDF of a zone with corner brackets', () => {
  it('strokes four open lines where the same zone in dashes strokes one closed line with a pattern', async () => {
    const [withBrackets, withDashes] = [await drawnInPdf(bracketed()), await drawnInPdf(yard({ dash: 'dashed' }))]
    expect((await paintedInPdf(bracketed())).stroked).toBe((await paintedInPdf(yard({ dash: 'dashed' }))).stroked)
    const moves = (content: string): number => content.match(/ m\n/g)?.length ?? 0
    expect(moves(withBrackets) - moves(withDashes)).toBe(3)
    expect(withBrackets.match(/\] 0 d\n/g)?.filter((pattern) => pattern !== '[] 0 d\n') ?? []).toHaveLength(0)
  })
})

describe('a deck of a zone with corner brackets', () => {
  const named = async (doc: ArchDocument, name: RegExp) => (await slideObjects(doc)).filter((object) => name.test(object.name))

  it('lays each bracket as an open freeform of its own with a line and no fill, over the floor of the zone', async () => {
    const doc = bracketed()
    const objects = await slideObjects(doc)
    const brackets = objects.filter((object) => /^Yard \(brackets \d\)$/.test(object.name))
    expect(brackets.map((object) => object.name)).toEqual([1, 2, 3, 4].map((at) => `Yard (${BRACKETS_ROLE} ${at})`))
    const floor = objects.findIndex((object) => object.name === 'Yard')
    for (const bracket of brackets) {
      expect(bracket.xml).toContain('<a:custGeom>')
      expect(bracket.xml).not.toContain('<a:close/>')
      expect(bracket.xml).toContain('<a:noFill/>')
      expect(bracket.xml).toMatch(/<a:ln [^>]*w="\d+"/)
      expect(bracket.xml).toContain('<a:prstDash val="solid"/>')
      expect(objects.indexOf(bracket)).toBeGreaterThan(floor)
    }
  })

  it('lays no wall and no dashes, and keeps the floor as the rounded rectangle that bears the title', async () => {
    const doc = bracketed({ dash: 'dashed' })
    expect(await named(doc, /\((wall|dashes)\)$/)).toHaveLength(0)
    const [floor] = await named(doc, /^Yard$/)
    expect(floor.xml).toContain('prst="roundRect"')
    expect(floor.xml).toContain('<a:t>Yard</a:t>')
  })

  it('stands each bracket in its own corner of the floor', async () => {
    const doc = bracketed()
    const [floor] = await named(doc, /^Yard$/)
    const middle = { x: (floor.box.minX + floor.box.maxX) / 2, y: (floor.box.minY + floor.box.maxY) / 2 }
    const corners = (await named(doc, /\(brackets \d\)$/)).map(({ box }) => {
      expect(box.minX).toBeGreaterThanOrEqual(floor.box.minX)
      expect(box.maxX).toBeLessThanOrEqual(floor.box.maxX)
      expect(box.minY).toBeGreaterThanOrEqual(floor.box.minY)
      expect(box.maxY).toBeLessThanOrEqual(floor.box.maxY)
      return `${box.maxX < middle.x ? 'west' : box.minX > middle.x ? 'east' : 'across'} ${box.maxY < middle.y ? 'north' : box.minY > middle.y ? 'south' : 'across'}`
    })
    expect(corners.sort()).toEqual(['east north', 'east south', 'west north', 'west south'])
  })

  it('lays the same zone in dashes as the one freeform of before', async () => {
    const [dashes, ...more] = await named(yard({ dash: 'dashed' }), /\(dashes\)$/)
    expect(more).toHaveLength(0)
    expect(lettersOf(dashes)).toContain('<a:prstDash val="dash"/>')
    expect(await named(yard({ dash: 'dashed' }), /brackets/)).toHaveLength(0)
  })
})

describe('a part of a large drawing that keeps a piece of a zone with corner brackets', () => {
  /** A zone far wider than a page, with crates along it. */
  function hall(says: Says): ArchDocument {
    const doc = createDocument('Long hall')
    const layerId = doc.layers[0].id
    const zone = createNode({ id: 'n_hall', kind: 'zone', layerId, label: 'Hall', x: 2200, z: 0, size: { width: 5000, depth: 700 } })
    doc.nodes.n_hall = { ...zone, style: { ...zone.style, ...says } as NodeItem['style'] }
    for (let at = 0; at < 12; at++) doc.nodes[`n_crate${at}`] = createNode({ id: `n_crate${at}`, kind: 'box', layerId, label: `Crate ${at}`, x: 400 * at, z: 0 })
    return doc
  }
  const piecesOf = (doc: ArchDocument): FlatShape[] =>
    readableParts(buildFlatDiagram(doc), { width: 12.4, height: 6.15 }, 6 / (15 * 72))
      .flatMap((part) => part.layers.flatMap((layer) => layer.shapes))
      .filter((shape) => shape.id === 'n_hall' && shape.width < 5000)

  it('draws four brackets at the corners of what is left of the zone, by the geometry for a zone of that size', () => {
    const doc = hall({ frame: BRACKETS, radius: 120 })
    const pieces = piecesOf(doc)
    expect(pieces.length).toBeGreaterThan(1)
    for (const piece of pieces) {
      expect(rolesOf(piece)).toEqual(['body', BRACKETS_ROLE])
      expectTheRunsOfTheGeometry(piece, doc.nodes.n_hall.style.strokeWidth)
      const part = partOf(piece, BRACKETS_ROLE)
      expect(part.dash).toBeNull()
      for (const p of flatten(part.path).flat()) {
        expect(Math.abs(p.x)).toBeLessThan(piece.width / 2)
        expect(Math.abs(p.y)).toBeLessThan(piece.height / 2)
      }
    }
  })
})

describe('the corners that the brackets go round', () => {
  it('are the corners that the stage hands to the builders of the outline', () => {
    const doc = bracketed({ radius: 60 })
    const { kind, size, style } = doc.nodes.n_yard
    expect(yardOf(doc).radius).toEqual(cornerHanded(kind, size, style))
  })
})
