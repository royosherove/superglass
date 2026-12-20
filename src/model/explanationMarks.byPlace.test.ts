import { describe, expect, it } from 'vitest'
import { blocksOfMarks, marksOfBlocks } from './explanationMarks'
import { JPEG, PNG } from './testing/pictures'

describe('the marks of blocks written for a hand that numbers its pictures by their place', () => {
  const HAND = [PNG, undefined, JPEG]
  const TYPED = '![yard](picture 3)\n\nAsk Dana\n\n![gate](picture 1)\n\n![lost](picture 2)'

  it('say each picture by the first place that holds it, and one that is not there by the first empty place: read with that hand they are the same blocks', () => {
    const { blocks } = blocksOfMarks(TYPED, HAND)
    expect(marksOfBlocks(blocks, HAND)).toBe(TYPED)
    expect(blocksOfMarks(marksOfBlocks(blocks, HAND), HAND).blocks).toEqual(blocks)
  })

  it('count the pictures from one in their order where no hand is given, as before', () => {
    expect(marksOfBlocks(blocksOfMarks(TYPED, HAND).blocks)).toBe('![yard](picture 1)\n\nAsk Dana\n\n![gate](picture 2)\n\n![lost](picture 3)')
  })
})
