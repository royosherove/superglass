import { describe, expect, it } from 'vitest'
import { layoutHomeLoops } from '../../geometry/homeLoopLayout'
import { createLayer, createNode } from '../../model/defaults'
import { homeLoopsOf, patchedHomeLoop, putHomeLoop } from '../../model/homeLoop'
import type { ArchDocument, Color, ID } from '../../model/types'
import { homeLoops, nestedHomeLoops } from '../../samples/testing'
import { drawnHomeLoop, HOME_LOOP_LOOK } from '../../scene/homeLoops/drawn'
import { loopsToDraw } from '../../scene/homeLoops/sheaves'
import { buildFlatDiagram, isolateLayer } from './build'
import { headSize } from './connectors'
import { homeLoopBox, homeLoopsToDraw } from './homeLoops'
import type { FlatHomeLoop } from './types'

const SAMPLES: [string, () => ArchDocument][] = [
  ['a home with three ends', homeLoops],
  ['loops inside each other', nestedHomeLoops],
]

const allShapes = (doc: ArchDocument): Set<ID> => new Set(Object.keys(doc.nodes))
const flatLoops = (doc: ArchDocument, options: Parameters<typeof buildFlatDiagram>[1] = {}): FlatHomeLoop[] => buildFlatDiagram(doc, options).layers.flatMap((layer) => layer.homeLoops)

/** What the 2D view draws of each loop among the shapes `shown`, on a background, by the id of the loop. */
function onStage(doc: ArchDocument, shown: ReadonlySet<ID>, background: Color) {
  return new Map(loopsToDraw(doc, layoutHomeLoops(doc, { shown }), 1).map((loop) => [loop.id, drawnHomeLoop(loop.laid, loop.home, loop.end, loop.color, background, loop.level)]))
}

/** The stretches of a flat loop as the pairs of points that the stage draws: [from, to, from, to, …]. */
const pairsOf = (loop: FlatHomeLoop) => loop.stretches.flatMap((run) => run.slice(1).flatMap((to, at) => [run[at], to]))

describe('which loops a page draws', () => {
  it.each(SAMPLES)('are the loops that the 2D view draws, in its order: %s', (_, sample) => {
    const doc = sample()
    for (const shown of [allShapes(doc), new Set(Object.keys(doc.nodes).slice(1)), new Set(Object.keys(doc.nodes).slice(0, 2))]) {
      const stage = loopsToDraw(doc, layoutHomeLoops(doc, { shown }), 1).map((loop) => loop.id)
      expect(homeLoopsToDraw(doc, shown).map(({ loop }) => loop.id)).toEqual(stage)
    }
    expect(homeLoopsToDraw(doc, allShapes(doc))).toHaveLength(homeLoopsOf(doc).length)
  })
})

