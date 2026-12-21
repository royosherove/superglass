import { describe, expect, it, vi } from 'vitest'
import { timesAsked } from '../../fromFile/testing/asked'
import { IMPORT_LIMITS } from '../limits'
import { importer } from './index'
import { drawnOf } from './read'
import { address, blockDiagram, blockOf, bytesOf, many, tag } from './testing/text'
import { labelOfWords } from './words'

// Every sign that the walk reads on its way to the end of a line, and every sign that it asks about being a blank, is counted; the answers are the real ones.
const looked = vi.hoisted(() => ({ signs: 0 }))
vi.mock('./signs', async (importOriginal) => {
  const real = await importOriginal<typeof import('./signs')>()
  const lineEndFrom: typeof real.lineEndFrom = (text, from) => {
    const end = real.lineEndFrom(text, from)
    looked.signs += end - from
    return end
  }
  const isBlank: typeof real.isBlank = (one) => {
    looked.signs++
    return real.isBlank(one)
  }
  return { ...real, lineEndFrom, isBlank }
})

const sign = (code: number): string => String.fromCodePoint(code)
const walked = (text: string) => drawnOf(bytesOf(text))

/** The drawing of a text that is read, and the count of each kind that was left out of it. */
function read(lines: readonly string[]) {
  const out = walked(blockDiagram(lines))
  if (!('drawn' in out)) throw new Error(`not drawn: ${JSON.stringify(out)}`)
  return { drawn: out.drawn, left: Object.fromEntries([...out.tally]) }
}
const labelsOf = (lines: readonly string[]): string[] => read(lines).drawn.shapes.map(({ label }) => label)

/** So many lines as fill most of the largest file, each of some twenty signs. */
const LINES = Math.floor(IMPORT_LIMITS.megabyte / 24)
const most = IMPORT_LIMITS.laidOfEach

/** How many signs the walk looks at for the ends of lines and for blanks while `run` runs: the pattern engine is asked for none of them. */
function signsLooked(run: () => unknown): number {
  looked.signs = 0
  run()
  return looked.signs
}

/** One line of about so many signs that holds many statements, by what its statements are; the one block of the line is `oven`. */
const LONG_LINES: ReadonlyArray<readonly [string, (signs: number) => string]> = [
  ['descriptions in braces', (signs) => `${'accDescr{}'.repeat(signs / 10)} oven`],
  ['titles in braces', (signs) => `${'accTitle{}'.repeat(signs / 10)} oven`],
  ['descriptions parted by a blank', (signs) => `${'accDescr{} '.repeat(signs / 11)}oven`],
  ['one block named again and again', (signs) => 'oven '.repeat(signs / 5)],
  ['descriptions and then as many blanks', (signs) => `${'accDescr{}'.repeat(signs / 20)} oven${' '.repeat(signs / 2)}`],
]
/** How many signs the walk may look at for each sign of a line, however many statements the line holds. */
const LOOKS_A_SIGN = 4
const ONE_OVEN = { drawn: { shapes: [{ kind: 'box', label: 'oven' }], connectors: [] } }

/** A chance that gives the same numbers at every run: a whole number under `below`. */
function chanceFrom(seed: number): (below: number) => number {
  let state = seed
  return (below) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return Math.floor((state / 2 ** 32) * below)
  }
}

/** What a chance text is made of: blocks, edges, hints, statements that draw nothing, signs alone and line ends. No description in braces is left open. */
const PARTS = ['oven', 'till', 'rack["Warm rack"]', 'peel(Long peel)', 'dough(("Sour"))', 'oven:2', 'space', 'space:2', 'block:bakehouse', 'block', 'end', 'columns 2', '-->', '---', '-- "bakes" -->', '-- carries -->', 'accDescr{}', 'accDescr { warm bread }', 'accTitle{ The bakery }', 'accTitle: The bakery', 'accDescr: Warm bread', 'style oven fill:#963', 'classDef warm fill:#963', 'click oven "bake"', '%% a note', 'loaf<["To the oven"]>(right)', 'tray<[', 'crust["Open', 'q["', '"', '[', ']', '}', ':', ';'] // prettier-ignore
const JOINTS = [' ', ' ', ' ', '', '\n', '\n', '\r\n', ';', ' ; ', '  \n']
const TEXTS = { groups: 12, each: 100, parts: 30 }

