import { describe, expect, it, vi } from 'vitest'
import { getRoutes } from '../../geometry/routing'
import type { Flowing } from '../../hoverFlow/flowing'
import { drawing, wire } from '../../model/testing/drawing'
import type { ArchDocument } from '../../model/types'
import { flowLines, spaceDots } from './dots'
import { ROOM } from './figures'
import { cameraAbove, connectorsCounted, HEIGHT, hubOfTwelve, hubWithBands, stageOf } from './testing'

/*
 * What the dots cost on a large drawing, counted: how often the connectors of the drawing are walked, how many
 * lists are made and what the mesh reads, through 120 frames. The routes are handed in: nothing is routed here.
 */

// Every reading of the Sankeys of a drawing is counted; the answer is the real one.
const sankeys = vi.hoisted(() => ({ read: 0 }))
vi.mock('../../model/sankey', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../model/sankey')>()
  const readSankeys: typeof real.readSankeys = (content) => {
    sankeys.read++
    return real.readSankeys(content)
  }
  return { ...real, readSankeys }
})

const ZOOM = 4
const hub: Flowing = { of: { shape: 'hub' }, since: 1000, travel: true }

/** What 120 frames with the card of "hub" up cost on a drawing, and how often a second list walks its connectors. */
function costOf(drawn: ArchDocument, routes: ReturnType<typeof getRoutes>) {
  const { doc, count } = connectorsCounted(drawn)
  const { dots, flow, read, seen } = stageOf(doc, routes)
  const camera = cameraAbove(ZOOM)
  for (let frame = 0; frame < 120; frame++) {
    seen.now += 16
    dots.frame(hub, camera, HEIGHT)
  }
  const cost = { walks: count.walks, connectorsRead: count.read, lists: flow.lists, connectors: flow.connectors, dots: flow.dots, asked: flow.asked, read: { ...read } }
  // The picture of a run changed: a second list of the same drawing.
  seen.picture++
  dots.frame(hub, camera, HEIGHT)
  return { ...cost, walksOfASecondList: count.walks - cost.walks }
}

describe('what the dots cost on a large drawing', () => {
  it('5,000 connectors of which the shape of the card has twelve that carry: through 120 frames one list is made; a list walks the connectors once, the first of a drawing once more for what each connector is, and nothing else grows with the others', () => {
    const routes = getRoutes(hubOfTwelve())
    const few = costOf(hubOfTwelve(), routes)
    const many = costOf(hubOfTwelve(5000), routes)

    expect(Object.keys(hubOfTwelve(5000).edges)).toHaveLength(5000)
    expect(many).toMatchObject({ lists: 1, walks: 2, walksOfASecondList: 1, connectors: 12, asked: 120, read: { onStage: 1 } })
    expect({ ...many, connectorsRead: 0 }).toEqual({ ...few, connectorsRead: 0 })
    // Each walk reads each of the other connectors once.
    expect(many.connectorsRead - few.connectorsRead).toBe(many.walks * (5000 - 12))
  })

  it('5,000 connectors of which some are the bands of a bar that has the card up: a list reads the Sankeys once, in one more walk of the connectors however many bands the bar has, and its twelve plain connectors alone get dots', () => {
    const plain = getRoutes(hubOfTwelve())
    /** What the card of "hub" costs where so many of the 5,000 connectors are its bands, each handed a route to be drawn on. */
    const costWith = (bands: number) => {
      const drawn = hubWithBands(5000, bands)
      const routes = new Map(Object.keys(drawn.edges).map((id) => [id, plain.get(id) ?? plain.get('out:takes0')!]))
      sankeys.read = 0
      return { ...costOf(drawn, routes), connectorsOfDrawing: Object.keys(drawn.edges).length, sankeysRead: sankeys.read }
    }
    const few = costWith(3)
    const many = costWith(300)

    // Two lists were made, the second when the picture of a run changed: one reading each.
    expect(many).toMatchObject({ connectorsOfDrawing: 5000, lists: 1, walks: 3, walksOfASecondList: 2, connectors: 12, asked: 120, sankeysRead: 2 })
    expect({ ...many, connectorsRead: 0 }).toEqual({ ...few, connectorsRead: 0 })
  })

  it('one shape with 5,000 connectors that all carry: the dots stop at the room of the mesh, the first connectors of the document get theirs and the rest get none', () => {
    const wires = Array.from({ length: 5000 }, (_, at) => wire(`out:${at}`, 'hub', 'takes'))
    const one = drawing(['hub', 'takes'], [wires[0]])
    const route = getRoutes(one).get(wires[0].id)!
    const routes = new Map(wires.map((each) => [each.id, route]))
    const drawn = drawing(['hub', 'takes'], wires)
    const { dots: single } = stageOf(one, routes)
    const { dots, flow } = stageOf(drawn, routes)
    const camera = cameraAbove(ZOOM)

    single.frame(hub, camera, HEIGHT)
    for (let frame = 0; frame < 120; frame++) dots.frame(hub, camera, HEIGHT)

    const aLine = single.mesh.count
    expect(aLine).toBeGreaterThan(0)
    expect(flow.connectors).toBe(Math.floor(ROOM / aLine))
    expect(dots.mesh.count).toBeLessThanOrEqual(ROOM)
    expect(flow.dots).toBeLessThanOrEqual(ROOM)
    expect(flow.lists).toBe(1)
    // Which connectors: the first of the document, as the list has them.
    const lines = flowLines(drawn, 'hub', routes, () => true, () => false)
    spaceDots(lines, () => 1 / ZOOM, true)
    const withDots = lines.filter((line) => line.slots > 0).map((line) => line.id)
    expect(withDots).toEqual(wires.slice(0, flow.connectors).map((each) => each.id))
  })
})
