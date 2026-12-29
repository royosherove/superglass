import { describe, expect, it } from 'vitest'
import { LIMITS } from '../model/validate'
import type { LayerStrength } from '../scene/layerDive'
import { TAKE_MOST_MS } from './take'
import type { Take } from './take'
import { bytesOfTake, takeOfBytes } from './takesKept'
import { TAKE_STRENGTH_LAYERS_MOST, TAKE_STRENGTHS_MOST } from './takeStrength'
import { readTake, writeTake } from './takeWritten'
import { MADE, richTake, stillTake, taken, turned, written } from './takeWrittenTestkit'

type Track = NonNullable<Take['strengths']>

const strong = (layer: string, fade: number, fadeTo: number, shown = 1, shownTo = 1): LayerStrength => ({ layer, fade, fadeTo, shown, shownTo })
/** Every layer is whole at the press; then the loft fades, and the cellar stays out of sight. */
const NOTED: Track = [
  { ms: 0, is: [] },
  { ms: 240, is: [strong('loft', 0.93, 0.4)] },
  { ms: 610, is: [strong('loft', 0.4, 0.4), strong('cellar', 1, 1, 0.25, 1)] },
]
const ROWS = '[[0],[240,["loft",0.93,0.4]],[610,["loft",0.4,0.4],["cellar",1,1,0.25,1]]]'
const STILL = stillTake()
const FULL: Take = { ...richTake(), length: 1000, layer: [{ ms: 0, is: 'loft' }], model: [{ ms: 90, is: { shape: 'shed', inHand: false } }] }
const holding = (strengths: Track = NOTED, bare: Take = STILL): Take => ({ ...bare, strengths })
const withRows = (rows: unknown, bare: Take = STILL): string => turned(holding(NOTED, bare), (raw) => void (raw.strengths = rows))

function readOf(text: string): { counted: number; strengths: Track | undefined; plays: boolean } {
  let counted = 0
  const answer = readTake(text, (work, many) => void (work === 'strengths' && (counted += many)))
  return { counted, strengths: answer.ok ? answer.take.strengths : undefined, plays: answer.ok }
}

describe('the strength of the layers of a take as it is written', () => {
  it('stands last, a row of its time and a list for each layer, and leaves the rest of the text to the letter', () => {
    for (const bare of [STILL, FULL]) {
      const text = written(holding(NOTED, bare))
      expect(text.endsWith(`,"strengths":${ROWS}}`)).toBe(true)
      expect(`${text.slice(0, text.indexOf(',"strengths"'))}}`).toBe(written(bare))
    }
  })

  it('is read back entry for entry beside the other tracks, and through the doors of the kept recordings', () => {
    const take = holding(NOTED, FULL)
    const back = taken(written(take))
    expect([back.strengths, back.layer, back.model]).toEqual([NOTED, take.layer, take.model])
    const read = takeOfBytes(bytesOfTake({ take, made: MADE }) as Uint8Array<ArrayBuffer>)
    expect(read.ok && read.take.strengths).toEqual(NOTED)
  })

  it('adds 18 bytes to a take in which every layer stayed whole, and no key to one without the track', () => {
    expect(written(holding([{ ms: 0, is: [] }])).length - written(STILL).length).toBe(',"strengths":[[0]]'.length)
    expect([written(holding([])), 'strengths' in taken(written(STILL)), 'strengths' in taken(withRows([]))]).toEqual([written(STILL), false, false])
  })
})

describe('a track of the strengths that is not as a track is', () => {
  it.each<[string, unknown]>([
    ['is no list', { 0: [0] }],
    ['holds a hole', [[0], null]],
    ['holds a row with no list', [[0], 'loft']],
    ['holds a row of nothing', [[]]],
    ['holds a layer that is no list', [[0, 'loft']]],
    ['holds a layer with no number', [[0, ['loft']]]],
    ['holds a layer of four', [[0, ['loft', 1, 1, 0]]]],
    ['holds a layer of six', [[0, ['loft', 1, 1, 0, 0, 0]]]],
    ['holds an empty id', [[0, ['', 1, 1]]]],
    ['holds an id of 81 letters', [[0, ['c'.repeat(81), 1, 1]]]],
    ['holds a number for an id', [[0, [7, 1, 1]]]],
    ['holds a number above one', [[0, ['loft', 1.01, 1]]]],
    ['holds a number below nought', [[0, ['loft', 1, 1, -0.1, 1]]]],
    ['holds a text for a number', [[0, ['loft', '1', 1]]]],
    ['holds nothing for a number', [[0, ['loft', 1, null]]]],
    ['names a layer twice in a row', [[0, ['loft', 0, 0], ['cellar', 1, 0], ['loft', 1, 1]]]],
    ['holds a time that runs back', [[0], [600], [599]]],
    ['holds a time before the press', [[-1]]],
    ['holds a part of a millisecond', [[0.5]]],
    ['holds a time after the end', [[0], [1_001]]],
  ])('is dropped whole where it %s: the take is the one without the track', (_, rows) => {
    const text = withRows(rows, FULL)
    expect(readOf(text)).toMatchObject({ strengths: undefined, plays: true })
    expect(taken(text)).toEqual(taken(written(FULL)))
  })

  const longest: Take = { ...STILL, length: TAKE_MOST_MS }
  const layers = (many: number) => Array.from({ length: many }, (_, at) => [`l${at}`, 0, 0])

  it('is dropped before a row is read where it holds more rows than a track may, and read whole at the bound', () => {
    const rows = (many: number) => Array.from({ length: many }, (_, at) => [at * 33])
    expect(readOf(withRows(rows(TAKE_STRENGTHS_MOST + 1), longest))).toEqual({ counted: 0, strengths: undefined, plays: true })
    expect(readOf(withRows(rows(TAKE_STRENGTHS_MOST), longest)).strengths).toHaveLength(TAKE_STRENGTHS_MOST)
  })

  it('is dropped before a layer is read where a row names more than a drawing may have, or all rows more than a take may', () => {
    expect(readOf(withRows([[0, ...layers(LIMITS.layers + 1)]]))).toEqual({ counted: 1, strengths: undefined, plays: true })
    expect(readOf(withRows([[0, ...layers(LIMITS.layers)]])).strengths![0].is).toHaveLength(LIMITS.layers)
    const full = Math.floor(TAKE_STRENGTH_LAYERS_MOST / LIMITS.layers)
    const rows = (many: number) => Array.from({ length: many }, (_, at) => [at, ...layers(LIMITS.layers)])
    expect(readOf(withRows(rows(full), longest)).strengths).toHaveLength(full)
    expect(readOf(withRows(rows(full + 1), longest)).strengths).toBeUndefined()
  })

  it('is left out where an entry in memory is none: the take is kept', () => {
    for (const bad of [strong('', 1, 0), strong('loft', Number.NaN, 0), strong('loft', 2, 0)]) expect(writeTake(holding([{ ms: 10, is: [bad] }]), { made: MADE })).toEqual({ ok: true, text: written(STILL) })
  })

  it('keeps an id that the drawing does not hold', () => {
    expect(readOf(withRows([[-0, ['never-drawn', -0, 1]]])).strengths).toEqual([{ ms: 0, is: [strong('never-drawn', 0, 1)] }])
  })
})
