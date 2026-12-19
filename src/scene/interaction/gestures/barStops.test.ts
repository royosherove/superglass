import { beforeEach, describe, expect, it } from 'vitest'
import { sankeyLaid } from '../../../geometry/sankeyLaid'
import { withSankeysSettled } from '../../../geometry/sankeySettle'
import { moved, opened } from '../../../geometry/testing/sankeys'
import { createNode } from '../../../model/defaults'
import { budget } from '../../../model/testing/sankeys'
import type { ArchDocument, Vec2 } from '../../../model/types'
import { barStopsOf, type BarStops } from './barStops'

/** The stops of one bar of a Sankey under a drag: how far it goes of each step, and what is said. */

/** The budget as it lies once it is opened: the grid at 20, so the lane of a column is 10 wide each way. */
let was: ArchDocument
let said: string[]
let stops: BarStops
const stopsOf = (ids: string[]): BarStops | null => barStopsOf(was, ids, (sentence) => said.push(sentence))
const at = (bar: string): Vec2 => was.nodes[bar].position
/** The drawing once the hand lets go of Spending after a step. */
const letGo = (step: Vec2): ArchDocument => withSankeysSettled(was, moved(was, ['Spending'], step), true)

beforeEach(() => {
  was = opened(budget())
  said = []
  stops = stopsOf(['Spending'])!
})

describe('the stops of a bar under a drag', () => {
  it('are those of one bar of a Sankey: none for other shapes, and none for several bars', () => {
    const plain = createNode({ layerId: was.layers[0].id })
    was = { ...was, nodes: { ...was.nodes, [plain.id]: plain } }
    expect(stopsOf([plain.id])).toBeNull()
    expect(stopsOf(['Spending', 'Fun'])).toBeNull()
    expect(stopsOf([plain.id, 'Spending'])).not.toBeNull()
  })

  it('give a free step as it was asked, and say nothing', () => {
    const asked = { x: -100, z: -60 }
    expect(stops.step(asked)).toBe(asked)
    stops.dropped()
    expect(said).toEqual([])
  })

  it('stop the bar clear of the bar that feeds it and say so once, however long the hand pulls', () => {
    const band = sankeyLaid(was, 'sk1')!.layout.bands.get('e-Budget-Spending')!
    const level = band.from.z - band.to.z
    expect(stops.step({ x: -300, z: level })).toEqual({ x: -252, z: level })
    expect(stops.step({ x: -400, z: level })).toEqual({ x: -252, z: level })
    expect(stops.step({ x: -100, z: level })).toEqual({ x: -100, z: level })
    expect(stops.step({ x: -300, z: level })).toEqual({ x: -252, z: level })
    expect(said).toEqual(['“Budget” feeds “Spending”: it stays left of it.'])
  })

  it('stop the bar where its band would be drawn thinner, and say the band by its other bar and its amount', () => {
    expect(stops.step({ x: -252, z: -30 })).toEqual({ x: -252, z: -30 })
    const given = stops.step({ x: -252, z: 300 })
    expect(given.x).toBe(-252)
    expect(given.z).toBeGreaterThan(-30)
    expect(given.z).toBeLessThan(300)
    expect(said).toEqual(['Further and the band from “Budget” would be drawn thinner than 5.'])
  })

  it('keep the bar beside a bar that it is asked over, and say so when the hand lets go there', () => {
    const onTravel = { x: at('Travel').x - at('Spending').x, z: at('Travel').z - at('Spending').z }
    expect(stops.step({ x: onTravel.x - 100, z: onTravel.z })).toEqual({ x: onTravel.x - 100, z: onTravel.z })
    const given = stops.step({ x: onTravel.x - 12, z: onTravel.z })
    expect(given).toEqual({ x: onTravel.x - 24, z: onTravel.z })
    expect(said).toEqual([])
    stops.dropped()
    expect(said).toEqual(['“Spending” was put beside “Travel”.'])
    expect(letGo(given).sankeys!.sk1.hand).toEqual({ Spending: given })
  })

  it('say nothing of a bar beside which the hand did not let go', () => {
    const onTravel = { x: at('Travel').x - at('Spending').x, z: at('Travel').z - at('Spending').z }
    stops.step({ x: onTravel.x - 100, z: onTravel.z })
    stops.step({ x: onTravel.x - 12, z: onTravel.z })
    stops.step({ x: onTravel.x - 100, z: onTravel.z })
    stops.dropped()
    expect(said).toEqual([])
  })

  it('in the lane of its column keep the bar to the column before a neighbour, and let it go past the middle of one', () => {
    const fun = was.nodes.Fun
    // Onto Fun by a third of it: the bar stays 8 from Fun in its column, and does not leave it sideways.
    expect(stops.step({ x: 0, z: -30 })).toEqual({ x: 0, z: fun.position.z + fun.size.depth / 2 + 8 + was.nodes.Spending.size.depth / 2 - at('Spending').z })
    // Past the middle of Fun it goes where it is asked: let go there, it changes places with Fun.
    const past = { x: 0, z: fun.position.z - at('Spending').z - 5 }
    expect(stops.step(past)).toBe(past)
    const after = letGo(past)
    expect(after.nodes.Spending.position.z).toBeLessThan(after.nodes.Fun.position.z)
    expect(after.sankeys!.sk1.hand).toBeUndefined()
  })

  it('give no step at which the bar does not stay once the hand lets go', () => {
    for (let x = -700; x <= 700; x += 53) {
      for (let z = -900; z <= 500; z += 47) {
        const given = stops.step({ x, z })
        const after = letGo(given)
        // Laid again within reach of its laid place, or changed places in the lane: no place by hand is kept, and none is refused.
        if (!after.sankeys!.sk1.hand) continue
        expect(after.sankeys!.sk1.hand, `${x} ${z}`).toEqual({ Spending: { ...(given.x !== 0 && { x: Math.round(given.x * 100) / 100 }), ...(given.z !== 0 && { z: Math.round(given.z * 100) / 100 }) } })
      }
    }
  })
})
