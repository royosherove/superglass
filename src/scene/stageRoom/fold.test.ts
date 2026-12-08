import { describe, expect, it } from 'vitest'
import { placeKey, placeRoom } from '../../stageRoom'
import type { Declared, Placed, RoomAnswer, RoomInput, RoomSize } from '../../stageRoom'
import { BAR, LOW_WINDOWS, lowPhasesRoom, touched } from '../../stageRoom/testkit'
import { foldedSize, placeFolding, standsFolded } from './fold'
import type { Folds } from './fold'

/** One button of the tools with the bar's own padding, as the page measures it. */
const BUTTON: RoomSize = { width: 38, height: 38 }
/** The tools with much in them and one form: at the low windows some rooms have no place for them. */
const TOOLS: Declared = { ...BAR, sizes: [{ width: 954, height: 38 }] }
const KEY = placeKey(TOOLS)
const FOLDS: Folds = new Map([[KEY, BUTTON]])
const PRESSED = ['Ticket', 'Build', 'Reviewer agent', 'Review', 'Deploy pipeline', 'Production']

/** The view "Phases" as the page showed it at the two low windows, each shape pressed, with these tools declared. */
const roomsWith = (tools: Declared) => LOW_WINDOWS.flatMap((window) => PRESSED.map((pressed) => ({ name: `${window}, ${pressed}`, input: { ...lowPhasesRoom(window, pressed), things: [tools] } })))

/** The one function, counting how often it is asked. */
function counted() {
  const answers: RoomAnswer[] = []
  return { answers, ask: (input: RoomInput) => answers[answers.push(placeRoom(input)) - 1] }
}

const barOf = (answer: RoomAnswer): Placed | undefined => answer.places.get(KEY)

describe('the fold: a second ask of the one function', () => {
  const hides = roomsWith(TOOLS)
  const stands = roomsWith(BAR)

  it('holds rooms of both kinds: the wide tools hidden in every one, the tools as the page measured them standing in every one', () => {
    expect(hides.map(({ input }) => barOf(placeRoom(input))?.hidden)).toEqual(hides.map(() => true))
    expect(stands.map(({ input }) => barOf(placeRoom(input))?.hidden)).toEqual(stands.map(() => false))
  })

  it.each(hides)('$name: tools hidden at their own sizes stand folded, at one button’s size, on nothing they may not touch', ({ input }) => {
    const { answers, ask } = counted()
    const bar = barOf(placeFolding(ask, input, FOLDS, false).answer)
    expect(answers).toHaveLength(2)
    expect(standsFolded(TOOLS, bar)).toBe(true)
    expect(bar?.box).toMatchObject(BUTTON)
    expect(bar ? touched(bar.box, input) : ['no place']).toEqual([])
  })

  it.each(stands)('$name: where the tools have a place whole the answer is the function’s first, untouched, and it is asked once', ({ input }) => {
    const { answers, ask } = counted()
    expect(placeFolding(ask, input, FOLDS, false).answer).toBe(answers[0])
    expect(answers).toHaveLength(1)
  })

  it('asks once for a thing that has no folded size, hidden or not', () => {
    const { answers, ask } = counted()
    expect(placeFolding(ask, hides[0].input, new Map(), false)).toEqual({ answer: answers[0], held: false })
    expect(answers).toHaveLength(1)
  })

  it('keeps the first answer’s hidden place, with what it says to close, where the button has no place either', () => {
    const { input } = hides[0]
    const asWide: Folds = new Map([[KEY, TOOLS.sizes[0]]])
    const whole = barOf(placeRoom(input))
    expect(whole?.said).not.toBeNull()
    expect(barOf(placeFolding(placeRoom, input, asWide, false).answer)).toEqual(whole)
  })

  describe('no flicker', () => {
    const tight = hides[0].input
    const folded = placeFolding(placeRoom, tight, FOLDS, false).answer
    /** The same selection with nothing in the tools’ way: they have a place whole. */
    const wide: RoomInput = { ...tight, stage: { width: 2400, height: 1400 }, free: { x: 0, y: 0, width: 2400, height: 1400 }, fixed: [], drawing: { names: [], shapes: [], middles: [] }, pressed: null, before: folded.places }

    it('the same room asked again gives the same folded place', () => {
      expect(barOf(placeFolding(placeRoom, { ...tight, before: folded.places }, FOLDS, false).answer)).toEqual(barOf(folded))
    })

    it('while the room is told anew a folded thing stays folded though it has a place whole, and says that its form waits', () => {
      expect(barOf(placeRoom(wide))?.hidden).toBe(false)
      const { answer, held } = placeFolding(placeRoom, wide, FOLDS, true)
      expect(standsFolded(TOOLS, barOf(answer))).toBe(true)
      expect(held).toBe(true)
    })

    it('once the room rests the form is chosen anew: whole where it has a place', () => {
      const { answer, held } = placeFolding(placeRoom, wide, FOLDS, false)
      expect(barOf(answer)?.hidden).toBe(false)
      expect(barOf(answer)?.size).toBeLessThan(foldedSize(TOOLS))
      expect(held).toBe(false)
    })

    it('a thing folded for another selection is not kept folded', () => {
      const other: RoomInput = { ...wide, selection: wide.selection && { ...wide.selection, ids: ['another'] } }
      expect(standsFolded(TOOLS, barOf(placeFolding(placeRoom, other, FOLDS, true).answer))).toBe(false)
    })

    it('a thing kept folded that has no place folded stands whole: the first answer, whole', () => {
      const whole = placeRoom(wide)
      const hidden = placeRoom(tight)
      const ask = (input: RoomInput): RoomAnswer => (input.things[0].sizes[0] === BUTTON ? hidden : whole)
      expect(placeFolding(ask, wide, FOLDS, true)).toEqual({ answer: whole, held: false })
    })
  })
})
