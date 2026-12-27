import { describe, expect, it } from 'vitest'
import { fileEndsRead } from '../../model/fileEnds'
import { LEFT_SAYS } from './leftSays'
import { PACK_LIMITS } from './manifest'
import { extensionFilesCounted, leftSaid } from './tree'
import type { ExtensionName, TreeCounts } from './tree'

/**
 * The readers of the folder "extensions" of a pack hand its names to one counter, as the folder's listing says
 * them. A name that the listing calls no file is left without a question; one that it calls a file is asked its
 * size, and may have none to say. The counter answers both with one count, until as many names had no size to
 * say as a pack brings files: from there no name is asked.
 */

const [END] = fileEndsRead('extension')
const MOST = PACK_LIMITS.extensionFiles

/** A name of the folder: with a size where it can be asked one, and none where it cannot. */
interface Listed {
  name: string
  bytes: number | null
}
const good = (at: number): Listed => ({ name: `view-${at}${END}`, bytes: 900 })
const dark = (at: number): Listed => ({ name: `dark-${at}${END}`, bytes: null })
const goods = (many: number, from = 0): Listed[] => Array.from({ length: many }, (_, at) => good(from + at))
const darks = (many: number, from = 0): Listed[] => Array.from({ length: many }, (_, at) => dark(from + at))

interface Counted {
  count: number
  left: TreeCounts
  /** How many names were asked their size. */
  asked: number
}

function countedAs(listed: readonly Listed[], kindOf: (one: Listed) => ExtensionName['kind']): Counted {
  let asked = 0
  const names = listed.map((one) => ({ name: one.name, kind: kindOf(one), bytes: one.bytes }))
  const { count, left } = extensionFilesCounted(names, ({ bytes }) => ((asked += 1), bytes))
  return { count, left, asked }
}

/** As a listing hands a name that it calls no file: it is left without a question. */
const atTheLook = (listed: readonly Listed[]): Counted => countedAs(listed, ({ bytes }) => (bytes === null ? 'other' : 'file'))
/** As a listing hands a name that it calls a file: its size is asked afterwards, and it may have none to say. */
const standing = (listed: readonly Listed[]): Counted => countedAs(listed, () => 'file')

describe('a name of the folder "extensions" that cannot be asked its size', () => {
  it('before twelve good files: both readers count 12, and it is left as a name of a kind that is no file', () => {
    const listed = [...darks(3), ...goods(MOST)]
    expect(atTheLook(listed)).toEqual({ count: 12, left: { unknown: 3 }, asked: 12 })
    expect(standing(listed)).toEqual({ count: 12, left: { unknown: 3 }, asked: 15 })
  })

  it('among twelve good files and after them: both readers count 12', () => {
    const among = [...goods(4), dark(0), ...goods(4, 4), dark(1), dark(2), ...goods(4, 8)]
    expect([atTheLook(among).count, standing(among).count]).toEqual([12, 12])
    expect(standing(among).left).toEqual(atTheLook(among).left)
    const after = [...goods(MOST), ...darks(3)]
    expect([atTheLook(after).count, standing(after).count]).toEqual([12, 12])
  })

  it('spends none of the twelve places: a thirteenth good file is the one that is left as one more', () => {
    const listed = [...darks(3), ...goods(MOST + 1)]
    expect(atTheLook(listed)).toMatchObject({ count: 12, left: { unknown: 3, 'many-extensions': 1 } })
    expect(standing(listed)).toMatchObject({ count: 12, left: { unknown: 3, 'many-extensions': 1 } })
  })

  it('is not held as a twin: a file of the same name in other capitals after it counts', () => {
    const listed = [{ name: `Glaze${END}`, bytes: null }, { name: `glaze${END}`, bytes: 900 }]
    expect(atTheLook(listed)).toMatchObject({ count: 1, left: { unknown: 1 } })
    expect(standing(listed)).toMatchObject({ count: 1, left: { unknown: 1 } })
  })

  it('a folder of which no name can be asked: both readers count none', () => {
    const listed = darks(5)
    expect(atTheLook(listed)).toEqual({ count: 0, left: { unknown: 5 }, asked: 0 })
    expect(standing(listed)).toEqual({ count: 0, left: { unknown: 5 }, asked: 5 })
  })

  it('asks twelve names at the most that have no size to say, and twelve once twelve answered, however many the folder holds', () => {
    const unasked = { unknown: MOST, 'unasked-extensions': PACK_LIMITS.names - MOST }
    expect(standing(darks(PACK_LIMITS.names))).toEqual({ count: 0, left: unasked, asked: MOST })
    expect(standing([...darks(40), ...goods(PACK_LIMITS.names - 40)])).toEqual({ count: 0, left: unasked, asked: MOST })
    expect(standing(goods(PACK_LIMITS.names)).asked).toBe(MOST)
  })

  it('eleven such names before twelve good files: twelve are counted, by 23 questions', () => {
    expect(standing([...darks(MOST - 1), ...goods(MOST)])).toEqual({ count: MOST, left: { unknown: MOST - 1 }, asked: 2 * MOST - 1 })
  })

  it('twelve such names before good files: none is counted, and one sentence says how many names were not asked', () => {
    const { count, left, asked } = standing([...darks(MOST), ...goods(5)])
    expect({ count, left, asked }).toEqual({ count: 0, left: { unknown: MOST, 'unasked-extensions': 5 }, asked: MOST })
    expect(leftSaid({ 'unasked-extensions': 5 })).toEqual(['5 names in its folder "extensions" were not looked at: 12 names before them could not be read as files, and no more are tried.'])
    expect(LEFT_SAYS.unaskedExtensions(1)).toBe('1 name in its folder "extensions" was not looked at: 12 names before it could not be read as files, and no more are tried.')
  })

  it('the sentence of the names that were not asked has room in a row of the app with its largest count, and says no name', () => {
    const sentence = LEFT_SAYS.unaskedExtensions(PACK_LIMITS.names - MOST)
    expect(sentence.length).toBeLessThan(200)
    expect(sentence).toContain('9,988 names')
    expect(sentence).not.toMatch(/dark-|view-/)
  })
})

describe('the names that count', () => {
  it('are answered as they were handed, in their order, and no name that was left is among them', () => {
    const heavy = { name: `heavy${END}`, kind: 'file' as const, bytes: PACK_LIMITS.extensionBytes + 1 }
    const names = [good(0), dark(0), heavy, { name: 'notes.txt', bytes: 20 }, good(1)].map((one) => ({ kind: 'file' as const, ...one }))
    const { counted, count } = extensionFilesCounted(names, ({ bytes }) => bytes)
    expect(counted).toEqual([names[0], names[4]])
    expect(counted[0]).toBe(names[0])
    expect(count).toBe(counted.length)
  })

  it('are twelve at the most', () => {
    const names = goods(40).map((one) => ({ kind: 'file' as const, ...one }))
    expect(extensionFilesCounted(names, ({ bytes }) => bytes).counted).toEqual(names.slice(0, MOST))
  })
})
