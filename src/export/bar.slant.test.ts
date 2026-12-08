import JSZip from 'jszip'
import type * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { nodeFootprint, pointInOutline } from '../geometry/outline'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument, NodeItem } from '../model/types'
import { loadSample } from '../samples'
import { arrowSize } from '../scene/edges/look'
import { buildFlatDiagram } from './flat/build'
import { barFacings } from './flat/connectors'
import type { FlatConnector } from './flat/types'
import { buildModel, GLB_SCALE } from './glb'
import { buildPptx } from './pptx'
import { renderSvg } from './svg'

/**
 * A bar where its line meets the shape at a slant, in everything that is exported: it lies along the outline of
 * the shape it touches, as on the stage, so that none of it is under the shape. Square to its line, the part of
 * it that falls inside the shape is painted over by the shape.
 */

/** A straight connector from a box low on the left to a diamond: it meets both at a slant. */
function slanted(): ArchDocument {
  const doc = createDocument('Slant')
  doc.settings.shapeTheme = 'classic'
  const layerId = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', layerId, kind: 'box', x: -200, z: 80, size: { width: 160, depth: 80 }, label: 'Alpha' })
  doc.nodes.b = createNode({ id: 'b', layerId, kind: 'diamond', x: 40, z: 0, size: { width: 150, depth: 110 }, label: 'Beta' })
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', routing: 'straight', style: { arrowStart: 'bar', arrowEnd: 'bar' } })
  return doc
}

const LONG = Math.hypot(75, 55)
/** Into the diamond, square to its south-west side, which the connector meets. */
const INTO_THE_SIDE = { x: 55 / LONG, y: -75 / LONG }
const BAR = arrowSize(2.5).width

function connectorOf(doc: ArchDocument): FlatConnector {
  const found = buildFlatDiagram(doc).layers.flatMap((layer) => layer.connectors).find((connector) => connector.id === 'ab')
  if (!found) throw new Error('no connector in the flat picture')
  return found
}

/** How many of these plan points are inside the diamond, each pulled a hair towards the open first (`back`). */
function underTheDiamond(doc: ArchDocument, points: ReadonlyArray<{ x: number; y: number }>, back: { x: number; y: number }): number {
  const { position } = doc.nodes.b
  const outline = nodeFootprint(doc.nodes.b)
  return points.filter((p) => pointInOutline(outline, { x: p.x + back.x * 0.02 - position.x, z: p.y + back.y * 0.02 - position.z })).length
}
const OUT_OF_THE_SIDE = { x: -INTO_THE_SIDE.x, y: -INTO_THE_SIDE.y }

/** The way the line itself arrives at the diamond. */
function lineArrives(connector: FlatConnector): { x: number; y: number } {
  const last = connector.points[connector.points.length - 1]
  const before = connector.points[connector.points.length - 2]
  const long = Math.hypot(last.x - before.x, last.y - before.y)
  return { x: (last.x - before.x) / long, y: (last.y - before.y) / long }
}

