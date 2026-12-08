import { describe, expect, it } from 'vitest'
import { random } from '../persistence/testing/documents'
import type { Random } from '../persistence/testing/documents'
import { wordsOf } from './explanation'
import { blocksOfMarks, marksOfBlocks, readsBack, runsOfMarks } from './explanationMarks'
import type { ExplanationBlock, ExplanationRun } from './types'

describe('a line of a person’s marks, as runs', () => {
  it('reads code, strong, emphasis and a link', () => {
    expect(runsOfMarks('Writes the change. **Never** merges. *Ever.* See `main` and [The runbook](https://wiki.example.com/run)')).toEqual([
      { text: 'Writes the change. ' },
      { text: 'Never', strong: true },
      { text: ' merges. ' },
      { text: 'Ever.', em: true },
      { text: ' See ' },
      { text: 'main', code: true },
      { text: ' and ' },
      { text: 'The runbook', link: 'https://wiki.example.com/run' },
    ])
  })

  it('leaves a mark with no partner, and stars among numbers, as they were typed', () => {
    for (const line of ['a ` b', '2 ** 3 ** 4', '**not closed', '*not closed', '5*3*2', '5 * 3 * 2', 'a [b] (c)', '[words](', '** spaced **', 'path/**/file']) {
      expect(runsOfMarks(line), line).toEqual([{ text: line }])
    }
    expect(runsOfMarks('')).toEqual([])
  })

  it('keeps the words of a link whose address may not be opened, marks and all', () => {
    expect(runsOfMarks('see [this](javascript:alert(1)) now')).toEqual([{ text: 'see [this](javascript:alert(1)) now' }])
    expect(runsOfMarks('[mail](mailto:a%@b.example)')).toEqual([{ text: '[mail](mailto:a%@b.example)' }])
    expect(runsOfMarks('![Stolen](https://tracker.example/p.png)')).toEqual([{ text: 'Stolen', link: 'https://tracker.example/p.png' }])
  })

  it('reads the marks inside strong words and inside a link’s words: a run may carry several', () => {
    expect(runsOfMarks('***both***')).toEqual([{ text: 'both', em: true, strong: true }])
    expect(runsOfMarks('[**`npm test`**](https://ci.example.com/)')).toEqual([{ text: 'npm test', code: true, strong: true, link: 'https://ci.example.com/' }])
    expect(runsOfMarks('**a `b` c**')).toEqual([{ text: 'a ', strong: true }, { text: 'b', code: true, strong: true }, { text: ' c', strong: true }])
  })

  it('takes a tag typed as text for the words it is', () => {
    const evil = '<img src=x onerror="alert(1)"><script>alert(1)</script>'
    expect(runsOfMarks(evil)).toEqual([{ text: evil }])
  })

  it('reads strong words inside words that stand out, as it reads emphasis inside strong words', () => {
    const three = [{ text: 'one ', em: true }, { text: 'two', strong: true, em: true }, { text: ' three', em: true }]
    expect(runsOfMarks('*one **two** three*')).toEqual(three)
    expect(runsOfMarks('*It **never** merges* without a review.')).toEqual([{ text: 'It ', em: true }, { text: 'never', strong: true, em: true }, { text: ' merges', em: true }, { text: ' without a review.' }])
    expect(runsOfMarks('*one **two***')).toEqual(three.slice(0, 2))
    expect(runsOfMarks('***Never** merges*')).toEqual([{ text: 'Never', strong: true, em: true }, { text: ' merges', em: true }])
    expect(runsOfMarks('***Never* merges**')).toEqual([{ text: 'Never', strong: true, em: true }, { text: ' merges', strong: true }])
    expect(runsOfMarks('***a**')).toEqual([{ text: '*a', strong: true }])
    expect(runsOfMarks('*a**b**c*')).toEqual([{ text: 'a', em: true }, { text: 'b', strong: true, em: true }, { text: 'c', em: true }])
    // Two stars with no strong words after them end the emphasis, as one star does.
    expect(runsOfMarks('*one ** two*')).toEqual([{ text: '*one ** two*' }])
  })

  it('makes one run of words with the same marks that stand side by side', () => {
    expect(runsOfMarks('*a**b*')).toEqual([{ text: 'ab', em: true }])
    expect(runsOfMarks('`a``b` [c](https://x.example/)[d](https://x.example/)')).toEqual([{ text: 'ab', code: true }, { text: ' ' }, { text: 'cd', link: 'https://x.example/' }])
  })
})

