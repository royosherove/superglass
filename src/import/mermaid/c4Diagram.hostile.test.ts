import { describe, expect, it, vi } from 'vitest'
import { timesAsked } from '../../fromFile/testing/asked'
import { regionFlag } from '../../model/testing/tagBlock'
import { IMPORT_LIMITS } from '../limits'
import { PLANTUML_LIMITS } from '../plantuml/limits'
import { importer } from './index'
import { drawnOf } from './read'
import { address, braced, bytesOf, c4Diagram, called, many, tag } from './testing/text'
import { labelOfWords } from './words'

// Every sign that the walk reads on its way to the end of a line is counted, and every line that is handed to the reader of a call; the answers are the real ones.
const looked = vi.hoisted(() => ({ signs: 0, calls: 0 }))
vi.mock('./signs', async (importOriginal) => {
  const real = await importOriginal<typeof import('./signs')>()
  const lineEndFrom: typeof real.lineEndFrom = (text, from) => {
    const end = real.lineEndFrom(text, from)
    looked.signs += end - from
    return end
  }
  return { ...real, lineEndFrom }
})
vi.mock('../plantuml/macroCall', async (importOriginal) => {
  const real = await importOriginal<typeof import('../plantuml/macroCall')>()
  const callAt: typeof real.callAt = (...asked) => {
    looked.calls++
    return real.callAt(...asked)
  }
  return { ...real, callAt }
})

const walked = (text: string) => drawnOf(bytesOf(text))

/** The drawing of a text that is read, and the count of each kind that was left out of it. */
function read(lines: readonly string[]) {
  const out = walked(c4Diagram(lines))
  if (!('drawn' in out)) throw new Error(`not drawn: ${JSON.stringify(out)}`)
  return { drawn: out.drawn, left: Object.fromEntries([...out.tally]) }
}

/** So many lines as fill most of the largest file, each of some twenty signs. */
const LINES = Math.floor(IMPORT_LIMITS.megabyte / 24)
const most = IMPORT_LIMITS.laidOfEach
const KEEPER = called('Person', 'keeper')
const ONE_KEEPER = [{ kind: 'box', label: 'keeper\n[Person]', concept: 'c4-person' }]
/** The places of that line that are cleaned: its name and its description, which it does not say, and its alias in place of its name. */
const KEEPER_CLEANS = ['', '', 'keeper']

/** How many signs the walk looks at for the ends of lines, and how many lines it hands to the reader of a call, while `run` runs. */
function looks(run: () => unknown): { signs: number; calls: number } {
  looked.signs = looked.calls = 0
  run()
  return { ...looked }
}

/** How often the pattern engine is asked while these words become labels: what a walk may ask, and no pattern more. */
const labelsAsk = (written: readonly string[]): number => timesAsked(() => written.forEach((words) => labelOfWords(words, new Map())))

/** A line of a call as long as a line may be, by what fills it, with whether it is read. */
const filled = (opening: string, fill: string, closing = ''): string => `${opening}${fill.repeat(PLANTUML_LIMITS.lineCharacters).slice(0, PLANTUML_LIMITS.lineCharacters - opening.length - closing.length)}${closing}`
const LONGEST_LINES: ReadonlyArray<readonly [what: string, line: string, read: boolean]> = [
  ['one argument in quotes', filled('Person(hive, "', 'x', '")'), true],
  ['commas alone', filled('Person(', ','), false],
  ['opening parentheses alone', filled('Person(', '('), false],
  ['a quote that never closes', filled('Person(hive, "', 'x'), false],
  ['single quotes that nothing closes', filled('Person(', "'a, "), false],
]

