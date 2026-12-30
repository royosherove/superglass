import { expect } from 'vitest'
import { svgWorkOfBatch } from '../art/readSvg'
import { itByTheClock, quickestOf, steadyMs } from '../testing/time'
import { sentParts } from './sentParts'
import { svgParts } from './svgPart'

/** What a picture costs that crosses itself again and again in loops too small to be seen, as a rough trace of a photo can. */

/** A plate with one outline of `points` points on it that goes to and fro over its own middle, in no order. */
function scribble(points: number): string {
  const mixed = (n: number, most: number): number => Math.floor(Math.abs(Math.sin(n * 12.9898) * 43758.5453) % most)
  const path = Array.from({ length: points }, (_, i) => `${1000 + (i % 2 ? 1 : -1) * (1 + mixed(2 * i + 1, 9))} ${991 + mixed(2 * i + 2, 19)}`).join(' ')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2000 2000"><path fill="#112233" d="M0 0H2000V2000H0Z"/><path fill="#00aa66" d="M${path}Z"/></svg>`
}

const stand = (points: number) => sentParts({ superglass: 'shape/1', parts: [{ is: 'svg', svg: scribble(points), size: [2000, 2000, 20] }] }, {}, undefined, svgParts(svgWorkOfBatch()))

itByTheClock('an outline is walked once for its loops: four times the points take under 25 times the time', () => {
  expect(stand(250).ok).toBe(true)
  const [few, many] = [250, 1000].map((points) => quickestOf(points === 250 ? 20 : 5, () => stand(points), steadyMs))
  expect(many / few).toBeLessThan(25)
})
