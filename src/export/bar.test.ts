import JSZip from 'jszip'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { arrowSize } from '../scene/edges/look'
import { buildFlatDiagram, connectorBox } from './flat/build'
import { barWidth, headPath, headSize } from './flat/connectors'
import { flatten } from './flat/path'
import { soundEdge } from './flat/sound'
import type { FlatConnector } from './flat/types'
import { buildModel, GLB_SCALE } from './glb'
import { buildPptx } from './pptx'
import { renderSvg } from './svg'

/**
 * A bar as an end of a connector, in everything that is exported: the flat picture (SVG, and the PDF and the
 * pictures made from it), the slides and the 3D file. A bar is a short line across the end, lying against the
 * shape: as thick as the connector's line, as wide across as its arrowhead would be.
 */

const WIDTH = 4

/** Alpha and Beta side by side with `ab` straight between them, and Gamma below with `bc` round a corner. */
function drawing(): ArchDocument {
  const doc = createDocument('Bars')
  doc.settings.shapeTheme = 'classic'
  const layerId = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', layerId, kind: 'box', x: 0, z: 0, label: 'Alpha' })
  doc.nodes.b = createNode({ id: 'b', layerId, kind: 'box', x: 400, z: 0, label: 'Beta' })
  doc.nodes.c = createNode({ id: 'c', layerId, kind: 'box', x: 800, z: 300, label: 'Gamma' })
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', style: { width: WIDTH, dash: 'dashed', arrowStart: 'bar', arrowEnd: 'bar' } })
  doc.edges.bc = createEdge({ id: 'bc', source: 'b', sourceSide: 'e', target: 'c', targetSide: 'n', style: { width: WIDTH, arrowStart: 'arrow', arrowEnd: 'bar' } })
  return doc
}

/** The connector as every flat exporter is handed it. */
function flatConnector(doc: ArchDocument, id: string): FlatConnector {
  const found = buildFlatDiagram(doc).layers.flatMap((layer) => layer.connectors).find((connector) => connector.id === id)
  if (!found) throw new Error(`no connector "${id}" in the flat picture`)
  return found
}

const numbers = (d: string): number[] => (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number)

