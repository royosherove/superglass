// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import { bandsOf, barsOf, sankeysOf } from '../model/sankey'
import { feedsAsBlanks } from '../model/line'
import { readSankeyTable, readSankeyTableOfTags, SANKEY_TABLE_LIMITS } from '../model/sankeyTable'
import { withSankeyOf } from '../model/testing/sankeys'
import type { NodeItem, Sankey } from '../model/types'
import { useDoc } from '../store/docStore'
import { canMakeSankey, canPasteAsText, MAKE_SANKEY, makeSankeyInstead, PASTE_AS_TEXT, pasteAsTextInstead, pasteText } from './clipboard'
import { registerAllCommands } from './defs/index'
import { MAKE_SANKEY_TITLE, NO_TABLE_AS_TEXT, tableKeptText } from './defs/sankeyWords'
import { doc, resetApp, toasts, ui } from './defs/testkit'
import { commandUnavailable } from './meta'
import { getCommand, isEnabled, runCommand } from './registry'

vi.mock('./images', () => ({ addImageFromFile: vi.fn(async () => 'image-node') }))
vi.mock('../scene/bridge', async (original) => ({
  ...(await original<typeof import('../scene/bridge')>()),
  stagePoint: vi.fn(() => null),
}))
// The cleaning of a pasted text as it is, with what it was handed: a later press is handed what was held.
vi.mock('../model/line', async (original) => {
  const real = await original<typeof import('../model/line')>()
  return { ...real, feedsAsBlanks: vi.fn(real.feedsAsBlanks) }
})
// The reader as it is, with its calls counted: a paste and the button after it read the text once.
vi.mock('../model/sankeyTable', async (original) => {
  const real = await original<typeof import('../model/sankeyTable')>()
  return { ...real, readSankeyTable: vi.fn(real.readSankeyTable), readSankeyTableOfTags: vi.fn(real.readSankeyTableOfTags) }
})

/**
 * A pasted table whose rows read and that a rule of the reader keeps a text: the paste is the text shape of
 * any text, one toast says which rule in fixed words and offers “Make a Sankey instead”, and that command
 * takes the text shape back and lays the Sankey of the same rows, in one step with the paste.
 */

const of = (code: number): string => String.fromCodePoint(code)
const LESS = of(0x3c)
const HEADING_SAID = 'The first row of this table has no amount and names no From, To and Amount, so the table was pasted as text.'
const TWO_SAID = 'Two rows are too few for a Sankey, so the table was pasted as text.'

type Cells = readonly [string, string, string | number]
const PAID: readonly Cells[] = [
  ['Ada', 'Shop', 30],
  ['Ada', 'Bank', 50],
  ['Bank', 'Shop', 20],
]
const markdown = (heading: Cells, rows: readonly Cells[]): string => [heading, ['---', '---', '---'] as const, ...rows].map((row) => `| ${row.join(' | ')} |`).join('\n')
const PAYERS = markdown(['Payer', 'Payee', 'Sum'], PAID)
const TWO_ROWS = [['From', 'To', 'Amount'] as const, ...PAID.slice(0, 2)].map((row) => row.join(' | ')).join('\n')
const tag = (name: string, words: string): string => `${LESS}${name}>${words}${LESS}/${name}>`
/** The tagged flavour of a clipboard: the rows of `PAID` as a table of a page under a heading of other words. */
const TAGGED_PAYERS = tag('table', [['Von', 'Nach', 'Betrag'] as const, ...PAID].map((row) => tag('tr', row.map((cell) => tag('td', String(cell))).join(''))).join(''))

const steps = (): number => useDoc.getState().past.length
const records = (): readonly Sankey[] => sankeysOf(doc())
const textShapes = (): NodeItem[] => Object.values(doc().nodes).filter((one) => one.kind === 'text')
const offered = (): Array<string | undefined> => ui().toasts.map((one) => one.action)
const bandsMade = (): Array<[string | undefined, string | undefined, number | undefined]> => {
  const [sankey] = records()
  return bandsOf(doc(), sankey.id).map((band) => [doc().nodes[band.source.nodeId]?.label, doc().nodes[band.target.nodeId]?.label, band.value])
}

beforeAll(() => registerAllCommands())
beforeEach(() => {
  resetApp()
  vi.mocked(readSankeyTable).mockClear()
  vi.mocked(readSankeyTableOfTags).mockClear()
})

