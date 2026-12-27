import { describe, expect, it } from 'vitest'
import { homeLoopRefusalSays } from '../ui/chrome/hints'
import type { HomeLoopParts } from '../flags/whatChanged'
import type { HomeLoop } from '../model/types'
import { HIDDEN_WORDS, homeLoopAdded, homeLoopChangedLine, homeLoopLine, homeLoopListed, homeLoopListedChange, homeLoopPicked, LOOP_NOT_PICKED, LOOPS_TAKES_ONE, MOST_LOOPS_LISTED, noLoopsList, homeLoopRefused, homeLoopsCounted, homeLoopUnseen, homeLoopUpdated, noHiddenTrip, noLoopWide, NO_MORE_LOOPS_FIT, NOTHING_TO_CHANGE } from './homeLoopSaid'

/** A sentence as a person reads it on a line of its own: with a capital letter first. */
const capital = (sentence: string): string => sentence[0].toUpperCase() + sentence.slice(1)

describe('why an operation lays no loop', () => {
  it('says a pair that has its loop, and a full diagram, in the words a hand reads: one refusal has one wording', () => {
    const shapes = { home: '"Client"', end: '"Route"', selfConnects: true }
    expect(capital(homeLoopRefused({ why: 'full' }, shapes))).toBe(homeLoopRefusalSays('full', 'Client', 'Route'))
    // An agent is also told which loop took the pair: it reads no stage.
    expect(capital(homeLoopRefused({ why: 'taken', by: 'h1' }, shapes))).toBe(homeLoopRefusalSays('taken', 'Client', 'Route').replace(/\.$/, ' (h1).'))
  })

  it('has a sentence for every reason of the model, and for a loop that the model made none of without one: its colour', () => {
    const shapes = { home: '"A" (a)', end: '"A" (a)', selfConnects: true }
    expect(homeLoopRefused({ why: 'same' }, shapes)).toBe('a loop goes from one shape out to another and back. To connect "A" (a) to itself, use "connect" with "from" and "to" the same.')
    expect(homeLoopRefused({ why: 'same' }, { ...shapes, selfConnects: false })).toBe('a loop goes from one shape out to another and back: "home" and "end" are both "A" (a).')
    expect(homeLoopRefused({ why: 'noHome' }, shapes)).toBe('"home" is not a shape of this diagram.')
    expect(homeLoopRefused({ why: 'noEnd' }, shapes)).toBe('"end" is not a shape of this diagram.')
    expect(homeLoopRefused(null, shapes)).toBe('"color" must be a colour like "#41e0ff".')
  })

  it('says that no more fit in one sentence: of one more at a full diagram, and of a batch that would leave more', () => {
    expect(NO_MORE_LOOPS_FIT).toBe('no more loops fit: a diagram keeps 2,000 and a document 20,000.')
    expect(homeLoopRefused({ why: 'full' }, { home: '"A" (a)', end: '"B" (b)', selfConnects: true })).toBe(NO_MORE_LOOPS_FIT)
  })
})

describe('the hidden trip of a loop, as it is said', () => {
  const loop = { id: 'h1', home: 'a', end: 'b', color: '#41e0ff' }
  const name = (shape: string) => shape.toUpperCase()

  it('the refusal of what is no word names every word that the field takes, and the sentence of nothing to change names the field', () => {
    expect(HIDDEN_WORDS).toEqual(['out', 'back', 'none'])
    expect(noHiddenTrip('"both"')).toBe('"hidden" must be "out", "back" or "none", not "both".')
    for (const word of HIDDEN_WORDS) expect(noHiddenTrip('7')).toContain(`"${word}"`)
    expect(NOTHING_TO_CHANGE).toContain('"hidden"')
  })

  it('an answer says the trip that is hidden or that both are shown, only where the operation said so; the outline says a hidden trip after the loop', () => {
    expect(homeLoopUpdated({ ...loop, hidden: 'out' }, undefined, undefined, true)).toBe('Updated the loop (h1): the trip out hidden.')
    expect(homeLoopUpdated({ ...loop, hidden: 'back' }, undefined, '#123456', true)).toBe('Updated the loop (h1): colour #123456, the trip back hidden.')
    expect(homeLoopUpdated(loop, undefined, undefined, true)).toBe('Updated the loop (h1): both trips shown.')
    expect(homeLoopUpdated({ ...loop, hidden: 'out' }, undefined, '#123456', false)).toBe('Updated the loop (h1): colour #123456.')
    expect(homeLoopLine({ ...loop, hidden: 'back' }, name)).toBe('loop to B and back (h1), the trip back hidden')
    expect(homeLoopLine(loop, name)).toBe('loop to B and back (h1)')
  })

  it('the outline says the colour of a loop that it is handed, first after the id, in the word that the answer of a change has for it', () => {
    expect(homeLoopLine({ ...loop, outLabel: 'asks', hidden: 'back' }, name, '#123456')).toBe('loop to B and back (h1), colour #123456, text out "asks", the trip back hidden')
    expect(homeLoopUpdated(loop, undefined, '#123456', false)).toBe('Updated the loop (h1): colour #123456.')
  })
})

