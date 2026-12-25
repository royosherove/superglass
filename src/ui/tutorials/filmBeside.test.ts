import { describe, expect, it } from 'vitest'
import type { Box } from '../factory/welcomeOnce'
import { filmBeside } from './filmBeside'

/* Where the film opens beside a narrow card, on the stage as it measures at 1280 x 720 (932 x 614), the film 384 x 216. */

const STAGE = { width: 932, height: 614 }
const FILM = { width: 384, height: 216 }
const card = (left: number, top: number, width: number, height: number): Box => ({ left, top, right: left + width, bottom: top + height })
const meet = (a: Box, b: Box): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
const boxOf = ({ left, top }: { left: number; top: number }): Box => ({ left, top, right: left + FILM.width, bottom: top + FILM.height })

describe('filmBeside', () => {
  it('opens right of a card at the left of the stage, level with its top', () => {
    expect(filmBeside(card(20, 271, 320, 187), STAGE, FILM)).toEqual({ left: 340, top: 271 })
  })

  it('opens left of a card at the right of the stage', () => {
    expect(filmBeside(card(610, 127, 240, 222), STAGE, FILM)).toEqual({ left: 226, top: 127 })
  })

  it('rises beside a card at the foot of the stage, so that the stage holds it whole', () => {
    expect(filmBeside(card(20, 420, 320, 174), STAGE, FILM)).toEqual({ left: 340, top: 614 - 216 })
  })

  it('opens under a card in the middle of the stage, where neither side holds it, and over one at the foot', () => {
    expect(filmBeside(card(306, 12, 320, 187), STAGE, FILM)).toEqual({ left: 306, top: 199 })
    expect(filmBeside(card(306, 420, 320, 187), STAGE, FILM)).toEqual({ left: 306, top: 204 })
  })

  it.each([
    ['at the left', card(20, 271, 320, 187)],
    ['at the right', card(610, 127, 240, 222)],
    ['in the middle', card(306, 200, 320, 187)],
    ['at the top right', card(672, 12, 240, 222)],
    ['at the foot left', card(20, 392, 240, 222)],
  ])('lies whole on the stage and on nothing of a card %s', (_where, at) => {
    const film = boxOf(filmBeside(at, STAGE, FILM))

    expect([film.left >= 0, film.top >= 0, film.right <= STAGE.width, film.bottom <= STAGE.height, meet(film, at)]).toEqual([true, true, true, true, false])
  })

  it('stays on a stage too small to hold it beside the card: on the side with more of the stage, as far in as the stage goes', () => {
    const small = { width: 500, height: 300 }

    expect(filmBeside(card(20, 20, 240, 222), small, FILM)).toEqual({ left: 116, top: 20 })
    expect(filmBeside(card(240, 20, 240, 222), small, FILM)).toEqual({ left: 0, top: 20 })
  })
})
