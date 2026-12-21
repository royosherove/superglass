import { describe, expect, it } from 'vitest'
import { parseArtwork } from './parse'

/** A path whose data holds a number after a close: the reader comes back, with a flat fill and with a gradient. */

const picture = (fill: string): string =>
  '<svg viewBox="0 0 120 80">' +
  '<linearGradient id="fade"><stop offset="0" stop-color="#ff0080"/><stop offset="1" stop-color="#008080"/></linearGradient>' +
  `<path d="M0 0h9v9z1" fill="${fill}"/>` +
  '</svg>'

describe('a path with a number after a close', () => {
  it('is read under a gradient that is said in the box of its element, with the run of the closed ring', () => {
    const { artwork } = parseArtwork(picture('url(#fade)'))
    expect(artwork).not.toBeNull()
    const [path] = artwork!.elements
    expect(path.run).toMatchObject({ kind: 'linear', x1: 0, x2: 9 })
  })

  it('is read with a flat fill as before', () => {
    const { artwork } = parseArtwork(picture('#336699'))
    expect(artwork).not.toBeNull()
    expect(artwork!.elements).toHaveLength(1)
    expect(artwork!.elements[0].run).toBeUndefined()
  })
})
