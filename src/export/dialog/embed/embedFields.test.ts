import { describe, expect, it } from 'vitest'
import { BLOCK_OPTIONS } from '../../../embed/block/blockOptions'
import { FIELDS_AT_REST, fieldsAsk, VIEW_CHOICES } from './embedFields'

/** The two fields of the panel of the row Embed in HTML: the options that they set in a block, and what stands under Height. */

const row = (name: string) => BLOCK_OPTIONS.find((option) => option.name === name)!

describe('the fields at rest', () => {
  it('set no option, and under Height stands what holds without one, in the words of the table', () => {
    const asked = fieldsAsk(FIELDS_AT_REST)
    expect(asked.options).toEqual({})
    expect(asked.underHeight).toEqual({ says: `Empty: ${row('height').default}.`, refused: false })
  })
})

describe('Opens in', () => {
  it('offers the view of the diagram itself first, then each view that the option takes', () => {
    expect(VIEW_CHOICES.map((choice) => choice.value)).toEqual(['own', '2d', '3d'])
    expect(VIEW_CHOICES.slice(1).filter((choice) => !row('view').holds(choice.value))).toEqual([])
    expect(VIEW_CHOICES.map((choice) => choice.label)).toEqual(['Its own view', '2D', '3D'])
  })

  it.each(['2d', '3d'] as const)('%s chosen is the option view of the block', (view) => {
    expect(fieldsAsk({ ...FIELDS_AT_REST, view }).options).toEqual({ view })
  })
})

describe('Height', () => {
  it.each([
    ['100', 100],
    ['4000', 4000],
    [' 640 ', 640],
    ['0480', 480],
  ])('%j is written as a number, and nothing stands under the field', (height, written) => {
    expect(fieldsAsk({ ...FIELDS_AT_REST, height })).toEqual({ options: { height: written } })
  })

  it.each(['99', '4001', '12.5', '-200', '1e3', 'tall', '480px', '99999999999999999999'])('%j is not written, and the field says what a height is', (height) => {
    const asked = fieldsAsk({ view: '3d', height })
    expect(asked.options).toEqual({ view: '3d' })
    expect(asked.underHeight).toEqual({ says: `A height is ${row('height').takes}. The block is written without one.`, refused: true })
  })

  it('of spaces alone is an empty field', () => {
    expect(fieldsAsk({ ...FIELDS_AT_REST, height: '   ' })).toEqual(fieldsAsk(FIELDS_AT_REST))
  })

  it.each([480, null, undefined])('that is no text (%j) is an empty field', (held) => {
    expect(fieldsAsk({ ...FIELDS_AT_REST, height: held as unknown as string })).toEqual(fieldsAsk(FIELDS_AT_REST))
  })
})