/** The texts of one group of the table, the same at every run. */
function chanceTexts(group: number): string[] {
  const chance = chanceFrom(group)
  return many(TEXTS.each, () => blockDiagram([many(1 + chance(TEXTS.parts), () => PARTS[chance(PARTS.length)] + JOINTS[chance(JOINTS.length)]).join('')]))
}

/** Texts written by hand: statements that end inside a line, blanks and semicolons at its end, the last quote of the text in every place of a line, and carriage returns. */
const MADE_TEXTS = [
  ['accDescr{}accDescr{} oven', 'till'],
  ['accDescr{} oven ;  ', 'accTitle{ a } till;'],
  ['accDescr{}  ;', 'oven'],
  ['accDescr{} accTitle{}   ', 'oven'],
  ['oven["Stone', 'accDescr{} till'],
  ['accDescr{} oven["Stone', 'till'],
  ['accDescr{}accDescr{} oven["Stone', 'oven"] accDescr{} till', 'dough'],
  ['oven "', 'accDescr {', 'rye', '} till'],
  ['accDescr { a "quote" in it } oven', 'till'],
  ['accDescr{} oven -- "bakes', 'till'],
  ['accDescr{}\r', 'oven\r', 'accTitle{} till ;\r'],
  ['accDescr{};accDescr{};oven'],
  ['accDescr{} style oven fill:#963', 'oven accDescr{}'],
].map((lines) => blockDiagram(lines))

/** One number of a text, folded into the number of the texts before it. */
function folded(text: string, into: number): number {
  let hash = into
  for (let at = 0; at < text.length; at++) hash = Math.imul(hash ^ text.charCodeAt(at), 16777619) >>> 0
  return hash
}

/** One number of what the walk answers to each of these texts, to the letter. */
const answersOf = (texts: readonly string[]): number =>
  texts.reduce((into, text) => {
    const out = walked(text)
    return folded(JSON.stringify('drawn' in out ? [out.drawn, [...out.tally]] : out), into)
  }, 0)

/** How often the pattern engine is asked while these words become labels: what a walk may ask, and no pattern more. */
const labelsAsk = (written: readonly string[]): number => timesAsked(() => written.forEach((words) => labelOfWords(words, new Map())))