describe('the two texts of a loop, as they are said', () => {
  const loop = { id: 'h1', home: 'a', end: 'b', color: '#41e0ff' }
  const name = (shape: string) => shape.toUpperCase()
  const LONG = `${'word '.repeat(20)}end`

  it('the sentence of nothing to change names both fields', () => {
    expect(NOTHING_TO_CHANGE).toContain('"outLabel", "backLabel"')
  })

  it('the outline says each text whole after the loop and before the hidden trip, and nothing where a trip says none', () => {
    expect(homeLoopLine({ ...loop, outLabel: 'asks', backLabel: LONG, hidden: 'back' }, name)).toBe(`loop to B and back (h1), text out "asks", text back "${LONG}", the trip back hidden`)
    expect(homeLoopLine({ ...loop, backLabel: 'answers\nlate' }, name)).toBe('loop to B and back (h1), text back "answers late"')
    expect(homeLoopLine({ ...loop, outLabel: '  ' }, name)).toBe('loop to B and back (h1)')
  })

  it('an answer says a text cut to one short line, and of a change only the trips that the operation named', () => {
    expect(homeLoopAdded({ ...loop, outLabel: LONG }, name)).toBe(`Added a loop from A to B (h1), text out "${LONG.slice(0, 48)}…".`)
    expect(homeLoopUpdated({ ...loop, outLabel: 'asks', backLabel: 'answers' }, undefined, undefined, false, ['back'])).toBe('Updated the loop (h1): text back "answers".')
    expect(homeLoopUpdated({ ...loop, outLabel: 'asks' }, undefined, '#123456', true, ['out', 'back'])).toBe('Updated the loop (h1): colour #123456, text out "asks", no text back, both trips shown.')
  })
})

describe('how wide a loop is, as it is said', () => {
  const loop = { id: 'h1', home: 'a', end: 'b', color: '#41e0ff' }
  const name = (shape: string) => shape.toUpperCase()

  it('the sentence of nothing to change names the field, and a refusal says the bounds and what was sent', () => {
    expect(NOTHING_TO_CHANGE).toContain('"backLabel", "wide", "color"')
    expect(noLoopWide('2')).toBe('"wide" must be a number above 0 and at most 1, not 2.')
  })

  it('the outline and the answer of a new loop say the width after the texts and before the hidden trip, and nothing for a loop that says none', () => {
    expect(homeLoopLine({ ...loop, wide: 0.05, outLabel: 'asks', hidden: 'back' }, name)).toBe('loop to B and back (h1), text out "asks", wide 0.05, the trip back hidden')
    expect(homeLoopAdded({ ...loop, wide: 1 }, name)).toBe('Added a loop from A to B (h1), wide 1.')
    expect(homeLoopLine(loop, name)).toBe('loop to B and back (h1)')
    // What memory holds in its place and is no width is not said.
    expect(homeLoopLine({ ...loop, wide: 2 }, name)).toBe('loop to B and back (h1)')
  })

  it('the answer of a change says the width that stands, or that the loop has the usual width again, only where one was sent', () => {
    expect(homeLoopUpdated({ ...loop, wide: 0.05 }, undefined, undefined, false, [], true)).toBe('Updated the loop (h1): wide 0.05.')
    expect(homeLoopUpdated(loop, undefined, '#123456', true, [], true)).toBe('Updated the loop (h1): colour #123456, the usual width, both trips shown.')
    expect(homeLoopUpdated({ ...loop, wide: 0.05 }, undefined, '#123456', false)).toBe('Updated the loop (h1): colour #123456.')
  })
})

