import { describe, expect, it } from 'vitest'
import type { Drawn } from '../laid'
import { LETTERS_ACROSS } from '../laid/sizes'
import { leftOutOf } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import { PLANTUML_LIMITS } from '../plantuml/limits'
import type { Refused } from '../result'
import { keptSays, refusedSays } from '../words'
import { NO_ENTITY_STATEMENT } from './entities'
import { mermaid } from './format'
import { importer } from './index'
import { MERMAID_LIMITS } from './limits'
import { drawnOf } from './read'
import { address, braced, bytesOf, entityDiagram, many, relationship, tag } from './testing/text'

const walked = (statements: readonly string[], header?: string): unknown => drawnOf(bytesOf(entityDiagram(statements, header)))

/** The drawing of the statements of an entity relationship diagram, and the count of each kind that was left out of it. */
function read(statements: readonly string[], header?: string): { drawn: Drawn; left: Record<string, number> } {
  const out = drawnOf(bytesOf(entityDiagram(statements, header)))
  if (!('drawn' in out)) throw new Error(`not drawn: ${JSON.stringify(out)}`)
  return { drawn: out.drawn, left: Object.fromEntries(leftOutOf(out.tally).map((one) => [one.kind, one.count])) }
}

const box = (...lines: string[]): Drawn['shapes'][number] => ({ kind: 'box', label: lines.join('\n') })
const plain = { arrowStart: 'none', arrowEnd: 'none', dash: 'solid' } as const
const labels = (drawn: Drawn): string[] => drawn.shapes.map((shape) => shape.label)
const linesOf = (drawn: Drawn, at = 0): string[] => drawn.shapes[at].label.split('\n')
const mostLines = PLANTUML_LIMITS.memberLines

