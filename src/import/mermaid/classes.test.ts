import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../../model/types'
import type { Drawn } from '../laid'
import { leftOutOf } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import { PLANTUML_LIMITS } from '../plantuml/limits'
import { importer as plantuml } from '../plantuml'
import type { Importer, Refused } from '../result'
import { keptSays, refusedSays } from '../words'
import { NO_CLASS_STATEMENT } from './classes'
import { mermaid } from './format'
import { importer } from './index'
import { MERMAID_LIMITS } from './limits'
import { drawnOf } from './read'
import { address, braced, bytesOf, classDiagram, many, relation, tag } from './testing/text'

const walked = (statements: readonly string[], header?: string): unknown => drawnOf(bytesOf(classDiagram(statements, header)))

/** The drawing of the statements of a class diagram, and the count of each kind that was left out of it. */
function read(statements: readonly string[], header?: string): { drawn: Drawn; left: Record<string, number> } {
  const out = drawnOf(bytesOf(classDiagram(statements, header)))
  if (!('drawn' in out)) throw new Error(`not drawn: ${JSON.stringify(out)}`)
  return { drawn: out.drawn, left: Object.fromEntries(leftOutOf(out.tally).map((one) => [one.kind, one.count])) }
}

const box = (...lines: string[]): Drawn['shapes'][number] => ({ kind: 'box', label: lines.join('\n') })
const labels = (drawn: Drawn): string[] => drawn.shapes.map((shape) => shape.label)
const ends = (drawn: Drawn): string[][] => drawn.connectors.map(({ style }) => [style?.arrowStart ?? '', style?.arrowEnd ?? '', style?.dash ?? ''])
const mostLines = PLANTUML_LIMITS.memberLines

/** The ends and the dash of every connector of the diagram that a reader makes of a text, in the order of the file. */
async function endsBy(reader: Importer, text: string, fileName: string): Promise<string[][]> {
  const out = await reader.read(bytesOf(text), fileName)
  if (!('doc' in out)) throw new Error(`refused: ${JSON.stringify(out)}`)
  const doc: ArchDocument = out.doc
  return Object.values(doc.edges).map(({ style }) => [style.arrowStart, style.arrowEnd, style.dash])
}