describe('a loop in the flat diagram', () => {
  it.each(SAMPLES)('has the points, the arrowheads and the colour that the 2D view draws, to the number: %s', (_, sample) => {
    const doc = sample()
    const stage = onStage(doc, allShapes(doc), doc.settings.background)
    const loops = flatLoops(doc)
    expect(loops.map((loop) => loop.id)).toEqual([...stage.keys()])
    for (const loop of loops) {
      const drawn = stage.get(loop.id)!
      expect(pairsOf(loop)).toEqual(drawn.segments.map(({ x, z }) => ({ x, y: z })))
      expect(loop.heads).toEqual(drawn.heads.map(({ at, direction }) => ({ tip: { x: at.x, y: at.z }, direction: { x: direction.x, y: direction.z } })))
      expect(loop.color).toBe(drawn.color)
      expect(loop.width).toBe(HOME_LOOP_LOOK.width)
    }
  })

  it.each(['out', 'back'] as const)('with the trip %s hidden is the other trip alone, as the 2D view draws it, and every other loop is as it was', (hidden) => {
    const doc = homeLoops()
    const whole = flatLoops(doc)
    putHomeLoop(doc, patchedHomeLoop(doc, 'h_east', { hidden })!)
    const stage = loopsToDraw(doc, layoutHomeLoops(doc), 1).find((loop) => loop.id === 'h_east')!
    const drawn = drawnHomeLoop(stage.laid, stage.home, stage.end, stage.color, doc.settings.background, stage.level, stage.hidden)
    const [east, ...others] = flatLoops(doc)
    expect(stage.hidden).toBe(hidden)
    expect([east.id, east.stretches.length, east.heads.length]).toEqual(['h_east', 1, 1])
    expect(pairsOf(east)).toEqual(drawn.segments.map(({ x, z }) => ({ x, y: z })))
    expect(pairsOf(whole[0])).toEqual(expect.arrayContaining(pairsOf(east)))
    expect(others).toEqual(whole.slice(1))
  })

  it('is as many stretches and arrowheads as the stage draws of it', () => {
    const count = (doc: ArchDocument) => flatLoops(doc).map((loop) => [loop.id, loop.stretches.length, loop.heads.length])
    expect(count(homeLoops())).toEqual([
      ['h_east', 2, 2],
      ['h_north', 2, 2],
      ['h_southwest', 2, 2],
    ])
    expect(count(nestedHomeLoops())).toEqual([
      ['h_checks', 2, 2],
      ['h_ci', 2, 2],
      ['h_review', 2, 2],
      ['h_ticket', 2, 2],
      ['h_approver', 3, 2],
    ])
  })

  it('is named after its two shapes and lies with the layer of its home', () => {
    const doc = homeLoops()
    const upper = createLayer('Upper', 1, 'l_upper')
    doc.layers.push(upper)
    for (const [id, x] of [['n_up', 0], ['n_over', 400]] as const) doc.nodes[id] = createNode({ id, layerId: upper.id, x, z: 600, label: id === 'n_up' ? 'Up' : '' })
    putHomeLoop(doc, { id: 'h_upper', home: 'n_up', end: 'n_over', color: '#ff9d5c' })
    const [ground, top] = buildFlatDiagram(doc).layers
    expect(ground.homeLoops.map((loop) => [loop.name, loop.homeId, loop.endId, loop.crossLayer])).toEqual([
      ['Loop from Home to East', 'n_home', 'n_east', false],
      ['Loop from Home to North', 'n_home', 'n_north', false],
      ['Loop from Home to South-west', 'n_home', 'n_southwest', false],
    ])
    // A shape without a name is said by its kind, as in the name of a connector.
    expect(top.homeLoops.map((loop) => loop.name)).toEqual(['Loop from Up to Rounded box'])
  })

  it('wears its own colour on the background of the drawing and a deeper one on a light page', () => {
    const doc = homeLoops()
    expect(flatLoops(doc, { background: 'document' }).map((loop) => loop.color)).toEqual(['#41e0ff', '#3ddc97', '#c4a7ff'])
    const light = onStage(doc, allShapes(doc), '#ffffff')
    const onWhite = flatLoops(doc, { background: '#ffffff' })
    expect(onWhite.map((loop) => loop.color)).toEqual([...light.values()].map((drawn) => drawn.color))
    expect(onWhite.map((loop) => loop.color)).not.toContain('#41e0ff')
  })

  it('is left out with a shape that the page does not draw, and the others lie as the stage lays them without it', () => {
    const doc = homeLoops()
    const shown = new Set(['n_home', 'n_north', 'n_southwest'])
    const stage = onStage(doc, shown, doc.settings.background)
    const loops = flatLoops(doc, { shownNodeIds: [...shown] })
    expect(loops.map((loop) => loop.id)).toEqual(['h_north', 'h_southwest'])
    for (const loop of loops) expect(pairsOf(loop)).toEqual(stage.get(loop.id)!.segments.map(({ x, z }) => ({ x, y: z })))

    // A layer that is hidden or not asked for takes its shapes off the page, and their loops with them.
    const far = createLayer('Far', 1, 'l_far')
    doc.layers.push(far)
    doc.nodes.n_east.layerId = far.id
    expect(flatLoops(doc, { layerIds: ['l_ground'] }).map((loop) => loop.id)).toEqual(['h_north', 'h_southwest'])
    far.visible = false
    expect(flatLoops(doc).map((loop) => loop.id)).toEqual(['h_north', 'h_southwest'])
  })

  it('is on the page of one layer where its end is a shape of that layer too, lying as on the page of all layers', () => {
    const doc = homeLoops()
    const upper = createLayer('Upper', 1, 'l_upper')
    doc.layers.push(upper)
    doc.nodes.n_east.layerId = upper.id
    const all = buildFlatDiagram(doc)
    const [ground] = all.layers
    expect(ground.homeLoops.map((loop) => [loop.id, loop.crossLayer])).toEqual([
      ['h_east', true],
      ['h_north', false],
      ['h_southwest', false],
    ])
    const alone = isolateLayer(all, 'l_ground')
    expect(alone.layers[0].homeLoops).toEqual(ground.homeLoops.slice(1))
    expect(alone.bounds).toEqual(all.bounds)
    expect(isolateLayer(all, 'l_upper').layers[0].homeLoops).toEqual([])
  })

  it.each(SAMPLES)('is whole on the page, arrowheads and all: %s', (_, sample) => {
    const flat = buildFlatDiagram(sample(), { padding: 0 })
    const { x, y, width, height } = flat.bounds
    const loops = flat.layers.flatMap((layer) => layer.homeLoops)
    for (const loop of loops) {
      const box = homeLoopBox(loop)
      expect(box.minX).toBeGreaterThanOrEqual(x)
      expect(box.minY).toBeGreaterThanOrEqual(y)
      expect(box.maxX).toBeLessThanOrEqual(x + width)
      expect(box.maxY).toBeLessThanOrEqual(y + height)
    }
    // An arrowhead reaches further from the line than the line is wide.
    const [first] = loops
    const line = first.stretches.flat()
    expect(homeLoopBox(first).minY).toBeLessThan(Math.min(...line.map((p) => p.y)) - first.width / 2)
    expect(homeLoopBox({ ...first, heads: [] }).minY).toBe(Math.min(...line.map((p) => p.y)) - first.width / 2)
    expect(headSize('arrow', first.width).halfWidth).toBeGreaterThan(first.width / 2)
  })

  it('is not in a drawing that has none: its layers hold no loop', () => {
    const doc = homeLoops()
    for (const loop of homeLoopsOf(doc)) loop.end = 'n_gone'
    expect(flatLoops(doc)).toEqual([])
  })
})

