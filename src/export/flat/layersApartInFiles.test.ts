import { beforeEach, describe, expect, it } from 'vitest'
import { newSubDiagram, contentOf } from '../../model/diagrams'
import { BAKERY_LAYERS, bakeryMovedApart, bakeryStack } from '../../model/testing/bakeryStack'
import type { ArchDocument, ID } from '../../model/types'
import { keepLayerNames } from '../../scene/stage/sheets/nameTabs'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { exportDiagram } from '../index'
import { buildPptx } from '../pptx'
import { renderSvg } from '../svg'
import { buildFlatDiagram } from './build'
import { readableParts } from './parts'
import type { FlatDiagram, FlatLabel } from './types'

/** From where to where down the page the shapes of each layer reach, the top layer first. */
function reaches(flat: FlatDiagram): Array<readonly [layer: ID, from: number, to: number]> {
  return [...flat.layers].reverse().map(({ id, shapes }) => [id, Math.min(...shapes.map((s) => s.cy - s.height / 2)), Math.max(...shapes.map((s) => s.cy + s.height / 2))] as const)
}

const APART = [['Shop', -60, 260], ['Kitchen', 380, 700], ['Stores', 820, 1140]]
const OVER_ONE_ANOTHER = BAKERY_LAYERS.map((layer) => [layer, -60, 260]).reverse()

/** How high the page of an SVG is. */
const height = (svg: string): number => Number(/viewBox="\S+ \S+ \S+ (\S+)"/.exec(svg)?.[1])

const svgOf = async (options: Record<string, unknown> = {}): Promise<string> => (await exportDiagram('svg', { embedFont: false, ...options })).blob.text()

beforeEach(() => {
  keepLayerNames(true)
  useUI.setState({ phaseHolds: null })
})

/** The drawing without its connectors: between layers laid apart they are given more room than between shapes moved by hand. */
const bare = (doc: ArchDocument): ArchDocument => ({ ...doc, edges: {} })

describe('a flat file of a drawing whose layers lie apart in the flat view', () => {
  it('has each layer below the one above it, and one of a drawing that does not say so has them over one another', () => {
    expect(reaches(buildFlatDiagram(bakeryStack()))).toEqual(APART)
    expect(reaches(buildFlatDiagram(bakeryStack(false)))).toEqual(OVER_ONE_ANOTHER)
  })

  it('has connectors between two layers that run from the edge of one shape to the edge of the other', () => {
    const flat = buildFlatDiagram(bakeryStack())
    const joins = flat.layers.flatMap((layer) => layer.connectors)
    expect(joins).toHaveLength(8)
    expect(joins.every((join) => join.crossLayer && !join.upright)).toBe(true)
    const shapes = new Map(flat.layers.flatMap((layer) => layer.shapes.map((shape) => [shape.id, shape] as const)))
    for (const join of joins) {
      for (const [at, id] of [[join.points[0], join.sourceId], [join.points[join.points.length - 1], join.targetId]] as const) {
        const shape = shapes.get(id)!
        expect(Math.abs(at.x - shape.cx)).toBeLessThanOrEqual(shape.width / 2 + 12)
        expect(Math.abs(at.y - shape.cy)).toBeLessThanOrEqual(shape.height / 2 + 12)
      }
    }
  })

  it('of one layer alone is the file of today', () => {
    const [off, on] = [bakeryStack(false), bakeryStack()].map((doc) => renderSvg({ ...doc, id: 'bakery' }, { layerIds: ['Stores'] }).svg)
    expect(on).toBe(off)
  })

  it('is the same file once the setting is taken out again', () => {
    const doc = { ...bakeryStack(), id: 'bakery' }
    const { layersApart: _, ...settings } = doc.settings
    expect(renderSvg({ ...doc, settings }).svg).toBe(renderSvg({ ...bakeryStack(false), id: 'bakery' }).svg)
  })

  it('is, but for the names of its layers and the ways of its connectors, the SVG and the slide of a drawing whose layers were moved by hand', async () => {
    keepLayerNames(false)
    const [laid, moved] = [bakeryStack(), bakeryMovedApart()].map(bare)
    expect(renderSvg({ ...laid, id: 'bakery' }).svg).toBe(renderSvg({ ...moved, id: 'bakery' }).svg)
    const slide = async (doc: ArchDocument): Promise<string> => {
      const { default: JSZip } = await import('jszip')
      const zip = await JSZip.loadAsync(await (await buildPptx(doc)).arrayBuffer())
      return zip.file('ppt/slides/slide2.xml')!.async('string')
    }
    expect(await slide(laid)).toBe(await slide(moved))
    expect(await slide(laid)).not.toBe(await slide(bare(bakeryStack(false))))
  })
})

