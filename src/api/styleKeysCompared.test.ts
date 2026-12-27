import { describe, expect, it } from 'vitest'
import { SHAPE_DRAWN } from '../model/drawn'
import type { NodeStyle } from '../model/types'
import { NODE_STYLE_KEYS } from '../model/validate'
import { describeChanges, SHAPE_FILE_WORDS, SHAPE_FILE_WORDS_OUTLINED_APART, SHAPE_STYLE_WORDS } from './diff'
import { styled, yard } from './testing/kilnYard'

/**
 * Every key of the style of a shape that a drawing file says (`NODE_STYLE_KEYS`) is held against the tables by
 * which the list of what changed says a style. A key that is new to a file is red here until it has a row of a
 * table, or a line of the list below with its reason.
 */

/** The keys that the list of what changed says: by a row of a table, or as the value that a look keeps beside such a row. */
const COMPARED = new Set<string>([...SHAPE_STYLE_WORDS.map(([key]) => key), ...[...SHAPE_FILE_WORDS, ...SHAPE_FILE_WORDS_OUTLINED_APART].map(({ key }) => key), ...Object.values(SHAPE_DRAWN)])

/** The keys that no line of the list of what changed says, each with why and with a value that a file may hold there. */
const NOT_COMPARED: Partial<Record<keyof NodeStyle, { why: string; value: unknown }>> = {
  picture: { why: 'no line yet: the outline says the picture that fills a shape', value: 'p1' },
  pictureTile: { why: 'no line yet: said with the picture', value: 40 },
  fillFrom: { why: 'no line yet: the outline says a fill that runs', value: '#204060' },
  fillTo: { why: 'no line yet: said with fillFrom', value: '#e0c080' },
  fillDirection: { why: 'no line yet: said with fillFrom', value: 'right' },
  labelMode: { why: 'no line yet: the outline says how the name of one shape is shown', value: 'billboard' },
  fillOpacity: { why: 'no line yet: no operation says how strong the floor of a zone is', value: 0.4 },
  labelOpacity: { why: 'no line yet: no operation says the share of the title of a zone', value: 0.7 },
  strokeOpacity: { why: 'no line yet: no operation says the share of the frame of a zone', value: 0.2 },
}

describe('the keys of the style of a shape in the list of what changed', () => {
  it('every key that a file says has a row of a table or a reason to have none', () => {
    expect(NODE_STYLE_KEYS.filter((key) => !COMPARED.has(key) && !(key in NOT_COMPARED))).toEqual([])
  })

  it('a key with a reason is a key of a file and has no row', () => {
    expect(Object.keys(NOT_COMPARED).filter((key) => !(NODE_STYLE_KEYS as readonly string[]).includes(key) || COMPARED.has(key))).toEqual([])
  })

  it.each(Object.entries(NOT_COMPARED))('%s alone gives no line', (key, { value }) => {
    const plain = yard()
    expect(describeChanges(plain, styled(plain, 'kiln', key, value))).toEqual([])
  })
})