describe('a pasted table that a rule keeps a text', () => {
  it('is the text shape of any text, and one toast says the rule in fixed words and offers the Sankey', () => {
    const had = steps()
    expect(pasteText(PAYERS)).toBe(true)
    expect(records()).toEqual([])
    expect(textShapes().map((one) => one.label)).toEqual([PAYERS])
    expect(steps()).toBe(had + 1)
    expect([toasts(), offered()]).toEqual([[HEADING_SAID], [MAKE_SANKEY]])
    expect(canMakeSankey()).toBe(true)
  })

  it('says that two rows are too few where its form asks three', () => {
    pasteText(TWO_ROWS)
    expect([toasts(), offered(), textShapes().map((one) => one.label)]).toEqual([[TWO_SAID], [MAKE_SANKEY], [TWO_ROWS]])
  })

  it('says the first row where that is no heading but a row whose amount does not read, and the Sankey is of the rows under it', () => {
    const listed = [
      { from: 'Ada', to: 'Shop', amount: 'n/a' },
      { from: 'Ada', to: 'Bank', amount: 50 },
      { from: 'Bank', to: 'Shop', amount: 20 },
    ]
    pasteText(JSON.stringify(listed))
    expect([toasts(), offered()]).toEqual([[HEADING_SAID], [MAKE_SANKEY]])
    expect(makeSankeyInstead()).toBe(true)
    expect(bandsMade()).toEqual(PAID.slice(1))
  })

  it('says each rule by the words of one place', () => {
    expect([tableKeptText('heading'), tableKeptText('two')]).toEqual([HEADING_SAID, TWO_SAID])
  })

  it('is said of the tagged flavour where the plain text holds more than the table and shows its rows', () => {
    const shows = 'This week Ada paid the Shop 30 and the Bank 50, and the Bank paid the Shop 20'
    pasteText(shows, null, TAGGED_PAYERS)
    expect([toasts(), textShapes().map((one) => one.label)]).toEqual([[HEADING_SAID], [shows]])
    expect(makeSankeyInstead()).toBe(true)
    expect(bandsMade()).toEqual(PAID)
  })

  it.each([
    ['holds none of its names', 'What was paid this week, see the table'],
    ['holds its names past the letters that the text shape shows', `${'word '.repeat(1000)}Ada, Shop, Bank`],
  ])('is not said of a table of the tagged flavour where the plain text %s', (_what, text) => {
    pasteText(text, null, TAGGED_PAYERS)
    expect([textShapes().length, offered().includes(MAKE_SANKEY), canMakeSankey()]).toEqual([1, false, false])
    expect(toasts().includes(HEADING_SAID)).toBe(false)
  })

  it.each([
    ['one row more than a Sankey takes', SANKEY_TABLE_LIMITS.rows + 1, ['This table is too long for a Sankey (2,000 rows at the most), so it was pasted as text.'], false],
    ['as many rows as a Sankey takes', SANKEY_TABLE_LIMITS.rows, [HEADING_SAID], true],
  ])('with %s under such a heading says which bound or which rule kept it a text', (_what, count, said, isOffered) => {
    const rows = Array.from({ length: count }, (_, at): Cells => [`g${at}`, `h${at}`, 1])
    pasteText(markdown(['Payer', 'Payee', 'Sum'], rows))
    expect(toasts().filter((one) => !one.startsWith('Pasted the first'))).toEqual(said)
    expect([textShapes().length, canMakeSankey()]).toEqual([1, isOffered])
  })

  it('is not said of a table of the tagged flavour beside rows that are too many, which say so alone', () => {
    const tooMany = Array.from({ length: SANKEY_TABLE_LIMITS.rows + 1 }, (_, at) => `g${at}\th${at}\t1`).join('\n')
    pasteText(tooMany, null, TAGGED_PAYERS)
    expect(toasts()).toContain('This table is too long for a Sankey (2,000 rows at the most), so it was pasted as text.')
    expect([toasts().includes(HEADING_SAID), offered().includes(MAKE_SANKEY), canMakeSankey()]).toEqual([false, false, false])
  })

  it.each([
    ['a sentence', 'Ada paid the shop 30 and the bank 50'],
    ['two lines with an arrow', 'x -> y: 2\ny -> z: 3'],
    ['a table of two columns under a rule', markdown(['Name', 'Age', ''], [['Ada', '36', '']])],
    ['a table under such a heading with a row that does not read', markdown(['Payer', 'Payee', 'Sum'], [...PAID, ['Ada', 'Bank', 'some']])],
  ])('is not said of %s: a text shape and no toast', (_what, text) => {
    pasteText(text)
    expect([textShapes().length, toasts(), canMakeSankey()]).toEqual([1, [], false])
  })

  it('holds no letter of the pasted text in its toast, whatever the names of the rows are', () => {
    const marks = [0x3c, 0x3e, 0x22, 0x26, 0x1b, 0x202e, 0x7b].map(of)
    const hostile = marks.map((mark, at): Cells => [`${mark}script${mark}${at}`, `${mark}img onerror${mark}${at}`, at + 1])
    pasteText(markdown(['Payer', 'Payee', 'Sum'], hostile))
    expect(toasts()).toEqual([HEADING_SAID])
    makeSankeyInstead()
    expect(toasts()).toEqual([`Made a Sankey from ${hostile.length} rows.`])
  })
  it('offers nothing where it was pasted inside a held gesture, whose change stays', () => {
    useDoc.getState().renameDocument('Before the hold')
    useDoc.getState().begin()
    useDoc.getState().renameDocument('Named in the hold')
    expect(pasteText(PAYERS)).toBe(true)
    useDoc.getState().commit()
    expect(textShapes().map((one) => one.label)).toEqual([PAYERS])
    expect([toasts(), offered(), canMakeSankey()]).toEqual([[], [], false])
    expect(makeSankeyInstead()).toBe(false)
    expect([doc().name, records(), textShapes().length]).toEqual(['Named in the hold', [], 1])
  })
})

