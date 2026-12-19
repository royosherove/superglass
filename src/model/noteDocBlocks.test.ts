import { beforeEach, describe, expect, it, vi } from 'vitest'
import { blocksOfMarks } from './explanationMarks'
import { AS_NOTE } from './explanationRead'
import { noteDocBlocks } from './noteDocBlocks'
import { holdsAMark } from './noteDocMarks'
import { labelWords } from './noteDocPlain'

vi.mock('./explanationMarks', async (original) => {
  const real = await original<typeof import('./explanationMarks')>()
  return { ...real, blocksOfMarks: vi.fn(real.blocksOfMarks) }
})

/** How often the reader of marks was asked. */
const asked = (): number => vi.mocked(blocksOfMarks).mock.calls.length

beforeEach(() => {
  vi.mocked(blocksOfMarks).mockClear()
})

describe('the blocks of a note', () => {
  it('are what the reader of marks reads in the text, read as a note', () => {
    const text = '# Plan\n\nBuy **fresh** milk\n\n- one\n- two'
    const { blocks } = blocksOfMarks(text, [], AS_NOTE)
    expect(blocks).toHaveLength(3)
    expect(noteDocBlocks(text)).toEqual(blocks)
  })

  it('are read once for a note that is kept, drawn and found', () => {
    const text = '## Kept, drawn, found\n\n- **one** reading'
    const kept = holdsAMark(text)
    const drawn = noteDocBlocks(text)
    const found = labelWords({ kind: 'note', labelAs: 'markdown', label: text })
    expect([kept, found]).toEqual([true, 'Kept, drawn, found\n- one reading'])
    expect(noteDocBlocks(text)).toBe(drawn)
    expect(asked()).toBe(1)
  })

  it('are read again for a text that was changed', () => {
    noteDocBlocks('**before** the change')
    noteDocBlocks('**after** the change')
    expect(asked()).toBe(2)
  })

  it('cannot be changed by one who asked for them', () => {
    const blocks = noteDocBlocks('A *line*\n\n- an item') as unknown[]
    expect(() => blocks.push({ block: 'text', runs: [] })).toThrow(TypeError)
    const [paragraph, list] = noteDocBlocks('A *line*\n\n- an item')
    expect([paragraph, list].map((block) => Object.isFrozen(block))).toEqual([true, true])
    expect(paragraph.block === 'text' && Object.isFrozen(paragraph.runs) && Object.isFrozen(paragraph.runs[0])).toBe(true)
    expect(list.block === 'list' && Object.isFrozen(list.items) && Object.isFrozen(list.items[0])).toBe(true)
  })

  it('are remembered by what a note holds of a text: a text far past a label is its first 10,000 characters', () => {
    const label = 'word *more* '.repeat(1_000).slice(0, 10_000)
    const far = `${label}${'x'.repeat(1_000_000)}`
    expect(noteDocBlocks(far)).toBe(noteDocBlocks(label))
    expect(asked()).toBe(1)
    expect(vi.mocked(blocksOfMarks).mock.calls[0][0]).toHaveLength(10_000)
  })
})