describe('a Mermaid C4 diagram of a stranger', () => {
  it('refuses more shapes than a diagram keeps with their count, and ends its walk at the bound', () => {
    const people = (count: number): string[] => many(count, (n) => called('Person', `p${n}`))
    expect(walked(c4Diagram(people(most)))).toMatchObject({ drawn: { shapes: { length: most } } })
    expect(walked(c4Diagram(people(most + 1)))).toEqual({ refused: { kind: 'tooMany', shapes: most + 1, connectors: 0, most } })
    expect(looks(() => expect(walked(c4Diagram(people(most * 20)))).toEqual({ refused: { kind: 'tooMany', shapes: most + 1, connectors: 0, most } })).calls).toBe(most + 1)
    expect(walked(c4Diagram(many(most + 1, (n) => called('Boundary', `b${n}`))))).toEqual({ refused: { kind: 'tooMany', shapes: most + 1, connectors: 0, most } })
  })

  it('refuses more relations than a diagram keeps between two names that nothing declares with their count, and makes no connector past the bound', () => {
    const relation = called('Rel', 'hive', 'comb')
    expect(read(many(most, () => relation)).drawn).toMatchObject({ shapes: { length: 2 }, connectors: { length: most } })
    expect(walked(c4Diagram(many(most + 1, () => relation)))).toEqual({ refused: { kind: 'tooMany', shapes: 2, connectors: most + 1, most } })
    expect(looks(() => expect(walked(c4Diagram(many(LINES, () => relation)))).toEqual({ refused: { kind: 'tooMany', shapes: 2, connectors: most + 1, most } })).calls).toBe(most + 1)
  })

  it('opens boundaries forty deep with the deepest merged and counted, and keeps no zone past the depth of fifty thousand', async () => {
    const deep = (count: number): string[] => [...many(count, (n) => `${called('Boundary', `b${n}`)} {`), KEEPER]
    const out = await importer.read(bytesOf(c4Diagram(deep(40))), 'hives.mmd')
    expect(out).toMatchObject({ counts: { shapes: IMPORT_LIMITS.zonesDeep + 1 }, leftOut: [{ kind: 'boundariesMerged', count: 40 - IMPORT_LIMITS.zonesDeep }] })
    const { drawn, left } = read([...deep(LINES), ...many(LINES, () => '}'), called('Person', 'drone')])
    expect(drawn.zones).toHaveLength(IMPORT_LIMITS.zonesDeep)
    expect(drawn.shapes).toEqual([{ ...ONE_KEEPER[0], zone: IMPORT_LIMITS.zonesDeep - 1 }, { kind: 'box', label: 'drone\n[Person]', concept: 'c4-person' }])
    expect(left).toEqual({ boundariesMerged: LINES - IMPORT_LIMITS.zonesDeep })
  })

  it('ends a thousand opening braces that nothing closes with the text, and keeps nothing of fifty thousand closing braces that close nothing', () => {
    expect(read([...many(1_000, () => '{'), KEEPER])).toEqual({ drawn: { shapes: ONE_KEEPER, zones: [], connectors: [], direction: 'down' }, left: { notRead: 1_000 } })
    expect(read([KEEPER, ...many(LINES, () => '}')])).toEqual({ drawn: { shapes: ONE_KEEPER, zones: [], connectors: [], direction: 'down' }, left: { notRead: LINES } })
  })

  it('counts a line of a megabyte as not read, hands no sign of it to the reader of a call and asks no pattern of it', () => {
    const text = c4Diagram([KEEPER, called('Person', 'hive', `"${'x'.repeat(IMPORT_LIMITS.megabyte - 96)}"`)])
    const seen = looks(() => expect(timesAsked(() => expect(walked(text)).toMatchObject({ drawn: { shapes: ONE_KEEPER }, tally: new Map([['notRead', 1]]) }))).toBe(labelsAsk(KEEPER_CLEANS)))
    expect(seen.calls).toBe(1)
    expect(seen.signs).toBeLessThanOrEqual(text.length)
  })

  it.each(LONGEST_LINES)('reads a line as long as a line may be of %s in one walk to its end and one reading of its call, and asks no pattern but for its label', (_, line, isRead) => {
    expect(line).toHaveLength(PLANTUML_LIMITS.lineCharacters)
    const text = c4Diagram([line, KEEPER])
    const asks = timesAsked(() => {
      const seen = looks(() => expect(read([line, KEEPER])).toMatchObject({ drawn: { shapes: { length: isRead ? 2 : 1 } }, left: isRead ? {} : { notRead: 1 } }))
      expect(seen).toEqual({ signs: text.length - 'C4Context'.length - 3, calls: 2 })
    })
    expect(asks).toBe(labelsAsk(isRead ? ['x'.repeat(IMPORT_LIMITS.labelCharacters), '', ...KEEPER_CLEANS] : KEEPER_CLEANS))
    expect(read([`${line}x`, KEEPER])).toMatchObject({ drawn: { shapes: ONE_KEEPER }, left: { notRead: 1 } })
  })

  it('keeps no shape of fifty thousand look lines or of fifty thousand lines of a name that the table does not hold, and asks no pattern of them', () => {
    const lines = (line: string): string[] => [KEEPER, ...many(LINES, () => line)]
    expect(timesAsked(() => expect(read(lines(called('AddRelTag', 't')))).toEqual({ drawn: { shapes: ONE_KEEPER, zones: [], connectors: [], direction: 'down' }, left: { styles: LINES } }))).toBe(labelsAsk(KEEPER_CLEANS))
    expect(timesAsked(() => expect(read(lines(called('Plum', 'p')))).toEqual({ drawn: { shapes: ONE_KEEPER, zones: [], connectors: [], direction: 'down' }, left: { notRead: LINES } }))).toBe(labelsAsk(KEEPER_CLEANS))
  })

  it('takes a name that every object answers to for an alias, an end, a keyword and a label like another, and for no name of the table', () => {
    const { drawn, left } = read([
      called('Person', '__proto__', '"constructor"'),
      called('Container', 'constructor'),
      called('Rel', 'toString', 'hasOwnProperty', '"valueOf"'),
      called('Rel', '__proto__', 'constructor', '$__proto__="x"'),
      ...['toString', 'constructor', '__proto__', 'hasOwnProperty'].map((name) => called(name, 'hive')),
      ...braced(called('Boundary', 'valueOf', '"isPrototypeOf"'), []),
    ])
    expect(drawn.shapes).toEqual([{ kind: 'box', label: 'constructor\n[Person]', concept: 'c4-person' }, { kind: 'box', label: 'constructor\n[Container]', concept: 'c4-container' }, { kind: 'box', label: 'toString' }, { kind: 'box', label: 'hasOwnProperty' }]) // prettier-ignore
    expect(drawn.zones).toEqual([{ label: 'isPrototypeOf', concept: 'c4-boundary' }])
    expect(drawn.connectors.map(({ from, to, label }) => [from, to, label])).toEqual([[{ shape: 2 }, { shape: 3 }, 'valueOf'], [{ shape: 0 }, { shape: 1 }, undefined]]) // prettier-ignore
    expect(left).toEqual({ notRead: 4, styles: 1 })
  })

  it('takes a tag off a label and leaves no address of a tag, a picture or a link by keyword in the diagram', async () => {
    const lines = [
      called('Person', 'picker', `"${tag(`a href=${address('picker')}`)}Picker${tag('/a')}"`, `"${tag(`img src=${address('p.png')}`)}Picks"`),
      called('Container', 'press', '"Press"', `$link="${address('press')}"`),
      called('Rel', 'picker', 'press', `"${tag('b')}fills${tag('/b')}"`, `$link="${address('fills')}"`),
    ]
    const out = await importer.read(bytesOf(c4Diagram(lines)), 'orchard.mmd')
    if ('refused' in out) throw new Error(`refused: ${out.refused.kind}`)
    expect(Object.values(out.doc.nodes).map(({ label }) => label)).toEqual(['Picker\n[Person]\nPicks', 'Press\n[Container]'])
    expect(Object.values(out.doc.edges).map(({ label }) => label)).toEqual(['fills'])
    expect(JSON.stringify(out.doc)).not.toContain('example')
    expect(out.leftOut).toEqual([{ kind: 'links', count: 3 }, { kind: 'pictures', count: 1 }])
  })

  it('cuts a description as long as a line may be to what a label keeps before it is cleaned: a tag past the cut is counted as nothing', async () => {
    const line = called('Person', 'hive', '"Hive"', `"${'x'.repeat(IMPORT_LIMITS.labelCharacters)}${tag(`img src=${address('p.png')}`)}"`)
    expect(line.length).toBeLessThan(PLANTUML_LIMITS.lineCharacters)
    expect(read([line])).toEqual({ drawn: { shapes: [{ kind: 'box', label: `Hive\n[Person]\n${'x'.repeat(IMPORT_LIMITS.labelCharacters)}`, concept: 'c4-person' }], zones: [], connectors: [], direction: 'down' }, left: {} })
    const out = await importer.read(bytesOf(c4Diagram([line])), 'hives.mmd')
    expect('doc' in out && Object.values(out.doc.nodes).map(({ label }) => label.length)).toEqual([IMPORT_LIMITS.labelCharacters])
  })

  describe('a description with a flag of England, Scotland or Wales that the cut would go through', () => {
    const flag = regionFlag('gbsct')
    const before = 'w'.repeat(IMPORT_LIMITS.labelCharacters - 4)
    const line = called('Person', 'hive', '"Hive"', `"${before}${flag}tail"`)

    it('is drawn up to the flag, with no part of the flag', () => {
      expect(read([line]).drawn.shapes).toEqual([{ kind: 'box', label: `Hive\n[Person]\n${before}`, concept: 'c4-person' }])
    })

    it('opens as a diagram of one shape whose label is within its bound and holds no part of the flag', async () => {
      const out = await importer.read(bytesOf(c4Diagram([line])), 'hives.mmd')
      const labels = 'doc' in out ? Object.values(out.doc.nodes).map(({ label }) => label) : []
      expect(labels.map((label) => label.length <= IMPORT_LIMITS.labelCharacters)).toEqual([true])
      for (const sign of flag) expect(labels.join('')).not.toContain(sign)
    })
  })

  it('takes a relation from a boundary to itself and a boundary named again inside itself without a throw, and the diagram opens', async () => {
    const out = await importer.read(bytesOf(c4Diagram([...braced(called('Boundary', 'loft', '"Loft"'), [...braced(called('Boundary', 'loft'), [KEEPER])]), called('Rel', 'loft', 'loft', '"airs"')])), 'loft.mmd')
    expect('doc' in out && out.counts).toMatchObject({ shapes: 2 })
  })
})
