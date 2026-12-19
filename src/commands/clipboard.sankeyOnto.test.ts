// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { bandsOf, barsOf, SANKEY_LIMITS, sankeysOf } from '../model/sankey'
import { budget, withSankeyOf } from '../model/testing/sankeys'
import type { NodeItem } from '../model/types'
import { LIMITS } from '../model/validate'
import { useDoc } from '../store/docStore'
import { whileTheStoreRefuses } from '../store/testing/refuses'
import { canPasteAsText, copySelection, pasteText } from './clipboard'
import { doc, edge, resetApp, select, toasts, ui } from './defs/testkit'

vi.mock('../scene/bridge', async (original) => ({
  ...(await original<typeof import('../scene/bridge')>()),
  stagePoint: vi.fn(() => null),
}))

/**
 * A table pasted while everything picked lies in one Sankey is laid onto that Sankey: a pair that is there
 * gets the amount, a new pair is a band, a new name a bar. One sentence says it and one Undo takes it back. A
 * table of which a line does not read changes nothing and names the line; with no Sankey picked, or with a
 * pick that is not in one Sankey, a paste does what it did.
 */

const TAB = String.fromCodePoint(0x09)
type Row = readonly [string, string, number | string]
const table = (rows: readonly Row[], cut = TAB): string => rows.map((row) => row.join(cut)).join('\n')
const steps = (): number => useDoc.getState().past.length
const amountOf = (from: string, to: string): number | undefined => edge(`e-${from}-${to}`)?.value
const textShapes = (): NodeItem[] => Object.values(doc().nodes).filter((one) => one.kind === 'text')
const names = (): string[] => barsOf(doc(), 'sk1').map((bar) => bar.label)

/** Three amounts of the budget changed and one pair that it does not hold. */
const CHANGES: readonly Row[] = [
  ['Salary', 'Budget', 90],
  ['Other', 'Budget', 25],
  ['Budget', 'Rent', 35],
  ['Budget', 'Pets', 5],
]

beforeEach(() => {
  resetApp(budget())
  select(['Budget'])
})

describe('a table pasted onto a picked Sankey that takes none', () => {
  it.each([
    [1, 'This Sankey has a locked bar. Unlock it to paste a table onto it.'],
    [3, 'This Sankey has 3 locked bars. Unlock them to paste a table onto it.'],
  ])('with %i locked bars changes nothing and says to unlock', (locked, said) => {
    const drawing = budget()
    for (const bar of ['Rent', 'Food', 'Fun'].slice(0, locked)) drawing.nodes[bar].locked = true
    resetApp(drawing)
    select(['Budget'])
    const before = doc()
    expect(pasteText(table(CHANGES))).toBe(true)
    expect(doc()).toBe(before)
    expect(toasts()).toEqual([said])
  })

  it.each([
    ['a table that names bars of the picked Sankey', () => table(CHANGES)],
    ['a table that names no bar of it', () => table([['Ore', 'Mill', 3]])],
    ['a copy of its bars', () => (select(Object.keys(doc().nodes)), copySelection()!)],
    ['words that are no table', () => 'A note for the room'],
  ])('while presenting, %s lays nothing, and one sentence says so', (_what, text) => {
    const pasted = text()
    select(['Budget'])
    ui().setPresenting(true)
    const before = doc()
    expect(pasteText(pasted)).toBe(true)
    expect(doc()).toBe(before)
    expect(useDoc.getState().past).toHaveLength(0)
    expect(toasts()).toEqual(['Nothing is pasted while presenting.'])
  })
})

