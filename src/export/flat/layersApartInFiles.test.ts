import { beforeEach, describe, expect, it } from 'vitest'
import { newSubDiagram, contentOf } from '../../model/diagrams'
import { BAKERY_LAYERS, bakeryMovedApart, bakeryStack } from '../../model/testing/bakeryStack'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { exportDiagram } from '../index'
import { buildPptx } from '../pptx'
import { renderSvg } from '../svg'
import { buildFlatDiagram } from './build'
import type { FlatDiagram } from './types'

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
  useUI.setState({ phaseHolds: null })
})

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

  it('is the SVG and the slide of a drawing whose layers were moved by hand', async () => {
    const moved = bakeryMovedApart()
    expect(renderSvg({ ...bakeryStack(), id: 'bakery' }).svg).toBe(renderSvg({ ...moved, id: 'bakery' }).svg)
    const slide = async (doc: ArchDocument): Promise<string> => {
      const { default: JSZip } = await import('jszip')
      const zip = await JSZip.loadAsync(await (await buildPptx(doc)).arrayBuffer())
      return zip.file('ppt/slides/slide2.xml')!.async('string')
    }
    expect(await slide(bakeryStack())).toBe(await slide(moved))
    expect(await slide(bakeryStack())).not.toBe(await slide(bakeryStack(false)))
  })
})

describe('a flat file that the app saves', () => {
  it('has the layers apart, and the drawing that is open stays as it is', async () => {
    useDoc.getState().setDocument(bakeryStack())
    const open = useDoc.getState().doc
    const apart = await svgOf()
    expect(useDoc.getState().doc).toBe(open)
    useDoc.getState().setDocument(bakeryMovedApart())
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
