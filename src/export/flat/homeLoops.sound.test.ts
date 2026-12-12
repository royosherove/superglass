import { expect, it, vi } from 'vitest'
import { homeLoops } from '../../samples/testing'
import { renderSvg } from '../svg'
import { buildFlatDiagram } from './build'

// The scene answers a number that is not finite for two of the three loops: in a point of the line of one, in the way an arrowhead of the other points.
vi.mock('../../scene/homeLoops/drawn', async (original) => {
  const real = await original<typeof import('../../scene/homeLoops/drawn')>()
  const drawnHomeLoop: typeof real.drawnHomeLoop = (laid, home, end, ...rest) => {
    const drawn = real.drawnHomeLoop(laid, home, end, ...rest)
    if (end?.id === 'n_north') drawn.segments[3] = { ...drawn.segments[3], z: Number.NaN }
    if (end?.id === 'n_southwest') drawn.heads[1].direction.x = Number.POSITIVE_INFINITY
    return drawn
  }
  return { ...real, drawnHomeLoop }
})

it('a loop of which a number is not finite is left out of the flat diagram and of the file', () => {
  const doc = homeLoops()
  expect(buildFlatDiagram(doc).layers[0].homeLoops.map((loop) => loop.id)).toEqual(['h_east'])
  const svg = renderSvg(doc).svg
  expect(svg).not.toMatch(/NaN|Infinity|undefined/)
})
