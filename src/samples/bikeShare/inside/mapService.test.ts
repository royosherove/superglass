import { describe, expect, it } from 'vitest'
import { flowShape } from '../../quality'
import { CAST } from '../cast'
import { boxes, called, inside, lines, said } from './messagesAndTables.testkit'
import { onContext } from './seenFromOutside.testkit'

describe('the map service of the bike share, seen from outside', () => {
  it('opens from the map service of the context under the name "The map service, seen from outside", on one layer, and the map service says so at the end of its explanation', () => {
    const { drawing, diagram } = inside('x_maps')
    const maps = onContext(drawing, 'Map service')
    expect(maps.explodesTo).toBe('g_x_maps')
    expect(diagram.name).toBe('The map service, seen from outside')
    expect(diagram.layers.map((layer) => layer.name)).toEqual(['Seen from outside'])
    expect(said(drawing, maps)).toBe('A service outside the bike share that draws the street map in the app. Open it to see the parts that the bike share uses.')
  })

  it("draws the rider's app west of the frame, worded as the cast has it, and the three parts that it uses in a column inside the frame", () => {
    const { diagram } = inside('x_maps')
    expect(boxes(diagram)).toEqual([
      ['Map service / [Software system]', 'c4-boundary', [320, 0]],
      ['Map tiles / [Container: vector tiles]', 'c4-container', [320, -140]],
      ['Place search / [Container: REST API]', 'c4-container', [320, 20]],
      ['Walking routes / [Container: REST API]', 'c4-container', [320, 180]],
      ["Rider's app / [Container: Flutter]", 'c4-container', [-340, 20]],
    ])
    expect(Object.values(diagram.nodes).at(-1)?.label).toBe(CAST.riders_app.label)
  })

  it("says on each line what the rider's app asks of a part, every line solid, from the east side of the app to the west side of the part", () => {
    expect(lines(inside('x_maps').diagram)).toEqual([
      ["Rider's app", 'Map tiles', 'Loads the map', 'e -> w'],
      ["Rider's app", 'Place search', 'Looks up a street', 'e -> w'],
      ["Rider's app", 'Walking routes', 'Asks the way', 'e -> w'],
    ])
    expect(new Set(Object.values(inside('x_maps').diagram.edges).map((edge) => edge.style.dash))).toEqual(new Set(['solid']))
  })

  it("has a data flow that starts at the rider's app and ends at each of the three parts, and none of its shapes opens or says more", () => {
    const { drawing, diagram } = inside('x_maps')
    const flow = flowShape({ ...drawing, ...diagram })
    expect([flow.sources.map(called), flow.sinks.map(called), flow.reachable.size]).toEqual([["Rider's app"], ['Map tiles', 'Place search', 'Walking routes'], 4])
    expect(Object.values(diagram.nodes).map((node) => [node.explodesTo, said(drawing, node)])).toEqual(Array.from({ length: 5 }, () => [undefined, '']))
  })
})
