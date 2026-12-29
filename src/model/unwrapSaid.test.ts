import { describe, expect, it } from 'vitest'
import { crowdedSentence, storiesCannotSentence, unsaidEndsSentence } from './unwrapSaid'

describe('the sentences that the answer and the message of an Unwrap share', () => {
  it.each([
    [{ arriving: 0, leaving: 0 }, ''],
    [{ arriving: 1, leaving: 0 }, '1 connector that said no shape inside now ends at Oven.'],
    [{ arriving: 0, leaving: 1 }, '1 connector that said no shape inside now starts at Shelf.'],
    [{ arriving: 2, leaving: 0 }, '2 connectors that said no shape inside now end at Oven.'],
    [{ arriving: 0, leaving: 3 }, '3 connectors that said no shape inside now start at Shelf.'],
    [{ arriving: 1, leaving: 1 }, '2 connectors that said no shape inside now end at Oven and start at Shelf.'],
  ])('says where the connectors that said no shape inside end and start: %j', (unsaid, said) => {
    expect(unsaidEndsSentence(unsaid, 'Oven', 'Shelf')).toBe(said)
  })

  it('writes the names as they are handed in', () => {
    expect(unsaidEndsSentence({ arriving: 1, leaving: 1 }, '"Oven"', '"Shelf" and "Rack" (rack-2)')).toBe('2 connectors that said no shape inside now end at "Oven" and start at "Shelf" and "Rack" (rack-2).')
  })

  it('says which layer took the shapes that found no layer of their own', () => {
    expect(crowdedSentence(0, 'Ground')).toBe('')
    expect(crowdedSentence(1, 'Ground')).toBe('A diagram holds no more layers, so 1 shape stands on Ground.')
    expect(crowdedSentence(4, 'Ground')).toBe('A diagram holds no more layers, so 4 shapes stand on Ground.')
  })

  it('says how many stories have steps that cannot happen', () => {
    expect(storiesCannotSentence(0)).toBe('')
    expect(storiesCannotSentence(1)).toBe('1 story has steps that cannot happen now.')
    expect(storiesCannotSentence(2)).toBe('2 stories have steps that cannot happen now.')
  })

  it('writes a number of a thousand and more plain', () => {
    expect(storiesCannotSentence(1000)).toBe('1000 stories have steps that cannot happen now.')
  })
})