describe('a loop that is not sound', () => {
  it.each([['markup', '"><script>alert(1)</script>'], ['no text', 42], ['nothing', undefined]])('is drawn in a colour that is one when its own is %s', (_, colour) => {
    const doc = homeLoops()
    homeLoopsOf(doc)[0].color = colour as Color
    const [first, second] = flatLoops(doc, { background: 'document' })
    expect(first.color).toBe('#41e0ff')
    expect(second.color).toBe('#3ddc97')
  })

  it('takes a short form of a colour as the six letters that a slide needs', () => {
    const doc = homeLoops()
    homeLoopsOf(doc)[0].color = '#FA0'
    expect(flatLoops(doc, { background: 'document' })[0].color).toBe('#ffaa00')
  })

  it('has no number that is not finite: a shape with no place stands where the page draws it, and so does its loop', () => {
    const doc = homeLoops()
    doc.nodes.n_east.position = { x: Number.NaN, z: Number.POSITIVE_INFINITY }
    const numbers = flatLoops(doc).flatMap((loop) => [...loop.stretches.flat(), ...loop.heads.flatMap((head) => [head.tip, head.direction])].flatMap((p) => [p.x, p.y]))
    expect(numbers.length).toBeGreaterThan(100)
    expect(numbers.every(Number.isFinite)).toBe(true)
  })

  it('keeps the marks of a name out of nothing: the writers escape it, and a character no file may hold is gone', () => {
    const doc = homeLoops()
    doc.nodes.n_home.label = 'A<b>&"\u0000\u0008'
    expect(flatLoops(doc)[0].name).toBe('Loop from A<b>&" to East')
  })
})
