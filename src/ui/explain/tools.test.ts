import { describe, expect, it } from 'vitest'
import { blocksOfMarks } from '../../model/explanationMarks'
import { ownLine, wrapped } from './tools'
import { TOOLS } from './words'

const tool = (id: (typeof TOOLS)[number]['id']) => TOOLS.find((one) => one.id === id)!
const chosen = ({ value, start, end }: { value: string; start: number; end: number }): string => value.slice(start, end)

describe('the six buttons over the field', () => {
  it('wrap the selected words in their marks and leave those words selected', () => {
    const strong = wrapped('It never merges.', 3, 8, tool('strong'))
    expect(strong.value).toBe('It **never** merges.')
    expect(strong.laid).toBe('**never**')
    expect(chosen(strong)).toBe('never')
    expect(wrapped('It never merges.', 3, 8, tool('em')).value).toBe('It *never* merges.')
    expect(wrapped('Run npm test', 4, 12, tool('code')).value).toBe('Run `npm test`')
    expect(wrapped('See the runbook', 4, 15, tool('link')).value).toBe('See [the runbook](https://)')
  })

  it.each([
    ['the space after it, as a double click selects it', 4, 8],
    ['the space before it', 3, 7],
    ['a space on either side', 3, 8],
  ])('lay their marks at the word itself where it was selected with %s', (_, start, end) => {
    const marked = { strong: 'one **two** three', em: 'one *two* three', code: 'one `two` three', link: 'one [two](https://) three' } as const
    for (const id of ['strong', 'em', 'code', 'link'] as const) {
      const out = wrapped('one two three', start, end, tool(id))
      expect(out.value, id).toBe(marked[id])
      // A link round the word has its words: what is selected is its address (./linkTool.test.ts).
      expect(chosen(out), id).toBe(id === 'link' ? 'https://' : 'two')
    }
  })

  it('make a word strong that was selected with the space after it: the stars are read as marks', () => {
    const out = wrapped('one two three', 4, 8, tool('strong'))
    expect(out.laid).toBe('**two** ')
    expect(blocksOfMarks(out.value).blocks).toEqual([{ block: 'text', runs: [{ text: 'one ' }, { text: 'two', strong: true }, { text: ' three' }] }])
  })

  it('lay a few words to type over after spaces that were selected alone', () => {
    const out = wrapped('one  two', 3, 5, tool('strong'))
    expect(out.value).toBe('one  **strong words**two')
    expect(chosen(out)).toBe('strong words')
  })

  it('with nothing selected lay a few words to type over, selected', () => {
    for (const one of TOOLS) {
      const out = wrapped('', 0, 0, one)
      expect(chosen(out), one.id).toBe(one.sample)
      expect(blocksOfMarks(out.value).blocks, one.id).toHaveLength(1)
    }
  })

  it('a list and a heading begin on a line of their own, each selected line an item', () => {
    const list = wrapped('Before\none\ntwo', 7, 14, tool('list'))
    expect(list.value).toBe('Before\n- one\n- two')
    expect(chosen(list)).toBe('one\n- two')
    expect(wrapped('Words', 5, 5, tool('list')).value).toBe('Words\n- one thing')
    expect(wrapped('Words', 5, 5, tool('list')).laid).toBe('\n- one thing')
    expect(wrapped('Words\n', 6, 6, tool('heading')).value).toBe('Words\n# A heading')
  })

  it('lays a line of its own under the line the caret is on, with the words to type over selected', () => {
    const under = ownLine('One\nTwo', 1, '![what it shows](picture 1)', 'what it shows')
    expect(under.value).toBe('One\n![what it shows](picture 1)\nTwo')
    expect(under.laid).toBe('\n![what it shows](picture 1)')
    expect(under.at).toBe(3)
    expect(under.value.slice(under.start, under.end)).toBe('what it shows')
    // In an empty field, and on an empty line, the new line stands in its place.
    expect(ownLine('', 0, '![a](picture 1)', 'a')).toEqual({ value: '![a](picture 1)', laid: '![a](picture 1)', at: 0, start: 2, end: 3 })
    expect(ownLine('One\n', 4, '![a](picture 2)', 'a').value).toBe('One\n![a](picture 2)')
    expect(ownLine('One\n\nTwo', 4, '![a](picture 2)', 'a').value).toBe('One\n![a](picture 2)\nTwo')
  })

  it('every button has a name, and the chords are the two a text field leaves free', () => {
    expect(TOOLS.map((one) => one.label)).toEqual(['Strong', 'Emphasis', 'Code', 'Link', 'List', 'Heading'])
    expect(TOOLS.flatMap((one) => (one.chord ? [one.chord] : []))).toEqual(['Mod+B', 'Mod+I'])
  })
})
