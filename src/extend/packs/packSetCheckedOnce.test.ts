import { describe, expect, it, vi } from 'vitest'
import { drawableConcepts } from '../../art/grammar'
import { parseArtwork } from '../../art/parse'
import { packIconSet } from './packIconSet'

// Every reading of a picture is the reader's own; a row counts how often it was asked.
vi.mock('../../art/parse', async (original) => {
  const actual = await original<typeof import('../../art/parse')>()
  return { ...actual, parseArtwork: vi.fn(actual.parseArtwork) }
})

const picture = (side: number): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}" data-height="18"><path d="M2 2L${side - 2} 2L${side - 2} ${side - 2}Z" fill="#414f6c" data-role="body" data-raise="0"/></svg>`

const [FIRST, SECOND, THIRD] = drawableConcepts().map(({ id }) => id)

describe('the pictures of a pack set are read once', () => {
  it('reads each picture of a set that passes once', () => {
    vi.mocked(parseArtwork).mockClear()
    const read = packIconSet({ grammar: null, pictures: [{ name: FIRST, svg: picture(96) }, { name: SECOND, svg: picture(104) }, { name: THIRD, svg: picture(112) }] })
    expect(read.problems).toEqual([])
    expect(Object.keys(read.content?.pictures ?? {})).toEqual([FIRST, SECOND, THIRD])
    expect(parseArtwork).toHaveBeenCalledTimes(3)
  })

  it('reads each picture of a set with a fault once', () => {
    vi.mocked(parseArtwork).mockClear()
    const read = packIconSet({ grammar: null, pictures: [{ name: FIRST, svg: picture(96) }, { name: SECOND, svg: picture(96).replace('data-role="body"', '') }] })
    expect(read.content).toBeNull()
    expect(read.problems).toHaveLength(1)
    expect(parseArtwork).toHaveBeenCalledTimes(2)
  })
})
