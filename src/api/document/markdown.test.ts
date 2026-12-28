import { describe, expect, it } from 'vitest'
import { quickestOf } from '../../testing/time'
import { documentMarkdown } from './markdown'
import { mdText } from './mdText'
import type { DesignDocument, DocBlock } from './types'

const written = (...blocks: DocBlock[]): string => documentMarkdown({ name: 'A drawing', made: '2026-11-27T04:00:00.000Z', scenariosRun: 0, holds: { shapes: 0, layers: 1, shapesInside: 0, diagramsInside: 0, decisions: 0, toFix: null, quiet: 0 }, sections: [{ id: 'short', blocks }] } satisfies DesignDocument)

describe('a person\'s words as Markdown', () => {
  it.each([
    ['*x*', '\\*x\\*'],
    ['_x_', '\\_x\\_'],
    ['[a](javascript:1)', '\\[a\\](javascript:1)'],
    ['A | B', 'A \\| B'],
    ['<script>alert(1)</script>', '&lt;script>alert(1)&lt;/script>'],
    ['R&D', 'R&amp;D'],
    ['`code`', '\\`code\\`'],
    ['# not a heading', '\\# not a heading'],
    ['- not a list', '\\- not a list'],
    ['+ not a list', '\\+ not a list'],
    ['1. not a list', '1\\. not a list'],
    ['> not a quote', '\\> not a quote'],
    ['---', '\\---'],
    ['    not code', ' not code'],
    ['  # indented', ' \\# indented'],
    ['C# and 3.5', 'C# and 3.5'],
  ])('writes %j so that it reads as typed', (typed, expected) => {
    expect(mdText(typed)).toBe(expected)
  })

  it('makes a hard break of a line break', () => {
    expect(mdText('one\ntwo')).toBe('one\\\ntwo')
  })

  it('parts two paragraphs at an empty line', () => {
    expect(mdText('one\n\n\ntwo')).toBe('one\n\ntwo')
  })

  it('escapes a mark at the start of every line', () => {
    expect(mdText('one\n# two')).toBe('one\\\n\\# two')
  })

  it('escapes a line of marks that would underline the lines above it as a heading, rule the page or rule a table', () => {
    expect(mdText('Signed off by the board\n=')).toBe('Signed off by the board\\\n\\=')
    expect(mdText('Signed off by the board\n--')).toBe('Signed off by the board\\\n\\--')
    expect(mdText('one\n-- -')).toBe('one\\\n\\-- -')
    expect(mdText('one\n:-:')).toBe('one\\\n\\:-:')
    expect(mdText('one\n-:')).toBe('one\\\n\\-:')
    expect(mdText('a = b - c: d\n-- so it is\n= 4')).toBe('a = b - c: d\\\n-- so it is\\\n= 4')
  })

  it('answers a line of a million such marks with one letter at its end within a second', () => {
    const line = `${'-=:'.repeat(333_334)}x`
    expect(quickestOf(3, () => mdText(`one\n${line}`))).toBeLessThan(1000)
  })

  it('writes every break of a cell as <br>, so that a table keeps its columns', () => {
    expect(mdText('one\n\ntwo | three', 'cell')).toBe('one<br>two \\| three')
  })
})

describe('the document as Markdown', () => {
  it('parts two blocks by an empty line and ends with one line break', () => {
    expect(written({ block: 'heading', level: 2, words: 'In short' }, { block: 'words', words: 'Said.' })).toBe('## In short\n\nSaid.\n')
  })

  it('writes a table with a head, a rule and a row a line', () => {
    expect(written({ block: 'table', head: ['Scenario', 'Done'], rows: [['A | B', '11 of 13']] })).toBe('| Scenario | Done |\n|---|---|\n| A \\| B | 11 of 13 |\n')
  })

  it('writes a list and a numbered list', () => {
    expect(written({ block: 'list', items: ['one', '# two'] }, { block: 'list', items: ['first'], ordered: true })).toBe('- one\n- \\# two\n\n1. first\n')
  })

  it('holds no picture', () => {
    expect(written({ block: 'picture', key: 'main', diagram: null, shows: 'The drawing, from above.' }, { block: 'words', words: 'Said.' })).toBe('Said.\n')
  })

  it('writes an explanation\'s blocks as markup, its headings at their level', () => {
    const blocks: DocBlock = { block: 'explanation', level: 4, blocks: [{ block: 'heading', runs: [{ text: 'Why' }] }, { block: 'text', runs: [{ text: 'bold', strong: true }, { text: ' *typed*' }] }] }
    expect(written(blocks)).toBe('#### Why\n\n**bold** \\*typed\\*\n')
  })

  it('writes the blocks that belong together one after another', () => {
    expect(written({ block: 'together', blocks: [{ block: 'heading', level: 3, words: 'Developer' }, { block: 'words', words: 'Kind: Person.' }] })).toBe('### Developer\n\nKind: Person.\n')
  })
})
