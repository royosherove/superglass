// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { shapeOutOfLook } from '../look/palette'
import { createDocument } from '../model/defaults'
import { FIXTURE_PHASES, phasesFixture } from '../model/phasesFixture'
import { bandsOf, barsOf, sankeysOf } from '../model/sankey'
import { SANKEY_HUES } from '../model/sankeyStyle'
import { SANKEY_TABLE_LIMITS } from '../model/sankeyTable'
import { BUDGET_BETWEEN_COMMAS, BUDGET_IN_BOX_LINES, BUDGET_IN_SIGNS, BUDGET_ROWS } from '../model/testing/budgetTables'
import { BUDGET, withSankeyOf } from '../model/testing/sankeys'
import type { EdgeItem, NodeItem, Sankey } from '../model/types'
import { LIMITS } from '../model/validate'
import { useDoc } from '../store/docStore'
import { whileTheStoreRefuses } from '../store/testing/refuses'
import { canPasteAsText, installClipboard, PASTE_AS_TEXT, pasteAsTextInstead, pasteText } from './clipboard'
import { doc, edge, node, resetApp, toasts, ui } from './defs/testkit'
import { addImageFromFile } from './images'

vi.mock('./images', () => ({ addImageFromFile: vi.fn(async () => 'image-node') }))
vi.mock('../scene/bridge', async (original) => ({
  ...(await original<typeof import('../scene/bridge')>()),
  stagePoint: vi.fn(() => null),
}))

/**
 * A pasted table of from, to and amount becomes a Sankey: its bars and bands stand settled in the next free
 * spot, selected, one toast says it and one Undo takes it away. A text that is no table is a text shape as it
 * was, and a table past a bound is a text shape with the reason said.
 */

const TAB = String.fromCodePoint(0x09)
const table = (rows: ReadonlyArray<readonly [string, string, number | string]>, cut = TAB): string => rows.map((row) => row.join(cut)).join('\n')
const BUDGET_TABLE = table(BUDGET)

const steps = (): number => useDoc.getState().past.length
const records = (): readonly Sankey[] => sankeysOf(doc())
const madeBars = (): NodeItem[] => ui().selection.nodeIds.map(node)
const madeBands = (): EdgeItem[] => ui().selection.edgeIds.map(edge)
const textShapes = (): NodeItem[] => Object.values(doc().nodes).filter((one) => one.kind === 'text')
/** The ground a shape covers, as [least x, most x, least z, most z]. */
const groundOf = (one: NodeItem): [number, number, number, number] => [one.position.x - one.size.width / 2, one.position.x + one.size.width / 2, one.position.z - one.size.depth / 2, one.position.z + one.size.depth / 2]
const frameOf = ({ at, along, across }: Sankey): [number, number, number, number] => [at.x, at.x + along, at.z, at.z + across]
const meet = (a: readonly number[], b: readonly number[]): boolean => a[0] < b[1] && a[1] > b[0] && a[2] < b[3] && a[3] > b[2]

beforeEach(() => {
  resetApp()
  vi.mocked(addImageFromFile).mockClear()
})

