import { describe, expect, it } from 'vitest'
import { becomes } from '../../drop/plan'
import { TELL_BYTES, tell, toldByName } from '../../drop/tell'
import { readableEntry } from '../../fromFile/readable'
import { FORMATS, formatOf, isImport } from '../formats'
import { mermaid } from './format'
import { sample } from './testing/sample'
import { bytesOf } from './testing/text'

/** What the one teller tells a text under a name, with the list of the app. */
function told(text: string, name: string): string {
  const bytes = bytesOf(text)
  return tell(bytes.subarray(0, TELL_BYTES), bytes.length, name)
}

describe('Mermaid in the list of import formats', () => {
  it('is a row of the list, and a file that is told Mermaid is opened as a diagram', () => {
    expect(FORMATS.map((row) => row.word)).toContain(mermaid.word)
    expect(isImport(mermaid.word) && formatOf(mermaid.word)).toBe(mermaid)
    expect(becomes(mermaid.word)).toBe('document')
  })

  it.each([
    ['a header and nothing more', 'graph TD'],
    ['the old form on one line', 'graph TD; A-->B{Decide}'],
    ['a flowchart', 'flowchart LR\nA --> B\n'],
  ])('the teller tells %s Mermaid by its first bytes, whatever its name ends in', (_what, text) => {
    expect([told(text, 'plan.txt'), told(text, 'plan'), told(text, 'plan.mmd')]).toEqual(['mermaid', 'mermaid', 'mermaid'])
  })

  it.each([
    ['a graph of another tool with a name', 'graph G {\n A -- B\n}\n'],
    ['a graph of another tool with no name', 'graph {\n A -- B\n}\n'],
    ['a graph of another tool after a direction', 'graph TD {\n A -- B\n}\n'],
    ['a note that begins with the word', 'flowchart of our release\n'],
    ['a Markdown page with a front block', '---\ntitle: Notes\n---\n# Notes\n\ngraph paper\n'],
  ])('the teller does not tell %s Mermaid by its first bytes', (_what, text) => {
    expect([told(text, 'notes.txt'), told(text, 'notes.md')].includes('mermaid')).toBe(false)
  })

  it('tells a text whose first bytes tell nothing by the ending of its name, so that its reader can say what it is', () => {
    expect([told('pie\n"a" : 1\n', 'share.mmd'), told('Call back on Monday\n', 'notes.MMD'), told('gantt\n', 'plan.mermaid')]).toEqual(['mermaid', 'mermaid', 'mermaid'])
    expect([toldByName('plan.mmd'), toldByName('plan.mermaid')]).toEqual(['mermaid', 'mermaid'])
    expect(told('Call back on Monday\n', 'notes.txt')).not.toBe('mermaid')
  })

  it('a Mermaid file that is kept in a drawing as a file can be handed to an agent as text', () => {
    expect(readableEntry({ name: 'seq.mmd', type: 'text/plain', bytes: 40 })).toBe('offer')
  })

  it('tells its sample by its first bytes and by its name alone', () => {
    expect(tell(sample.bytes.subarray(0, TELL_BYTES), sample.bytes.length, '')).toBe('mermaid')
    expect(toldByName(sample.name)).toBe('mermaid')
  })
})