describe('a bar where its line meets the shape at a slant, in the flat picture', () => {
  it('is handed the way it faces: into the shape, square to the side it lies on; an end that is no bar is handed none', () => {
    const doc = slanted()
    const connector = connectorOf(doc)
    expect(connector.endFacing!.x).toBeCloseTo(INTO_THE_SIDE.x, 6)
    expect(connector.endFacing!.y).toBeCloseTo(INTO_THE_SIDE.y, 6)
    // The line arrives a good way off square to that side.
    const way = lineArrives(connector)
    expect(way.x * INTO_THE_SIDE.x + way.y * INTO_THE_SIDE.y).toBeLessThan(0.9)
    // The box is met on its east side: the bar there faces west, whatever the slant of the line.
    expect(connector.startFacing!.x).toBeCloseTo(-1, 6)
    expect(connector.startFacing!.y).toBeCloseTo(0, 6)
    const arrows: ArchDocument = { ...doc, edges: { ab: { ...doc.edges.ab, style: { ...doc.edges.ab.style, arrowStart: 'arrow', arrowEnd: 'dot' } } } }
    expect(Object.hasOwn(connectorOf(arrows), 'startFacing')).toBe(false)
    expect(Object.hasOwn(connectorOf(arrows), 'endFacing')).toBe(false)
    expect(barFacings(arrows.edges.ab.style, arrows.nodes.a, arrows.nodes.b, connector.points)).toEqual({})
    // One end an arrowhead and the other a bar: the arrowhead is handed none, the bar its own.
    const mixed: ArchDocument = { ...doc, edges: { ab: { ...doc.edges.ab, style: { ...doc.edges.ab.style, arrowStart: 'arrow' } } } }
    expect(Object.hasOwn(connectorOf(mixed), 'startFacing')).toBe(false)
    expect(connectorOf(mixed).endFacing!.x).toBeCloseTo(INTO_THE_SIDE.x, 6)
    const other: ArchDocument = { ...doc, edges: { ab: { ...doc.edges.ab, style: { ...doc.edges.ab.style, arrowEnd: 'arrow' } } } }
    expect(Object.hasOwn(connectorOf(other), 'endFacing')).toBe(false)
    expect(connectorOf(other).startFacing!.x).toBeCloseTo(-1, 6)
  })

  it('leaves a bar that meets a side squarely as it was: the way its line arrives', () => {
    const doc = slanted()
    doc.nodes.b = { ...doc.nodes.b, kind: 'box', position: { x: 200, z: 80 } }
    const connector = connectorOf(doc)
    expect(connector.endFacing).toEqual({ x: 1, y: 0 })
    expect(connector.startFacing).toEqual({ x: -1, y: 0 })
  })

  it('is drawn in the SVG along the side of the diamond: no corner of it is under the diamond', () => {
    const doc = slanted()
    const { svg } = renderSvg(doc)
    const group = new RegExp(`<g[^>]*data-id="ab"[^>]*>(.*?)</g>`, 's').exec(svg)?.[1] ?? ''
    const paths = [...group.matchAll(/<path([^>]*)\/>/g)].map((m) => m[1])
    // The line, then the bar at its start and the bar at its end.
    expect(paths).toHaveLength(3)
    const numbers = (/\sd="([^"]+)"/.exec(paths[2])?.[1].match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number)
    const corners = [0, 2, 4, 6].map((i) => ({ x: numbers[i], y: numbers[i + 1] }))
    expect(underTheDiamond(doc, corners, OUT_OF_THE_SIDE)).toBe(0)
    // As thick as the line and as wide across as on the stage, turned to the side.
    const sides = [Math.hypot(corners[1].x - corners[0].x, corners[1].y - corners[0].y), Math.hypot(corners[2].x - corners[1].x, corners[2].y - corners[1].y)].sort((a, b) => a - b)
    expect(sides[0]).toBeCloseTo(2.5, 1)
    expect(sides[1]).toBeCloseTo(BAR, 1)
    // Square to its line, as it was drawn before, a part of it is under the diamond: the case is one that matters.
    const connector = connectorOf(doc)
    const last = connector.points[connector.points.length - 1]
    const way = lineArrives(connector)
    const square = [-1, 1].flatMap((side) => [0, 2.5].map((back) => ({ x: last.x - way.x * back - way.y * side * (BAR / 2), y: last.y - way.y * back + way.x * side * (BAR / 2) })))
    expect(underTheDiamond(doc, square, { x: -way.x, y: -way.y })).toBeGreaterThan(0)
  })

  it('is a short line along the side of the diamond on a slide', async () => {
    const doc = slanted()
    const blob = await buildPptx(doc)
    const zip = await JSZip.loadAsync(await blob.arrayBuffer())
    const slide = await zip.file('ppt/slides/slide2.xml')!.async('string')
    const objects = [...slide.matchAll(/<p:(sp|pic)>.*?<\/p:\1>/gs)].map((m) => ({ name: /<p:cNvPr id="\d+" name="([^"]*)"/.exec(m[0])?.[1] ?? '', xml: m[0] }))
    const bar = objects.find((o) => o.name === 'Alpha to Beta (end bar)')
    expect(bar).toBeDefined()
    const m = /<a:ext cx="(\d+)" cy="(\d+)"\/>/.exec(bar!.xml)
    // The line shape's box: it runs along the side of the diamond, which goes 75 across for 55 down.
    expect(Number(m![1]) / Number(m![2])).toBeCloseTo(75 / 55, 1)
  })
})