describe('a pasted table of three columns', () => {
  it('becomes a Sankey: a bar for each name, a band for each row and one record, in one step that Undo takes away whole', () => {
    const before = doc()
    const had = steps()
    expect(pasteText(BUDGET_TABLE)).toBe(true)
    const [sankey] = records()
    expect(records()).toHaveLength(1)
    expect(barsOf(doc(), sankey.id).map((bar) => bar.label)).toEqual(['Salary', 'Budget', 'Other', 'Rent', 'Food', 'Travel', 'Savings', 'Fun', 'Spending'])
    expect(bandsOf(doc(), sankey.id).map((band) => band.value)).toEqual(BUDGET.map(([, , value]) => value))
    expect(textShapes()).toEqual([])
    expect(steps()).toBe(had + 1)
    useDoc.getState().undo()
    expect(doc()).toBe(before)
  })

  it('says it in one toast and selects the bars and the bands', () => {
    pasteText(BUDGET_TABLE)
    expect(toasts()).toEqual(['Made a Sankey from 8 rows.'])
    expect(madeBars().map((bar) => bar.label).sort()).toEqual(['Budget', 'Food', 'Fun', 'Other', 'Rent', 'Salary', 'Savings', 'Spending', 'Travel'])
    expect(madeBands()).toHaveLength(8)
    expect(ui().tool).toBe('select')
  })

  it('counts the rows of the table as they were pasted: two rows of one pair are two rows of the sentence and one band', () => {
    pasteText(table([
      ['Salary', 'Budget', 50],
      ['Salary', 'Budget', 30],
      ['Budget', 'Rent', 30],
    ]))
    expect(toasts()).toEqual(['Made a Sankey from 3 rows.'])
    expect(madeBands().map((band) => band.value)).toEqual([80, 30])
  })

  it('is brought whole into view: the camera is asked to fit its bars, moving the least', () => {
    const camera = resetApp()
    pasteText(BUDGET_TABLE)
    expect(camera.calls.filter(([name]) => name === 'fit').at(-1)).toEqual(['fit', ui().selection.nodeIds, { least: true }])
  })

  it('stands settled: each bar as deep as its amount, each band from the east of its bar to the west of the next', () => {
    pasteText(BUDGET_TABLE)
    const depth = Object.fromEntries(madeBars().map((bar) => [bar.label, bar.size.depth]))
    expect(depth.Budget).toBeGreaterThan(depth.Salary)
    expect(depth.Salary / depth.Other).toBeCloseTo(4, 1)
    expect(new Set(madeBars().map((bar) => bar.size.width)).size).toBe(1)
    for (const band of madeBands()) expect(band).toMatchObject({ routing: 'curved', source: { side: 'e' }, target: { side: 'w' } })
    // A second pass of the settle step finds nothing to write.
    const settled = doc()
    useDoc.getState().apply(() => {})
    expect(doc()).toBe(settled)
  })

  it('stands in the next free spot: its frame holds every bar and meets no shape that was there', () => {
    const there = Object.values(doc().nodes)
    pasteText(BUDGET_TABLE)
    const frame = frameOf(records()[0])
    for (const bar of madeBars()) {
      const [west, east, north, south] = groundOf(bar)
      expect(west).toBeGreaterThanOrEqual(frame[0] - 0.01)
      expect(east).toBeLessThanOrEqual(frame[1] + 0.01)
      expect(north).toBeGreaterThanOrEqual(frame[2] - 0.01)
      expect(south).toBeLessThanOrEqual(frame[3] + 0.01)
    }
    expect(there.filter((one) => one.layerId === ui().activeLayerId && meet(groundOf(one), frame))).toEqual([])
  })

  it('pasted a second time while the first is still picked is laid onto the first: no second Sankey is made', () => {
    pasteText(BUDGET_TABLE)
    pasteText(BUDGET_TABLE)
    expect(records().map((one) => one.id)).toEqual(['sk1'])
    expect(toasts().at(-1)).toBe('This Sankey holds these amounts already, so nothing was changed.')
  })

  it('pasted a second time after the pick is let go makes a second Sankey beside the first, with bars of its own', () => {
    pasteText(BUDGET_TABLE)
    const first = new Set(ui().selection.nodeIds)
    ui().clearSelection()
    pasteText(BUDGET_TABLE)
    expect(records().map((one) => one.id)).toEqual(['sk1', 'sk2'])
    expect(ui().selection.nodeIds.filter((id) => first.has(id))).toEqual([])
    expect(meet(frameOf(records()[0]), frameOf(records()[1]))).toBe(false)
  })

  it('keeps the unit that every amount says', () => {
    pasteText(table([['Salary', 'Budget', '$80'], ['Budget', 'Rent', '$30']]))
    expect(records()[0].unit).toBe('$')
  })

  it('reads commas and a heading row as the table does', () => {
    pasteText(table([['From', 'To', 'Amount'], ['Salary', 'Budget', 80], ['Budget', 'Rent', 30]], ','))
    expect(toasts()).toEqual(['Made a Sankey from 2 rows.'])
    expect(madeBars().map((bar) => bar.label).sort()).toEqual(['Budget', 'Rent', 'Salary'])
  })

  it('wears the hues of a Sankey where the drawing is in no look', () => {
    pasteText(BUDGET_TABLE)
    for (const bar of madeBars()) expect(SANKEY_HUES).toContain(bar.style.fill)
  })

  it('lays each bar into the look of the drawing: its fill is the look\'s, and out of the look it is the hue that was dealt', () => {
    useDoc.getState().setDrawingLook('neon')
    expect(doc().settings.palette).toBe('neon')
    pasteText(BUDGET_TABLE)
    expect(madeBars()).toHaveLength(9)
    for (const bar of madeBars()) {
      expect(SANKEY_HUES).not.toContain(bar.style.fill)
      expect(SANKEY_HUES).toContain(shapeOutOfLook(bar, doc().settings).style.fill)
    }
  })

  it('comes in with the later phase that a person has in hand, bars and bands', () => {
    resetApp(phasesFixture())
    useDoc.getState().setPhaseForNew(FIXTURE_PHASES.pilot)
    try {
      pasteText(BUDGET_TABLE)
      expect(new Set(madeBars().map((bar) => bar.phase))).toEqual(new Set([FIXTURE_PHASES.pilot]))
      expect(new Set(madeBands().map((band) => band.phase))).toEqual(new Set([FIXTURE_PHASES.pilot]))
    } finally {
      useDoc.getState().setPhaseForNew(null)
    }
  })

  it('with the heading sankey-beta leaves a row that fails out and names it by its line alone', () => {
    pasteText(['sankey-beta', 'Salary,Budget,80', 'Budget,Rent,many', 'Budget,Food,10'].join('\n'))
    expect(records()).toHaveLength(1)
    expect(toasts()).toEqual(['Made a Sankey from 2 rows. Line 3 was left out: no amount.'])
  })

  it('names two lines left out, and past three says how many and the first', () => {
    pasteText(['sankey-beta', 'A,B,1', 'A,C,x', 'A,D,x', 'B,E,2'].join('\n'))
    expect(toasts()).toEqual(['Made a Sankey from 2 rows. Lines 3 and 4 were left out: no amount.'])
    resetApp()
    pasteText(['sankey-beta', 'A,B,1', 'A,C,x', 'A,D,x', 'A,E,x', 'A,F,x', 'B,E,2'].join('\n'))
    expect(toasts()).toEqual(['Made a Sankey from 2 rows. 4 lines were left out (no amount), the first is line 3.'])
  })

  it('says no word of the pasted text: names that are keys of every object, a name with marks and a very long name are bars, and the toast is the sentence', () => {
    const marked = `${String.fromCodePoint(0x202e)}Rent${String.fromCodePoint(0x3c)}b${String.fromCodePoint(0x3e)}`
    pasteText(table([['__proto__', 'constructor', 3], ['constructor', marked, 2], ['constructor', 'toString', 1], ['toString', 'L'.repeat(5000), 1]]))
    expect(toasts()).toEqual(['Made a Sankey from 4 rows.'])
    expect(madeBars()).toHaveLength(5)
    for (const bar of madeBars()) expect(bar.label.length).toBeLessThanOrEqual(LIMITS.label)
    expect(Object.getPrototypeOf(doc().nodes)).toBe(Object.prototype)
    expect(Object.keys(doc().nodes).filter((id) => !id.startsWith('n_') && id.length > 1)).toEqual([])
  })
})

