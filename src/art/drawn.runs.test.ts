import { describe, expect, it } from 'vitest'
import { hearingWhatAPreviewLeavesOut, hearingWhatIsLeftOut } from './drawn'

/*
 * What a file and a preview say of the gradients of pictures that they draw in one colour: once, however many
 * shapes were told, after what is said of pictures that are left out and of the bands of a Sankey.
 */

const IN_THE_FILE = 'Each gradient of a picture is one colour in this file: the colour at its middle.'

describe('what is said of the gradients of pictures', () => {
  it('says once that each gradient is one colour in the file, however many shapes were told', async () => {
    const { leftOut } = await hearingWhatIsLeftOut(async (hear) => {
      for (const shape of ['n1', 'n2', 'n3']) hear('run-one-colour', shape)
    })
    expect(leftOut).toBe(IN_THE_FILE)
  })

  it('says it of the preview in the preview’s own words', async () => {
    const { leftOut } = await hearingWhatAPreviewLeavesOut(async (hear) => hear('run-one-colour', 'n1'))
    expect(leftOut).toBe('Each gradient of a picture is one colour in this preview: the colour at its middle.')
  })

  it('says it last, and counts no shape that was told of it among the pictures that are left out', async () => {
    const { leftOut } = await hearingWhatIsLeftOut(async (hear) => {
      hear('run-one-colour', 'n1')
      hear('band-one-colour', 'e1')
      hear('unreadable', 'picture')
    })
    expect(leftOut).toMatch(/^A picture of the drawing is left out of this file: .* Each band of a Sankey has one colour in this file: slides cannot blend two colours along a band\. Each gradient of a picture is one colour in this file: the colour at its middle\.$/)
  })
})