describe('“Make a Sankey instead”', () => {
  it('takes the text shape back and lays the Sankey of the same rows, the heading left out', () => {
    pasteText(PAYERS)
    expect(makeSankeyInstead()).toBe(true)
    expect(textShapes()).toEqual([])
    expect(records()).toHaveLength(1)
    expect(barsOf(doc(), records()[0].id).map((bar) => bar.label)).toEqual(['Ada', 'Shop', 'Bank'])
    expect(bandsMade()).toEqual(PAID)
  })

  it('is one step with the paste: Undo after it leaves the drawing as it stood before the paste, and Redo lays the Sankey again', () => {
    const before = doc()
    const had = steps()
    pasteText(PAYERS)
    makeSankeyInstead()
    const withSankey = doc()
    expect(steps()).toBe(had + 1)
    useDoc.getState().undo()
    expect(doc()).toBe(before)
    useDoc.getState().redo()
    expect(doc()).toBe(withSankey)
    expect(textShapes()).toEqual([])
  })

  it('reads the pasted text once: the rows of the paste make the Sankey', () => {
    pasteText(PAYERS)
    makeSankeyInstead()
    expect([vi.mocked(readSankeyTable).mock.calls.length, vi.mocked(readSankeyTableOfTags).mock.calls.length]).toEqual([1, 0])
  })

  it('says the Sankey as a pasted one is said, and that message offers the text again', () => {
    pasteText(PAYERS)
    makeSankeyInstead()
    expect([toasts(), offered(), canMakeSankey(), canPasteAsText()]).toEqual([['Made a Sankey from 3 rows.'], [PASTE_AS_TEXT], false, true])
    const before = textShapes()
    expect(pasteAsTextInstead()).toBe(true)
    expect([records(), textShapes().length - before.length, textShapes().at(-1)?.label]).toEqual([[], 1, PAYERS])
  })

  it('makes the Sankey after the Undo of the paste too, and cannot be taken a second time', () => {
    const before = doc()
    pasteText(PAYERS)
    useDoc.getState().undo()
    expect(makeSankeyInstead()).toBe(true)
    expect([records().length, textShapes()]).toEqual([1, []])
    const stands = doc()
    expect(makeSankeyInstead()).toBe(false)
    expect(doc()).toBe(stands)
    useDoc.getState().undo()
    expect(doc()).toBe(before)
  })

  it('does nothing once the drawing was changed after the paste: the text shape stays', () => {
    pasteText(PAYERS)
    const [text] = textShapes()
    useDoc.getState().updateNode(text.id, { label: 'Changed' })
    const stands = doc()
    expect([canMakeSankey(), makeSankeyInstead()]).toEqual([false, false])
    expect(doc()).toBe(stands)
  })

  it('leaves the text shape in a drawing that is full of Sankeys, and says why', () => {
    const full = createDocument()
    for (let at = 0; at < 200; at++) withSankeyOf(full, [[`a${at}`, `b${at}`, 1]], `sk${at + 1}`)
    resetApp(full)
    pasteText(PAYERS)
    const stands = doc()
    expect(makeSankeyInstead()).toBe(false)
    expect(doc()).toBe(stands)
    expect(toasts()).toContain('This drawing holds 200 Sankeys, the most it can, so the table was pasted as text.')
  })

  it('is a command of the list by the words of its button, greyed with its reason until such a table was pasted', () => {
    const command = getCommand(MAKE_SANKEY)!
    expect([command.title, isEnabled(command), commandUnavailable(MAKE_SANKEY)]).toEqual([MAKE_SANKEY_TITLE, false, NO_TABLE_AS_TEXT])
    pasteText(PAYERS)
    expect(isEnabled(command)).toBe(true)
    expect(runCommand(MAKE_SANKEY)).toBe(true)
    expect([records().length, isEnabled(command)]).toEqual([1, false])
  })
})