describe('a Mermaid class diagram', () => {
  it('opens each class as one box, its fields and methods as lines under its name with their marks as they are written, and each relation as a connector with its words', () => {
    const { drawn, left } = read(['class Depot {', '  +int doors', '  -String keeper', '  #open() bool', '  ~close()*', '}', 'class Shed', relation('Depot', 'Shed', '<|--', 'is a kind of'), 'Depot : +count()$ int'])
    expect(drawn.shapes).toEqual([box('Depot', '+int doors', '-String keeper', '#open() bool', '~close()*', '+count()$ int'), box('Shed')])
    expect(drawn.connectors).toEqual([{ from: { shape: 0 }, to: { shape: 1 }, label: 'is a kind of', style: { arrowStart: 'arrow', arrowEnd: 'none', dash: 'solid' } }])
    expect(drawn).toMatchObject({ zones: [], direction: 'down' })
    expect(left).toEqual({})
  })

  it('declares a class by the word, with its braces on one line, with words in square brackets in its place and with a class after its name, and counts it under no style but that class', () => {
    const { drawn, left } = read(['class Depot', 'class Shed { +int doors }', 'class c["Cold store"]', 'class Pier:::wet', ...braced('class Depot', ['+open()']), 'class Shed {}'])
    expect(drawn.shapes).toEqual([box('Depot', '+open()'), box('Shed', '+int doors'), box('Cold store'), box('Pier')])
    expect(left).toEqual({ styles: 1 })
  })

  it.each([
    ['inheritance', '<|--', ['arrow', 'none', 'solid']],
    ['inheritance from the right', '--|>', ['none', 'arrow', 'solid']],
    ['composition', '*--', ['dot', 'none', 'solid']],
    ['aggregation', 'o--', ['dot', 'none', 'solid']],
    ['aggregation at the right', '--o', ['none', 'dot', 'solid']],
    ['an arrow', '-->', ['none', 'arrow', 'solid']],
    ['a dashed arrow', '..>', ['none', 'arrow', 'dashed']],
    ['a realization', '..|>', ['none', 'arrow', 'dashed']],
    ['a line with no end', '--', ['none', 'none', 'solid']],
    ['a dashed line with no end', '..', ['none', 'none', 'dashed']],
    ['two ends', '<-->', ['arrow', 'arrow', 'solid']],
  ])('reads %s (%s) as its ends and its dash, and counts nothing', (_, signs, style) => {
    const { drawn, left } = read([relation('Depot', 'Shed', signs)])
    expect(labels(drawn)).toEqual(['Depot', 'Shed'])
    expect(ends(drawn)).toEqual([style])
    expect(left).toEqual({})
  })

  it('reads a lollipop as a plain end and counts the relation once under styles', () => {
    const { drawn, left } = read([relation('Depot', 'Shed', '()--'), relation('Depot', 'Shed', '--()')])
    expect(ends(drawn)).toEqual([['none', 'none', 'solid'], ['none', 'none', 'solid']]) // prettier-ignore
    expect(left).toEqual({ styles: 2 })
  })

  it('reads past a figure in quotes beside either end of a relation, and counts the relation once under a kind of its own', () => {
    const { drawn, left } = read(['Depot "1" *-- "many" Crate : holds', 'Depot "0..1" --> Shed', 'Shed --> "*" Crate', relation('Crate', 'Depot')])
    expect(ends(drawn)).toEqual([['dot', 'none', 'solid'], ['none', 'arrow', 'solid'], ['none', 'arrow', 'solid'], ['none', 'arrow', 'solid']]) // prettier-ignore
    expect(drawn.connectors[0]).toMatchObject({ from: { shape: 0 }, to: { shape: 1 }, label: 'holds' })
    expect(labels(drawn)).toEqual(['Depot', 'Crate', 'Shed'])
    expect(JSON.stringify(drawn)).not.toContain('many')
    expect(left).toEqual({ endFigures: 3 })
  })

  it('opens the relations that both notations write with the same ends and the same dash as the reader of a PlantUML file', async () => {
    const signs = ['<|--', '*--', 'o--', '-->', '..>', '--']
    const lines = signs.map((one, at) => `A${at} ${one} B${at}`)
    const fromMermaid = await endsBy(importer, classDiagram(lines), 'depot.mmd')
    const fromPlantUml = await endsBy(plantuml, ['@startuml', ...signs.flatMap((_, at) => [`class A${at}`, `class B${at}`]), ...lines, '@enduml', ''].join('\n'), 'depot.puml')
    expect(fromMermaid).toEqual(fromPlantUml)
    expect(fromMermaid).toHaveLength(signs.length)
  })

  it('keeps an annotation as a line of its box, in the body and before the name on a line of its own, and a generic name as it is written', () => {
    const { drawn } = read(['class Depot {', '  <<interface>>', '  +open()', '}', 'class Rack~Crate~', '<<service>> Rack', relation('Rack', 'Depot')])
    expect(drawn.shapes).toEqual([box('Depot', '<<interface>>', '+open()'), box('Rack~Crate~', '<<service>>')])
    expect(drawn.connectors).toHaveLength(1)
  })

  it('keeps the angle signs of a line of a box as letters: a type of a field, of a method and of a member after a colon, and an element of a page written as one', () => {
    const picture = tag('img src=x onerror=y')
    const script = `${tag('script')}run()${tag('/script')}`
    const lines = ['+List<Crate> crates', '+find(id) Optional<Crate>', `+${picture} sign`, `+${script}`, `<<${tag('b')}bold${tag('/b')}>>`]
    const { drawn, left } = read([...braced('class Depot', lines), 'Depot : +Map<Text, List<Crate>> rows'])
    expect(drawn.shapes).toEqual([box('Depot', ...lines, '+Map<Text, List<Crate>> rows')])
    expect(left).toEqual({})
  })

  it('reads an annotation after the name of a declared class as a line of its box, with braces after it and without', () => {
    const { drawn, left } = read(['class Lift <<interface>>', 'class Depot <<service>> {', '  +open()', '}', 'class Shed <<never closed'])
    expect(drawn.shapes).toEqual([box('Lift', '<<interface>>'), box('Depot', '<<service>>', '+open()')])
    expect(left).toEqual({ notRead: 1 })
    expect(labels(read(['class Lift <<interface>>']).drawn)).toEqual(['Lift\n<<interface>>'])
  })

  it('reads a name between backticks, with its blanks and its marks, where a class is declared and where a relation names it', () => {
    const { drawn, left } = read(['class `Crate Lift!`', '`Crate Lift!` --> `Dock Gate` : serves', '`Dock Gate` : +open()', 'class `never closed'])
    expect(drawn.shapes).toEqual([box('Crate Lift!'), box('Dock Gate', '+open()')])
    expect(drawn.connectors).toMatchObject([{ from: { shape: 0 }, to: { shape: 1 }, label: 'serves' }])
    expect(left).toEqual({ notRead: 1 })
  })

  it('opens under the header with the mark of its second version as under the plain one', () => {
    const statements = ['class Depot', relation('Depot', 'Shed')]
    expect(read(statements, 'classDiagram-v2').drawn).toEqual(read(statements).drawn)
  })

  it('holds the words shown for a name as a line of a box: their first signs and their first lines, the box counted once; words that clean to nothing leave the name', () => {
    const { drawn, left } = read([`class Depot["${many(mostLines + 5, (n) => `r${n}`).join(tag('br'))}"]`, `class Shed[${tag('b')}${tag('/b')}]`, `class Lift["${'w'.repeat(PLANTUML_LIMITS.memberCharacters + 1)}"]`])
    expect(labels(drawn)[0].split('\n')).toEqual(many(mostLines, (n) => `r${n}`))
    expect(labels(drawn)[1]).toBe('Shed')
    expect(labels(drawn)[2]).toBe('w'.repeat(PLANTUML_LIMITS.memberCharacters))
    expect(left).toEqual({ boxLines: 2 })
  })

  it('opens the classes of a namespace as boxes like the others: its line is counted once as not read, and its closing brace is read past', () => {
    const { drawn, left } = read(['namespace Yard {', '  class Depot', '  class Shed {', '    +int doors', '  }', '}', '}', relation('Depot', 'Shed')])
    expect(drawn.shapes).toEqual([box('Depot'), box('Shed', '+int doors')])
    expect(drawn).toMatchObject({ zones: [], connectors: [{ from: { shape: 0 }, to: { shape: 1 } }] })
    expect(left).toEqual({ notRead: 1 })
  })

  it('leaves a note out and counts it, for a class and alone: none of its words is read', () => {
    const { drawn, left } = read(['class Depot', 'note for Depot "Ghost --> Depot"', 'note "class Phantom"'])
    expect(drawn.shapes).toEqual([box('Depot')])
    expect(drawn.connectors).toEqual([])
    expect(left).toEqual({ notes: 2 })
  })

  it('counts the statements of styles as styles and those of links as links, keeps nothing of them, and counts every other statement as not read', () => {
    const { drawn, left } = read(['class Depot', 'classDef cold fill:#00f', 'cssClass "Depot" cold', 'style Depot stroke:#f00', `click Depot href "${address('depot')}"`, `link Depot "${address('depot')}"`, 'callback Depot "open"', 'Depot', 'Depot :', 'accTitle: Depots'])
    expect(drawn.shapes).toEqual([box('Depot')])
    expect(JSON.stringify(drawn)).not.toContain('example.com')
    expect(left).toEqual({ styles: 3, links: 3, notRead: 2 })
  })

  it.each([
    ['to the right', 'LR', 'right', {}],
    ['the other way round, which is counted as a hint for the layout', 'BT', 'down', { layoutHints: 1 }],
  ])('runs %s where a line asks for the direction %s', (_, asked, direction, left) => {
    const out = read([`direction ${asked}`, 'class Depot'])
    expect(out.drawn.direction).toBe(direction)
    expect(out.left).toEqual(left)
  })

  it('keeps the first lines of a box, in its braces and after a colon, drops the others unread, and counts the box once', () => {
    const { drawn, left } = read([...braced('class Depot', many(mostLines - 1, (n) => `+door${n}()`)), ...many(3, (n) => `Depot : +gate${n}()`)])
    expect(drawn.shapes[0].label.split('\n')).toEqual(['Depot', ...many(mostLines - 1, (n) => `+door${n}()`), '+gate1()'])
    expect(left).toEqual({ boxLines: 1 })
  })

  it('reads a line between the braces of a class as a line of its box, whatever it says', () => {
    const lines = [relation('Depot', 'Shed'), 'class Shed', 'classDiagram', 'note "aside"']
    const { drawn, left } = read(braced('class Depot', lines))
    expect(drawn.shapes).toEqual([box('Depot', ...lines)])
    expect(left).toEqual({})
  })

  it('opens a thousand classes and a thousand relations, and refuses a thousand and one of either whole with both counts', () => {
    const most = IMPORT_LIMITS.laidOfEach
    expect(read(many(most, (n) => `class c${n}`)).drawn.shapes).toHaveLength(most)
    expect(walked(many(most + 1, (n) => `class c${n}`))).toEqual({ refused: { kind: 'tooMany', shapes: most + 1, connectors: 0, most } })
    expect(read(many(most, () => relation('A', 'B'))).drawn.connectors).toHaveLength(most)
    expect(walked(many(most + 1, () => relation('A', 'B')))).toEqual({ refused: { kind: 'tooMany', shapes: 2, connectors: most + 1, most } })
  })

  it('reads a name of the most characters of an id, and does not read a statement with a longer one', () => {
    const longest = 'n'.repeat(MERMAID_LIMITS.id)
    expect(labels(read([`class ${longest}`]).drawn)).toEqual([longest])
    const { drawn, left } = read(['class Depot', `class ${longest}n`, relation(`${longest}n`, 'Depot')])
    expect(labels(drawn)).toEqual(['Depot'])
    expect(left).toEqual({ notRead: 2 })
  })

  it.each([
    ['lines of one word', ['Dear', 'reader']],
    ['a line of words', ['Call the depot back on Monday.']],
    ['an annotation and a note alone', ['<<service>> Depot', 'note "aside"']],
    ['nothing', []],
  ])('is no diagram where it holds %s: no declared class, no relation and no member after a colon', (_, statements) => {
    expect(walked(statements)).toEqual({ refused: NO_CLASS_STATEMENT })
  })

  it.each([
    ['a declared class', 'class Depot'],
    ['a relation', relation('Depot', 'Shed')],
    ['a member after a colon', 'Depot : +open()'],
  ])('is a diagram where a line is %s', (_, statement) => {
    expect(labels(read(['Dear', statement]).drawn)[0]).toContain('Depot')
  })

  it('says of a class diagram of single words what such a file needs, where it is opened and where a drop keeps it', async () => {
    const bytes = bytesOf(classDiagram(['Dear', 'reader']))
    const out = await importer.read(bytes, 'pier.mmd')
    const refused = ('refused' in out ? out.refused : null) as Refused
    expect(refused).toEqual({ kind: 'own', key: 'classNoStatement' })
    const needs = importer.refusals?.classNoStatement?.why
    expect(needs).toBe('is a Mermaid class diagram that holds no class, no relation between two classes and no member of a class')
    expect(refusedSays(mermaid, { name: 'pier.mmd', bytes: bytes.length }, refused, 'opened', importer)).toBe(`“pier.mmd” ${needs}, so nothing was opened.`)
    expect(keptSays(mermaid, bytes.length, refused, importer)).toBe(`It ${needs}, so it was kept as a file.`)
  })

  it('opens by the road of every Mermaid file: a diagram that is laid out here, with its counts and what was left out by its kinds', async () => {
    const out = await importer.read(bytesOf(classDiagram([...braced('class Depot', many(mostLines + 1, (n) => `+door${n}()`)), relation('Depot', 'Shed', '*--', 'has'), 'note for Depot "aside"'])), 'depot.mmd')
    if (!('doc' in out)) throw new Error('refused')
    expect(out).toMatchObject({ counts: { parts: 1, shapes: 2, connectors: 1 }, laidOut: true })
    expect(out.leftOut).toEqual(expect.arrayContaining([{ kind: 'boxLines', count: 1 }, { kind: 'notes', count: 1 }])) // prettier-ignore
    const depot = Object.values(out.doc.nodes).find((node) => node.label.startsWith('Depot'))
    const shed = Object.values(out.doc.nodes).find((node) => node.label === 'Shed')
    expect(depot?.label.split('\n')).toHaveLength(mostLines + 1)
    expect(depot?.size.depth ?? 0).toBeGreaterThan(shed?.size.depth ?? 0)
    expect(Object.values(out.doc.edges).map((edge) => [edge.label, edge.style.arrowStart])).toEqual([['has', 'dot']])
  })
})
