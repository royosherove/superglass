import { describe, expect, it } from 'vitest'
import { runSvgUnder } from '../src/art/run'
import { drawingOfPictures, entriesOf, fillsNamed, kite, lantern, ROSE_TO_NAVY, TEAL_TO_OCHRE } from '../src/export/testing/lanterns'
import type { ArchDocument } from '../src/model/types'
import { Exporter } from './render'

/**
 * The SVG that the server makes of a drawing shows a fill of a picture that runs from one colour to the next.
 * No server and no browser is started: the exporter is given no built app, and an SVG needs none.
 */

const svgOf = async (doc: ArchDocument): Promise<string> => new TextDecoder().decode((await new Exporter({ appUrl: () => null }).export(doc, 'svg', { embedFont: false })).bytes)

describe('the SVG that the server makes of a drawing whose pictures run', () => {
  it('holds the gradient of each run once in its head, and each fill that runs names its own', async () => {
    const svg = await svgOf(drawingOfPictures([{ text: lantern(ROSE_TO_NAVY, TEAL_TO_OCHRE) }, { text: kite(TEAL_TO_OCHRE) }, { text: kite(TEAL_TO_OCHRE) }]))
    expect(entriesOf(svg)).toEqual([
      { id: 'run-fill', text: runSvgUnder(ROSE_TO_NAVY, 'run-fill') },
      { id: 'run-fill-2', text: runSvgUnder(TEAL_TO_OCHRE, 'run-fill-2') },
    ])
    expect(fillsNamed(svg)).toEqual(['run-fill', 'run-fill-2', 'run-fill-2', 'run-fill-2'])
  })
})