describe('a pasted text that is no table', () => {
  it.each([
    ['a word', 'note'],
    ['one row alone', 'Salary,Budget,80'],
    ['a row that fails among rows that read', 'Salary,Budget,80\nBudget,Rent,many\nBudget,Food,10'],
    ['a sentence with commas over two lines', 'Dear all, thank you, truly\nSee you soon, at nine, there'],
    ['the heading sankey-beta over no row that reads', 'sankey-beta\nA,B,x'],
  ])('is a text shape as it was, with no word more: %s', (_what, text) => {
    expect(pasteText(text)).toBe(true)
    expect(records()).toEqual([])
    expect(textShapes().map((one) => one.label)).toEqual([text])
    expect(toasts()).toEqual([])
  })

  it('is nothing where it is blank, as it was', () => {
    expect(pasteText(`  ${TAB} `)).toBe(false)
    expect(steps()).toBe(0)
  })
})

describe('a pasted table past a bound', () => {
  const rows = (count: number): string => table(Array.from({ length: count }, (_, at) => [`a${at}`, `b${at}`, 1] as const))

  it('of more rows than a Sankey takes is a text shape, and a toast says why', () => {
    expect(pasteText(rows(SANKEY_TABLE_LIMITS.rows + 1))).toBe(true)
    expect(records()).toEqual([])
    expect(textShapes()).toHaveLength(1)
    expect(toasts()[0]).toBe('This table is too long for a Sankey (2,000 rows at the most), so it was pasted as text.')
  })

  it('of more characters than a table may have is a text shape, and a toast says why', () => {
    const wide = table(Array.from({ length: 1000 }, (_, at) => [`a${at} ${'x'.repeat(50)}`, `b${at} ${'y'.repeat(50)}`, 1] as const))
    expect(wide.length).toBeGreaterThan(SANKEY_TABLE_LIMITS.characters)
    expect(pasteText(wide)).toBe(true)
    expect(records()).toEqual([])
    expect(toasts()[0]).toBe('This table is too long for a Sankey (100,000 characters at the most), so it was pasted as text.')
  })

  it('says nothing of a Sankey for a long text that is no table', () => {
    const prose = Array.from({ length: SANKEY_TABLE_LIMITS.rows + 5 }, (_, at) => `Line ${at} of a long page, with commas, and more words`).join('\n')
    expect(pasteText(prose)).toBe(true)
    expect(textShapes()).toHaveLength(1)
    expect(toasts().filter((said) => said.includes('Sankey'))).toEqual([])
  })

  it('in a drawing that holds as many Sankeys as it can is a text shape, and a toast says why', () => {
    const full = createDocument('Full')
    for (let at = 0; at < 200; at++) withSankeyOf(full, [[`a${at}`, `b${at}`, 1]], `sk${at + 1}`)
    resetApp(full)
    expect(records()).toHaveLength(200)
    expect(pasteText(BUDGET_TABLE)).toBe(true)
    expect(records()).toHaveLength(200)
    expect(textShapes()).toHaveLength(1)
    expect(toasts()).toEqual(['This drawing holds 200 Sankeys, the most it can, so the table was pasted as text.'])
  })
})