describe('what a person typed, as an explanation', () => {
  it('parts paragraphs on blank lines, keeps the lines of one, and reads headings and lists', () => {
    const typed = ['# Review gate', '', 'A **person** reads', 'every change.', '', '- first', '- second `code`', '', '1. one', '2) two', 'After the list.'].join('\n')
    expect(blocksOfMarks(typed)).toEqual({
      blocks: [
        { block: 'heading', runs: [{ text: 'Review gate' }] },
        { block: 'text', runs: [{ text: 'A ' }, { text: 'person', strong: true }, { text: ' reads\nevery change.' }] },
        { block: 'list', ordered: false, items: [[{ text: 'first' }], [{ text: 'second ' }, { text: 'code', code: true }]] },
        { block: 'list', ordered: true, items: [[{ text: 'one' }], [{ text: 'two' }]] },
        { block: 'text', runs: [{ text: 'After the list.' }] },
      ],
      notes: [],
      unknown: [],
    })
  })

  it('is no explanation where nothing was typed', () => {
    expect(blocksOfMarks('').blocks).toEqual([])
    expect(blocksOfMarks(' \n\r\n  \n').blocks).toEqual([])
  })

  it('says, in the reader’s sentences, what it left out', () => {
    expect(blocksOfMarks('W'.repeat(5_000)).notes).toEqual(['An explanation has 4,000 characters at most: the rest was left out.'])
    expect(blocksOfMarks(Array.from({ length: 50 }, (_, i) => `line ${i}\n`).join('\n')).notes).toEqual(['An explanation has 40 blocks at most: the rest was left out.'])
  })

  it('what a web page gives a plain field is words', () => {
    const { blocks } = blocksOfMarks('<script>alert(1)</script> <a href="javascript:alert(1)">x</a>')
    expect(blocks).toEqual([{ block: 'text', runs: [{ text: '<script>alert(1)</script> <a href="javascript:alert(1)">x</a>' }] }])
  })
})