describe('a table pasted while a bar of a Sankey is picked', () => {
  it('changes the amounts of that Sankey and adds what is new, in one step that Undo takes back whole', () => {
    const before = doc()
    const had = steps()
    expect(pasteText(table(CHANGES))).toBe(true)
    expect(sankeysOf(doc())).toHaveLength(1)
    expect([amountOf('Salary', 'Budget'), amountOf('Other', 'Budget'), amountOf('Budget', 'Rent'), amountOf('Budget', 'Food')]).toEqual([90, 25, 35, 10])
    expect(names()).toEqual([...barsOf(before, 'sk1').map((bar) => bar.label), 'Pets'])
    expect(bandsOf(doc(), 'sk1')).toHaveLength(bandsOf(before, 'sk1').length + 1)
    expect(bandsOf(doc(), 'sk1').at(-1)?.value).toBe(5)
    expect(textShapes()).toEqual([])
    expect(steps()).toBe(had + 1)
    useDoc.getState().undo()
    expect(doc()).toBe(before)
  })

  it('says in one sentence how many amounts changed and how many bands were added', () => {
    pasteText(table(CHANGES))
    expect(toasts()).toEqual(['Changed 3 amounts and added 1 band and 1 bar.'])
  })

  it('in the view Simulate is laid as in every other view, and the sentence says what changed', () => {
    ui().setFactoryView('simulate')
    expect(pasteText(table(CHANGES))).toBe(true)
    expect([amountOf('Salary', 'Budget'), bandsOf(doc(), 'sk1').at(-1)?.value]).toEqual([90, 5])
    expect(toasts()).toEqual(['Changed 3 amounts and added 1 band and 1 bar.'])
  })

  it('says the one of the two that happened', () => {
    pasteText(table([['Salary', 'Budget', 81]]))
    pasteText(
      table([
        ['Budget', 'Pets', 5],
        ['Budget', 'Gifts', 2],
      ]),
    )
    expect(toasts()).toEqual(['Changed 1 amount.', 'Added 2 bands and 2 bars.'])
  })

  it('says that nothing was changed where the Sankey holds the amounts already, and makes no step', () => {
    const before = doc()
    pasteText(table([['Salary', 'Budget', 80]]))
    expect(toasts()).toEqual(['This Sankey holds these amounts already, so nothing was changed.'])
    expect(doc()).toBe(before)
  })

  it('leaves the pick and the view as they were', () => {
    const camera = resetApp(budget())
    select(['Budget'])
    pasteText(table(CHANGES))
    expect(ui().selection).toEqual({ nodeIds: ['Budget'], edgeIds: [] })
    expect(camera.calls.filter(([name]) => name === 'fit')).toEqual([])
  })

  it('keeps the frame, the unit and the look of the Sankey', () => {
    const [was] = sankeysOf(doc())
    pasteText(table([['Salary', 'Budget', '90 kg']]))
    expect(sankeysOf(doc())).toEqual([was])
    expect(amountOf('Salary', 'Budget')).toBe(90)
  })

  it('takes a name as its bar wears it: other capitals and more spaces are the same bar', () => {
    pasteText(table([['salary ', ' BUDGET', 90]]))
    expect(amountOf('Salary', 'Budget')).toBe(90)
    expect(names()).toEqual(barsOf(budget(), 'sk1').map((bar) => bar.label))
  })

  it('never takes a name for the id of a bar', () => {
    resetApp(withSankeyOf(budget(), [['n1', 'n2', 4]], 'sk2'))
    useDoc.getState().updateNodes(['n1'], { label: 'Budget' })
    select(['n2'])
    pasteText(table([['n1', 'n2', 9]]))
    expect(toasts()).toEqual(['Added 1 band and 1 bar in the picked Sankey.'])
    expect(amountOf('n1', 'n2')).toBe(4)
  })
})