describe('a pasted Sankey, taken as text instead', () => {
  /** The same lines with a letter where a tab stood: no table, so the paste of it is the text shape of a text of that size. */
  const NO_TABLE = BUDGET_TABLE.replaceAll(TAB, 'x')
  const offered = (): Array<string | undefined> => ui().toasts.map((one) => one.action)

  it('is offered by the message of the paste, and can be taken while the drawing stands as the paste left it', () => {
    expect(canPasteAsText()).toBe(false)
    pasteText(BUDGET_TABLE)
    expect(offered()).toEqual([PASTE_AS_TEXT])
    expect(canPasteAsText()).toBe(true)
  })

  it('is offered by no other message of a paste: a text shape, a table past a bound', () => {
    pasteText('note')
    pasteText(table(Array.from({ length: SANKEY_TABLE_LIMITS.rows + 1 }, (_, at) => [`a${at}`, 'b', 1] as const)))
    expect(toasts()[0]).toContain('too long for a Sankey')
    expect(offered().every((one) => one === undefined)).toBe(true)
    expect(canPasteAsText()).toBe(false)
  })

  it('takes the Sankey away and lays the same text as a text shape, selected, where and as large as the paste of a text lays it', () => {
    pasteText(NO_TABLE)
    const [plain] = textShapes()
    resetApp()
    pasteText(BUDGET_TABLE)
    expect(pasteAsTextInstead()).toBe(true)
    const [text] = textShapes()
    expect(records()).toEqual([])
    expect(barsOf(doc(), 'sk1')).toEqual([])
    expect(text.label).toBe(BUDGET_TABLE)
    expect([text.position, text.size, text.layerId]).toEqual([plain.position, plain.size, plain.layerId])
    expect(ui().selection).toEqual({ nodeIds: [text.id], edgeIds: [] })
  })

  it('is one step with the paste: Undo after it leaves the drawing as it stood before the paste, and Redo lays the text shape again', () => {
    const before = doc()
    const had = steps()
    pasteText(BUDGET_TABLE)
    pasteAsTextInstead()
    const withText = doc()
    expect(steps()).toBe(had + 1)
    useDoc.getState().undo()
    expect(doc()).toBe(before)
    expect(steps()).toBe(had)
    useDoc.getState().redo()
    expect(doc()).toBe(withText)
    expect(records()).toEqual([])
  })

  it('sends the message of the Sankey away and cannot be taken a second time', () => {
    pasteText(BUDGET_TABLE)
    pasteAsTextInstead()
    expect(toasts()).toEqual([])
    expect(canPasteAsText()).toBe(false)
    const stands = doc()
    expect(pasteAsTextInstead()).toBe(false)
    expect(doc()).toBe(stands)
  })

  it('after Undo of the paste lays the text shape alone, in one step', () => {
    const before = doc()
    const had = steps()
    pasteText(BUDGET_TABLE)
    useDoc.getState().undo()
    expect(canPasteAsText()).toBe(true)
    expect(pasteAsTextInstead()).toBe(true)
    expect(textShapes().map((one) => one.label)).toEqual([BUDGET_TABLE])
    expect(records()).toEqual([])
    expect(steps()).toBe(had + 1)
    useDoc.getState().undo()
    expect(doc()).toBe(before)
  })

  it('cannot be taken once the drawing has changed since the paste: nothing is changed', () => {
    pasteText(BUDGET_TABLE)
    useDoc.getState().updateNode('a', { label: 'Changed' })
    const stands = doc()
    expect(canPasteAsText()).toBe(false)
    expect(pasteAsTextInstead()).toBe(false)
    expect(doc()).toBe(stands)
    expect(records()).toHaveLength(1)
  })

  it('cuts a long text as the paste of a text does, and says so', () => {
    const long = table([
      ['a'.repeat(1500), 'b'.repeat(1500), 1],
      ['c'.repeat(1500), 'd'.repeat(1500), 2],
    ])
    pasteText(long)
    expect(records()).toHaveLength(1)
    expect(pasteAsTextInstead()).toBe(true)
    expect(textShapes().map((one) => one.label)).toEqual([long.slice(0, 4000)])
    expect(toasts()).toEqual([`Pasted the first 4,000 characters of the text. The rest, ${(long.length - 4000).toLocaleString('en')} more, was left out.`])
  })

  it('leaves the Sankey standing where the layer in hand takes no shape now, and says why: no half state', () => {
    const home = ui().activeLayerId
    const locked = useDoc.getState().addLayer({ name: 'Vault' })
    useDoc.getState().updateLayer(locked, { locked: true })
    ui().setActiveLayer(home)
    pasteText(BUDGET_TABLE)
    const withSankey = doc()
    const had = steps()
    ui().setActiveLayer(locked)
    expect(pasteAsTextInstead()).toBe(false)
    expect(doc()).toBe(withSankey)
    expect(steps()).toBe(had)
    expect(textShapes()).toEqual([])
    expect(toasts().at(-1)).toContain('is locked')
    expect(canPasteAsText()).toBe(true)
  })
})

