import { describe, expect, it } from 'vitest'
import { checkDocument } from '../../api/check'
import { CLASSIC_THEME } from '../../art/registry'
import { cableOf } from '../../geometry/bundles'
import { getRoutes, laysCable } from '../../geometry/routing'
import { SHIPPED_PACKS } from '../../model/defaults'
import { footprintBounds } from '../../model/geometry'
import { saysNoWork } from '../../model/saysNoWork'
import type { ArchDocument, NodeItem } from '../../model/types'
import { loadSample, SAMPLES } from '../index'
import { captionRect } from '../quality'
import { themesUnderTest } from '../testThemes'
import { movingToTheCloud } from './move'

const doc = (theme: string = CLASSIC_THEME): ArchDocument => movingToTheCloud(theme)

/** The same drawing as its file would be without the setting. */
function withoutTheSetting(drawing: ArchDocument): ArchDocument {
  const { bundles: _said, ...settings } = drawing.settings
  return { ...drawing, settings }
}

const zones = (drawing: ArchDocument): NodeItem[] => Object.values(drawing.nodes).filter((node) => node.kind === 'zone')
const packOf = (node: NodeItem): string | undefined => SHIPPED_PACKS.find((pack) => pack.shapes.some((shape) => shape.id === node.concept))?.id
const named = (drawing: ArchDocument, label: string): NodeItem => Object.values(drawing.nodes).find((node) => node.label === label)!

/** The names of the two shapes that a connector joins, as "from > to". */
function joins(drawing: ArchDocument, edgeId: string): string {
  const edge = drawing.edges[edgeId]
  return `${drawing.nodes[edge.source.nodeId].label} > ${drawing.nodes[edge.target.nodeId].label}`
}

/** The connectors that run in a bundle, each as "from > to", in the order of the drawing. */
function strands(drawing: ArchDocument): string[] {
  const routes = getRoutes(drawing)
  return Object.keys(drawing.edges).filter((id) => cableOf(routes.get(id)!)).map((id) => joins(drawing, id))
}

const COPIES = ['Old rentals > New rentals', 'Old dock events > New dock events', 'Old audit log > New audit log']

describe('a bike share moves to the cloud', () => {
  it('is named for what it shows and says nothing of how work runs: it has no scenario of its own', () => {
    const drawing = doc()
    expect(drawing.name).toBe('A bike share moves to the cloud')
    expect(saysNoWork(drawing)).toBe(true)
    expect(drawing.factory).toBeUndefined()
  })

  it('stands among the cloud examples, after the booking site that grows there, and opens in the flat view', () => {
    const cloud = SAMPLES.filter((sample) => sample.category === 'cloud').map((sample) => sample.id)
    expect(cloud).toEqual(['one-server-to-two-regions', 'moving-to-the-cloud', 'booking-site-in-layers'])
    expect(SAMPLES.find((sample) => sample.id === 'moving-to-the-cloud')).toMatchObject({ name: 'A bike share moves to the cloud', opens: { mode: '2d' } })
  })

  it('draws two zones on one layer, a site of the pack Network and an account of the pack Cloud, each with the booking site and the three stores in the rows of their likes', () => {
    const drawing = doc()
    expect(drawing.layers.map((layer) => layer.name)).toEqual(['The move'])
    expect(zones(drawing).map((zone) => [zone.label, zone.concept, packOf(zone)])).toEqual([
      ['Old data centre', 'net-site', 'network'],
      ['Cloud account', 'cloud-account', 'cloud'],
    ])
    for (const what of ['booking site', 'rentals', 'dock events', 'audit log']) {
      const [old, like] = [named(drawing, `Old ${what}`), named(drawing, `New ${what}`)]
      expect([like.concept, like.position.z, packOf(like)], what).toEqual([old.concept, old.position.z, 'architecture'])
      expect(old.position.x, what).toBeLessThan(like.position.x)
    }
    expect(Object.keys(drawing.nodes)).toHaveLength(10)
    expect([drawing.views, Object.keys(drawing.diagrams ?? {})]).toEqual([[], []])
  })

  it('names every shape on one line under it in the icon set that it opens in: no name is deeper than another', () => {
    const drawing = loadSample('moving-to-the-cloud')!
    const shapes = Object.values(drawing.nodes).filter((node) => node.kind !== 'zone')
    const deep = shapes.map((node) => {
      const caption = captionRect(node)
      return caption ? Math.round(caption.maxZ - caption.minZ) : 0
    })
    expect(deep.every((depth) => depth > 0 && depth === deep[0]), `${shapes.map((node, i) => `${node.label} ${deep[i]}`).join(', ')}`).toBe(true)
  })

  it('keeps the two zones further apart than the three stores are spread: the room a bundle needs', () => {
    const drawing = doc()
    const [old, cloud] = zones(drawing).map(footprintBounds)
    const rows = ['Old rentals', 'Old audit log'].map((label) => named(drawing, label).position.z)
    expect(cloud.minX - old.maxX).toBeGreaterThan(rows[1] - rows[0])
  })

  it('says the setting, alone of all the examples', () => {
    expect(doc().settings.bundles).toBe(true)
    expect(SAMPLES.filter((sample) => loadSample(sample.id)?.settings.bundles !== undefined).map((sample) => sample.id)).toEqual(['moving-to-the-cloud'])
  })

  it.each(themesUnderTest())('opens with one bundle of the three copies in the %s theme: the dashed line of the riders runs alone', (theme) => {
    const drawing = doc(theme)
    expect(laysCable(drawing)).toBe(true)
    expect(strands(drawing)).toEqual(COPIES)
    const routes = getRoutes(drawing)
    expect(new Set(Object.keys(drawing.edges).flatMap((id) => cableOf(routes.get(id)!)?.seed ?? [])).size).toBe(1)
    const alone = Object.keys(drawing.edges).filter((id) => !cableOf(routes.get(id)!))
    expect(alone.map((id) => [joins(drawing, id), drawing.edges[id].style.dash])).toEqual([['Old booking site > New booking site', 'dashed']])
  })

  it('without the setting lays nothing: every connector has the line that the router draws, and the dashed one has it either way', () => {
    const drawing = doc()
    const plain = withoutTheSetting(drawing)
    expect(laysCable(plain)).toBe(false)
    expect(strands(plain)).toEqual([])
    const riders = Object.keys(drawing.edges).find((id) => drawing.edges[id].style.dash === 'dashed')!
    expect(getRoutes(drawing).get(riders)!.samples).toEqual(getRoutes(plain).get(riders)!.samples)
  })

  it('the check of the drawing finds the same with the setting and without it: nothing', () => {
    const drawing = doc()
    expect(checkDocument(drawing)).toEqual([])
    expect(checkDocument(withoutTheSetting(drawing))).toEqual([])
  })
})