describe('a Mermaid block diagram of a stranger', () => {
  it('asks the pattern engine nothing of its own: a text of blocks of every kind, hints, edges, styles, comments and lines that are not read asks what the cleaning of its words asks, and no pattern more', () => {
    const text = blockDiagram(['columns 3', ...many(50, (n) => `b${n}["Loaf ${n}"]:2 space`), 'peel<["To the oven"]>(right)', ...blockOf(['oven rack:2'], 'bakehouse'), 'oven -- "bakes" --> rack', 'style oven fill:#963', '%% a note of the writer', 'open[Tray', 'end'])
    expect(timesAsked(() => walked(text))).toBe(labelsAsk([...many(50, (n) => `Loaf ${n}`), 'To the oven', '"bakes"']))
    expect(walked(text)).toMatchObject({ drawn: { shapes: { length: 53 }, zones: { length: 1 }, connectors: { length: 1 } } })
  })

  it('refuses more blocks than a diagram keeps with their count, on as many lines and on one line, and ends its walk at the bound inside the line', () => {
    const refused = { refused: { kind: 'tooMany', shapes: most + 1, connectors: 0, most } }
    const blocks = (count: number): string[] => many(count, (n) => `b${n}`)
    expect(walked(blockDiagram(blocks(most)))).toMatchObject({ drawn: { shapes: { length: most } } })
    expect(walked(blockDiagram([blocks(most).join(' ')]))).toMatchObject({ drawn: { shapes: { length: most } } })
    expect(walked(blockDiagram(blocks(most + 1)))).toEqual(refused)
    expect(walked(blockDiagram([blocks(most + 1).join(' ')]))).toEqual(refused)
    expect(walked(blockDiagram([blocks(most * 20).join(' ')]))).toEqual(refused)
    expect(walked(blockDiagram(many(most * 20, () => blockOf([])).flat()))).toEqual(refused)
  })

  it('reads one line of a megabyte and asks no pattern but for its labels: one block named again and again is one shape, and one label of a megabyte is cut to what a label keeps', async () => {
    const size = IMPORT_LIMITS.megabyte - 64
    const again = blockDiagram(['oven '.repeat(Math.floor(size / 5))])
    expect(timesAsked(() => walked(again))).toBe(0)
    expect(walked(again)).toMatchObject({ drawn: { shapes: [{ kind: 'box', label: 'oven' }], connectors: [] } })
    const line = blockDiagram([`oven["${'x'.repeat(size)}"]`])
    expect(timesAsked(() => walked(line))).toBe(labelsAsk(['x'.repeat(size)]))
    const out = await importer.read(bytesOf(line), 'bakery.mmd')
    expect('doc' in out && Object.values(out.doc.nodes).map(({ label }) => label.length)).toEqual([IMPORT_LIMITS.labelCharacters])
    for (const never of [`q[${'x'.repeat(size)}`, `q((${'('.repeat(size)}`, 'x'.repeat(size), `q:${'7'.repeat(size)}`, `q<[${'<['.repeat(size / 2)}`]) expect(read(['oven', never])).toMatchObject({ drawn: { shapes: { length: 1 } }, left: { notRead: 1 } })
  })

  it.each(LONG_LINES)('reads one line of %s once, however many statements it holds: twice the statements look at each sign as often', (_, line) => {
    for (const signs of [11_000, 22_000]) {
      const text = blockDiagram([line(signs)])
      expect(signsLooked(() => expect(walked(text)).toMatchObject(ONE_OVEN)) / text.length).toBeLessThanOrEqual(LOOKS_A_SIGN)
    }
  })

  it.each(LONG_LINES)('reads one line of a megabyte of %s once, and asks no pattern', (_, line) => {
    const text = blockDiagram([line(IMPORT_LIMITS.megabyte - 96)])
    expect(signsLooked(() => expect(timesAsked(() => expect(walked(text)).toMatchObject(ONE_OVEN))).toBe(0)) / text.length).toBeLessThanOrEqual(LOOKS_A_SIGN)
  })

  it('answers a table of chance texts and of texts written by hand as it did: one number for each group of them', () => {
    expect(many(TEXTS.groups, (group) => answersOf(chanceTexts(group)))).toEqual([3938730247, 1285271942, 462984093, 3445541931, 515863679, 3655473840, 4213300187, 1494374045, 600779597, 638492120, 3952197921, 564724836]) // prettier-ignore
    expect(answersOf(MADE_TEXTS)).toBe(3076310470)
  })

  it('ends a bracket that never closes with its line, and words in quotes that no quote closes with their line', () => {
    expect(read(['oven[Stone', 'dough((Sour)', 'till'])).toMatchObject({ drawn: { shapes: [{ label: 'till' }] }, left: { notRead: 2 } })
    expect(labelsOf(['oven["Stone', 'dough', 'till'])).toEqual(['Stone', 'dough', 'till'])
  })

  it('walks lines that each open a quote from one quote to the next: each pair of lines is one statement that is not read, and none runs to the end of the text', () => {
    const pairs = Math.floor(LINES / 2)
    const out = read(['oven', ...many(pairs * 2, (n) => `q${n}["Loaf`)])
    expect(out.drawn.shapes).toEqual([{ kind: 'box', label: 'oven' }])
    expect(out.left).toEqual({ notRead: pairs })
    expect(timesAsked(() => read(many(pairs * 2 + 1, (n) => `q${n}["Loaf`)))).toBe(labelsAsk(['Loaf']))
  })

  it('takes a name that every object answers to for the id of a block and of a block of blocks like another', () => {
    const { drawn, left } = read(['__proto__ constructor["toString"] toString', ...blockOf(['valueOf'], 'hasOwnProperty'), 'constructor --> __proto__', 'toString --> hasOwnProperty'])
    expect(drawn.shapes).toEqual([{ kind: 'box', label: '__proto__' }, { kind: 'box', label: 'toString' }, { kind: 'box', label: 'toString' }, { kind: 'box', label: 'valueOf', zone: 0 }])
    expect(drawn.connectors.map(({ from, to }) => [from, to])).toEqual([[{ shape: 1 }, { shape: 0 }], [{ shape: 2 }, { zone: 0 }]]) // prettier-ignore
    expect(left).toEqual({})
  })

  it('keeps no zone past the depth of fifty thousand blocks of blocks in one another, and no zone of fifty thousand that never open', () => {
    const { drawn, left } = read([...many(LINES, (n) => `block:z${n}`), 'oven', ...many(LINES, () => 'end'), 'till'])
    expect(drawn.zones).toHaveLength(IMPORT_LIMITS.zonesDeep)
    expect(drawn.shapes).toEqual([{ kind: 'box', label: 'oven', zone: IMPORT_LIMITS.zonesDeep - 1 }, { kind: 'box', label: 'till' }])
    expect(left).toEqual({ blocksMerged: LINES - IMPORT_LIMITS.zonesDeep })
  })

  it('makes no number of a width, a count of columns or a space of twenty digits: each is a hint, and nothing is repeated', () => {
    const digits = '9'.repeat(20)
    const { drawn, left } = read([`columns ${digits}`, `oven:${digits} space:${digits}`, `block:bakehouse:${digits}`, `till["Till"]:${digits}`])
    expect(drawn.shapes).toEqual([{ kind: 'box', label: 'oven' }, { kind: 'box', label: 'Till', zone: 0 }])
    expect(drawn.zones).toEqual([{ label: '' }])
    expect(left).toEqual({ layoutHints: 4 })
  })

  it('keeps nothing of fifty thousand lines of the word that closes alone, and of fifty thousand of the word that leaves a cell empty', () => {
    expect(read(['oven', ...many(LINES, () => 'end')])).toEqual({ drawn: { shapes: [{ kind: 'box', label: 'oven' }], zones: [], connectors: [], direction: 'right' }, left: { notRead: LINES } })
    expect(read(['oven', ...many(LINES, () => 'space')])).toEqual({ drawn: { shapes: [{ kind: 'box', label: 'oven' }], zones: [], connectors: [], direction: 'right' }, left: { layoutHints: LINES } })
  })

  it('refuses a megabyte of edges between two blocks with their count, and makes no connector past the bound', () => {
    expect(walked(blockDiagram(many(LINES, () => 'oven --> till')))).toEqual({ refused: { kind: 'tooMany', shapes: 2, connectors: most + 1, most } })
    expect(read(many(most, () => 'oven --> till')).drawn.connectors).toHaveLength(most)
  })

  it('takes a tag off a label and leaves no address of a tag, a picture or a click in the diagram', async () => {
    const lines = [`oven["${tag(`a href=${address('oven')}`)}Oven${tag('/a')}"] rack(${tag(`img src=${address('r.png')}`)}Rack)`, `oven -- "${tag('b')}bakes${tag('/b')}" --> rack`, `click oven "${address('bake')}"`]
    const out = await importer.read(bytesOf(blockDiagram(lines)), 'bakery.mmd')
    if ('refused' in out) throw new Error(`refused: ${out.refused.kind}`)
    expect(Object.values(out.doc.nodes).map(({ label }) => label)).toEqual(['Oven', 'Rack'])
    expect(Object.values(out.doc.edges).map(({ label }) => label)).toEqual(['bakes'])
    expect(JSON.stringify(out.doc)).not.toContain('example')
  })

  it('takes a header word before a blank, a tab or a line end alone, and keeps no control of a terminal in the words of a block', async () => {
    const after = async (word: string, code: number): Promise<unknown> => {
      const out = await importer.read(bytesOf(`${word}${sign(code)}\n  oven["Oven${sign(27)}[31m"]\n`), 'bakery.mmd')
      return 'refused' in out ? out.refused : Object.values(out.doc.nodes).map((node) => node.label.includes(sign(27)))
    }
    for (const word of ['block', 'block-beta']) {
      for (const code of [32, 9, 13]) expect(await after(word, code)).toEqual([false])
      for (const code of [59, 58, 0x200b, 0xfeff]) expect(await after(word, code)).toEqual({ kind: 'notThis' })
    }
  })
})
