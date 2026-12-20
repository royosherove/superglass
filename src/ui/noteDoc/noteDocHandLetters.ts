import { charactersOf } from '../../model/drawingPictureRoom'
import { EXPLAIN_LIMITS } from '../../model/explanationRead'
import { PICTURE_GONE } from '../../model/noteDocPictures'
import { handWith } from './noteDocHandSteps'
import type { HandSteps, Way } from './noteDocHandSteps'

/*
 * THE PICTURES THAT THE HANDS OF A DIALOG HOLD (./noteDocHandSteps.ts) have a bound of their letters, with a
 * picture that many hands hold counted once. Past it the pictures of the oldest texts go first: such a text
 * keeps its words, and its hand becomes one with the place of the picture empty, which the note says as it
 * says any picture that is gone. The pictures that the note came with stay: the drawing holds them as long as
 * the dialog is open.
 */

/**
 * As many letters of pictures as the hands of the list hold after a new text: four times the pictures of a
 * note at their largest, so the hand shown and three changes of all its pictures behind it.
 */
export const PICTURE_LETTERS_KEPT = 4 * EXPLAIN_LIMITS.pictures * EXPLAIN_LIMITS.picture

/**
 * Holds the pictures of the list within `PICTURE_LETTERS_KEPT`: from the newest text back a picture stays
 * while the bound has room for it, and from the first that has none every older one goes. The newest hand
 * and the one that the dialog opened with stay whole; the texts that shared a hand share the one that takes
 * its place, so the list goes on telling which texts stand between two of their own hand.
 */
function letGoOldestPictures({ stood, began }: HandSteps): void {
  const stay = new Set([PICTURE_GONE, ...began, ...stood[stood.length - 1].hand])
  let room = PICTURE_LETTERS_KEPT - charactersOf([...stay])
  let full = false
  const stays = (picture: string): boolean => {
    if (stay.has(picture)) return true
    full ||= picture.length > room
    if (full) return false
    stay.add(picture)
    room -= picture.length
    return true
  }
  const turned = new Map<readonly string[], readonly string[]>()
  for (const one of stood.toReversed()) {
    const hand = turned.get(one.hand) ?? (one.hand.every(stays) ? one.hand : one.hand.map((picture) => (stay.has(picture) ? picture : PICTURE_GONE)))
    turned.set(one.hand, hand)
    one.hand = hand
  }
}

/**
 * `handWith` of the list, with its pictures held within the bound: they are counted where a new text comes
 * with another hand than the text shown, since the same hand brings no picture.
 */
export function handWithin(steps: HandSteps, text: string, hand: readonly string[], way: Way): readonly string[] {
  const shown = steps.stood[steps.at].hand
  const handed = handWith(steps, text, hand, way)
  if (way === 'new' && hand !== shown) letGoOldestPictures(steps)
  return handed
}
