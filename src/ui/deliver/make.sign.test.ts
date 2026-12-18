import { describe, expect, it } from 'vitest'
import { setOfficialResourcesLoader } from '../../art/official/loader'
import { signIn, zoneDrawing } from '../../export/testing/accountSign'
import { makeDocument } from './make'

/*
 * The design document of a drawing with an AWS account zone, made where nothing has asked for the pictures of
 * parts yet: it waits for them, so the first document holds the picture of an account. Where they cannot be had
 * the document is made all the same, with the zone as a plain zone.
 */

const MADE = '2026-12-18T04:00:00.000Z'

describe('the design document of a drawing with an AWS account zone', () => {
  it('holds the picture of an account the first time it is made, and no square in its place', async () => {
    const { html } = await makeDocument(zoneDrawing('aws-account'), { made: MADE })
    const { outlines, squares, uses } = signIn(html)
    expect(uses).toBeGreaterThanOrEqual(1)
    expect({ outlines, squares }).toEqual({ outlines: uses, squares: 0 })
  })

  it('is made with the zone as a plain zone where the pictures of parts cannot be had', async () => {
    let asked = 0
    setOfficialResourcesLoader(() => {
      asked++
      return Promise.reject(new Error('unreadable'))
    })
    const { html } = await makeDocument(zoneDrawing('aws-account'), { made: MADE })
    expect(asked).toBeGreaterThanOrEqual(1)
    expect(html).toContain('<svg')
    expect(html).toContain('Payments')
    expect(signIn(html)).toEqual({ outlines: 0, squares: 0, uses: 0 })
    expect(html).not.toContain('picture-')
  })
})