describe('a table pasted onto the Sankey that a paste just made', () => {
  beforeEach(() => {
    resetApp()
    pasteText(table([['Salary', 'Budget', 80], ['Other', 'Budget', 20], ['Budget', 'Rent', 30]]))
  })

  it('is laid onto it while the paste leaves it picked, and the message that offered the text instead leaves', () => {
    expect(canPasteAsText()).toBe(true)
    pasteText(table(CHANGES))
    expect(sankeysOf(doc())).toHaveLength(1)
    expect(toasts()).toEqual(['Changed 3 amounts and added 1 band and 1 bar.'])
    expect(canPasteAsText()).toBe(false)
  })

  it('that changes nothing leaves the message and what it offers', () => {
    pasteText(table([['Salary', 'Budget', 80]]))
    expect(toasts()).toEqual(['Made a Sankey from 3 rows.', 'This Sankey holds these amounts already, so nothing was changed.'])
    expect(canPasteAsText()).toBe(true)
  })
})

describe('a table pasted while a Sankey is picked that names no bar of it', () => {
  /** Rows of other names: another Sankey's. */
  const OTHER: readonly Row[] = [
    ['Wind', 'Grid', 40],
    ['Sun', 'Grid', 25],
    ['Grid', 'Homes', 65],
  ]

  it('makes a new Sankey beside the picked one, with the sentence of a new one, and the picked one stands', () => {
    const bands = bandsOf(doc(), 'sk1')
    pasteText(table(OTHER))
    expect(sankeysOf(doc()).map((sankey) => sankey.id)).toEqual(['sk1', 'sk2'])
    expect(bandsOf(doc(), 'sk1')).toEqual(bands)
    expect(barsOf(doc(), 'sk2').map((bar) => bar.label)).toEqual(['Wind', 'Grid', 'Sun', 'Homes'])
    expect(toasts()).toEqual(['Made a Sankey from 3 rows.'])
  })

  it('is laid onto the picked one as soon as one of its names is a bar of it, however the name is written', () => {
    pasteText(table([...OTHER, ['Homes', ' budget', 5]]))
    expect(sankeysOf(doc())).toHaveLength(1)
    expect(toasts()).toEqual(['Added 4 bands and 4 bars.'])
  })

  it('of which a line does not read is pasted as any such text was: nothing is said of the picked Sankey', () => {
    const before = bandsOf(doc(), 'sk1')
    pasteText(table([OTHER[0], ['Sun', 'Grid', 'much'], OTHER[2]]))
    expect(bandsOf(doc(), 'sk1')).toEqual(before)
    expect(toasts().filter((said) => said.includes('Nothing of the Sankey'))).toEqual([])
  })
})

describe('the sentence of a change in a drawing of several Sankeys', () => {
  beforeEach(() => {
    resetApp(withSankeyOf(budget(), [['North', 'South', 4]], 'sk2'))
    select(['Budget'])
  })

  it('says which Sankey: the picked one', () => {
    pasteText(table(CHANGES))
    pasteText(table([['Salary', 'Budget', 91]]))
    pasteText(table([['Budget', 'Gifts', 2]]))
    expect(toasts()).toEqual(['Changed 3 amounts and added 1 band and 1 bar in the picked Sankey.', 'Changed 1 amount in the picked Sankey.', 'Added 1 band and 1 bar in the picked Sankey.'])
    expect(bandsOf(doc(), 'sk2').map((band) => band.value)).toEqual([4])
  })

  it('says of the picked one that it holds the amounts already', () => {
    pasteText(table([['Salary', 'Budget', 80]]))
    expect(toasts()).toEqual(['This Sankey holds these amounts already, so nothing was changed.'])
  })
})

describe('a table pasted while a band is picked, or several bars and bands of one Sankey', () => {
  it('is laid onto their Sankey', () => {
    select([], ['e-Salary-Budget'])
    pasteText(table(CHANGES))
    select(['Rent', 'Food'], ['e-Budget-Rent'])
    pasteText(table([['Budget', 'Food', 12]]))
    expect(toasts()).toEqual(['Changed 3 amounts and added 1 band and 1 bar.', 'Changed 1 amount.'])
    expect(sankeysOf(doc())).toHaveLength(1)
  })
})

