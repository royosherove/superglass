import { describe, expect, it } from 'vitest'
import { NEXT_TITLE } from '../../runDebug/words'
import { lessMotionHoldsPlay } from './nothingPlays'

/** The words of the jump inside a sentence: the title of its command with a small first letter. */
const THE_JUMP = NEXT_TITLE.charAt(0).toLowerCase() + NEXT_TITLE.slice(1)
const HEAD = 'Motion is reduced on this computer, so nothing plays by itself.'

describe('what Play says in a run by the clock where the system asks for less motion', () => {
  it('with no jump to name, says the two ways on', () => {
    expect(lessMotionHoldsPlay(null)).toBe(`${HEAD} Step through it, or drag the scrubber.`)
  })

  it('names the jump to the next breakpoint as the third way on, by the title of its command, with its key in brackets', () => {
    expect(lessMotionHoldsPlay({ key: 'KEY' })).toBe(`${HEAD} Step through it, drag the scrubber, or ${THE_JUMP} (KEY).`)
  })

  it('where the jump has no key, ends at its words with no brackets', () => {
    expect(lessMotionHoldsPlay({ key: undefined })).toBe(`${HEAD} Step through it, drag the scrubber, or ${THE_JUMP}.`)
  })
})
