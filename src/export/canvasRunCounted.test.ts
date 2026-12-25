import { describe, expect, it, vi } from 'vitest'
import { hearingWhatIsLeftOut } from '../art/drawn'
import type { Hears } from '../art/drawn'
import * as fillRun from '../model/fillRun'
import { buildFlatDiagram } from './flat/build'
import { CANVAS_TOLD_AS, picturesInOneColour } from './flat/runsOff'
import { buildModel } from './glb'
import { vats } from './testing/boxesThatRun'
import { onACanvasThatRuns } from './testing/canvasThatRuns'

vi.mock('../model/fillRun', async (original) => {
  const real = await original<typeof fillRun>()
  return { ...real, canvasRun: vi.fn(real.canvasRun) }
})

/*
 * What a canvas that runs costs a file that draws no gradient, by counts: the run of the canvas is asked once for
 * the flat drawing and once for the 3D model, and the one function makes the page anew and nothing under it.
 */

const MANY = 20_000
const asked = vi.mocked(fillRun.canvasRun)

describe(`a drawing of ${MANY} boxes of which none runs, on a canvas that runs`, () => {
  const doc = onACanvasThatRuns(vats(MANY))

  it('asks the run of the canvas once for the flat drawing, and the one function makes the page anew and no layer and no shape', () => {
    asked.mockClear()
    const flat = buildFlatDiagram(doc)
    expect(asked).toHaveBeenCalledTimes(1)
    const layers = [...flat.layers]
    const shapes = flat.layers.map((layer) => layer.shapes)
    const everyShape = flat.layers.flatMap((layer) => [...layer.shapes])
    const told: Parameters<Hears>[] = []
    const plain = picturesInOneColour(flat, (...heard) => void told.push(heard))
    expect(asked).toHaveBeenCalledTimes(1)
    expect(plain).not.toBe(flat)
    expect(plain.layers).toBe(flat.layers)
    expect(plain.layers.every((layer, at) => layer === layers[at] && layer.shapes === shapes[at])).toBe(true)
    expect(plain.layers.flatMap((layer) => layer.shapes).every((shape, at) => shape === everyShape[at])).toBe(true)
    expect(everyShape).toHaveLength(MANY)
    expect(told).toEqual([['run-one-colour', CANVAS_TOLD_AS]])
  })

  it('asks the run of the canvas once for the 3D model, and the model says it once', async () => {
    asked.mockClear()
    const { leftOut } = await hearingWhatIsLeftOut(async () => buildModel(doc).dispose())
    expect(asked).toHaveBeenCalledTimes(1)
    expect(leftOut).toBe('Each gradient is one colour in this file: the colour at its middle.')
  })
})