describe('a loop in the check and in the list of what changed', () => {
  const name = (shape: string): string => `${shape} "${shape.toUpperCase()}"`
  const loop: HomeLoop = { id: 'h1', home: 'a', end: 'b', color: '#ff8fb1', outLabel: 'retry', hidden: 'back' }
  const NOTHING: HomeLoopParts = { turned: false, trip: false, colour: false, texts: [], wide: false, bends: [], hidden: false, other: false }

  it('the check says two shapes that lie on each other in the words a hand reads', () => {
    const shared = 'two shapes lie on each other'
    expect(homeLoopUnseen({ id: 'h1', home: '"A" (a)', end: '"B" (b)' })).toContain(shared)
    expect(homeLoopRefusalSays('onEachOther', 'A', 'B')).toContain(shared)
  })

  it('the list says a loop that was added or removed with its trip', () => {
    expect(homeLoopListedChange('added', loop, name)).toBe('added loop h1 from a "A" to b "B" and back')
    expect(homeLoopListedChange('removed', { ...loop, out: ['c'], back: ['d'] }, name)).toBe('removed loop h1 from a "A" by c "C" to b "B" and back by d "D"')
  })

  it('the list says what stands of a changed loop in the words of the answer of a change, a turn first and what has no word last', () => {
    expect(homeLoopChangedLine(loop, { ...NOTHING, turned: true }, name)).toBe('changed loop h1: turned round, now from a "A" to b "B"')
    expect(homeLoopChangedLine({ ...loop, out: ['c'] }, { ...NOTHING, trip: true }, name)).toBe('changed loop h1: now from a "A" by c "C" to b "B" and back')
    expect(homeLoopChangedLine(loop, { ...NOTHING, colour: true }, name)).toBe('changed loop h1: colour #ff8fb1')
    expect(homeLoopChangedLine(loop, { ...NOTHING, texts: ['out', 'back'], hidden: true }, name)).toBe('changed loop h1: text out "retry", no text back, the trip back hidden')
    expect(homeLoopChangedLine({ ...loop, wide: 0.3 }, { ...NOTHING, wide: true }, name)).toBe('changed loop h1: wide 0.3')
    expect(homeLoopChangedLine(loop, { ...NOTHING, wide: true, other: true }, name)).toBe('changed loop h1: the usual width, other properties')
    expect(homeLoopChangedLine(loop, { ...NOTHING, other: true }, name)).toBe('changed loop h1: other properties')
  })

  it('the action that selects refuses what is not one loop alone, and what is no list of ids', () => {
    expect(LOOPS_TAKES_ONE).toBe('"loops" takes one loop, and no shapes or connectors beside it.')
    expect(noLoopsList('a list')).toBe('"loops" must be a list with the id of one loop, not a list.')
    expect(MOST_LOOPS_LISTED).toBe(8)
  })

  it('a page says why it did not pick the loop that an action names', () => {
    expect(LOOP_NOT_PICKED.gone('r9')).toBe('This page has no loop r9 on its stage.')
    expect(LOOP_NOT_PICKED.presenting).toBe('The person is presenting: no loop is picked on a page that presents.')
    expect(LOOP_NOT_PICKED.aside('"Sink" is on a layer hidden here')).toBe('The loop was not picked: "Sink" is on a layer hidden here.')
    expect(LOOP_NOT_PICKED.heldBack).toBe('The loop was not picked: the person could not click it on this page either. Other things stand out there for now, and every loop is held back with the rest.')
    expect(LOOP_NOT_PICKED.otherTool).toBe('The loop was not picked: the person could not click it on this page either. They hold a tool that does not select: a click picks a loop only with the tool that selects.')
    expect(LOOP_NOT_PICKED.outOfReach).toBe(
      'The loop was not picked: the person could not click it on this page either. One of its two shapes is not shown, or one of their layers is hidden or out of focus, or both layers are locked.',
    )
  })

  it('the picked loop is said by the word and by what follows it', () => {
    expect([homeLoopPicked(homeLoopListed('h1', 'a "A"', 'b "B"')), homeLoopPicked('h1')]).toEqual(['loop h1 (a "A" to b "B")', 'loop h1'])
  })

  it('the list counts many of a sort', () => {
    expect([homeLoopsCounted('added', 5), homeLoopsCounted('removed', 2000), homeLoopsCounted('changed', 4)]).toEqual(['added 5 loops', 'removed 2000 loops', 'changed 4 loops'])
  })
})
