import { describe, expect, it } from 'vitest'
import { alreadyArtwork } from '../src/art/writtenForFormat'

/** The test of a picture, "is this written for the artwork format", is loaded and answered beside the server. */
describe('the test of a picture beside the server', () => {
  const trivet = (root: string): string => `<svg viewBox="0 0 90 90"${root}><circle cx="45" cy="45" r="36" fill="#7a5c3e"/></svg>`

  it('answers a picture that says a marker of the format as authored, and one that says none as not', () => {
    expect(alreadyArtwork(trivet(' data-height="12"'))?.authored).toBe(true)
    expect(alreadyArtwork(trivet(''))?.authored).toBe(false)
  })
})
