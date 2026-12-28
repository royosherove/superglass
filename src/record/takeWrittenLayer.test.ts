import { describe, expect, it } from 'vitest'
import type { ID } from '../model/types'
import { TAKE_MOST_MS } from './take'
import type { At, Take } from './take'
import { TAKE_LAYER_MOST } from './takeLayer'
import { bytesOfTake, takeOfBytes } from './takesKept'
import { readTake, writeTake } from './takeWritten'
import { MADE, richTake, stillTake, taken, turned, written } from './takeWrittenTestkit'
import type { Raw } from './takeWrittenTestkit'

type Track = ReadonlyArray<At<ID>>

/** The cellar is in hand at the press, then the loft, then the cellar again. */
const HELD: Track = [
  { ms: 0, is: 'cellar' },
  { ms: 240, is: 'loft' },
  { ms: 610, is: 'cellar' },
]
const HELD_ROWS = '[[0,"cellar"],[240,"loft"],[610,"cellar"]]'
const STILL = stillTake()
const holding = (layer: Track = HELD, bare: Take = STILL): Take => ({ ...bare, layer })
/** A written take whose track of the layer in hand is these rows. */
const withRows = (rows: unknown, bare: Take = STILL): string => turned(holding(HELD, bare), (raw) => void (raw.layer = rows))
/** A take of one second with every other track. */
const FULL: Take = {
  ...richTake(),
  length: 1000,
  pointer: [{ ms: 0, is: { x: 0.25, y: 0.5, down: true } }],
  selection: [{ ms: 100, is: { nodeIds: ['crane'], edgeIds: [] } }],
  commands: [{ ms: 120, is: { id: 'yard.sweep', byKey: false } }],
  hover: [{ ms: 90, is: { nodeId: 'winch', edgeId: null, loopId: null } }],
}
const weighs = (text: string): number => new TextEncoder().encode(text).length

/** The rows that were read of the track, and the take that came of the text. */
function readOf(text: string): { counted: number; layer: Track | undefined; plays: boolean } {
  let counted = 0
  const answer = readTake(text, (work, many) => void (work === 'layer' && (counted += many)))
  return { counted, layer: answer.ok ? answer.take.layer : undefined, plays: answer.ok }
}

describe('the layer in hand of a take as it is written', () => {
  it('stands last, a row of its time and the id of the layer, and leaves the rest of the text to the letter', () => {
    for (const bare of [STILL, FULL]) {
      const text = written(holding(HELD, bare))
      expect(text.endsWith(`,"layer":${HELD_ROWS}}`)).toBe(true)
      expect(`${text.slice(0, text.indexOf(',"layer"'))}}`).toBe(written(bare))
      expect((JSON.parse(text) as Raw).version).toBe(1)
    }
  })

  it('is written without the key for a take that holds no entry, and such a text is read to a take with no track', () => {
    expect(written(holding([]))).toBe(written(STILL))
    expect(['layer' in taken(written(STILL)), 'layer' in taken(withRows([]))]).toEqual([false, false])
  })

  it('is read back entry for entry beside every other track, and through the doors of the kept recordings', () => {
    const take = holding(HELD, FULL)
    const back = taken(written(take))
    expect(back.layer).toEqual(HELD)
    expect([back.pointer, back.selection, back.commands, back.hover]).toEqual([take.pointer, take.selection, take.commands, take.hover])
    const read = takeOfBytes(bytesOfTake({ take, made: MADE }) as Uint8Array<ArrayBuffer>)
    expect(read.ok && read.take.layer).toEqual(HELD)
  })

  it('adds 21 bytes to a take in which the layer never changed, and 14 for a change more', () => {
    const one = weighs(written(holding(HELD.slice(0, 1))))
    expect(one - weighs(written(STILL))).toBe('"layer":[[0,"cellar"]]'.length + 1)
    expect(weighs(written(holding(HELD.slice(0, 2)))) - one).toBe(',[240,"loft"]'.length)
  })
})

describe('a track of the layer in hand that is not as a track is', () => {
  it.each<[string, unknown]>([
    ['is no list', { 0: [0, 'cellar'] }],
    ['is a text', 'cellar'],
    ['holds a hole', [[0, 'cellar'], null, [600, 'loft']]],
    ['holds a row of its time alone', [[0, 'cellar'], [600]]],
    ['holds a row with no list', [[0, 'cellar'], 'loft']],
    ['holds an id of 81 letters', [[0, 'c'.repeat(81)]]],
    ['holds an empty id', [[0, '']]],
    ['holds a number for an id', [[0, 7]]],
    ['holds an id with a space', [[0, String.fromCodePoint(99, 32, 100)]]],
    ['holds a time that runs back', [[0, 'cellar'], [600, 'loft'], [599, 'cellar']]],
    ['holds a time before the press', [[-1, 'cellar']]],
    ['holds a part of a millisecond', [[0.5, 'cellar']]],
    ['holds a time that is a text', [['0', 'cellar']]],
    ['holds a time after the end', [[0, 'cellar'], [1_001, 'loft']]],
  ])('is dropped whole where it %s: the take is the one without the track', (_, rows) => {
    const text = withRows(rows, FULL)
    expect(readOf(text)).toMatchObject({ layer: undefined, plays: true })
    expect(taken(text)).toEqual(taken(written(FULL)))
  })

  it('is dropped before a row is read where it holds more rows than a track may, and read whole at the bound', () => {
    const rows = (many: number) => Array.from({ length: many }, (_, at) => [at * 33, `floor-${at}`])
    const longest: Take = { ...STILL, length: TAKE_MOST_MS }
    expect(readOf(withRows(rows(TAKE_LAYER_MOST + 1), longest))).toEqual({ counted: 0, layer: undefined, plays: true })
    const read = readOf(withRows(rows(TAKE_LAYER_MOST), longest))
    expect([read.counted, read.layer?.length]).toEqual([TAKE_LAYER_MOST, TAKE_LAYER_MOST])
  })

  it('is written without the track where an entry in memory names no id: the take is kept', () => {
    for (const bad of ['c'.repeat(81), '', 7 as unknown as string]) expect(writeTake(holding([{ ms: 10, is: bad }]), { made: MADE })).toEqual({ ok: true, text: written(STILL) })
  })

  it('keeps an id that the drawing does not hold, and passes over what a row holds after its two', () => {
    expect(readOf(withRows([[-0, 'never-drawn', 'more']])).layer).toEqual([{ ms: 0, is: 'never-drawn' }])
  })
})