describe('every form that the reader of tables reads, pasted onto a picked Sankey', () => {
  const said = 'Changed 3 amounts and added 1 band and 1 bar.'
  const markdown = ['| From | To | Amount |', '| --- | --- | --- |', ...CHANGES.map((row) => `| ${row.join(' | ')} |`)].join('\n')

  it('commas and a heading row', () => {
    pasteText(`From,To,Amount\n${table(CHANGES, ',')}`)
    expect(toasts()).toEqual([said])
  })

  it('a table of Markdown', () => {
    pasteText(markdown)
    expect(toasts()).toEqual([said])
  })

  it('an answer of a chat with a table of Markdown in it: the words round the table are left out', () => {
    pasteText(`Here is what I would change in June.\n\n${markdown}\n\nTell me where a number looks wrong.`)
    expect(toasts()).toEqual([said])
  })

  it('rows among the words of an answer: the sentence says that the text outside the table was left out', () => {
    pasteText(`Here is what I would change in June.\n${table(CHANGES, ', ')}\nTell me where a number looks wrong.`)
    expect(toasts()).toEqual(['Changed 3 amounts and added 1 band and 1 bar; the text outside the table was left out.'])
  })

  it('the table of the tagged flavour where the plain text is none', () => {
    const cells = CHANGES.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('')
    pasteText('June', null, `<table>${cells}</table>`)
    expect(toasts()).toEqual([said])
    expect(textShapes()).toEqual([])
  })

  it('names a line that the reader left out by its number, and lays the rest', () => {
    pasteText(`sankey-beta\n${table(CHANGES, ',')}\nBudget,Fun,many`)
    expect(toasts()).toEqual(['Changed 3 amounts and added 1 band and 1 bar. Line 6 was left out: no amount.'])
  })
})

describe('a table of which a line does not read, pasted onto a picked Sankey', () => {
  it('changes nothing, lays no text shape and names the line by its number and why', () => {
    const before = doc()
    expect(pasteText(table([['Salary', 'Budget', 90], ['Budget', 'Rent', 'much'], ['Budget', 'Food', 12]]))).toBe(true)
    expect(toasts()).toEqual(['Line 2 does not read: no amount. Nothing of the Sankey was changed.'])
    expect(doc()).toBe(before)
  })

  it('names up to three lines, each reason once, and past three says how many and the first', () => {
    const bad = (count: number): Row[] => Array.from({ length: count }, (): Row => ['Budget', 'Rent', 'much'])
    pasteText(table([['Salary', 'Budget', 90], ...bad(2), ['Budget', 'Budget', 4]]))
    pasteText(table([['Salary', 'Budget', 90], ...bad(5)]))
    expect(toasts()).toEqual(['Lines 2, 3 and 4 do not read: no amount, from a bar to itself. Nothing of the Sankey was changed.', '5 lines do not read (no amount), the first is line 2. Nothing of the Sankey was changed.'])
  })

  it('says no word of the pasted text: a row of marks is named by its line alone', () => {
    const marks = String.fromCodePoint(0x3c, 0x69, 0x6d, 0x67, 0x20, 0x6f, 0x6e, 0x65, 0x72, 0x72, 0x6f, 0x72, 0x3d, 0x78, 0x3e)
    pasteText(table([['Salary', 'Budget', 90], [marks, 'Rent', marks]]))
    expect(toasts()).toEqual(['Line 2 does not read: no amount. Nothing of the Sankey was changed.'])
  })
})

