import { placeWelcome, WELCOME_GAP, WELCOME_NARROWEST } from '../factory/welcomeOnce'
import type { Box, WelcomePlace } from '../factory/welcomeOnce'

/**
 * Where the tutorial's card stands: where the welcome card would (`placeWelcome`, asked as it is), but high. The
 * welcome card is read once and goes; with too little room beside the open view's card it keeps its width and
 * stands under that card, in the middle of the stage. The tutorial's card stays for a whole tutorial, over the
 * drawing the person works on: with a place beside, at the top (or, in 3D, just under the view cube's corner),
 * it stands there, narrower, and goes under only when there is none. Pure.
 */

/** The view cube stands in the top right corner of the 3D view: this far in and down, at the most, as it turns. */
export const VIEW_CUBE_CORNER = 120

export function placeCard(stage: { width: number; height: number }, others: readonly Box[], heightAt: (width: number) => number, spatial: boolean): WelcomePlace {
  const asked = placeWelcome(stage, others, heightAt)
  if (asked.top <= WELCOME_GAP) return asked
  // Asked again as if the stage ended just under where the card may stand: what is lower is then no place at all.
  const tallest = heightAt(WELCOME_NARROWEST)
  const clear = (place: WelcomePlace): boolean => {
    const bottom = place.top + heightAt(place.width)
    return !others.some((box) => box.right > box.left && box.bottom > box.top && place.left < box.right && box.left < place.left + place.width && place.top < box.bottom && box.top < bottom)
  }
  for (const down of spatial ? [0, VIEW_CUBE_CORNER + WELCOME_GAP] : [0]) {
    const high = placeWelcome({ width: stage.width, height: Math.min(stage.height, down + tallest + 2 * WELCOME_GAP) }, others, heightAt)
    if (high.top < asked.top && high.top + heightAt(high.width) <= stage.height - WELCOME_GAP && clear(high)) return high
  }
  return asked
}