describe('a bar in the flat picture', () => {
  it('is as thick as the line and as wide across as the stage draws it, and the line stops in its middle', () => {
    expect(headSize('bar', 2.5)).toEqual({ length: 2.5, halfWidth: arrowSize(2.5).width / 2, inset: 1.25 })
    expect(headSize('bar', 2.5).halfWidth * 2).toBeCloseTo(13.2, 9)
    expect(headSize('bar', 0.25).length).toBe(0.25)
    for (const width of [0.25, 1.5, 2.5, 4, 6, 40, 200]) {
      const bar = headSize('bar', width)
      expect(bar.length, `${width}`).toBe(width)
      expect(bar.halfWidth, `${width}`).toBe(arrowSize(width).width / 2)
      expect(bar.inset, `${width}`).toBe(width / 2)
    }
  })

  it('is as wide across as the bar on the stage at every width a line can be given, and always wider than its line', () => {
    // The field takes 0.5 to 40 in steps of 0.5. The flat picture's own arrowhead is 32 across from a line of
    // 9.5 on: a bar that wide was a stub on a line of 24 and no bar at all on one of 32 or more.
    for (let width = 0.5; width <= 40; width += 0.5) {
      expect(barWidth(width), `${width}`).toBe(arrowSize(width).width)
      const bar = headSize('bar', width)
      expect(bar.halfWidth * 2, `${width}`).toBe(arrowSize(width).width)
      // Either side of its line it stands out by more than the line is wide, or by 4 units on the thinnest.
      expect(bar.halfWidth - width / 2, `${width}`).toBeGreaterThanOrEqual(Math.min(width, 4))
      expect(bar.halfWidth * 2, `${width}`).toBeGreaterThanOrEqual(headSize('arrow', width).halfWidth * 2)
    }
    expect(headSize('bar', 40).halfWidth * 2).toBeCloseTo(118.8, 9)
    expect(headSize('bar', 20).halfWidth * 2).toBeCloseTo(62.48, 9)
  })

  it('is a rectangle across the end whose far side lies at the end of the line', () => {
    const [bar] = flatten(headPath('bar', { x: 100, y: 0 }, { x: 1, y: 0 }, 2.5)!)
    expect(bar).toEqual([
      { x: 100, y: 6.6 },
      { x: 97.5, y: 6.6 },
      { x: 97.5, y: -6.6 },
      { x: 100, y: -6.6 },
    ])
    // Turned with the end: at the foot of a line that runs down the page it lies across the page.
    const [down] = flatten(headPath('bar', { x: 0, y: 100 }, { x: 0, y: 1 }, 2.5)!)
    expect(Math.max(...down.map((p) => p.y))).toBeCloseTo(100, 9)
    expect(Math.min(...down.map((p) => p.y))).toBeCloseTo(97.5, 9)
    expect(Math.max(...down.map((p) => p.x)) - Math.min(...down.map((p) => p.x))).toBeCloseTo(13.2, 9)
  })

  it('is kept by the check every exporter runs first, and an end nobody knows is still none', () => {
    const edge = drawing().edges.ab
    expect(soundEdge(edge).style).toMatchObject({ arrowStart: 'bar', arrowEnd: 'bar' })
    Object.assign(edge.style, { arrowStart: 'star' })
    expect(soundEdge(edge).style).toMatchObject({ arrowStart: 'none', arrowEnd: 'bar' })
  })

  it('is drawn in the SVG at each end that has one, filled in the colour of the line, against the shape', () => {
    const doc = drawing()
    const { svg } = renderSvg(doc)
    const connector = flatConnector(doc, 'ab')
    expect([connector.startHead, connector.endHead]).toEqual(['bar', 'bar'])
    const group = new RegExp(`<g[^>]*data-id="ab"[^>]*>(.*?)</g>`, 's').exec(svg)?.[1] ?? ''
    const paths = [...group.matchAll(/<path([^>]*)\/>/g)].map((m) => m[1])
    // The line, then the bar at its start and the bar at its end.
    expect(paths).toHaveLength(3)
    const [line, ...bars] = paths
    expect(line).toContain('fill="none"')
    const stroke = /stroke="([^"]+)"/.exec(line)?.[1]
    const size = headSize('bar', WIDTH)
    const first = connector.points[0]
    const last = connector.points[connector.points.length - 1]
    const ends = [first, last]
    bars.forEach((bar, i) => {
      expect(bar).toContain(`fill="${stroke}"`)
      expect(bar).not.toContain('stroke=')
      const d = numbers(/ d="([^"]+)"/.exec(bar)![1])
      expect(d).toHaveLength(8)
      const xs = [d[0], d[2], d[4], d[6]]
      const ys = [d[1], d[3], d[5], d[7]]
      // The connector runs along the page here: the bar is as thick as the line along it and an arrowhead's width across.
      expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(WIDTH, 1)
      expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(size.halfWidth * 2, 1)
      // One of its long sides is the shape's outline, where the connector ends.
      expect(xs.some((x) => Math.abs(x - ends[i].x) < 0.02)).toBe(true)
      expect((Math.max(...ys) + Math.min(...ys)) / 2).toBeCloseTo(ends[i].y, 1)
    })
    // The line itself stops inside each bar: half a line's width short of each end.
    const along = numbers(/ d="([^"]+)"/.exec(line)![1])
    expect(Math.min(along[0], along[along.length - 2])).toBeCloseTo(Math.min(first.x, last.x) + WIDTH / 2, 1)
    expect(Math.max(along[0], along[along.length - 2])).toBeCloseTo(Math.max(first.x, last.x) - WIDTH / 2, 1)
  })

  it('leaves the connector where it ran, and counts in the room the connector takes on the page', () => {
    const plain = drawing()
    plain.edges.ab.style.arrowStart = 'none'
    plain.edges.ab.style.arrowEnd = 'none'
    const barred = flatConnector(drawing(), 'ab')
    const bare = flatConnector(plain, 'ab')
    expect(barred.points).toEqual(bare.points)
    const withBars = connectorBox(barred)
    const without = connectorBox(bare)
    expect(withBars.maxY - withBars.minY).toBeCloseTo(headSize('bar', WIDTH).halfWidth * 2, 9)
    expect(without.maxY - without.minY).toBeCloseTo(WIDTH, 9)
  })
})

