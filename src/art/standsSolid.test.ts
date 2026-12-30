import { describe, expect, it } from 'vitest'
import { parseArtwork } from './parse'
import { artworkFor } from './registry'
import { standsSolid } from './standsSolid'

/** Which pictures stand in 3D as one block, and which leave gaps in the outline that is drawn round them. */

const picture = (elements: string) => standsSolid(parseArtwork(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${elements}</svg>`).artwork!)

describe('a picture that stands as one block', () => {
  it('is one whose filled parts fill its outline, by one of them or together', () => {
    expect(picture('<rect x="2" y="2" width="96" height="96" rx="16" fill="#4080ff"/>')).toBe(true)
    expect(picture('<rect x="2" y="2" width="96" height="50" fill="#4080ff"/><rect x="2" y="50" width="96" height="48" fill="#ffffff"/>')).toBe(true)
  })

  it('is none with gaps between its parts, with a hole, or of glass', () => {
    expect(picture('<circle cx="50" cy="16" r="14" fill="#4080ff"/><rect x="2" y="60" width="96" height="38" fill="#4080ff"/>')).toBe(false)
    expect(picture('<path fill-rule="evenodd" d="M2 2H98V98H2Z M20 20H80V80H20Z" fill="#4080ff"/>')).toBe(false)
    expect(picture('<rect x="2" y="2" width="96" height="96" fill="#4080ff" opacity="0.3"/>')).toBe(false)
  })

  it('is one with a line round it', () => {
    for (const width of [1, 3]) expect(picture(`<rect x="8" y="8" width="84" height="84" fill="#4080ff" stroke="#000000" stroke-width="${width}"/>`)).toBe(true)
  })

  it('is what most shapes of a new drawing wear', () => {
    for (const concept of ['service', 'client', 'gateway', 'queue', 'database', 'user']) expect([concept, standsSolid(artworkFor({ art: `tiles/${concept}` })!)]).toEqual([concept, true])
  })
})