describe('a bar where its line meets the shape at a slant, in the 3D file', () => {
  it('lies along the side of the diamond: the box is turned to the side, and none of it is in the diamond', () => {
    const doc = slanted()
    const { root, dispose } = buildModel(doc, { labels: false })
    const mesh = root.getObjectByName('Alpha to Beta line') as THREE.Mesh
    expect(mesh?.isMesh).toBe(true)
    const position = mesh.geometry.getAttribute('position')
    const end = connectorOf(doc).points.at(-1)!
    // Every point of the connector's mesh more than five units from the line's end and within seven: the bar's
    // corners, which are 6.6 units either side of the end (the line itself is 1.25 units either side of its way).
    const way = lineArrives(connectorOf(doc))
    const corners: Array<{ x: number; y: number }> = []
    for (let i = 0; i < position.count; i++) {
      const p = { x: position.getX(i) / GLB_SCALE, y: position.getZ(i) / GLB_SCALE }
      const off = Math.abs((p.x - end.x) * -way.y + (p.y - end.y) * way.x)
      if (Math.hypot(p.x - end.x, p.y - end.y) < 7.2 && off > 3) corners.push(p)
    }
    expect(corners.length).toBeGreaterThanOrEqual(8)
    expect(underTheDiamond(doc, corners, OUT_OF_THE_SIDE)).toBe(0)
    // They lie along the side: none of them is further into or out of the side than the bar is thick.
    for (const corner of corners) {
      const depth = (corner.x - end.x) * INTO_THE_SIDE.x + (corner.y - end.y) * INTO_THE_SIDE.y
      expect(depth).toBeLessThan(0.01)
      expect(depth).toBeGreaterThan(-2.51)
    }
    dispose()
  })
})

/**
 * A bar whose end stands in a dent of its shape (the bite in the side of Pull request, the notch of CI pipeline):
 * it lies across the dent, back along its line, in everything that is exported, as on the stage. At the end of
 * its line the artwork would be painted over it either side of the line.
 */
