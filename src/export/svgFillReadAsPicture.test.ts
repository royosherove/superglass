// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { importSvgArtwork } from '../art/importSvg'
import { renderSvg } from './svg'
import { coldKiln, coloursBehind, kilns } from './testing/kilnsThatRun'

/*
 * A saved SVG of a shape whose fill runs, read back as a picture: the reader of SVG pictures takes the gradient
 * that the fill names where the file holds it, and the colour behind the name where it does not.
 */

describe('a saved SVG of a shape whose fill runs, read as a picture', () => {
  const file = renderSvg(kilns([{}])).svg
  const { fill } = kilns([{}], coldKiln).nodes.k1.style
  const nameAlone = file.replace(/( fill="url\(#[^)"]*\)) #[0-9a-f]{6}"/g, '$1"')

  it('is read by the gradient that the fill names, as the same file that writes the name alone', async () => {
    expect(coloursBehind(file)).toEqual([fill])
    expect(coloursBehind(nameAlone)).toEqual([])
    const read = await importSvgArtwork(file)
    expect(read?.svg.length).toBeGreaterThan(100)
    expect(read).toEqual(await importSvgArtwork(nameAlone))
  })

  it('is read in the colour behind the name where its gradients are taken out of its head', async () => {
    const headless = (text: string): string => text.replace(/  <defs>\n(?:    <linearGradient [^\n]*\n)+  <\/defs>\n/, '')
    expect(headless(file)).not.toContain('Gradient')
    const read = await importSvgArtwork(headless(file))
    const bare = await importSvgArtwork(headless(nameAlone))
    expect(read?.svg).toContain(fill)
    expect(bare?.svg ?? '').not.toContain(fill)
  })
})