describe('the bounds of a table pasted onto a picked Sankey', () => {
  it('names that are keys of every object and a name of marks are bars of their own', () => {
    const marks = String.fromCodePoint(0x3c, 0x73, 0x63, 0x72, 0x69, 0x70, 0x74, 0x3e)
    pasteText(table([['__proto__', 'Budget', 1], ['constructor', 'Budget', 2], [marks, 'Budget', 3]]))
    expect(toasts()).toEqual(['Added 3 bands and 3 bars.'])
    expect(names().slice(-3)).toEqual(['__proto__', 'constructor', marks])
  })

  it('two names that are one name once each is cut as a label is are a row from a bar to itself: the reader says its line, and the Sankey stands', () => {
    const before = doc()
    const long = 'N'.repeat(LIMITS.label)
    pasteText(table([[`${long} one`, `${long} two`, 3], ['Budget', 'Rent', 31], ['Budget', 'Food', 11]]))
    expect(toasts()).toEqual(['Line 1 does not read: from a bar to itself. Nothing of the Sankey was changed.'])
    expect(doc()).toBe(before)
  })

  it('more bands than a Sankey holds: nothing is changed, and a sentence says the bound', () => {
    const before = doc()
    const many: Row[] = Array.from({ length: SANKEY_LIMITS.bands - 4 }, (_, at) => ['Budget', `Cost ${at}`, 1])
    expect(pasteText(table(many))).toBe(true)
    expect(toasts()).toEqual([`With these rows the Sankey would hold more than ${SANKEY_LIMITS.bands.toLocaleString('en')} bands, the most it can, so nothing was changed.`])
    expect(doc()).toBe(before)
  })

  it('a table past the bound of the reader is a text shape with its reason, as it was, and the Sankey stands', () => {
    const bands = bandsOf(doc(), 'sk1')
    const long: Row[] = Array.from({ length: 100_000 }, (_, at) => ['Budget', `Cost ${at}`, 1])
    pasteText(table(long))
    expect(toasts()[0]).toBe('This table is too long for a Sankey (100,000 characters at the most), so it was pasted as text.')
    expect(bandsOf(doc(), 'sk1')).toEqual(bands)
    expect(textShapes()).toHaveLength(1)
  })
})

describe('where the store takes no change of a table pasted onto a picked Sankey', () => {
  it('the paste is answered, nothing more is said, the offer of an earlier paste stays, and no new Sankey is made', () => {
    resetApp()
    pasteText(table([['Salary', 'Budget', 80], ['Other', 'Budget', 20], ['Budget', 'Rent', 30]]))
    const before = doc()
    let answered = false
    const asked = whileTheStoreRefuses(() => {
      answered = pasteText(table(CHANGES))
    })
    expect([answered, asked]).toEqual([true, 1])
    expect(doc()).toBe(before)
    expect(toasts()).toEqual(['Made a Sankey from 3 rows.'])
    expect(canPasteAsText()).toBe(true)
  })
})

describe('a paste that is not onto one Sankey does what it did', () => {
  it('with nothing picked a table is a new Sankey', () => {
    select([])
    pasteText(table(CHANGES))
    expect(sankeysOf(doc())).toHaveLength(2)
    expect(amountOf('Salary', 'Budget')).toBe(80)
    expect(toasts()).toEqual(['Made a Sankey from 4 rows.'])
  })

  it('with a bar and a shape that is no bar picked a table is a new Sankey', () => {
    const plain = useDoc.getState().addNode({ kind: 'box', layerId: doc().layers[0].id, x: 900, z: 900, label: 'Plain' })
    select(['Budget', plain])
    pasteText(table(CHANGES))
    expect(sankeysOf(doc())).toHaveLength(2)
    expect(amountOf('Salary', 'Budget')).toBe(80)
  })

  it('with bars of two Sankeys picked a table is a new Sankey', () => {
    resetApp(withSankeyOf(budget(), [['North', 'South', 4]], 'sk2'))
    select(['Budget', 'North'])
    pasteText(table(CHANGES))
    expect(sankeysOf(doc())).toHaveLength(3)
  })

  it('words that are no table are a text shape, and the Sankey stands', () => {
    const bands = bandsOf(doc(), 'sk1')
    pasteText('Ask Dana about the rent before Friday')
    expect(textShapes().map((shape) => shape.label)).toEqual(['Ask Dana about the rent before Friday'])
    expect(bandsOf(doc(), 'sk1')).toEqual(bands)
    expect(toasts()).toEqual([])
  })
})