describe('a flat file that the app saves', () => {
  it('has the layers apart, and the drawing that is open stays as it is', async () => {
    keepLayerNames(false)
    useDoc.getState().setDocument(bare(bakeryStack()))
    const open = useDoc.getState().doc
    const apart = await svgOf()
    expect(useDoc.getState().doc).toBe(open)
    useDoc.getState().setDocument(bare(bakeryMovedApart()))
    expect(apart).toBe(await svgOf())
  })

  it('as of a phase has each layer where every other phase has it', async () => {
    const doc = bakeryStack()
    doc.phases = [{ id: 'now', name: 'Now' }, { id: 'summer', name: 'Summer' }]
    doc.nodes.Shop4.later = [{ from: 'summer', position: { x: 300, z: 600 } }]
    useDoc.getState().setDocument(doc)
    const heights: number[] = []
    for (const phase of ['now', 'summer']) {
      useUI.setState({ phaseHolds: { phase, shapes: [], gone: [] } })
      heights.push(height(await svgOf()))
    }
    expect(heights[0]).toBe(heights[1])
  })

  it('has the layers of a diagram inside a shape apart too', () => {
    const doc = bakeryStack()
    doc.nodes.Shop1.explodesTo = 'inside'
    doc.diagrams = { inside: { ...newSubDiagram('Oven', 'inside'), ...contentOf(bakeryStack(false)) } }
    const inside: ArchDocument = { ...doc, ...contentOf(doc.diagrams.inside), openDiagramId: 'inside', trail: [{ ...contentOf(doc), diagramId: null, viaNodeId: 'Shop1' }] }
    expect(reaches(buildFlatDiagram(inside))).toEqual(APART)
  })
})

describe('the names of the layers in a flat file that lays them apart', () => {
  /** The names of the rows from the top, each with where it begins and ends across the page. */
  const names = (flat: FlatDiagram): FlatLabel[] => [...flat.layers].reverse().flatMap(({ rowName }) => rowName ?? [])
  const leftOfAll = (flat: FlatDiagram): number => Math.min(...flat.layers.flatMap(({ shapes, connectors }) => [...shapes.map((shape) => shape.cx - shape.width / 2), ...connectors.flatMap(({ points }) => points.map(({ x }) => x))]))

  it('stand left of all that is drawn, inside the page, each level with its row', () => {
    const flat = buildFlatDiagram(bakeryStack())
    expect(names(flat).map(({ text, y }) => [text, y])).toEqual([['Shop', 100], ['Kitchen', 540], ['Stores', 980]])
    for (const name of names(flat)) {
      expect(name.x + name.width).toBeLessThan(leftOfAll(flat))
      expect(name.x).toBeGreaterThanOrEqual(flat.bounds.x)
    }
  })

  it('are written in the SVG and on the slide as they are, whatever they hold', async () => {
    const doc = bakeryStack()
    doc.layers[1].name = 'Kitchen <&> "oven"'
    const { svg } = renderSvg(doc)
    expect(svg.match(/data-row-name="[^"]*"/g)).toHaveLength(3)
    expect(svg).toContain('Kitchen &lt;&amp;&gt;')
    const { default: JSZip } = await import('jszip')
    const slide = await (await JSZip.loadAsync(await (await buildPptx(doc)).arrayBuffer())).file('ppt/slides/slide2.xml')!.async('string')
    expect(slide).toContain('Layer: Kitchen &lt;&amp;&gt;')
  })

  it('are left out where the layers lie as their shapes stand, on a page of one layer, and by the choice of the person', () => {
    expect(names(buildFlatDiagram(bakeryStack(false)))).toEqual([])
    expect(names(buildFlatDiagram(bakeryStack(), { layerIds: ['Shop'] }))).toEqual([])
    keepLayerNames(false)
    expect(names(buildFlatDiagram(bakeryStack()))).toEqual([])
  })

  it('stand beside what a part of a large diagram shows of their row, inside the page of the part', () => {
    const doc = bakeryStack()
    for (const [id, shape] of Object.entries(doc.nodes)) for (let copy = 1; copy < 12; copy++) doc.nodes[`${id}-${copy}`] = { ...structuredClone(shape), id: `${id}-${copy}`, position: { x: shape.position.x + copy * 600, z: shape.position.z } }
    const parts = readableParts(buildFlatDiagram(doc), { width: 720, height: 400 }, 0.5)
    expect(parts.length).toBeGreaterThan(2)
    for (const part of parts) {
      for (const layer of part.layers) {
        const [left, right] = [Math.min(...layer.shapes.map((s) => s.cx - s.width / 2)), part.bounds.x]
        expect(layer.rowName === undefined).toBe(layer.shapes.length === 0)
        if (!layer.rowName) continue
        expect(layer.rowName.x).toBeGreaterThanOrEqual(right)
        expect(layer.rowName.x + layer.rowName.width).toBeLessThan(left)
      }
    }
  })

  it('are as large as they are read where a large drawing is looked at whole', () => {
    const doc = bakeryStack()
    doc.nodes.Shop2.position.x = 6000
    const [small, large] = [bakeryStack(), doc].map((one) => names(buildFlatDiagram(one))[0].fontSize)
    expect(small).toBeLessThan(18)
    expect(large).toBeGreaterThan(60)
  })
})