describe('what is held of a table that was pasted as text', () => {
  it('is the beginning of a text past the bound of the reader, and the text shape of it still says how much it leaves out', () => {
    const long = `Ada paid the Shop and the Bank, the Bank paid the Shop. ${'word '.repeat(60_000)}`
    pasteText(long, null, TAGGED_PAYERS)
    const [first] = textShapes()
    const cut = toasts().find((said) => said.startsWith('Pasted the first'))
    expect(makeSankeyInstead()).toBe(true)
    for (const up of ui().toasts) ui().dismissToast(up.id)
    vi.mocked(feedsAsBlanks).mockClear()
    expect(pasteAsTextInstead()).toBe(true)
    const handed = vi.mocked(feedsAsBlanks).mock.calls.map(([text]) => text.length)
    expect(Math.max(...handed)).toBeLessThanOrEqual(SANKEY_TABLE_LIMITS.characters)
    expect(textShapes().map((one) => one.label)).toEqual([first.label])
    expect(toasts()).toEqual([cut])
    expect(cut).toContain(`${(long.trim().length - first.label.length).toLocaleString('en')} more`)
  })

  it('is let go at the next edit of the drawing: the Undo of that edit brings no offer back', () => {
    pasteText(PAYERS)
    const made = doc()
    useDoc.getState().updateNode(textShapes()[0].id, { label: 'Changed' })
    useDoc.getState().undo()
    expect(doc()).toBe(made)
    expect([canMakeSankey(), makeSankeyInstead()]).toEqual([false, false])
    expect(doc()).toBe(made)
  })

  it('stays through the Undo of the paste and its Redo', () => {
    pasteText(PAYERS)
    useDoc.getState().undo()
    useDoc.getState().redo()
    expect(canMakeSankey()).toBe(true)
    expect(makeSankeyInstead()).toBe(true)
    expect(bandsMade()).toEqual(PAID)
  })
})

describe('the message of a paste that offers the other thing', () => {
  const rowsBetweenTabs = (rows: readonly Cells[]): string => rows.map((row) => row.join('\t')).join('\n')

  it('offers the newest kept table alone, and the press takes the message of that table away', () => {
    pasteText(PAYERS)
    pasteText(TWO_ROWS)
    expect([toasts(), offered()]).toEqual([[TWO_SAID], [MAKE_SANKEY]])
    expect(makeSankeyInstead()).toBe(true)
    expect(bandsMade()).toEqual(PAID.slice(0, 2))
    expect([toasts(), offered()]).toEqual([['Made a Sankey from 2 rows.'], [PASTE_AS_TEXT]])
  })

  it('says a second table that the same rule kept a text once', () => {
    pasteText(PAYERS)
    pasteText(markdown(['Giver', 'Taker', 'Coins'], PAID.slice(0, 2)))
    expect([toasts(), offered()]).toEqual([[HEADING_SAID], [MAKE_SANKEY]])
    expect(makeSankeyInstead()).toBe(true)
    expect(toasts()).toEqual(['Made a Sankey from 2 rows.'])
  })

  const TICKS = of(0x60).repeat(3)
  const BETWEEN_COMMAS = PAID.map((row) => row.join(',')).join('\n')

  it.each([
    ['in a code block under a sentence', ['Here is what was paid.', `${TICKS}csv`, BETWEEN_COMMAS, TICKS].join('\n'), 'Made a Sankey from 3 rows; the text outside the table was left out.'],
    ['between two sentences', ['Here is what was paid:', BETWEEN_COMMAS, 'Ask for more.'].join('\n'), 'Made a Sankey from 3 rows; the text outside the table was left out.'],
    ['between sentences with a total', ['Paid:', BETWEEN_COMMAS, 'Total,,100', 'So it goes.'].join('\n'), 'Made a Sankey from 3 rows; the text outside the table was left out. Line 5 was left out: a total.'],
    ['in a code block with nothing round it', [`${TICKS}csv`, BETWEEN_COMMAS, TICKS].join('\n'), 'Made a Sankey from 3 rows.'],
    ['alone', BETWEEN_COMMAS, 'Made a Sankey from 3 rows.'],
  ])('of a Sankey of rows %s says what was left out of the text', (_where, text, said) => {
    pasteText(text)
    expect([toasts(), offered()]).toEqual([[said], [PASTE_AS_TEXT]])
  })

  it('of a Sankey leaves by the press of its own paste: the message of an older Sankey stays', () => {
    pasteText(rowsBetweenTabs(PAID))
    // The pick is let go: a table pasted while the first Sankey is picked would be laid onto it.
    ui().clearSelection()
    pasteText(rowsBetweenTabs(PAID.slice(0, 2)))
    expect(toasts()).toEqual(['Made a Sankey from 3 rows.', 'Made a Sankey from 2 rows.'])
    expect(pasteAsTextInstead()).toBe(true)
    expect(toasts()).toEqual(['Made a Sankey from 3 rows.'])
  })
})