describe('a bar on a slide', () => {
  interface Obj {
    name: string
    xml: string
  }
  const EMU = 914400

  async function diagramSlide(doc: ArchDocument): Promise<Obj[]> {
    const blob = await buildPptx(doc)
    const zip = await JSZip.loadAsync(await blob.arrayBuffer())
    const slide = await zip.file('ppt/slides/slide2.xml')!.async('string')
    return [...slide.matchAll(/<p:(sp|pic)>.*?<\/p:\1>/gs)].map((m) => ({ name: /<p:cNvPr id="\d+" name="([^"]*)"/.exec(m[0])?.[1] ?? '', xml: m[0] }))
  }
  const frame = (xml: string) => {
    const m = /<a:xfrm([^>]*)>\s*<a:off x="(-?\d+)" y="(-?\d+)"\/>\s*<a:ext cx="(\d+)" cy="(\d+)"\/>/.exec(xml)
    if (!m) throw new Error('No frame')
    return { x: Number(m[2]), y: Number(m[3]), cx: Number(m[4]), cy: Number(m[5]) }
  }

  it('is a short solid line of its own across the end, as wide as the picture draws it: PowerPoint has no such line end', async () => {
    const doc = drawing()
    const objects = await diagramSlide(doc)
    const names = objects.map((o) => o.name)
    expect(names.filter((name) => name.startsWith('Alpha to Beta'))).toEqual(['Alpha to Beta', 'Alpha to Beta (start bar)', 'Alpha to Beta (end bar)'])
    const line = objects.find((o) => o.name === 'Alpha to Beta')!
    // The connector's own line carries no line end of PowerPoint's, and keeps its dashes.
    expect(line.xml).not.toMatch(/<a:(head|tail)End type="(triangle|oval|arrow|stealth|diamond)"/)
    expect(line.xml).toContain('<a:prstDash val="dash"/>')
    const length = frame(line.xml).cx
    const flat = flatConnector(doc, 'ab')
    const units = Math.abs(flat.points[flat.points.length - 1].x - flat.points[0].x)
    const perUnit = length / units
    const size = headSize('bar', WIDTH)
    for (const which of ['start', 'end'] as const) {
      const bar = objects.find((o) => o.name === `Alpha to Beta (${which} bar)`)!
      expect(bar.xml).toContain('<a:prstGeom prst="line">')
      expect(bar.xml).not.toContain('<a:prstDash val="dash"/>')
      expect(bar.xml).not.toMatch(/<a:(head|tail)End type="(triangle|oval|arrow|stealth|diamond)"/)
      // As thick as the connector's line and in its colour.
      expect(/<a:ln w="(\d+)"/.exec(bar.xml)?.[1]).toBe(/<a:ln w="(\d+)"/.exec(line.xml)?.[1])
      expect(/<a:srgbClr val="([0-9A-F]+)"/.exec(bar.xml)?.[1]).toBe(/<a:srgbClr val="([0-9A-F]+)"/.exec(line.xml)?.[1])
      const box = frame(bar.xml)
      // Straight across a line that runs along the slide: no width of its own, an arrowhead's width high.
      expect(box.cx).toBeLessThan(EMU / 1000)
      expect(box.cy / perUnit).toBeCloseTo(size.halfWidth * 2, 0)
      // Its middle line lies half a line's width inside the end it stands at.
      const end = which === 'start' ? frame(line.xml).x : frame(line.xml).x + length
      expect(Math.abs(box.x - end) / perUnit).toBeCloseTo(WIDTH / 2, 0)
      expect((box.y + box.cy / 2 - frame(line.xml).y) / perUnit).toBeCloseTo(0, 0)
    }
  })

  it('stands at the end of a connector that turns a corner, beside an arrowhead that PowerPoint draws at the other end', async () => {
    const objects = await diagramSlide(drawing())
    const names = objects.map((o) => o.name).filter((name) => name.startsWith('Beta to Gamma'))
    // The arrowhead rides on a short line of its own, as before; the bar needs none: it is a line itself.
    expect(names).toEqual(['Beta to Gamma (start)', 'Beta to Gamma', 'Beta to Gamma (end bar)'])
    expect(objects.find((o) => o.name === 'Beta to Gamma (start)')!.xml).toContain('<a:headEnd type="triangle"/>')
    const bar = frame(objects.find((o) => o.name === 'Beta to Gamma (end bar)')!.xml)
    // The connector comes down onto Gamma's north side: the bar lies along that side.
    expect(bar.cy).toBeLessThan(EMU / 1000)
    expect(bar.cx).toBeGreaterThan(0)
  })
})

describe('a bar in the 3D file', () => {
  it('is a box across the end of the connector, in one sound mesh with its line', () => {
    const { root, dispose } = buildModel(drawing(), { labels: false })
    const mesh = root.getObjectByName('Alpha to Beta line') as THREE.Mesh
    expect(mesh?.isMesh).toBe(true)
    const position = mesh.geometry.getAttribute('position')
    const normal = mesh.geometry.getAttribute('normal')
    expect(normal.count).toBe(position.count)
    for (let i = 0; i < position.count; i++) {
      expect(Number.isFinite(position.getX(i) + position.getY(i) + position.getZ(i))).toBe(true)
      expect(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i))).toBeCloseTo(1, 3)
    }
    mesh.geometry.computeBoundingBox()
    const size = mesh.geometry.boundingBox!.getSize(new THREE.Vector3())
    // Across the connector the mesh is as wide as the bars, which are as wide as the line's arrowhead would be.
    expect(size.z).toBeCloseTo(arrowSize(WIDTH).width * GLB_SCALE, 5)
    // Along it the mesh ends where the connector ends: a bar lies against its shape and does not reach into it.
    const flat = flatConnector(drawing(), 'ab')
    expect(size.x).toBeCloseTo(Math.abs(flat.points[flat.points.length - 1].x - flat.points[0].x) * GLB_SCALE, 4)
    // No taller than the line: lying on a layer a bar is as thick as its line.
    expect(size.y).toBeCloseTo(WIDTH * GLB_SCALE, 4)
    dispose()
  })
})
