import { beforeEach, describe, expect, it, vi } from 'vitest'
import { blocksOfMarks } from './explanationMarks'
import { labelWords } from './noteDocPlain'
import type { NodeItem } from './types'

vi.mock('./explanationMarks', async (original) => {
  const real = await original<typeof import('./explanationMarks')>()
  return { ...real, blocksOfMarks: vi.fn(real.blocksOfMarks) }
})

type Labelled = Pick<NodeItem, 'kind' | 'concept' | 'labelAs' | 'label'>

/** A sticky note that is a small document. */
const documentNote = (label: string): Labelled => ({ kind: 'note', labelAs: 'markdown', label })

/** How often the reader of marks was asked. */
const asked = (): number => vi.mocked(blocksOfMarks).mock.calls.length

beforeEach(() => {
  vi.mocked(blocksOfMarks).mockClear()
})

describe('the words of a note that is a small document', () => {
  it('are a line for each heading and paragraph, with none of the marks', () => {
    expect(labelWords(documentNote('# Plan\n\nBuy **fresh** milk, *today*, by `cart`'))).toBe('Plan\nBuy fresh milk, today, by cart')
  })

  it('say a list an item a line: with a dash, or with its number', () => {
    expect(labelWords(documentNote('- call **Ada**\n- ship it\n\n1. pack\n2. post'))).toBe('- call Ada\n- ship it\n1. pack\n2. post')
  })

  it('say the words of a link and never its address', () => {
    const words = labelWords(documentNote('Ask [the desk](https://desk.example/room?key=1) first'))
    expect(words).toBe('Ask the desk first')
  })

  it('are nothing for a note that holds only blank lines', () => {
    expect(labelWords(documentNote(' \n\n '))).toBe('')
  })
})

describe('the words of every other shape', () => {
  const typed = '# Plan\n\nBuy **fresh** milk\n- call *Ada*'

  it('are its label to the letter: a plain sticky note keeps its stars, hashes and dashes', () => {
    expect(labelWords({ kind: 'note', label: typed })).toBe(typed)
  })

  it('are its label to the letter where a shape that is no sticky note has the word', () => {
    expect([labelWords({ kind: 'note', concept: 'pack-note', labelAs: 'markdown', label: typed }), labelWords({ kind: 'text', labelAs: 'markdown', label: typed }), labelWords({ kind: 'box', labelAs: 'markdown', label: typed })]).toEqual([typed, typed, typed])
  })

  it('ask no reader of marks', () => {
    labelWords({ kind: 'note', label: typed })
    labelWords({ kind: 'box', label: typed })
    expect(asked()).toBe(0)
  })
})

describe('the reader of marks', () => {
  it('is asked once a text, however often and by however many notes its words are asked', () => {
    const text = '## Read once\n\n- **one** time'
    const first = labelWords(documentNote(text))
    expect([labelWords(documentNote(text)), labelWords(documentNote(text))]).toEqual([first, first])
    expect(asked()).toBe(1)
  })

  it('is asked again for a text that was changed', () => {
    labelWords(documentNote('**before** the change'))
    expect(labelWords(documentNote('**after** the change'))).toBe('after the change')
    expect(asked()).toBe(2)
  })

  it('is asked again for a text only after a thousand other texts were read since', () => {
    const oldest = '**the oldest** text'
    labelWords(documentNote(oldest))
    for (let n = 1; n < 1000; n++) labelWords(documentNote(`**text** ${n}`))
    labelWords(documentNote(oldest))
    expect(asked()).toBe(1000)
    labelWords(documentNote('**one more** text'))
    labelWords(documentNote(oldest))
    expect(asked()).toBe(1002)
  })
})
