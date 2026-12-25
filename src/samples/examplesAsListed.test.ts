import { describe, expect, it } from 'vitest'
import { SAMPLES } from './index'

/**
 * Every example of the registry in its order, each with how it opens, kept as a file: one line an example.
 * The line of an example is its builder's statement of how it opens: read it in the diff before you commit it.
 * A change that adds or moves an example, or opens one otherwise, writes the file anew by the command `RENEW` names.
 */
const RENEW = 'npx vitest run src/samples/examplesAsListed.test.ts -u'
const CHANGED = `The examples of the registry, their order or how one opens changed. The kept list src/samples/kept/examples.txt has one line an example, and that line is the statement of its builder of how the example opens. If the change is meant, write the list anew with "${RENEW}" and read the difference before you commit it.`

/** What the line of an entry reads of it: the type of the registry's `opens`, and any word that it gains later. */
type Listed = { id: string; opens?: { mode?: string; view?: string; [word: string]: unknown } }

const said = (value: unknown): string => (typeof value === 'string' ? value : JSON.stringify(value))

/** The line of one entry: its id with a slash and the word opens straight behind it, then the mode and the view where it names them, and every other word of how it opens. */
function lineOf({ id, opens }: Listed): string {
  if (!opens) return `${id}/opens as the stage finds it`
  const { mode, view, ...others } = opens
  const words = [...[mode, view].filter((named) => named !== undefined), ...Object.entries(others).map(([word, value]) => `${word} ${said(value)}`)]
  return `${id}/opens ${words.join(', ')}`
}

describe('the line of an example in the kept list', () => {
  it('says the id, then how the example opens: the mode and the view where they are named, a word alone where the entry names no mode, and as the stage finds it where the entry says nothing', () => {
    const entries: Listed[] = [
      { id: 'made-up-plain' },
      { id: 'made-up-flat', opens: { mode: '2d' } },
      { id: 'made-up-raised', opens: { mode: '3d' } },
      { id: 'made-up-whole', opens: { mode: '3d', view: 'Whole' } },
      { id: 'made-up-side', opens: { mode: '3d', view: 'From the side' } },
      { id: 'made-up-roomy', opens: { headroom: 9 } },
    ]
    expect(entries.map(lineOf)).toEqual([
      'made-up-plain/opens as the stage finds it',
      'made-up-flat/opens 2d',
      'made-up-raised/opens 3d',
      'made-up-whole/opens 3d, Whole',
      'made-up-side/opens 3d, From the side',
      'made-up-roomy/opens headroom 9',
    ])
  })

  it('writes a word of how an example opens that it does not know, and never drops it', () => {
    expect(lineOf({ id: 'made-up-tinted', opens: { view: 'Whole', tint: 'warm', mode: '3d', slow: true } })).toBe('made-up-tinted/opens 3d, Whole, tint warm, slow true')
  })
})

describe('the kept list of the examples', () => {
  it('says how every example opens, one line an example in the order of the registry', async () => {
    const list = `${SAMPLES.map(lineOf).join('\n')}\n`
    expect(list.split('\n'), CHANGED).toHaveLength(SAMPLES.length + 1)
    await expect(list, CHANGED).toMatchFileSnapshot('./kept/examples.txt')
  })
})