describe('an explanation laid back into the field', () => {
  const again = (blocks: ExplanationBlock[]): ExplanationBlock[] => blocksOfMarks(marksOfBlocks(blocks)).blocks

  it('is read back as it was: what a person can type', () => {
    const typed = ['# Review gate', '', 'A **person** reads *every* change: see [the rules](https://wiki.example.com/rules) and `main`.', '', '- first', '- second', '', '1. one', '2. two'].join('\n')
    const { blocks } = blocksOfMarks(typed)
    expect(marksOfBlocks(blocks)).toBe(typed)
    expect(again(blocks)).toEqual(blocks)
  })

  it('is read back as it was: a run with every mark, as a script may write one', () => {
    const blocks: ExplanationBlock[] = [
      { block: 'text', runs: [{ text: 'all', strong: true, em: true, code: true, link: 'https://example.com/a_(b)' }, { text: ' and ' }, { text: 'two', strong: true, em: true }] },
      { block: 'list', ordered: true, items: [[{ text: 'code', code: true, em: true }], [{ text: 'mail', link: 'mailto:owner@example.com' }]] },
    ]
    expect(marksOfBlocks(blocks)).toBe('[***`all`***](https://example.com/a_%28b%29) and ***two***\n\n1. *`code`*\n2. [mail](mailto:owner@example.com)')
    const back = again(blocks)
    expect(back[0]).toEqual({ block: 'text', runs: [{ text: 'all', strong: true, em: true, code: true, link: 'https://example.com/a_%28b%29' }, { text: ' and ' }, { text: 'two', strong: true, em: true }] })
    expect(back[1]).toEqual(blocks[1])
  })

  it('is nothing for no explanation', () => {
    expect(marksOfBlocks([])).toBe('')
  })

  it('writes a mark that words side by side share once round them: marks inside marks come back as typed', () => {
    const lines = [
      '**Never *ever* merges** without a review.',
      '**strong [link](https://x.example/) inside**',
      'See [The **run** book](https://wiki.example.com/run) first.',
      '***both*** and **`code`** and *`code`*',
      '**a *b***, ***c* d** and *e* **f**',
      '[`npm test` **now**](https://ci.example.com/)',
      '*one **two** three*',
      '*It **never** merges* without a review.',
      '***Never** merges* without a review.',
      '*one **two** three* and **four *five* six**',
      'See [*the **run** book*](https://wiki.example.com/run) and *the **rules***.',
    ]
    for (const typed of lines) {
      const { blocks } = blocksOfMarks(typed)
      expect(marksOfBlocks(blocks), typed).toBe(typed)
      expect(again(blocks), typed).toEqual(blocks)
    }
  })

  it('puts a link’s brackets inside the stars where a star would stand against a space', () => {
    const typed = '**[the rules ](https://wiki.example.com/rules)**'
    const { blocks } = blocksOfMarks(typed)
    expect(blocks).toEqual([{ block: 'text', runs: [{ text: 'the rules ', strong: true, link: 'https://wiki.example.com/rules' }] }])
    expect(marksOfBlocks(blocks)).toBe(typed)
  })

  /** A line as a person means it: words, and marks round words, inside each other up to three deep. */
  function meant(r: Random, depth: number): string {
    const wraps: Array<(inner: string) => string> = [(inner) => inner, (inner) => `**${inner}**`, (inner) => `*${inner}*`, (inner) => `[${inner}](https://x.example/)`, () => '`code`']
    const parts = Array.from({ length: 1 + r.int(3) }, () => r.pick(wraps)(depth > 2 || r.int(3) === 0 ? r.pick(['a', 'word', 'two words', 'b,']) : meant(r, depth + 1)))
    return parts.join(r.pick([' ', ' ', '', ', ']))
  }

  it('is read back as it was, however the marks stand inside each other: five thousand lines of marks round marks', () => {
    const r = random(20261124)
    let read = 0
    for (let i = 0; i < 5_000; i++) {
      const typed = meant(r, 0)
      const { blocks } = blocksOfMarks(typed)
      // Where a mark was not read (emphasis inside emphasis, a star against a space), its characters are words: the next case.
      if (/[*`[\]]/.test(wordsOf(blocks))) continue
      read += 1
      expect(again(blocks), typed).toEqual(blocks)
    }
    expect(read).toBeGreaterThan(2_000)
  })

  it('says itself whether it will be read back, whatever was typed: five thousand lines of stars, brackets and words', () => {
    const PIECES = ['a', 'b', ' ', ' ', '*', '*', '**', '**', '***', '`', '[', ']', '(https://x.example/)', '](https://x.example/)', '](https://y.example/a)', ', ', 'word', '\n', '\n\n', '- ', '# ', '1. ']
    const r = random(20261124)
    let back = 0
    for (let i = 0; i < 5_000; i++) {
      const typed = Array.from({ length: 1 + r.int(14) }, () => r.pick(PIECES)).join('')
      const { blocks } = blocksOfMarks(typed)
      const same = JSON.stringify(again(blocks)) === JSON.stringify(blocks)
      expect(readsBack(blocks), JSON.stringify(typed)).toBe(same)
      if (same) back += 1
    }
    // What does not come back holds a star that is a word beside a mark: no mark says that.
    expect(back).toBeGreaterThan(4_950)
  })

  it('keeps a dash, a hash or a number that stands alone on its line in the paragraph it was typed in', () => {
    for (const typed of ['-\nnot a list', '#\nnot a heading', '1.\nnot numbered', '-\n-\ntwice']) {
      const { blocks } = blocksOfMarks(typed)
      expect(blocks.map((block) => block.block), typed).toEqual(['text'])
      expect(marksOfBlocks(blocks), typed).toBe(typed)
    }
  })
})

describe('an explanation that was not typed in the field', () => {
  const text = (...runs: ExplanationRun[]): ExplanationBlock[] => [{ block: 'text', runs }]

  it('reads back where its words and marks are the same, however a script cut them into runs', () => {
    expect(readsBack([])).toBe(true)
    expect(readsBack(text({ text: 'Never', strong: true }, { text: ' merges', strong: true }, { text: '.' }, { text: ' Ever.' }))).toBe(true)
    expect(marksOfBlocks(text({ text: 'Never', strong: true }, { text: ' merges', strong: true }))).toBe('**Never merges**')
    expect(readsBack(text({ text: 'Never', strong: true, em: true }, { text: 'merges', strong: true }))).toBe(true)
  })

  it('lays a space at an end of strong words or of emphasis outside their stars, where it shows as the same space', () => {
    const note = text({ text: 'Note: ', strong: true }, { text: 'never ', em: true }, { text: 'merges' })
    expect(marksOfBlocks(note)).toBe('**Note:** *never* merges')
    expect(readsBack(note)).toBe(true)
    expect(blocksOfMarks(marksOfBlocks(note)).blocks).toEqual(text({ text: 'Note:', strong: true }, { text: ' ' }, { text: 'never', em: true }, { text: ' merges' }))
    expect(marksOfBlocks(text({ text: 'It' }, { text: ' ', strong: true }, { text: ' never', strong: true, em: true }, { text: ' merges ', strong: true }))).toBe('It  ***never* merges** ')
  })

  it('keeps a script’s strong word strong where other words of its line cannot be written as marks', () => {
    const blocks = text({ text: 'Note: ', strong: true }, { text: 'use *args* and **kwargs** here.' })
    expect(marksOfBlocks(blocks)).toBe('**Note:** use *args* and **kwargs** here.')
    expect(readsBack(blocks)).toBe(false)
    expect(blocksOfMarks(`${marksOfBlocks(blocks)}!`).blocks).toEqual(
      text({ text: 'Note:', strong: true }, { text: ' use ' }, { text: 'args', em: true }, { text: ' and ' }, { text: 'kwargs', strong: true }, { text: ' here.!' }),
    )
  })

  it.each<[string, ExplanationBlock[]]>([
    ['plain words that look like marks', text({ text: 'Use *args* and `x`.' })],
    ['two lists one after the other', [{ block: 'list', ordered: true, items: [[{ text: 'one' }]] }, { block: 'list', ordered: true, items: [[{ text: 'two' }]] }]],
    ['emphasis straight after strong words', text({ text: 'Never', strong: true }, { text: 'ever', em: true })],
    ['a link whose words hold a bracket', text({ text: 'see [1]', link: 'https://x.example/' })],
    ['code that holds a backtick', text({ text: 'a`b', code: true })],
  ])('does not read back: %s', (_what, blocks) => {
    expect(readsBack(blocks)).toBe(false)
  })
})