describe('where a pasted table is not laid', () => {
  it('is answered and says nothing more where the store takes no change: no selection, no toast of a Sankey', () => {
    let answered = false
    const asked = whileTheStoreRefuses(() => {
      answered = pasteText(BUDGET_TABLE)
    })
    expect(answered).toBe(true)
    expect(asked).toBe(1)
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
    expect(toasts()).toEqual([])
  })

  it('makes nothing on a locked layer, which is said as for any new shape', () => {
    useDoc.getState().updateLayer(ui().activeLayerId, { locked: true })
    const had = steps()
    expect(pasteText(BUDGET_TABLE)).toBe(false)
    expect(records()).toEqual([])
    expect(steps()).toBe(had)
    expect(toasts()).toHaveLength(1)
    expect(toasts()[0]).toContain('is locked')
  })

  it('a picture that came with the text is told before the table, as it was', () => {
    expect(pasteText(BUDGET_TABLE, new Blob(['x'], { type: 'image/png' }))).toBe(true)
    expect(addImageFromFile).toHaveBeenCalledTimes(1)
    expect(records()).toEqual([])
  })
})

describe('a table pasted in the form of an answer or of a page', () => {
  const LESS = String.fromCodePoint(0x3c)
  const tag = (name: string, words: string): string => `${LESS}${name}>${words}${LESS}/${name}>`
  const rowsInTags = (rows: ReadonlyArray<readonly [string, string, number]>): string => tag('table', rows.map((row) => tag('tr', row.map((cell) => tag('td', String(cell))).join(''))).join(''))
  const BUDGET_IN_TAGS = tag('p', 'Our budget') + rowsInTags(BUDGET_ROWS.map((row) => [row.from, row.to, row.value]))
  /** What a browser copies of a page where the selection holds a sentence above the table and every cell stands on a line of its own: no table as plain text. */
  const WITH_A_SENTENCE = `Our budget\n${BUDGET_BETWEEN_COMMAS.replaceAll(',', '\n')}`
  const bandsSaid = (): Array<[string, string, number | undefined]> => madeBands().map((band) => [node(band.source.nodeId).label, node(band.target.nodeId).label, band.value])
  const BUDGET_BANDS = BUDGET_ROWS.map((row) => [row.from, row.to, row.value])

  it.each([
    ['rows between commas', BUDGET_BETWEEN_COMMAS],
    ['plus and minus signs', BUDGET_IN_SIGNS],
    ['box lines', BUDGET_IN_BOX_LINES],
  ])('becomes the same Sankey of 13 bars and 12 bands: %s', (_form, text) => {
    expect(pasteText(text)).toBe(true)
    expect(madeBars()).toHaveLength(13)
    expect(bandsSaid()).toEqual(BUDGET_BANDS)
    expect(toasts()).toEqual(['Made a Sankey from 12 rows.'])
    expect(textShapes()).toEqual([])
  })

  it('says in one sentence which line was left out and why', () => {
    pasteText(`${BUDGET_IN_SIGNS}\n| Total     |                |  12400 |`)
    expect(madeBars()).toHaveLength(13)
    expect(toasts()).toEqual(['Made a Sankey from 12 rows. Line 17 was left out: a total.'])
  })

  it('says each reason once where lines were left out for several', () => {
    pasteText(['| From | To | Amount |', '|---|---|---|', '| a | b | 1 |', '| b | c | many |', '| b | b | 2 |', '| c | d | 3 |', '| Sum | | 4 |', '| d | e | none |'].join('\n'))
    expect(toasts()).toEqual(['Made a Sankey from 2 rows. 4 lines were left out (no amount, from a bar to itself, a total), the first is line 4.'])
  })

  it('takes the tags of the clipboard where its plain text is no table, and offers the plain text as text', () => {
    expect(pasteText(WITH_A_SENTENCE, null, BUDGET_IN_TAGS)).toBe(true)
    expect(bandsSaid()).toEqual(BUDGET_BANDS)
    expect(pasteAsTextInstead()).toBe(true)
    expect(records()).toEqual([])
    expect(textShapes().map((one) => one.label)).toEqual([WITH_A_SENTENCE])
  })

  it.each([
    ['rows between commas', [['Salary', 'Budget', 5], ['Budget', 'Rent', 3], ['Budget', 'Food', 2]].map(([from, to, amount]) => `${tag('span', String(from))},${tag('b', String(to))},${amount}`).join('\n')],
    ['amounts in square brackets', [['Salary', 'Budget', 5], ['Budget', 'Rent', 3], ['Budget', 'Food', 2]].map(([from, to, amount]) => tag('p', `${from} [${amount}] ${to}`)).join('\n')],
  ])('reads the tags of the clipboard as a table of tags alone: %s among other tags are the writing of a page', (_form, tagged) => {
    pasteText('Only a sentence.', null, tagged)
    expect(records()).toEqual([])
    expect(textShapes().map((one) => one.label)).toEqual(['Only a sentence.'])
  })

  it('takes the plain text first where it reads as rows: the tags are not asked', () => {
    pasteText(BUDGET_TABLE, null, BUDGET_IN_TAGS)
    expect(madeBands().map((band) => band.value)).toEqual(BUDGET.map(([, , value]) => value))
  })

  it('lays the plain text as a text shape where neither it nor the tags are a table', () => {
    pasteText('Our budget', null, tag('p', 'Our budget') + tag('table', tag('tr', tag('td', 'no rows'))))
    expect(records()).toEqual([])
    expect(textShapes().map((one) => one.label)).toEqual(['Our budget'])
  })

  it('hands the page nothing of the tags: a paste of the browser reads both flavours as text', () => {
    const uninstall = installClipboard()
    const made = vi.spyOn(document, 'createElement')
    const flavours = new Map([['text/plain', WITH_A_SENTENCE], ['text/html', BUDGET_IN_TAGS]])
    const event = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'clipboardData', { value: { files: [], items: [], getData: (flavour: string) => flavours.get(flavour) ?? '' } })
    document.body.dispatchEvent(event)
    uninstall()
    expect(bandsSaid()).toEqual(BUDGET_BANDS)
    expect(made).not.toHaveBeenCalled()
    made.mockRestore()
  })
})
