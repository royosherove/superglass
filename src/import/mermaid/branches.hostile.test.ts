import { describe, expect, it } from 'vitest'
import { timesAsked } from '../../fromFile/testing/asked'
import { IMPORT_LIMITS } from '../limits'
import { importer } from './index'
import { drawnOf } from './read'
import { address, bytesOf, many, mindmap, setIn, tag } from './testing/text'
import { labelOfWords } from './words'

const sign = (code: number): string => String.fromCodePoint(code)
const TICK = sign(96)
const walked = (text: string) => drawnOf(bytesOf(text))

/** The drawing of a text that is read, and the count of each kind that was left out of it. */
function read(lines: readonly string[]) {
  const out = walked(mindmap(lines))
  if (!('drawn' in out)) throw new Error(`not drawn: ${JSON.stringify(out)}`)
  return { drawn: out.drawn, left: Object.fromEntries([...out.tally]) }
}
/** The kind and the first line of the words of each shape. */
const shapesOf = (lines: readonly string[]): string[][] => read(lines).drawn.shapes.map(({ kind, label }) => [kind, label.split('\n')[0]])

/** So many lines as fill most of the largest file, each of some twenty signs. */
const LINES = Math.floor(IMPORT_LIMITS.megabyte / 24)

/** How often the pattern engine is asked while the words of these nodes become labels: what a walk may ask, and no pattern more. */
const labelsAsk = (written: readonly string[]): number => timesAsked(() => written.forEach((words) => labelOfWords(words, new Map())))

