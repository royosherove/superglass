import { describe, expect, it } from 'vitest'
import { loadSample, SAMPLES } from '../samples'
import { subDiagramsOf } from './diagrams'
import { gapAbove, layerHeights, ROOM_AIR, ROOM_FULL_FROM } from './layerRoom'
import type { LayerStack } from './layerRoom'
import { layerElevation, layerStorey } from './layers'
import { nodeStandingHeight } from './nodeStanding'
import { stageGapsOf, withStageGaps } from './stageGaps'
import { stackOf } from './testing/storeyStack'
import type { ArchDocument, ID } from './types'

/** The heights of a stack where every layer is a storey of its own, summed here a second time: the lowest layer first. */
function oneLayerAStorey(stack: LayerStack, spread: number): number[] {
  const needs = new Map<ID, number>()
  for (const node of Object.values(stack.nodes)) {
    needs.set(node.layerId, Math.max(needs.get(node.layerId) ?? -Infinity, node.lift + nodeStandingHeight(node) + ROOM_AIR))
  }
  const gaps = stageGapsOf(stack)
  const ground = Math.max(0, stack.layers.findIndex((layer) => layer.id === stack.groundLayerId))
  const share = Math.min(1, spread / ROOM_FULL_FROM)
  let risen = 0
  return stack.layers.map((layer, at) => {
    const under = gaps[layer.id]
    if (under !== undefined) risen += under * share
    const usual = (at - ground) * spread
    const height = risen > 0 ? usual + risen : usual
    risen += Math.max(spread, (needs.get(layer.id) ?? 0) * share) - spread
    return height
  })
}

const stands = (doc: ArchDocument, spread = doc.settings.layerSpacing): number[] => {
  const heights = layerHeights(doc, spread)
  return doc.layers.map((layer) => heights.get(layer.id)!)
}

/** A lower layer, two wings on one storey over it, and a layer over them: the west wing holds the tall box. */
const wings = () =>
  stackOf(['low', 'west', 'east+', 'top'], [
    ['low', 28],
    ['west', 300],
    ['east', 40],
    ['top', 28],
  ])

/** The same boxes where one layer holds what the two wings hold. */
const oneWing = () =>
  stackOf(['low', 'west', 'top'], [
    ['low', 28],
    ['west', 300],
    ['west', 40],
    ['top', 28],
  ])

describe('with no layer that stands beside another', () => {
  it('every example and every diagram inside one stands where one layer a storey puts it, to the bit, with and without room under a layer', () => {
    let stacks = 0
    for (const { id } of SAMPLES) {
      const doc = loadSample(id)
      if (!doc) throw new Error(`no example ${id}`)
      for (const stack of [doc, ...Object.values(subDiagramsOf(doc))]) {
        const raised = stack.layers.length > 1 ? withStageGaps(stack, { [stack.layers[stack.layers.length - 1].id]: 90 }) : stack
        for (const one of [stack, raised]) {
          for (const spread of [doc.settings.layerSpacing, 0, 40, 80, 240]) {
            const heights = layerHeights(one, spread)
            const stood = one.layers.map((layer) => heights.get(layer.id))
            const summed = oneLayerAStorey(one, spread)
            stood.forEach((height, at) => expect(Object.is(height, summed[at]), `${id}, layer ${at}, Spread ${spread}: ${height} for ${summed[at]}`).toBe(true))
          }
        }
        stacks++
      }
    }
    expect(stacks).toBeGreaterThan(SAMPLES.length)
  })
})

describe('two layers on one storey', () => {
  it('stand at one height, and the layer over them where it would stand over one layer with the shapes of both', () => {
    const [low, west, east, top] = stands(wings())
    expect([low, west, top]).toEqual(stands(oneWing()))
    expect(east).toBe(west)
    expect(top - west).toBe(300 + ROOM_AIR)
  })

  it('the storey needs what the tallest of its layers needs, whichever of them holds it', () => {
    const doc = wings()
    doc.nodes.box1.layerId = 'east'
    doc.nodes.box2.layerId = 'west'
    expect(stands(doc)).toEqual(stands(wings()))
    expect(gapAbove(doc, 'west')).toBe(300 + ROOM_AIR)
    expect(gapAbove(doc, 'east')).toBe(300 + ROOM_AIR)
  })

  it('room under either of them is room under the storey: the most that one of them has', () => {
    const [, west, east, top] = stands(withStageGaps(wings(), { east: 100, west: 60 }))
    const [, alone, over] = stands(withStageGaps(oneWing(), { west: 100 }))
    expect([west, east, top]).toEqual([alone, alone, over])
    expect(stands(withStageGaps(wings(), { east: 100 }))).toEqual(stands(withStageGaps(wings(), { west: 100 })))
  })

  it('at a Spread of 0 lie with every other layer, and from there open as the Spread does', () => {
    expect(stands(wings(), 0)).toEqual([0, 0, 0, 0])
    expect(stands(wings(), 40)).toEqual([0, 40, 40, 40 + Math.max(40, (324 * 40) / ROOM_FULL_FROM)])
  })

  it('count as one storey: the layer over them is one storey over each', () => {
    const doc = wings()
    doc.groundLayerId = 'east'
    expect(doc.layers.map((layer) => layerStorey(doc, layer.id))).toEqual([-1, 0, 0, 1])
    expect(layerElevation(doc, 'low')).toBe(-240)
    expect(layerElevation(doc, 'west')).toBe(0)
    expect(layerElevation(doc, 'east')).toBe(0)
  })

  it('on the lowest storey both stand where the lowest layer stands, and no room counts under either', () => {
    const doc = stackOf(['west', 'east+', 'top'], [['west', 28]])
    expect(stands(doc)).toEqual([0, 0, 240])
    expect(stageGapsOf(withStageGaps(doc, { east: 80, top: 50 }))).toEqual({ top: 50 })
    expect(stands(withStageGaps(doc, { east: 80 }))).toEqual([0, 0, 240])
  })

  it('a list of shapes that two drawings share is summed anew where the drawings differ by a mark alone', () => {
    const marked = wings()
    const plain: ArchDocument = { ...marked, layers: marked.layers.map(({ beside: _beside, ...layer }) => layer) }
    expect(stands(marked)[2]).toBe(240)
    expect(stands(plain)[2]).toBe(240 + 324)
    expect(stands(marked)[2]).toBe(240)
  })
})
