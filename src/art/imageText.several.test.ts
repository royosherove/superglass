import { describe, expect, it } from 'vitest'
import { notDrawnSays } from './imageText'
import type { ImageBound } from './imageText'

describe('several pictures of a drawing that break the same bound', () => {
  it.each<[ImageBound, string]>([
    ['too-many', 'each has more than 50,000 elements. Replace each with a PNG of it.'],
    ['too-deep', "each picture's elements stand more than 500 deep, one in the other. Replace each with a PNG of it."],
    ['declares', "each picture's DOCTYPE declares more than names for plain texts. Replace each with a PNG of it."],
    ['paints-too-much', 'each asks a browser for more drawing than 50,000 copies of a shape. Replace each with a PNG of it.'],
    ['copies-itself', "one of each picture's parts copies itself. Replace each with a PNG of it."],
    ['picture-inside', 'each holds a picture that holds another picture. Replace each with a PNG of it.'],
    ['hidden', 'each is written in a way that hides what it draws. Replace each with a PNG of it.'],
    ['encoding', 'each names an encoding that is not read here. Save each again as UTF-8.'],
    ['not-a-picture', 'each holds a file that is not a picture. Replace each with a PNG of it.'],
    ['too-long', 'each is larger than 8 MB. Replace each with a PNG of it.'],
    ['photo-too-long', 'each is larger than 8 MB. Replace each with a smaller copy.'],
    ['too-many-pixels', 'each may unpack to more than 120 million pixels. Replace each with a smaller copy.'],
    ['photos-inside', 'the photos inside each have more pixels than a page draws. Replace each with a PNG of it.'],
  ])('are said with that bound’s own reason, of each (%s)', (bound, said) => {
    expect(notDrawnSays([bound, bound, bound], 'in it')).toBe(`3 pictures in it are not drawn: ${said}`)
  })

  it('are said by their number and the first one’s reason where their bounds differ: no one reason is true of all', () => {
    expect(notDrawnSays(['hidden', 'too-deep'], 'in it')).toBe('2 pictures in it are not drawn. The first: it is written in a way that hides what it draws. Replace each with a PNG of it.')
  })
})