describe('a Mermaid entity relationship diagram', () => {
  it('opens each entity as one box, its attributes as lines under its name in the order of the file, and each relationship as a connector with its words', () => {
    const { drawn, left } = read([relationship('DEPOT', 'CRATE', 'holds'), ...braced('DEPOT', ['string name PK', 'int doors']), ...braced('CRATE', ['string label']), 'PIER', relationship('CRATE', 'PIER', undefined, '}o..||')])
    expect(drawn.shapes).toEqual([box('DEPOT', 'string name PK', 'int doors'), box('CRATE', 'string label'), box('PIER')])
    expect(drawn.connectors).toEqual([
      { from: { shape: 0 }, to: { shape: 1 }, label: 'holds', style: plain },
      { from: { shape: 1 }, to: { shape: 2 }, style: { ...plain, dash: 'dashed' } },
    ])
    expect(drawn).toMatchObject({ zones: [], direction: 'down' })
    expect(left).toEqual({ styles: 2 })
  })

  it('reads a name in double quotes, words in square brackets in the place of a name, a comment without its quotes, and words of a relationship in quotes', () => {
    const { drawn } = read(['"Cold store" ||--|{ d : "is fed by"', 'd["Loading dock"] {', '  string bay "where a lorry stands"', '}', 'd |o--o| d : mirrors'])
    expect(drawn.shapes).toEqual([box('Cold store'), box('Loading dock', 'string bay where a lorry stands')])
    expect(drawn.connectors.map(({ from, to, label }) => [from, to, label])).toEqual([
      [{ shape: 0 }, { shape: 1 }, 'is fed by'],
      [{ shape: 1 }, { shape: 1 }, 'mirrors'],
    ])
  })

  it('reads an entity with its braces on one line, and lays the lines of a later body under those of an earlier one', () => {
    const { drawn, left } = read(['DEPOT { string name }', ...braced('DEPOT', ['int doors']), 'DEPOT {}'])
    expect(drawn.shapes).toEqual([box('DEPOT', 'string name', 'int doors')])
    expect(left).toEqual({})
  })

  it.each([
    ['to the right', 'LR', 'right', {}],
    ['downwards', 'TB', 'down', {}],
    ['the other way round, which is counted as a hint for the layout', 'RL', 'right', { layoutHints: 1 }],
  ])('runs %s where a line asks for the direction %s', (_, asked, direction, left) => {
    const out = read([`direction ${asked}`, ...braced('DEPOT', ['int doors'])])
    expect(out.drawn.direction).toBe(direction)
    expect(out.left).toEqual(left)
  })

  it('counts a class after a name and the statements of styles as styles, reads past what describes the chart, and counts every other statement as not read', () => {
    const { drawn, left } = read(['accTitle: Depots', 'DEPOT:::cold {', '  int doors', '}', 'classDef cold fill:#00f', 'class DEPOT cold', 'style DEPOT stroke:#f00', 'DEPOT only one beside zero or more CRATE : holds', 'direction sideways', '}'])
    expect(drawn.shapes).toEqual([box('DEPOT', 'int doors')])
    expect(left).toEqual({ styles: 4, notRead: 3 })
  })

  it('keeps the first lines of a box and the first signs of a line, drops the others unread, and counts the box once', () => {
    const { drawn, left } = read([...braced('DEPOT', [...many(mostLines + 5, (n) => `int door${n}`)]), ...braced('CRATE', [`string ${'n'.repeat(PLANTUML_LIMITS.memberCharacters)}`, `string ${'m'.repeat(PLANTUML_LIMITS.memberCharacters)}`]), ...braced('PIER', many(mostLines, (n) => `int post${n}`))])
    expect(linesOf(drawn)).toEqual(['DEPOT', ...many(mostLines, (n) => `int door${n}`)])
    expect(linesOf(drawn, 1)).toHaveLength(3)
    expect(linesOf(drawn, 2)).toHaveLength(mostLines + 1)
    expect(left).toEqual({ boxLines: 2 })
  })

  it('cuts a word that one line of the widest box cannot hold to that line with three dots, and leaves a word that it holds', () => {
    const { drawn, left } = read(braced('DEPOT', [`string ${'w'.repeat(LETTERS_ACROSS + 1)} PK`, `string ${'v'.repeat(LETTERS_ACROSS)}`]))
    expect(linesOf(drawn)).toEqual(['DEPOT', `string ${'w'.repeat(LETTERS_ACROSS - 3)}... PK`, `string ${'v'.repeat(LETTERS_ACROSS)}`])
    expect(left).toEqual({ boxLines: 1 })
  })

  it('keeps the angle signs of a line as letters, a type and an element of a page alike; a line that breaks counts as its lines, and a blank line is no line', () => {
    const typed = ['array<string> tags', `string ${tag('img src=x')}name`, `int ${tag('/b')}posts`]
    const { drawn, left } = read(braced('DEPOT', [typed[0], '', typed[1], 'int doors\\nof steel', typed[2]]))
    expect(linesOf(drawn)).toEqual(['DEPOT', typed[0], typed[1], 'int doors', 'of steel', typed[2]])
    expect(left).toEqual({})
    const broken = read(braced('DEPOT', many(mostLines, () => 'a\\nb')))
    expect(linesOf(broken.drawn)).toHaveLength(mostLines + 1)
    expect(broken.left).toEqual({ boxLines: 1 })
  })

  it('reads a line between the braces of an entity as a line of its box, whatever it says: a relationship, a header word, a statement of a style', () => {
    const lines = [relationship('DEPOT', 'CRATE', 'holds'), 'erDiagram', 'classDef cold fill:#00f', 'direction LR', 'flowchart TD']
    const { drawn, left } = read(braced('DEPOT', lines))
    expect(drawn.shapes).toEqual([box('DEPOT', ...lines)])
    expect(drawn).toMatchObject({ connectors: [], direction: 'down' })
    expect(left).toEqual({})
  })

  it('reads the end of a subgraph as the end of its group, which is counted once as not read, and counts a lone end where no group is open as not read too: it names no box', () => {
    const { drawn, left } = read(['subgraph yard', 'subgraph "Inner yard"', relationship('DEPOT', 'CRATE', 'holds'), 'end', 'CRANE', 'end', 'end'])
    expect(labels(drawn)).toEqual(['DEPOT', 'CRATE', 'CRANE'])
    expect(left).toEqual({ styles: 1, notRead: 3 })
  })

  it('counts an end alone on its line as a thing that was not read where no group is open: after a relationship, and after the end that closed the last group', () => {
    const stray = read([relationship('SILO', 'GRAIN', 'stores'), 'end'])
    expect(stray.drawn.shapes).toEqual([box('SILO'), box('GRAIN')])
    expect(stray.drawn.connectors).toEqual([{ from: { shape: 0 }, to: { shape: 1 }, label: 'stores', style: plain }])
    expect(stray.left).toEqual({ styles: 1, notRead: 1 })
    const second = read(['subgraph mill', ...braced('SILO', ['int tons']), 'end', '  end  '])
    expect(second.drawn.shapes).toEqual([box('SILO', 'int tons')])
    expect(second.left).toEqual({ notRead: 2 })
  })

  it('reads end as a name as it is written where more stands on its line: a relationship, or the brace of its attributes', () => {
    const { drawn, left } = read([relationship('end', 'GRAIN', 'feeds'), ...braced('end', ['int tons'])])
    expect(drawn.shapes).toEqual([box('end', 'int tons'), box('GRAIN')])
    expect(drawn.connectors).toEqual([{ from: { shape: 0 }, to: { shape: 1 }, label: 'feeds', style: plain }])
    expect(left).toEqual({ styles: 1 })
  })

  it.each(['one or zero', 'zero or one', 'one or more', 'one or many', 'many(1)', '1+', 'zero or more', 'zero or many', 'many(0)', '0+', 'only one', '1'])('reads a relationship whose ends say how many in words: %s', (words) => {
    const { drawn, left } = read([`DEPOT ${words} to ${words} CRATE-LIFT : holds`, `DEPOT ${words} optionally to ${words} CRATE-LIFT`])
    expect(labels(drawn)).toEqual(['DEPOT', 'CRATE-LIFT'])
    expect(drawn.connectors).toEqual([
      { from: { shape: 0 }, to: { shape: 1 }, label: 'holds', style: plain },
      { from: { shape: 0 }, to: { shape: 1 }, style: { ...plain, dash: 'dashed' } },
    ])
    expect(left).toEqual({ styles: 2 })
  })

  it('opens a diagram whose one statement is a relationship in words, and does not read one whose words say no such thing', () => {
    expect(labels(read(['DEPOT only one to zero or more CRATE : holds']).drawn)).toEqual(['DEPOT', 'CRATE'])
    expect(walked(['DEPOT some to zero or more CRATE', 'DEPOT only one beside zero or more CRATE', 'DEPOT only one to CRATE'])).toEqual({ refused: NO_ENTITY_STATEMENT })
  })

  it('keeps no address and no markup of a name or of the words of a relationship', () => {
    const link = `[stock](${address('stock')})`
    const { drawn } = read([...braced(`DEPOT[${tag('img src=x')}Depot]`, ['string name']), relationship('DEPOT', 'CRATE', `"\`holds ${link}\`"`)])
    expect(labels(drawn)[0]).toBe('Depot\nstring name')
    const all = JSON.stringify(drawn)
    expect(all).not.toContain('example.com')
    expect(all).not.toContain(tag('img src=x'))
    expect(drawn.connectors[0].label).toBe('holds stock')
  })

  it('opens a thousand entities and a thousand relationships, and refuses a thousand and one of either whole with both counts', () => {
    const most = IMPORT_LIMITS.laidOfEach
    expect(read([relationship('e1', 'e2'), ...many(most - 2, (n) => `e${n + 2}`)]).drawn.shapes).toHaveLength(most)
    expect(walked([relationship('e1', 'e2'), ...many(most - 1, (n) => `e${n + 2}`)])).toEqual({ refused: { kind: 'tooMany', shapes: most + 1, connectors: 1, most } })
    expect(read(many(most, () => relationship('A', 'B'))).drawn.connectors).toHaveLength(most)
    expect(walked(many(most + 1, () => relationship('A', 'B')))).toEqual({ refused: { kind: 'tooMany', shapes: 2, connectors: most + 1, most } })
  })

  it('reads a name of the most characters of an id, and does not read a statement with a longer one', () => {
    const longest = 'n'.repeat(MERMAID_LIMITS.id)
    expect(labels(read([relationship(longest, 'B')]).drawn)).toEqual([longest, 'B'])
    const { drawn, left } = read([relationship('A', 'B'), relationship(`${longest}n`, 'C'), `"${longest}n" {`])
    expect(labels(drawn)).toEqual(['A', 'B'])
    expect(left).toEqual({ styles: 1, notRead: 2 })
  })

  it.each([
    ['lines of one word', ['Dear', 'reader']],
    ['a line of words', ['Call the depot back on Monday.']],
    ['nothing', []],
  ])('is no diagram where it holds %s: no relationship and no entity with its braces', (_, statements) => {
    expect(walked(statements)).toEqual({ refused: NO_ENTITY_STATEMENT })
  })

  it.each([
    ['a relationship', relationship('DEPOT', 'CRATE')],
    ['an entity with its braces', 'DEPOT {'],
  ])('is a diagram where a line is %s, with the single words beside it as boxes', (_, statement) => {
    expect(labels(read(['Dear', statement]).drawn)).toContain('Dear')
  })

  it('says of an entity relationship diagram of single words what such a file needs, where it is opened and where a drop keeps it', async () => {
    const bytes = bytesOf(entityDiagram(['Dear', 'reader']))
    const out = await importer.read(bytes, 'pier.mmd')
    const refused = ('refused' in out ? out.refused : null) as Refused
    expect(refused).toEqual({ kind: 'own', key: 'entityNoStatement' })
    const needs = importer.refusals?.entityNoStatement?.why
    expect(needs).toBe('is a Mermaid entity relationship diagram that holds no relationship between two entities and no entity with its attributes')
    expect(refusedSays(mermaid, { name: 'pier.mmd', bytes: bytes.length }, refused, 'opened', importer)).toBe(`“pier.mmd” ${needs}, so nothing was opened.`)
    expect(keptSays(mermaid, bytes.length, refused, importer)).toBe(`It ${needs}, so it was kept as a file.`)
  })

  it('opens by the road of every Mermaid file: a diagram that is laid out here, with its counts and what was left out by its kinds', async () => {
    const out = await importer.read(bytesOf(entityDiagram([relationship('DEPOT', 'CRATE', 'holds'), ...braced('DEPOT', many(mostLines + 1, (n) => `int door${n}`))])), 'depot.mmd')
    if (!('doc' in out)) throw new Error('refused')
    expect(out).toMatchObject({ counts: { parts: 1, shapes: 2, connectors: 1 }, laidOut: true })
    expect(out.leftOut).toEqual(expect.arrayContaining([{ kind: 'boxLines', count: 1 }, { kind: 'styles', count: 1 }])) // prettier-ignore
    const depot = Object.values(out.doc.nodes).find((node) => node.label.startsWith('DEPOT'))
    const crate = Object.values(out.doc.nodes).find((node) => node.label === 'CRATE')
    expect(depot?.label.split('\n')).toHaveLength(mostLines + 1)
    expect(depot?.size.depth ?? 0).toBeGreaterThan(crate?.size.depth ?? 0)
    expect(Object.values(out.doc.edges).map((edge) => edge.label)).toEqual(['holds'])
  })
})
