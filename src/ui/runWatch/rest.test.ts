import { describe, expect, it } from 'vitest'
import { HOVER_DELAY } from '../kit/Tooltip'
import { changesIn, markUnder, NO_REST, pointerMoved, REACH, restedAt, restsAnew } from './rest'
import type { Rest } from './rest'

const STAY = 1000
/** The mark of a stop as it stands on the page: 34 x 33 px. */
const stop = { shape: 'review', box: { x: 100, y: 100, width: 34, height: 33 } }
const plain = { shape: 'deploy', box: { x: 136, y: 100, width: 22, height: 27 } }

describe('which mark a pointer is on', () => {
  it('a mark holds the pointer on it and six pixels round it, and no further', () => {
    expect(REACH).toBe(6)
    expect(markUnder([stop], 117, 116)).toBe(stop)
    expect(markUnder([stop], 94, 94)).toBe(stop)
    expect(markUnder([stop], 140, 139)).toBe(stop)
    expect(markUnder([stop], 93, 116)).toBeNull()
    expect(markUnder([stop], 117, 140)).toBeNull()
    expect(markUnder([], 117, 116)).toBeNull()
  })

  it('of two marks whose reaches both hold it, the one whose middle is nearer', () => {
    // Both reaches hold 131 to 140 across: 137 is 20 px from the stop's middle (117) and 10 px from the plain one's (147); 131 is 14 px and 16 px.
    expect(markUnder([stop, plain], 137, 113)).toBe(plain)
    expect(markUnder([plain, stop], 131, 113)).toBe(stop)
  })
})

describe('the rule of rest', () => {
  /** The hover that is up at `now`, and the rule as it then stands. */
  const at = (rest: Rest, now: number, stay: number | null = STAY): Rest => restedAt(rest, now, stay)

  it('the hover comes when the pointer has rested in the reach for as long as a tooltip waits, with no press', () => {
    expect(HOVER_DELAY).toBe(450)
    const came = pointerMoved(NO_REST, 'review', 1000)
    expect(at(came, 1449).shown).toBeNull()
    expect(at(came, 1450).shown).toBe('review')
    expect(changesIn(came, 1000, STAY)).toBe(450)
    expect(changesIn(at(came, 1450), 1450, STAY)).toBeNull()
  })

  it('a move inside the reach, or outside every reach, changes nothing', () => {
    const came = pointerMoved(NO_REST, 'review', 1000)
    expect(pointerMoved(came, 'review', 1300)).toBe(came)
    expect(pointerMoved(NO_REST, null, 1300)).toBe(NO_REST)
  })

  it('a mark that moves 333 ms into the rest: no hover at 450 ms, a hover 450 ms after it stood', () => {
    const came = pointerMoved(NO_REST, 'review', 1000)
    // The mark took another seat and still holds the pointer: rested on from then.
    const moved = restsAnew(came, 'review', 1333)
    expect(at(moved, 1450).shown).toBeNull()
    expect(at(moved, 1782).shown).toBeNull()
    expect(at(moved, 1783).shown).toBe('review')
    // The mark left the pointer: it brings nothing.
    const left = restsAnew(came, null, 1333)
    expect(at(left, 5000).shown).toBeNull()
    expect(changesIn(left, 1333, STAY)).toBeNull()
  })

  it('a mark that comes under a pointer at rest is rested on from then', () => {
    const came = restsAnew(NO_REST, 'review', 2000)
    expect(at(came, 2449).shown).toBeNull()
    expect(at(came, 2450).shown).toBe('review')
  })

  it('a stop that comes under a pointer left on the mark shows its values with no move of the pointer', () => {
    // The pointer has been in the reach for long; the key that sent the run on took the hover away at once.
    const stopCame = restsAnew(NO_REST, 'review', 9000)
    expect(at(stopCame, 9450).shown).toBe('review')
    // The next stop is at another shape whose mark now holds the same pointer.
    const next = restsAnew(NO_REST, 'deploy', 12_000)
    expect(at(next, 12_450).shown).toBe('deploy')
  })

  it('out and back within the time a card stays: kept, with no second wait', () => {
    const up = at(pointerMoved(NO_REST, 'review', 1000), 1450)
    const out = pointerMoved(up, null, 2000)
    expect(at(out, 2999).shown).toBe('review')
    expect(changesIn(out, 2000, STAY)).toBe(1000)
    const back = pointerMoved(out, 'review', 2900)
    expect(back.leftAt).toBeNull()
    expect(at(back, 2901).shown).toBe('review')
    expect(at(back, 60_000).shown).toBe('review')
  })

  it('out for as long as a card stays: gone; and back after that waits a rest again', () => {
    const up = at(pointerMoved(NO_REST, 'review', 1000), 1450)
    const gone = at(pointerMoved(up, null, 2000), 3000)
    expect(gone.shown).toBeNull()
    const back = pointerMoved(gone, 'review', 3100)
    expect(at(back, 3549).shown).toBeNull()
    expect(at(back, 3550).shown).toBe('review')
  })

  it('with "until I move on" no clock takes the hover away', () => {
    const up = at(pointerMoved(NO_REST, 'review', 1000), 1450, null)
    const out = pointerMoved(up, null, 2000)
    expect(at(out, 600_000, null).shown).toBe('review')
    expect(changesIn(out, 2000, null)).toBeNull()
  })

  it('a shake of 8 px across the edge of the reach changes nothing while the hover is up', () => {
    let rest = at(pointerMoved(NO_REST, 'review', 1000), 1450)
    for (let step = 0; step < 40; step++) {
      const now = 2000 + step * 50
      rest = at(pointerMoved(rest, step % 2 === 0 ? null : 'review', now), now)
      expect(rest.shown).toBe('review')
    }
  })

  it('a press, a key, the wheel or a view that moves leave nothing: the hover is gone at once and waits for a new rest', () => {
    const up = at(pointerMoved(NO_REST, 'review', 1000), 1450)
    expect(up.shown).toBe('review')
    expect(at(NO_REST, 2000).shown).toBeNull()
    // The pointer still in the reach moves a pixel: a rest begins again.
    const again = pointerMoved(NO_REST, 'review', 2100)
    expect(at(again, 2549).shown).toBeNull()
    expect(at(again, 2550).shown).toBe('review')
  })

  it('from one mark to another the first hover stays its time and the second comes after its own rest', () => {
    const up = at(pointerMoved(NO_REST, 'review', 1000), 1450)
    const over = pointerMoved(up, 'deploy', 2000)
    expect(at(over, 2449).shown).toBe('review')
    expect(at(over, 2450).shown).toBe('deploy')
  })
})