describe('a bar whose end stands in a dent of its shape, in what is exported', () => {
  const EDGE = 'e_pull_request_to_ci'

  function dented(): ArchDocument {
    const doc = loadSample('ticket-to-pull-request')!
    const edge = doc.edges[EDGE]
    return { ...doc, edges: { ...doc.edges, [EDGE]: { ...edge, style: { ...edge.style, arrowStart: 'bar', arrowEnd: 'bar' } } } }
  }
  const flatOf = (doc: ArchDocument): FlatConnector => buildFlatDiagram(doc).layers.flatMap((layer) => layer.connectors).find((connector) => connector.id === EDGE)!

  /** How deep inside the shape's outline a plan point is; nought outside it. */
  function depth(node: NodeItem, p: { x: number; y: number }): number {
    const outline = nodeFootprint(node)
    const local = { x: p.x - node.position.x, z: p.y - node.position.z }
    if (!pointInOutline(outline, local)) return 0
    let off = Infinity
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i]
      const b = outline[(i + 1) % outline.length]
      const ex = b.x - a.x
      const ez = b.z - a.z
      const t = Math.max(0, Math.min(1, ((local.x - a.x) * ex + (local.z - a.z) * ez) / (ex * ex + ez * ez || 1)))
      off = Math.min(off, Math.hypot(local.x - (a.x + ex * t), local.z - (a.z + ez * t)))
    }
    return off
  }

  it('the flat picture is handed where each bar stands: back along the line, out of the dent', () => {
    const connector = flatOf(dented())
    const first = connector.points[0]
    const last = connector.points[connector.points.length - 1]
    // The connector runs east, from the bite in Pull request's side to the notch of CI pipeline.
    expect(connector.startFacing!.x).toBeCloseTo(-1, 5)
    expect(connector.startFacing!.y).toBeCloseTo(0, 5)
    expect(connector.endFacing!.x).toBeCloseTo(1, 5)
    expect(connector.endFacing!.y).toBeCloseTo(0, 5)
    const start = (connector.startFacing as { at?: { x: number; y: number } }).at!
    const end = (connector.endFacing as { at?: { x: number; y: number } }).at!
    expect(start.y).toBeCloseTo(first.y, 6)
    expect(end.y).toBeCloseTo(last.y, 6)
    expect(start.x - first.x).toBeGreaterThan(1.5)
    expect(start.x - first.x).toBeLessThan(BAR / 2)
    expect(last.x - end.x).toBeGreaterThan(1.5)
    expect(last.x - end.x).toBeLessThan(BAR / 2)
    // A bar that is at the end of its line is handed no place: the diamond's, met at a slant.
    expect(Object.hasOwn(connectorOf(slanted()).endFacing!, 'at')).toBe(false)
  })

  it('the SVG draws each bar there: no corner of it is under its shape, and the line runs on through it to the shape', () => {
    const doc = dented()
    const { svg } = renderSvg(doc)
    const group = new RegExp(`<g[^>]*data-id="${EDGE}"[^>]*>(.*?)</g>`, 's').exec(svg)?.[1] ?? ''
    const paths = [...group.matchAll(/<path([^>]*)\/>/g)].map((m) => m[1])
    expect(paths).toHaveLength(3)
    const numbersOf = (path: string) => (/\sd="([^"]+)"/.exec(path)?.[1].match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number)
    const connector = flatOf(doc)
    const ends = [connector.points[0], connector.points[connector.points.length - 1]]
    const shapes = [doc.nodes[doc.edges[EDGE].source.nodeId], doc.nodes[doc.edges[EDGE].target.nodeId]]
    for (const index of [0, 1]) {
      const numbers = numbersOf(paths[index + 1])
      const corners = [0, 2, 4, 6].map((i) => ({ x: numbers[i], y: numbers[i + 1] }))
      // 2.5 thick and as wide as on the stage.
      const xs = corners.map((c) => c.x)
      const ys = corners.map((c) => c.y)
      expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(2.5, 1)
      expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(BAR, 1)
      for (const corner of corners) expect(depth(shapes[index], corner)).toBeLessThan(0.05)
      // At the end of the line, where it was drawn before, its corners were well inside the artwork.
      const atTheEnd = corners.map((c) => ({ x: c.x + (ends[index].x - (index === 0 ? Math.min(...xs) : Math.max(...xs))), y: c.y }))
      expect(Math.max(...atTheEnd.map((c) => depth(shapes[index], c)))).toBeGreaterThan(1)
    }
    // The line itself still ends where it did: half the bar's thickness short of each shape.
    const line = numbersOf(paths[0])
    expect(line[0]).toBeCloseTo(ends[0].x + 1.25, 1)
    expect(line[line.length - 2]).toBeCloseTo(ends[1].x - 1.25, 1)
  })

  it('the slide\'s short line and the 3D file\'s box stand there too', async () => {
    const doc = dented()
    const connector = flatOf(doc)
    const start = (connector.startFacing as { at?: { x: number; y: number } }).at!
    const end = (connector.endFacing as { at?: { x: number; y: number } }).at!

    // The 3D file: the connector's mesh reaches as far across as the bar is wide only where the bars stand.
    const { root, dispose } = buildModel(doc, { labels: false })
    const source = doc.nodes[doc.edges[EDGE].source.nodeId]
    const target = doc.nodes[doc.edges[EDGE].target.nodeId]
    const mesh = root.getObjectByName(`${source.label} to ${target.label} line`) as THREE.Mesh
    expect(mesh?.isMesh).toBe(true)
    const position = mesh.geometry.getAttribute('position')
    const wide: Array<{ x: number; y: number }> = []
    for (let i = 0; i < position.count; i++) {
      const p = { x: position.getX(i) / GLB_SCALE, y: position.getZ(i) / GLB_SCALE }
      if (Math.abs(p.y - start.y) > 3) wide.push(p)
    }
    // Two boxes of eight corners: each corner is on a bar's face or 2.5 behind it, and none is in a shape.
    expect(wide.length).toBeGreaterThanOrEqual(16)
    for (const p of wide) {
      const nearStart = Math.abs(p.x - start.x) < Math.abs(p.x - end.x)
      const behind = nearStart ? p.x - start.x : end.x - p.x
      expect(behind).toBeGreaterThan(-0.01)
      expect(behind).toBeLessThan(2.51)
      expect(depth(nearStart ? source : target, p)).toBeLessThan(0.05)
    }
    dispose()

    // The slide: the two bars are upright lines, the bar's width tall, and as far apart as the two faces less the bar's thickness.
    const blob = await buildPptx(doc)
    const zip = await JSZip.loadAsync(await blob.arrayBuffer())
    const slide = await zip.file('ppt/slides/slide2.xml')!.async('string')
    const objects = [...slide.matchAll(/<p:(sp|pic)>.*?<\/p:\1>/gs)].map((m) => ({ name: /<p:cNvPr id="\d+" name="([^"]*)"/.exec(m[0])?.[1] ?? '', xml: m[0] }))
    const bars = objects.filter((o) => / \((start|end) bar\)$/.test(o.name) && o.name.startsWith(`${source.label} to ${target.label}`))
    expect(bars.map((o) => o.name.replace(/^.*\(/, '('))).toEqual(['(start bar)', '(end bar)'])
    const box = (xml: string) => {
      const off = /<a:off x="(-?\d+)" y="(-?\d+)"\/>/.exec(xml)!
      const ext = /<a:ext cx="(\d+)" cy="(\d+)"\/>/.exec(xml)!
      return { x: Number(off[1]), cx: Number(ext[1]), cy: Number(ext[2]) }
    }
    const [first, second] = bars.map((o) => box(o.xml))
    expect(first.cx).toBe(0)
    expect(second.cx).toBe(0)
    const emuPerUnit = first.cy / BAR
    expect((second.x - first.x) / emuPerUnit).toBeCloseTo(end.x - start.x - 2.5, 1)
  })
})
