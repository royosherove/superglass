import { describe, expect, it } from 'vitest'
import { timesAsked, unitsAsked } from '../../fromFile/testing/asked'
import type { ImportFormat } from '../format'
import { mermaid } from './format'
import { ARCHITECTURE_WORDS, BLOCK_WORDS, BODIED_KINDS, MINDMAP_WORDS, OTHER_KINDS, SANKEY_WORDS } from './kinds'
import { MERMAID_LIMITS } from './limits'
import { sample } from './testing/sample'
import { flowchart } from './testing/text'

const row: ImportFormat = mermaid
const told = (text: string, whole = true): boolean => row.head?.(text, whole) ?? false

describe('the row of Mermaid in the list of import formats', () => {
  it('says the facts of a Mermaid file: plain text of a megabyte at the most, told by its head and else by its ending', () => {
    expect(row).toMatchObject({ word: 'mermaid', name: 'Mermaid', article: 'a', thing: 'diagram', counted: 'shapes and zones together' })
    expect(row).toMatchObject({ endings: ['.mmd', '.mermaid'], nameTells: true, type: 'text/plain', plainText: true, part: ['diagram', 'diagrams'], fences: ['mermaid'] })
    expect(row.fileBytes).toBe(MERMAID_LIMITS.fileBytes)
    expect(row.fileBytes).toBe(1024 * 1024)
    expect(MERMAID_LIMITS.id).toBe(200)
  })

  it('names only endings of its own as what a path may end in, and offers no general ending besides', () => {
    expect(row.endings.every((ending) => /^\.(mmd|mermaid)$/.test(ending))).toBe(true)
    expect([row.alsoOffered, row.toldAlso]).toEqual([undefined, undefined])
  })

  it('loads its reader only when it is asked for it', async () => {
    const loaded = await row.load?.()
    expect(typeof loaded?.importer.read).toBe('function')
  })

  it.each([
    ['a flowchart', 'flowchart TD\nA --> B\n'],
    ['a flowchart with no direction', 'flowchart\nA\n'],
    ['a graph that runs right', 'graph LR\nA --> B\n'],
    ['the layout engine in the header', 'flowchart-elk TB\nA\n'],
    ['the old form on one line', 'graph TD; A-->B{Decide}'],
    ['a header and nothing more', 'graph TD'],
    ['comments, a front block and a directive before the header', '\n---\ntitle: Plan\n---\n%%{init: {"theme": "dark"}}%%\n%% a note\n  flowchart LR\nA\n'],
    ['a sequence diagram', 'sequenceDiagram\nA->>B: hello\n'],
    ['a state diagram', 'stateDiagram-v2\n[*] --> A\n'],
    ['a class diagram', 'classDiagram\nclass A\n'],
    ['an entity relationship diagram', 'erDiagram\nA ||--o{ B : has\n'],
    ['a git graph', 'gitGraph\ncommit\n'],
    ['a C4 diagram', 'C4Container\ntitle Shop\n'],
  ])('the head of %s tells a Mermaid file', (_what, text) => {
    expect(told(text)).toBe(true)
  })

  it.each([
    ['a graph of another tool', 'graph TD {\n A -- B\n}\n'],
    ['a graph of another tool with no name', 'graph {\n A -- B\n}\n'],
    ['a graph of another tool with a name', 'graph G {\n A -- B\n}\n'],
    ['a graph of another tool with its brace on the next line', 'graph\n{\n A -- B\n}\n'],
    ['a note that begins with the word', 'flowchart of our release\n'],
    ['a longer word', 'flowcharts TD\nA\n'],
    ['a direction that is none', 'graph XY\nA\n'],
    ['a page with a front block', '---\ntitle: Notes\n---\n# Notes\n\ngraph paper\n'],
    ['a front block that never closes', '---\ntitle: Notes\nflowchart TD\n'],
    ['a directive that never closes', '%%{init: {\nflowchart TD\nA\n'],
    ['a header word in other letters', 'Flowchart TD\nA\n'],
    ['nothing', ''],
    ['a header word of another kind inside a longer word', 'sequenceDiagrams\n'],
  ])('the head of %s tells nothing', (_what, text) => {
    expect(told(text)).toBe(false)
  })

  it('is told with no pattern: its head asks the pattern engine nothing, whatever the first bytes of a file hold', () => {
    const HEAD = 1024
    const heads = [`{"key": "${'a'.repeat(HEAD)}"}`, '%% said\n'.repeat(128), `%%{ ${'x'.repeat(HEAD)}`, `---\n${'title: x\n'.repeat(120)}`, '\r\n'.repeat(512), `graph${' '.repeat(HEAD)}`, 'flowchart LR\nA --> B\n'].map((text) => text.slice(0, HEAD)) // prettier-ignore
    expect(heads.map((text) => [timesAsked(() => told(text, false)), unitsAsked(() => told(text, false))])).toEqual(heads.map(() => [0, 0]))
    expect(heads.map((text) => told(text, false))).toEqual([false, false, false, false, false, false, true])
  })

  it('leaves a header word that plain text may begin with to the ending of the name', () => {
    const plain = OTHER_KINDS.filter((kind) => !kind.sure).flatMap((kind) => kind.words)
    expect(plain).toEqual(['gantt', 'pie'])
    for (const word of plain) expect(told(`${word}\n  title Pets\n`)).toBe(false)
  })

  it('leaves the header words of an architecture diagram, which plain text may begin with, to the ending of the name', () => {
    expect(ARCHITECTURE_WORDS).toEqual(['architecture', 'architecture-beta'])
    for (const word of ARCHITECTURE_WORDS) expect(told(`${word}\n  service quay(server)[Quay]\n`)).toBe(false)
  })

  it('leaves the header word of a mind map, which plain text may begin with, to the ending of the name', () => {
    expect(MINDMAP_WORDS).toEqual(['mindmap'])
    for (const word of MINDMAP_WORDS) expect(told(`${word}\n  Harbour\n    Quay\n`)).toBe(false)
  })

  it('leaves the header words of a block diagram, which plain text may begin with, to the ending of the name', () => {
    expect(BLOCK_WORDS).toEqual(['block', 'block-beta'])
    for (const word of BLOCK_WORDS) expect(told(`${word}\n  oven dough\n`)).toBe(false)
  })

  it('tells a kind with a walk of its own by its header word alone, but for an architecture diagram, a mind map and a block diagram', () => {
    expect(BODIED_KINDS.map((kind) => kind.kind)).toEqual(['state', 'entity', 'class', 'architecture', 'mindmap', 'block', 'sequence', 'c4'])
    expect(BODIED_KINDS.filter((kind) => !kind.sure).map((kind) => kind.kind)).toEqual(['architecture', 'mindmap', 'block'])
    const words = BODIED_KINDS.flatMap((kind) => kind.words)
    expect(words).toEqual(['stateDiagram', 'stateDiagram-v2', 'erDiagram', 'classDiagram', 'classDiagram-v2', 'architecture', 'architecture-beta', 'mindmap', 'block', 'block-beta', 'sequenceDiagram', 'C4Context', 'C4Container', 'C4Component', 'C4Dynamic', 'C4Deployment'])
    expect(words.filter((word) => told(`${word}\n`))).toEqual(['stateDiagram', 'stateDiagram-v2', 'erDiagram', 'classDiagram', 'classDiagram-v2', 'sequenceDiagram', 'C4Context', 'C4Container', 'C4Component', 'C4Dynamic', 'C4Deployment'])
  })

  it('tells no kind with a walk of its own by its header word inside a longer word', () => {
    const words = BODIED_KINDS.flatMap((kind) => kind.words)
    expect(words.filter((word) => told(`${word}s\n`) || told(`${word}-x\n`))).toEqual([])
  })

  it('leaves the header word of a Sankey, which plain text may begin with, to the ending of the name', () => {
    expect(SANKEY_WORDS).toEqual(['sankey', 'sankey-beta'])
    for (const word of SANKEY_WORDS) expect(told(`${word}\nOrchard,Press,120\n`)).toBe(false)
  })

  it('tells nothing of a head that is cut where the header could still go on', () => {
    expect(told('flowchart', false)).toBe(false)
    expect(told('graph TD', false)).toBe(false)
    expect(told('graph TD\n', false)).toBe(false)
    expect(told('graph TD\nA', false)).toBe(true)
    expect(told('sequenceDiagram', false)).toBe(false)
    expect(told('sequenceDiagram\n', false)).toBe(true)
  })

  it('tells its own sample, whole and cut after its first statement', () => {
    const text = new TextDecoder().decode(sample.bytes)
    expect(told(text)).toBe(true)
    expect(told(text.slice(0, text.indexOf('B')), false)).toBe(true)
    expect(text).toBe(flowchart(['A[Intake] --> B[Turbine]', 'B --> C[Outlet]'], 'flowchart LR'))
  })
})
