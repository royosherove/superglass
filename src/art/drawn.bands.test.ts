import { describe, expect, it } from 'vitest'
import { hearingWhatAPreviewLeavesOut, hearingWhatIsLeftOut } from './drawn'

/*
 * What a file and a preview say of the bands of a Sankey that they draw otherwise than the stage: once that
 * each band has one colour, however many bands were told, and how many bands are left out.
 */

describe('what is said of the bands of a Sankey', () => {
  it('says once that each band has one colour in the file, however many were told', async () => {
    const { leftOut } = await hearingWhatIsLeftOut(async (hear) => {
      for (const band of ['e1', 'e2', 'e3']) hear('band-one-colour', band)
    })
    expect(leftOut).toBe('Each band of a Sankey has one colour in this file: slides cannot blend two colours along a band.')
  })

  it('says it of the preview in the preview’s own words', async () => {
    const { leftOut } = await hearingWhatAPreviewLeavesOut(async (hear) => hear('band-one-colour', 'e1'))
    expect(leftOut).toBe('Each band of a Sankey has one colour in this preview: slides cannot blend two colours along a band.')
  })

  it('says how many bands lie away from the bars that they leave, of one and of several, after those that lie too far out', async () => {
    const one = await hearingWhatIsLeftOut(async (hear) => hear('band-on-no-page', 'e1'))
    expect(one.leftOut).toBe('A band of a Sankey is left out of this file: it lies away from the bar that it leaves.')
    const several = await hearingWhatIsLeftOut(async (hear) => {
      hear('band-on-no-page', 'e1')
      hear('band-no-place', 'e2')
      hear('band-on-no-page', 'e3')
    })
    expect(several.leftOut).toBe('A band of a Sankey is left out of this file: it lies too far out to be drawn. 2 bands of a Sankey are left out of this file: they lie away from the bars that they leave.')
  })

  it('says how many bands are left out, of one and of several, after what is said of pictures', async () => {
    const one = await hearingWhatIsLeftOut(async (hear) => hear('band-no-place', 'e1'))
    expect(one.leftOut).toBe('A band of a Sankey is left out of this file: it lies too far out to be drawn.')
    const several = await hearingWhatIsLeftOut(async (hear) => {
      hear('unreadable', 'picture')
      hear('band-no-place', 'e1')
      hear('band-no-place', 'e2')
      hear('band-one-colour', 'e3')
    })
    expect(several.leftOut).toMatch(/^A picture of the drawing is left out of this file: .* Each band of a Sankey has one colour in this file: slides cannot blend two colours along a band\. 2 bands of a Sankey are left out of this file: they lie too far out to be drawn\.$/)
  })
})
