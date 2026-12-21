import { describe, expect, it, vi } from 'vitest'
import { hearingWhatIsLeftOut } from '../art/drawn'
import type { Hears } from '../art/drawn'
import * as fillRun from '../model/fillRun'
import type { NodeItem } from '../model/types'
import { buildFlatDiagram } from './flat/build'
import { picturesInOneColour } from './flat/runsOff'
import { buildModel } from './glb'
import { vats, withEach } from './testing/boxesThatRun'

vi.mock('../model/fillRun', async (original) => {
  const real = await original<typeof fillRun>()
  return { ...real, shapeFillRun: vi.fn(real.shapeFillRun) }
})

/*
 * What a drawing of many shapes costs a file that draws no gradient, by counts: the run of a shape is asked once
 * for the flat drawing and once for the 3D model, each shape is told once, and the file says it once.
 */

const MANY = 20_000
const asked = vi.mocked(fillRun.shapeFillRun)

/** A shape whose fill runs between two colours of its own: no two shapes of the drawing say the same pair. */
function ownPair(node: NodeItem): NodeItem {
  const n = Number(node.id.slice(1))
  const colour = (value: number): string => `#${value.toString(16).padStart(6, '0')}`
  return { ...node, style: fillRun.withFillRun(node.style, { from: colour(n), to: colour(0xffffff - n) }) }
}

/** A hearer that keeps each thing it was told under the id that it was told of. */
function byId(): { tell: Hears; calls: () => number; kept: Map<string, string> } {
  const kept = new Map<string, string>()
  let calls = 0
  return { tell: (why, id) => void (calls++, kept.set(id, why)), calls: () => calls, kept }
}

describe(`a drawing of ${MANY} boxes whose fills run, each between a pair of its own`, () => {
  const doc = withEach(vats(MANY), ownPair)

  it('asks the run once a shape for the flat drawing, tells each shape once, and says it once', async () => {
    asked.mockClear()
    const flat = buildFlatDiagram(doc)
    expect(asked).toHaveBeenCalledTimes(MANY)
    const { tell, calls, kept } = byId()
    picturesInOneColour(flat, tell)
    expect(asked).toHaveBeenCalledTimes(MANY)
    expect([calls(), kept.size]).toEqual([MANY, MANY])
    const { leftOut } = await hearingWhatIsLeftOut(async (hear) => picturesInOneColour(flat, hear))
    expect(leftOut).toBe('Each gradient is one colour in this file: the colour at its middle.')
  })

  it('asks the run once a shape for the 3D model, and the model says it once', async () => {
    asked.mockClear()
    const { leftOut } = await hearingWhatIsLeftOut(async () => buildModel(doc).dispose())
    expect(asked).toHaveBeenCalledTimes(MANY)
    expect(leftOut).toBe('Each gradient is one colour in this file: the colour at its middle.')
  })
})

describe(`a drawing of ${MANY} boxes of which none runs`, () => {
  it('comes back from the one function as the object that it was, with nothing told', () => {
    const flat = buildFlatDiagram(vats(MANY))
    const layers = [...flat.layers]
    const shapes = flat.layers.map((layer) => layer.shapes)
    const { tell, calls } = byId()
    const plain = picturesInOneColour(flat, tell)
    expect(plain).toBe(flat)
    expect(plain.layers.every((layer, at) => layer === layers[at] && layer.shapes === shapes[at])).toBe(true)
    expect(calls()).toBe(0)
  })
})
