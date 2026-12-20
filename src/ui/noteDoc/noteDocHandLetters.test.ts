import { describe, expect, it } from 'vitest'
import { EXPLAIN_LIMITS } from '../../model/explanationRead'
import { PICTURE_GONE } from '../../model/noteDocPictures'
import { handWithin, PICTURE_LETTERS_KEPT } from './noteDocHandLetters'
import { HANDS_KEPT, handSteps } from './noteDocHandSteps'
import type { HandSteps } from './noteDocHandSteps'

/*
 * The bound of the pictures that the hands of a dialog hold, counted in letters held. How the dialog meets it
 * is held in ./NoteDocDialog.pictures.dom.test.tsx.
 */

/** The letters of the pictures that the hands of a list hold, each distinct picture once. */
const lettersHeld = (steps: HandSteps): number => [...new Set(steps.stood.flatMap((one) => one.hand))].reduce((sum, picture) => sum + picture.length, 0)

/** A picture of the largest size that a note keeps, unlike every other by its number. */
const picture = (n: number): string => String(n).padEnd(EXPLAIN_LIMITS.picture, 'x')

/**
 * A sitting that changes the pictures of one note: each comes in with a text of its own at the next of the
 * four places, and after every four their lines are taken out in one text. Answers the list and the last hand.
 */
function sitting(changes: number, began: readonly string[] = []): { steps: HandSteps; hand: readonly string[] } {
  const steps = handSteps('t0', began)
  let [hand, texts]: [readonly string[], number] = [began, 0]
  const type = (next: readonly string[]): void => void (hand = handWithin(steps, `t${(texts += 1)}`, next, 'new'))
  for (let n = 0; n < changes; n += 1) {
    const place = n % EXPLAIN_LIMITS.pictures
    if (n > 0 && place === 0) type(hand)
    type([...hand.slice(0, place), picture(n), ...hand.slice(place + 1)])
  }
  return { steps, hand }
}

describe('the letters of pictures that the hands of a note hold', () => {
  it.each([100, 300])('after %i changes of pictures in one sitting the list holds no more than its bound, and the hand shown is whole', (changes) => {
    const { steps, hand } = sitting(changes)
    expect(lettersHeld(steps) <= PICTURE_LETTERS_KEPT).toBe(true)
    expect([steps.stood[steps.at].hand === hand, hand.map((one) => one.length)]).toEqual([true, Array(EXPLAIN_LIMITS.pictures).fill(EXPLAIN_LIMITS.picture)])
  })

  it('counts a picture once however many texts and hands hold it: a thousand texts, each with a hand of its own of the one picture, let nothing go', () => {
    const one = picture(0)
    const steps = handSteps('0', [one])
    for (let n = 1; n < HANDS_KEPT; n += 1) handWithin(steps, String(n), [one], 'new')
    expect([lettersHeld(steps), handWithin(steps, '0', [one], 'back')]).toEqual([one.length, [one]])
  })

  it('past the bound the pictures of the oldest texts go first: a step back to such a text keeps its words and is handed its hand with the place of the picture empty, one hand for the texts that shared one; the picture that the note came with stays, and a step ahead to the end is handed the hand whole', () => {
    const came = [picture(-1)]
    const { steps, hand } = sitting(100, came)
    // The picture of the start and the last fifteen fill the bound: the 86th came in with text 107, beside three that were let go.
    const partly = handWithin(steps, 't107', hand, 'back')
    expect([steps.stood[steps.at].text, partly]).toEqual(['t107', [PICTURE_GONE, picture(85), PICTURE_GONE, PICTURE_GONE]])
    const without = handWithin(steps, 't5', partly, 'back')
    expect([steps.stood[steps.at].text, without]).toEqual(['t5', Array(EXPLAIN_LIMITS.pictures).fill(PICTURE_GONE)])
    expect(handWithin(steps, 't4', without, 'back')).toBe(without)
    expect(handWithin(steps, 't1', without, 'back')).toEqual([PICTURE_GONE])
    expect(handWithin(steps, 't0', without, 'back')).toBe(came)
    expect(handWithin(steps, steps.stood[steps.stood.length - 1].text, without, 'ahead')).toBe(hand)
  })
})
