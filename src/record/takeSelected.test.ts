import { describe, expect, it } from 'vitest'
import type { Selection } from '../model/types'
import { TAKE_POINTER_MOST } from './take'
import type { At, Take } from './take'
import { NOTHING_SELECTED, sameSelected, selectedAt, TAKE_SELECTED_IDS_MOST, TAKE_SELECTED_MOST, takeShowsSelected } from './takeSelected'
import { stillTake, taken, written } from './takeWrittenTestkit'

const shapes = (...nodeIds: string[]): Selection => ({ nodeIds, edgeIds: [] })
const lines = (...edgeIds: string[]): Selection => ({ nodeIds: [], edgeIds })
/** A take of the still drawing with this track of the selection. */
const selecting = (track: ReadonlyArray<At<Selection>>): Take => ({ ...stillTake(), selection: track })

describe('what was selected at a millisecond of a take', () => {
  const kiln = shapes('kiln')
  const both = shapes('kiln', 'press')
  const take = selecting([
    { ms: 200, is: kiln },
    { ms: 450, is: both },
    { ms: 700, is: lines('belt') },
  ])

  it.each([
    ['before the first entry', 199, NOTHING_SELECTED],
    ['at the first entry', 200, kiln],
    ['between two entries', 449, kiln],
    ['at the second entry', 450, both],
    ['after the last entry', 9_000, take.selection?.[2].is],
  ])('is, %s, the object that the take holds', (_, ms, held) => {
    expect(selectedAt(take, ms)).toBe(held)
  })

  it('is nothing at every millisecond of a take that holds no track', () => {
    expect(selectedAt(stillTake(), 0)).toBe(NOTHING_SELECTED)
    expect(selectedAt(stillTake(), 500)).toBe(NOTHING_SELECTED)
  })

  it('reads at most 16 entries of a track of 18,001', () => {
    const long = selecting(Array.from({ length: 18_001 }, (_, at) => ({ ms: at * 33, is: shapes(`s${at}`) })))
    for (const ms of [0, 1, 33 * 9_000, 33 * 18_000, 33 * 18_000 + 5]) {
      let read = 0
      selectedAt(long, ms, () => (read += 1))
      expect(read).toBeLessThanOrEqual(16)
    }
    expect(selectedAt(long, 33 * 9_000 + 1).nodeIds).toEqual(['s9000'])
  })

  it('holds as many entries as the track of the pointer, and 200,000 ids in all of them', () => {
    expect(TAKE_SELECTED_MOST).toBe(TAKE_POINTER_MOST)
    expect(TAKE_SELECTED_IDS_MOST).toBe(200_000)
  })
})

describe('two selections', () => {
  it.each([
    ['one object', NOTHING_SELECTED, NOTHING_SELECTED, true],
    ['the same ids in two objects', { nodeIds: ['kiln'], edgeIds: ['belt'] }, { nodeIds: ['kiln'], edgeIds: ['belt'] }, true],
    ['another shape', shapes('kiln'), shapes('press'), false],
    ['one shape more', shapes('kiln'), shapes('kiln', 'press'), false],
    ['another order', shapes('kiln', 'press'), shapes('press', 'kiln'), false],
    ['a connector more', shapes('kiln'), { nodeIds: ['kiln'], edgeIds: ['belt'] }, false],
  ])('are the same or not where they hold %s', (_, a, b, same) => {
    expect(sameSelected(a, b)).toBe(same)
  })
})

describe('whether a film of a take can show something selected', () => {
  /** A track that counts how often its entries are walked. */
  function counted(track: Array<At<Selection>>): { take: Take; walks: () => number } {
    let walks = 0
    const real = track.some.bind(track)
    track.some = (...asked) => {
      walks += 1
      return real(...asked)
    }
    return { take: selecting(track), walks: () => walks }
  }

  it('is found once a take: asked again, no entry is read', () => {
    const { take, walks } = counted([
      { ms: 10, is: lines('belt') },
      { ms: 20, is: shapes('kiln') },
    ])
    expect(takeShowsSelected(take)).toBe(true)
    expect(takeShowsSelected(take)).toBe(true)
    expect(walks()).toBe(1)
  })

  it('is yes for a take that holds connectors alone', () => {
    expect(takeShowsSelected(selecting([{ ms: 10, is: lines('belt', 'chute') }]))).toBe(true)
  })

  it('is found once for a take that holds connectors alone too', () => {
    const { take, walks } = counted([
      { ms: 10, is: NOTHING_SELECTED },
      { ms: 20, is: lines('belt') },
    ])
    expect([takeShowsSelected(take), takeShowsSelected(take), walks()]).toEqual([true, true, 1])
  })

  it.each([
    ['holds only that a selection was let go', selecting([{ ms: 10, is: NOTHING_SELECTED }])],
    ['holds no track', stillTake()],
  ])('is no for a take that %s', (_, take) => {
    expect(takeShowsSelected(take)).toBe(false)
  })
})

describe('a take with a track of the selection that is kept', () => {
  const bare = stillTake()
  const take: Take = {
    ...bare,
    selection: [
      { ms: 100, is: shapes('kiln') },
      { ms: 300, is: { nodeIds: ['kiln', 'press'], edgeIds: ['belt'] } },
      { ms: 800, is: NOTHING_SELECTED },
    ],
  }

  it('is written with its track last, after the events and after the pointer: a row of its time, the shapes and the connectors, and its time alone where nothing is selected', () => {
    const text = written(take)
    expect(Object.keys(JSON.parse(text) as object)).toEqual(['format', 'version', 'head', 'start', 'events', 'selection'])
    expect(text.endsWith('],"selection":[[100,["kiln"],[]],[300,["kiln","press"],["belt"]],[800]]}')).toBe(true)
    expect(Object.keys(JSON.parse(written({ ...take, pointer: [{ ms: 50, is: null }] })) as object)).toEqual(['format', 'version', 'head', 'start', 'events', 'pointer', 'selection'])
    expect(`${text.slice(0, text.indexOf(',"selection"'))}}`).toBe(written(bare))
  })

  it('read back with a track that holds a connector alone, as a recording kept earlier may, holds that track, and a film of it can show the connector', () => {
    const kept = selecting([
      { ms: 120, is: lines('belt') },
      { ms: 640, is: NOTHING_SELECTED },
    ])
    const back = taken(written(kept))
    expect(back.selection).toEqual(kept.selection)
    expect(takeShowsSelected(back)).toBe(true)
    expect(selectedAt(back, 300)).toEqual(lines('belt'))
  })

  it('holds its track when it is read back, entry for entry by its ids, and a film of it can show a selected shape', () => {
    const back = taken(written(take))
    expect(back.selection).toEqual(take.selection)
    expect(takeShowsSelected(back)).toBe(true)
    expect(selectedAt(back, 300)).toBe(back.selection?.[1].is)
    expect(selectedAt(back, 300)).toEqual({ nodeIds: ['kiln', 'press'], edgeIds: ['belt'] })
    expect(selectedAt(back, 800)).toEqual(NOTHING_SELECTED)
  })
})
