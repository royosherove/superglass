import { describe, expect, it } from 'vitest'
import { artworkFromText } from '../art'
import { hearingWhatIsLeftOut } from '../art/drawn'
import { artworkParts } from '../geometry/shapes3d'
import { drawingOfPicture } from './flat/runByHand.testkit'
import { buildGlb } from './glb'
import { withFileReader } from './testing/glbFile'

/*
 * The stage paints the top of a picture in the colours of its gradient; a 3D model file has one colour a
 * material, so it is made of the picture without its gradients and says so once.
 */

/** A kite 90 by 70 whose body runs through three colours along a slanted line, and the same kite in the middle colour. */
const kite = (fill: string, head = ''): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 70">${head}<path d="M45 4 L84 35 L45 66 L6 35 Z" data-role="body" fill="${fill}"/><circle cx="45" cy="35" r="7" fill="#fdf6e3"/></svg>`
const RUNS = kite(
  'url(#k)',
  '<defs><linearGradient id="k" gradientUnits="userSpaceOnUse" x1="10" y1="8" x2="80" y2="62"><stop offset="0" stop-color="#3d348b"/><stop offset="0.4" stop-color="#f18701"/><stop offset="1" stop-color="#7678ed"/></linearGradient></defs>',
)

function middleOfTheKite(): string {
  const fill = artworkFromText(RUNS)?.bodyFill
  if (!fill) throw new Error('The kite is no picture.')
  return fill
}

describe('a 3D model of a drawing whose picture runs on the stage', () => {
  withFileReader()

  const fileOf = async (text: string): Promise<{ bytes: Uint8Array; leftOut: string }> => {
    const { made, leftOut } = await hearingWhatIsLeftOut(async () => new Uint8Array(await (await buildGlb(drawingOfPicture(text, 2))).arrayBuffer()))
    return { bytes: made, leftOut }
  }

  it('is the file of the same picture with no gradient, byte for byte, and says once that each gradient is one colour', async () => {
    const plain = kite(middleOfTheKite())
    // On the stage the two differ: the top of the kite that runs is cut and coloured along its run.
    const size = { width: 90, depth: 70, height: 20 }
    const triangles = (text: string): number => {
      const art = artworkFromText(text)
      if (!art) throw new Error('The kite is no picture.')
      return (artworkParts(art, size).solid.getIndex()?.count ?? 0) / 3
    }
    expect(triangles(RUNS)).toBeGreaterThan(triangles(plain))

    const running = await fileOf(RUNS)
    const flat = await fileOf(plain)
    expect(running.leftOut).toBe('Each gradient of a picture is one colour in this file: the colour at its middle.')
    expect(flat.leftOut).toBe('')
    expect(running.bytes.length).toBeGreaterThan(1000)
    expect(Buffer.from(running.bytes).equals(Buffer.from(flat.bytes))).toBe(true)
  })
})