describe('a Mermaid mind map of a stranger', () => {
  it('asks the pattern engine nothing of its own: a text of nodes of every form, icon lines, class lines, comments and lines that are not read asks what the cleaning of its words asks, and no pattern more', () => {
    const text = mindmap([
      'Harbour',
      ...many(50, (n) => setIn(1 + (n % 7), `q${n}((Quay ${n}))`)),
      setIn(2, '::icon(fa fa-anchor)'),
      setIn(2, ':::urgent'),
      setIn(2, 'b))Crane(('),
      setIn(2, `m["${TICK}**Ledger** north`),
      `and south${TICK}"]`,
      '%% a note of the writer',
      '%%{init: {}}%% Winch',
      setIn(2, 'open[Shed'),
    ])
    const words = ['Harbour', ...many(50, (n) => `Quay ${n}`), 'Crane', `${TICK}**Ledger** north\nand south${TICK}`, 'open[Shed']
    expect(timesAsked(() => walked(text))).toBe(labelsAsk(words))
    expect(walked(text)).toMatchObject({ drawn: { shapes: { length: 54 }, zones: [], connectors: { length: 53 } } })
  })

  it('refuses a mind map of more nodes than a diagram keeps with their count, and ends its walk at the bound', () => {
    const most = IMPORT_LIMITS.laidOfEach
    const refusedOf = (count: number): unknown => walked(mindmap(['Harbour', ...many(count - 1, (n) => setIn(2, `Quay ${n}`))]))
    expect(refusedOf(most)).toMatchObject({ drawn: { shapes: { length: most }, connectors: { length: most - 1 } } })
    expect(refusedOf(most + 1)).toEqual({ refused: { kind: 'tooMany', shapes: most + 1, connectors: most, most } })
    expect(refusedOf(most * 20)).toEqual({ refused: { kind: 'tooMany', shapes: most + 1, connectors: most, most } })
  })

  it('opens a mind map of a thousand nodes that each stand one sign deeper than the last, and never throws on it', async () => {
    const most = IMPORT_LIMITS.laidOfEach
    const out = await importer.read(bytesOf(mindmap(many(most, (n) => setIn(n, `n${n}`)))), 'deep.mmd')
    expect('refused' in out ? out.refused : out.counts).toEqual({ parts: 1, shapes: most, connectors: most - 1 })
  })

  it('reads a megabyte of blanks before one node, and one line of a megabyte, and asks no pattern but for the two labels: the line is one shape whose words are cut to what a label keeps', async () => {
    const size = IMPORT_LIMITS.megabyte - 64
    const blanks = mindmap(['Harbour', setIn(size, 'Quay')])
    expect(timesAsked(() => walked(blanks))).toBe(labelsAsk(['Harbour', 'Quay']))
    expect(walked(blanks)).toMatchObject({ drawn: { shapes: [{ label: 'Harbour' }, { label: 'Quay' }], connectors: { length: 1 } } })
    const line = mindmap(['Harbour', setIn(2, 'x'.repeat(size))])
    expect(timesAsked(() => walked(line))).toBe(labelsAsk(['Harbour', 'x'.repeat(size)]))
    const out = await importer.read(bytesOf(line), 'voyage.mmd')
    expect('doc' in out && Object.values(out.doc.nodes).map(({ label }) => label.length)).toEqual([7, IMPORT_LIMITS.labelCharacters])
    for (const never of [`q[${'x'.repeat(size - 16)}`, `q((${'('.repeat(size - 16)}`, `q))${')'.repeat(size - 16)}`]) expect(read(['Harbour', setIn(2, never)]).drawn.shapes).toHaveLength(2)
  })

  it('keeps one shape of fifty thousand lines of blanks alone, and of fifty thousand icon lines under one node, each of which it counts', () => {
    const blank = read(['Harbour', ...many(LINES, (n) => setIn(n % 9, ''))])
    expect(blank.drawn.shapes).toHaveLength(1)
    expect(blank.left).toEqual({})
    const icons = read(['Harbour', ...many(LINES, () => setIn(2, '::icon(fa fa-anchor)'))])
    expect(icons.drawn.shapes).toEqual([{ kind: 'roundedBox', label: 'Harbour' }])
    expect(icons.left).toEqual({ nodeIcons: LINES })
  })

  it('ends a bracket that never closes with its line, and a quote and a Markdown string that never close with the text', () => {
    expect(shapesOf(['Harbour', setIn(2, 'a[Quay north'), setIn(2, 'b((Pier)'), setIn(2, 'c["Ledger'), setIn(2, 'd')])).toEqual([['roundedBox', 'Harbour'], ['roundedBox', 'a[Quay north'], ['roundedBox', 'b((Pier)'], ['box', 'Ledger']]) // prettier-ignore
    expect(shapesOf(['Harbour', setIn(2, `e["${TICK}Crane north`), setIn(2, 'f')])).toEqual([['roundedBox', 'Harbour'], ['box', `${TICK}Crane north`]]) // prettier-ignore
    expect(shapesOf(['Harbour', setIn(2, `g["${TICK}Crane"]`), setIn(2, 'h["Winch" and more'), setIn(2, 'i')])).toEqual([['roundedBox', 'Harbour'], ['box', `${TICK}Crane`], ['roundedBox', 'h["Winch" and more'], ['roundedBox', 'i']]) // prettier-ignore
  })

  it('takes a name that every object answers to for an id and for words like another', () => {
    const { drawn, left } = read(['__proto__', setIn(2, 'constructor[toString]'), setIn(2, 'toString((__proto__))'), setIn(4, 'hasOwnProperty'), setIn(2, 'valueOf)constructor(')])
    expect(drawn.shapes).toEqual([{ kind: 'roundedBox', label: '__proto__' }, { kind: 'box', label: 'toString' }, { kind: 'ellipse', label: '__proto__' }, { kind: 'roundedBox', label: 'hasOwnProperty' }, { kind: 'cloud', label: 'constructor' }]) // prettier-ignore
    expect(drawn.connectors).toHaveLength(4)
    expect(left).toEqual({})
  })

  it('takes a tag off a label and leaves no address of a tag, a picture or a Markdown link in the diagram', async () => {
    const lines = [
      'Harbour',
      setIn(2, `q[${tag(`a href=${address('pier')}`)}Quay${tag('/a')}]`),
      setIn(2, `p(${tag(`img src=${address('p.png')}`)}Pier)`),
      setIn(2, `l["${TICK}[Ledger](${address('ledger')})${TICK}"]`),
    ]
    const out = await importer.read(bytesOf(mindmap(lines)), 'voyage.mmd')
    if ('refused' in out) throw new Error(`refused: ${out.refused.kind}`)
    expect(Object.values(out.doc.nodes).map(({ label }) => label)).toEqual(['Harbour', 'Quay', 'Pier', 'Ledger'])
    expect(JSON.stringify(out.doc)).not.toContain('example')
    expect(Object.fromEntries(out.leftOut.map(({ kind, count }) => [kind, count]))).toEqual({ links: 2, pictures: 1 })
  })

  it('takes the header word before a blank, a tab or a line end alone, and keeps no control of a terminal in the words of a node', async () => {
    const after = async (code: number): Promise<unknown> => {
      const out = await importer.read(bytesOf(`mindmap${sign(code)}\n  q[Quay${sign(27)}[31m]\n`), 'voyage.mmd')
      return 'refused' in out ? out.refused : Object.values(out.doc.nodes).map((node) => node.label.includes(sign(27)))
    }
    for (const code of [32, 9, 13]) expect(await after(code)).toEqual([false])
    for (const code of [59, 0x200b, 0xfeff]) expect(await after(code)).toEqual({ kind: 'notThis' })
  })
})
