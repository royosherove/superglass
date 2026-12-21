import { describe, expect, it } from 'vitest'
import { drawingOfPictures, entriesOf, fillsNamed, kite, lantern, ROSE_TO_NAVY, TEAL_TO_OCHRE } from '../../export/testing/lanterns'
import { diagramPicture } from './picture'
import { holding } from './testing/holding'

/* The small picture of a diagram inside a shape is shown as an image, and draws a fill that runs as the SVG file of the diagram does. */

describe('the small picture of a diagram whose pictures run', () => {
  it('holds each gradient once, and each fill names its own', () => {
    const svg = diagramPicture(holding(drawingOfPictures([{ text: lantern(ROSE_TO_NAVY, TEAL_TO_OCHRE) }, { text: kite(TEAL_TO_OCHRE) }])), 'inner') ?? ''
    expect(entriesOf(svg).map(({ id }) => id)).toEqual(['run-fill', 'run-fill-2'])
    expect(fillsNamed(svg)).toEqual(['run-fill', 'run-fill-2', 'run-fill-2'])
  })
})
