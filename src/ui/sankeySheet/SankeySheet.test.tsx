// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NO_AMOUNT } from '../../commands/defs/sankeyWords'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { patchedSankey, SANKEY_LIMITS, sankeyOf, withSankey } from '../../model/sankey'
import { BUDGET, withSankeyOf } from '../../model/testing/sankeys'
import type { Link } from '../../model/testing/sankeys'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { sankeyPickSays } from '../chrome/sankeyPicked'
import { click, enter, key, leave, mount, prepare, type, undoSteps, unmountAll } from '../factory/build/panel/testkit'
import { Inspector } from '../Inspector'
import { ShapeOptionsDialog } from '../shapeOptions/ShapeOptionsDialog'
import { forgetShapeOptions, openShapeOptions } from '../shapeOptions/store'
import { tabbables } from '../kit/focus'
import { MOUNTED_MOST } from '../kit/linesMounted'
import { AMOUNTS, FIND, ONE, REACH, showing, UNIT, unitTooLong, WHOLE } from './words'

/*
 * The amounts of a bar and of a band of a Sankey in the dialog of their options, on the real stores: what the
 * tab shows, how an amount is kept and given back, what a text that is no amount does, and that the right bar
 * shows what it showed. The rows themselves are held in rows.test.ts.
 */

/** The budget counted in dollars, where Budget keeps 35: nothing goes to Fun, to Spending or to Travel. */
const KEEPS_35 = BUDGET.filter(([, to]) => !['Fun', 'Spending', 'Travel'].includes(to))
function inDollars(links: readonly Link[] = KEEPS_35): ArchDocument {
  const doc = withSankeyOf(createDocument('Budget'), links)
  return withSankey(doc, patchedSankey(doc, 'sk1', { unit: '$' })!)
}

const doc = (): ArchDocument => useDoc.getState().doc
const amount = (band: ID): unknown => doc().edges[band].value
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')
const tabs = () => [...document.querySelectorAll<HTMLElement>('[role="tab"]')].map((tab) => tab.textContent)
const shown = () => document.querySelector('[role="tab"][aria-selected="true"]')?.textContent
const sheet = () => dialog()?.querySelector<HTMLElement>('[data-testid="sankey-sheet"]') ?? null
/** The lines of the sheet as a person reads them down: a heading by its words, a row by its name, the amount in its field and its share. */
const lines = (): string[] =>
  [...sheet()!.querySelectorAll('tbody tr:not(.sheet-rows__room)')].map((row) => {
    const cell = row.querySelector('input')
    return cell ? `${row.querySelector('th')?.textContent} [${cell.value}] ${row.querySelector('.sankey-sheet__share')?.textContent}` : (row.textContent ?? '')
  })
const sums = (): string[] => [...sheet()!.querySelectorAll('.sankey-sheet__sums')].map((sum) => sum.textContent ?? '')
const cell = (band: ID): HTMLInputElement => sheet()!.querySelector<HTMLInputElement>(`tr[data-band="${band}"] input`)!
const cells = (): HTMLInputElement[] => [...sheet()!.querySelectorAll<HTMLInputElement>('tr[data-band] input')]
/** Lets what a key decided after its field was left be drawn. */
const settle = () => act(async () => {})
/** The switch of the sheet: its choices as they read, the one that is on marked. */
const reach = () => sheet()!.querySelector<HTMLElement>(`[role="radiogroup"][aria-label="${REACH}"]`)
const reaches = (): string[] => [...(reach()?.querySelectorAll('[role="radio"]') ?? [])].map((one) => `${one.textContent}${one.getAttribute('aria-checked') === 'true' ? ' (on)' : ''}`)
const choose = (words: string): void => click([...reach()!.querySelectorAll('[role="radio"]')].find((one) => one.textContent === words)!)
/** The lines of the whole sheet: the head of a group as its cells, a row as `lines` reads it. */
const wholeLines = (): string[] =>
  [...sheet()!.querySelectorAll('tbody tr:not(.sheet-rows__room)')].map((row) => {
    const field = row.querySelector('input')
    return field ? `${row.querySelector('th')?.textContent} [${field.value}] ${row.querySelector('.sankey-sheet__share')?.textContent}` : [...row.children].map((one) => one.textContent).join(' | ')
  })
const field = (label: string) => sheet()!.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)
const head = () => sheet()!.querySelector('thead')!.textContent

function open(nodeIds: ID[], edgeIds: ID[] = [], factory = false): void {
  act(() => {
    useUI.setState({ appMode: factory ? 'factory' : 'basic' })
    useUI.getState().select({ nodeIds, edgeIds })
    openShapeOptions()
  })
}

const laidOut = HTMLElement.prototype.getClientRects

beforeEach(() => {
  prepare()
  // A DOM without layout gives nothing a box: every control is one the Tab key reaches, as in a window.
  HTMLElement.prototype.getClientRects = () => [new DOMRect()] as unknown as DOMRectList
  forgetShapeOptions()
  useDoc.getState().setDocument(inDollars())
  useUI.setState({ appMode: 'basic', factoryView: 'build', selection: { nodeIds: [], edgeIds: [] }, editing: null, dialog: null })
  mount(<ShapeOptionsDialog />)
})
afterEach(() => {
  HTMLElement.prototype.getClientRects = laidOut
  vi.restoreAllMocks()
  unmountAll()
})

describe.each([
  { ui: 'Basic', factory: false },
  { ui: 'AI factory', factory: true },
])('the options of a bar of a Sankey, in $ui', ({ factory }) => {
  it('open on "Amounts", their first tab: what comes in and what goes out, a row a band, over the sentence that the status line says of the bar', () => {
    open(['Budget'], [], factory)
    expect(tabs()[0]).toBe(AMOUNTS)
    expect(shown()).toBe(AMOUNTS)
    expect(sheet()!.querySelector('thead')!.textContent).toBe('Amount ($)Share')
    expect(lines()).toEqual(['Comes in', 'Salary [80] 80%', 'Other [20] 20%', 'Goes out', 'Rent [30] 46%', 'Food [10] 15%', 'Savings [25] 38%'])
    expect(sums()).toEqual(['“Budget”: takes in $100, sends on $65. $35 goes no further.'])
    expect(sums()).toEqual([sankeyPickSays(doc(), { nodeIds: ['Budget'], edgeIds: [] }, undefined)])
  })

  it('show, for a band, its one row and the sentences of both its bars', () => {
    open([], ['e-Salary-Budget'], factory)
    expect(tabs()[0]).toBe(AMOUNTS)
    expect(shown()).toBe(AMOUNTS)
    expect(lines()).toEqual(['Salary to Budget [80] 80%'])
    expect(sums()).toEqual(['“Salary”: sends on $80.', '“Budget”: takes in $100, sends on $65. $35 goes no further.'])
  })
})

describe('the switch of the sheet', () => {
  it('stands over the rows of a bar, on "This bar"; "Whole Sankey" shows every band under the bar that it leaves, over the sentence of the whole Sankey', () => {
    open(['Budget'])
    expect(reaches()).toEqual([`${ONE.bar} (on)`, WHOLE])
    expect([ONE.bar, ONE.band, WHOLE]).toEqual(['This bar', 'This band', 'Whole Sankey'])
    choose(WHOLE)
    expect(reaches()).toEqual([ONE.bar, `${WHOLE} (on)`])
    expect(wholeLines()).toEqual(['Salary | sends on $80', 'to Budget [80] 100%', 'Other | sends on $20', 'to Budget [20] 100%', 'Budget | sends on $65', 'to Rent [30] 46%', 'to Food [10] 15%', 'to Savings [25] 38%'])
    expect(sums()).toEqual(['Sankey: 6 bars, 5 bands, $100 in all.'])
    // A screen reader hears a row by both its bars: the head of its group is not said with the field.
    expect(cell('e-Budget-Rent').getAttribute('aria-label')).toBe('Amount, Budget to Rent')
    choose(ONE.bar)
    expect(lines()[0]).toBe('Comes in')
    expect(sums()).toEqual(['“Budget”: takes in $100, sends on $65. $35 goes no further.'])
  })

  it('of a band says "This band"', () => {
    open([], ['e-Salary-Budget'])
    expect(reaches()).toEqual([`${ONE.band} (on)`, WHOLE])
    choose(WHOLE)
    expect(wholeLines()).toHaveLength(8)
    choose(ONE.band)
    expect(lines()).toEqual(['Salary to Budget [80] 80%'])
  })

  it('keeps an amount that is typed in the whole sheet in one step of Undo: its group and the sentence follow', () => {
    open(['Budget'])
    choose(WHOLE)
    const before = undoSteps()
    enter(cell('e-Salary-Budget'), '90')
    expect(amount('e-Salary-Budget')).toBe(90)
    expect(undoSteps()).toBe(before + 1)
    expect(wholeLines().slice(0, 2)).toEqual(['Salary | sends on $90', 'to Budget [90] 100%'])
    expect(sums()).toEqual(['Sankey: 6 bars, 5 bands, $110 in all.'])
  })
})

describe('two or more bars', () => {
  it('of one Sankey open the whole sheet on "Amounts", with no switch', () => {
    open(['Budget', 'Rent'])
    expect(shown()).toBe(AMOUNTS)
    expect(reach()).toBeNull()
    expect(wholeLines()).toHaveLength(8)
    expect(wholeLines()[0]).toBe('Salary | sends on $80')
    expect(sums()).toEqual(['Sankey: 6 bars, 5 bands, $100 in all.'])
  })

  it('of two Sankeys have no tab "Amounts"', () => {
    act(() => useDoc.getState().setDocument(withSankeyOf(inDollars(), [['Mill', 'Flour', 40]], 'sk2')))
    open(['Budget', 'Mill'])
    expect(dialog()).not.toBeNull()
    expect(tabs()).not.toContain(AMOUNTS)
  })
})

describe('the unit of the Sankey', () => {
  const unit = () => field(UNIT)!
  const unitHeld = () => sankeyOf(doc(), 'sk1')?.unit

  it('is a field of the whole sheet alone, kept by Enter or on leaving in one step of Undo; emptied, the amounts are plain numbers', () => {
    open(['Budget'])
    expect(field(UNIT)).toBeNull()
    choose(WHOLE)
    expect(unit().value).toBe('$')
    const before = undoSteps()
    enter(unit(), 'TWh')
    expect([unitHeld(), undoSteps()]).toEqual(['TWh', before + 1])
    expect(head()).toBe('Amount (TWh)Share')
    expect(wholeLines()[0]).toBe('Salary | sends on 80 TWh')
    key(unit(), 'Enter')
    expect(undoSteps()).toBe(before + 1)
    act(() => useDoc.getState().undo())
    expect(unit().value).toBe('$')
    type(unit(), '  ')
    leave(unit())
    expect([unitHeld(), undoSteps()]).toEqual([undefined, before + 1])
    expect(head()).toBe('AmountShare')
    expect(unit().value).toBe('')
  })

  it('of 13 characters stays in its field over its sentence and writes nothing; Escape gives the unit back and the options stand', async () => {
    open(['Budget'])
    choose(WHOLE)
    const [before, held] = [undoSteps(), doc()]
    const long = 'x'.repeat(SANKEY_LIMITS.unit + 1)
    enter(unit(), long)
    expect(unit().value).toBe(long)
    expect(unit().getAttribute('aria-invalid')).toBe('true')
    const said = sheet()!.querySelector('[role="alert"]')!
    expect(said.textContent).toBe(unitTooLong(SANKEY_LIMITS.unit))
    expect(unitTooLong(12)).toBe('A unit is 12 characters at the most, like $ or TWh.')
    expect(unit().getAttribute('aria-describedby')).toBe(said.id)
    expect([undoSteps(), doc()]).toEqual([before, held])
    key(unit(), 'Escape')
    await settle()
    expect(dialog()).not.toBeNull()
    expect(unit().value).toBe('$')
    expect(unit().hasAttribute('aria-invalid')).toBe(false)
    expect(sheet()!.querySelector('[role="alert"]')).toBeNull()
    expect([undoSteps(), doc()]).toEqual([before, held])
  })
})

describe('"Find a bar"', () => {
  /** A grid that takes in gas and sends on to thirteen towns: fourteen bands. */
  const grid = (): ArchDocument => withSankeyOf(createDocument('Grid'), [['Gas', 'Grid', 91], ...Array.from({ length: 13 }, (_, at): Link => ['Grid', `Town ${at + 1}`, at + 1])])
  const said = () => sheet()!.querySelector('.sankey-sheet__showing')?.textContent ?? null

  it('stands over a sheet of 13 rows or more: the rows of the bars with the typed letters show, counted under them, in both reaches', () => {
    act(() => useDoc.getState().setDocument(grid()))
    open(['Grid'])
    expect(said()).toBeNull()
    type(field(FIND)!, 'town 1')
    expect(lines()).toEqual(['Goes out', 'Town 1 [1] 1%', 'Town 10 [10] 11%', 'Town 11 [11] 12%', 'Town 12 [12] 13%', 'Town 13 [13] 14%'])
    expect(said()).toBe('Showing 5 of 14 bands.')
    expect(said()).toBe(showing(5, 14))
    choose(WHOLE)
    expect(field(FIND)!.value).toBe('town 1')
    expect(wholeLines()).toEqual(['Grid | sends on 91', 'to Town 1 [1] 1%', 'to Town 10 [10] 11%', 'to Town 11 [11] 12%', 'to Town 12 [12] 13%', 'to Town 13 [13] 14%'])
    type(field(FIND)!, 'gas')
    expect(wholeLines()).toEqual(['Gas | sends on 91', 'to Grid [91] 100%'])
    expect(said()).toBe('Showing 1 of 14 bands.')
    type(field(FIND)!, '')
    expect(said()).toBeNull()
    expect(wholeLines()).toHaveLength(16)
  })

  it('is not there over a sheet of 12 rows or fewer', () => {
    open(['Budget'])
    expect(field(FIND)).toBeNull()
    choose(WHOLE)
    expect(field(FIND)).toBeNull()
  })
})

describe('an amount typed into its cell', () => {
  it('is kept by Enter in one step of Undo, read as the field in place reads it; the share and the sums follow, and Undo gives all back', () => {
    open(['Budget'])
    const before = undoSteps()
    type(cell('e-Budget-Rent'), '$45')
    expect(amount('e-Budget-Rent')).toBe(30)
    key(cell('e-Budget-Rent'), 'Enter')
    expect(amount('e-Budget-Rent')).toBe(45)
    expect(undoSteps()).toBe(before + 1)
    expect(lines().slice(3)).toEqual(['Goes out', 'Rent [45] 56%', 'Food [10] 13%', 'Savings [25] 31%'])
    expect(sums()).toEqual(['“Budget”: takes in $100, sends on $80. $20 goes no further.'])
    act(() => useDoc.getState().undo())
    expect(amount('e-Budget-Rent')).toBe(30)
    expect(cell('e-Budget-Rent').value).toBe('30')
    expect(sums()).toEqual(['“Budget”: takes in $100, sends on $65. $35 goes no further.'])
  })

  it('is kept on leaving the cell too, and Enter on an amount that was not changed is no step', () => {
    open(['Budget'])
    const before = undoSteps()
    key(cell('e-Budget-Food'), 'Enter')
    type(cell('e-Budget-Food'), '10')
    key(cell('e-Budget-Food'), 'Enter')
    expect(undoSteps()).toBe(before)
    type(cell('e-Budget-Food'), '1.2k')
    leave(cell('e-Budget-Food'))
    expect(amount('e-Budget-Food')).toBe(1200)
    expect(undoSteps()).toBe(before + 1)
  })

  it('that is no amount stays in its cell over its sentence and writes nothing; Escape there gives the old amount back and the options stand', async () => {
    open(['Budget'])
    const [before, held] = [undoSteps(), doc()]
    type(cell('e-Budget-Rent'), 'forty')
    key(cell('e-Budget-Rent'), 'Enter')
    expect(cell('e-Budget-Rent').value).toBe('forty')
    expect(cell('e-Budget-Rent').getAttribute('aria-invalid')).toBe('true')
    const said = sheet()!.querySelector('.sankey-sheet__refusal td')!
    expect(said.textContent).toBe(NO_AMOUNT)
    expect(cell('e-Budget-Rent').getAttribute('aria-describedby')!.split(' ')).toContain(said.id)
    expect([undoSteps(), doc()]).toEqual([before, held])

    key(cell('e-Budget-Rent'), 'Escape')
    await settle()
    expect(dialog()).not.toBeNull()
    expect(cell('e-Budget-Rent').value).toBe('30')
    expect(cell('e-Budget-Rent').hasAttribute('aria-invalid')).toBe(false)
    expect(sheet()!.querySelector('.sankey-sheet__refusal')).toBeNull()
    expect(document.activeElement).toBe(cell('e-Budget-Rent'))
    expect([undoSteps(), doc()]).toEqual([before, held])
  })

  it('that was typed and not kept is given back by Escape, without a step', async () => {
    open(['Budget'])
    const before = undoSteps()
    type(cell('e-Budget-Rent'), '99')
    key(cell('e-Budget-Rent'), 'Escape')
    await settle()
    expect(dialog()).not.toBeNull()
    expect(cell('e-Budget-Rent').value).toBe('30')
    expect([amount('e-Budget-Rent'), undoSteps()]).toEqual([30, before])
  })

  it('goes to the band of its row where two bars wear one name', () => {
    act(() => {
      const twins = inDollars([
        ['Pay', 'a', 60],
        ['Pay', 'b', 40],
      ])
      twins.nodes.a.label = 'Rent'
      twins.nodes.b.label = 'Rent'
      useDoc.getState().setDocument(twins)
    })
    open(['Pay'])
    expect(lines()).toEqual(['Goes out', 'Rent [60] 60%', 'Rent [40] 40%'])
    type(cells()[1], '50')
    key(cells()[1], 'Enter')
    expect([amount('e-Pay-a'), amount('e-Pay-b')]).toEqual([60, 50])
  })
})

describe('the tab "Amounts"', () => {
  it('is not there for a plain shape, for a plain connector, nor for bars of two Sankeys; a bar picked with its band has it, the options being of the bar', () => {
    act(() => {
      const drawing = withSankeyOf(inDollars(), [['Gas', 'Homes', 5]], 'sk2')
      drawing.nodes.plain = createNode({ id: 'plain', layerId: drawing.layers[0].id, x: 0, z: 0, label: 'A box' })
      drawing.edges.line = createEdge({ id: 'line', source: 'plain', target: 'Homes' })
      useDoc.getState().setDocument(drawing)
    })
    open(['Budget'], ['e-Budget-Rent'])
    expect(shown()).toBe(AMOUNTS)
    expect(lines()[0]).toBe('Comes in')
    act(() => useUI.getState().openDialog(null))
    for (const [nodeIds, edgeIds] of [[['plain'], []], [[], ['line']], [['Budget', 'Gas'], []]] as Array<[ID[], ID[]]>) {
      open(nodeIds, edgeIds)
      expect(dialog(), `${nodeIds} ${edgeIds}`).not.toBeNull()
      expect(tabs(), `${nodeIds} ${edgeIds}`).not.toContain(AMOUNTS)
      expect(sheet(), `${nodeIds} ${edgeIds}`).toBeNull()
      act(() => useUI.getState().openDialog(null))
    }
  })

  it('is what an opening shows of a bar and of a band whichever tab was shown last, and a plain shape then opens on the tab last shown of it', () => {
    act(() => {
      const drawing = inDollars()
      drawing.nodes.plain = createNode({ id: 'plain', layerId: drawing.layers[0].id, x: 0, z: 0, label: 'A box' })
      useDoc.getState().setDocument(drawing)
    })
    const tab = (words: string) => [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((each) => each.textContent === words)!
    const close = () => act(() => useUI.getState().openDialog(null))
    open(['plain'])
    act(() => tab('Look').click())
    expect(shown()).toBe('Look')
    close()
    for (const [nodeIds, edgeIds] of [[['Budget'], []], [[], ['e-Salary-Budget']]] as Array<[ID[], ID[]]>) {
      open(nodeIds, edgeIds)
      expect(shown(), `${nodeIds} ${edgeIds}`).toBe(AMOUNTS)
      close()
    }
    open(['plain'])
    expect(shown()).toBe('Look')
    close()
    open(['Budget'])
    act(() => tab('Look').click())
    close()
    open(['Budget'])
    expect(shown()).toBe(AMOUNTS)
  })

  it('is the dialog\'s alone: the right bar shows nothing of it for a bar or for a band', () => {
    const bar = mount(<Inspector />)
    for (const [nodeIds, edgeIds] of [[['Budget'], []], [[], ['e-Salary-Budget']]] as Array<[ID[], ID[]]>) {
      act(() => useUI.getState().select({ nodeIds, edgeIds }))
      expect(bar.querySelector('[data-part~="amounts"]'), `${nodeIds} ${edgeIds}`).toBeNull()
      expect(bar.querySelector('[data-testid="sankey-sheet"]'), `${nodeIds} ${edgeIds}`).toBeNull()
      expect(bar.textContent, `${nodeIds} ${edgeIds}`).not.toContain(AMOUNTS)
    }
  })
})

describe('a bar of as many bands as a Sankey holds', () => {
  beforeEach(() => {
    act(() => useDoc.getState().setDocument(withSankeyOf(createDocument('Full'), Array.from({ length: SANKEY_LIMITS.bands }, (_, at): Link => [`s${at}`, 'All', 1]))))
    // A DOM without layout gives a line no height: each is 28 high, as the stylesheet makes it.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 28))
  })
  const mounted = () => sheet()!.querySelectorAll('tbody tr:not(.sheet-rows__room)').length
  const box = () => sheet()!.querySelector<HTMLElement>('.sheet-rows--long')!
  function scrollTo(line: number): void {
    act(() => {
      box().scrollTop = line * 28
      box().dispatchEvent(new Event('scroll'))
    })
  }

  /** The bands of the mounted rows, by their numbers: the first and the last. */
  const mountedBands = (): string => [cells()[0], cells()[cells().length - 1]].map((one) => one.closest('tr')!.dataset.band).join(' to ')

  it('mounts 40 lines: a few above the first in sight and the rest from it on, to the last line of the sheet; the sums stand under the box', () => {
    open(['All'])
    expect(mounted()).toBe(MOUNTED_MOST)
    expect(cells()).toHaveLength(MOUNTED_MOST - 1)
    expect(mountedBands()).toBe('e-s0-All to e-s38-All')
    // Line 1000 is the first in sight: it is the row of the band 999, under the heading.
    scrollTo(1000)
    expect(mounted()).toBe(MOUNTED_MOST)
    expect(mountedBands()).toBe('e-s989-All to e-s1028-All')
    scrollTo(SANKEY_LIMITS.bands)
    expect(mounted()).toBe(MOUNTED_MOST)
    expect(mountedBands()).toBe('e-s1960-All to e-s1999-All')
    expect(sums()).toEqual(['“All”: takes in 2000.'])
    expect(box().contains(sheet()!.querySelector('.sankey-sheet__sums'))).toBe(false)
  })

  it('mounts 40 rows of the whole Sankey of 2,000 bands too, wherever its 4,000 lines are scrolled to', () => {
    open(['All'])
    choose(WHOLE)
    expect(mounted()).toBe(MOUNTED_MOST)
    expect(cells()).toHaveLength(MOUNTED_MOST / 2)
    scrollTo(2001)
    expect(mounted()).toBe(MOUNTED_MOST)
    scrollTo(2 * SANKEY_LIMITS.bands)
    expect(mounted()).toBe(MOUNTED_MOST)
    expect(sums()).toEqual(['Sankey: 2,001 bars, 2,000 bands, 2000 in all. 2,000 bands are thinner than a line.'])
  })

  it('keeps what was typed into a cell that scrolls out of the mounted lines and back', () => {
    open(['All'])
    type(cell('e-s3-All'), 'forty')
    key(cell('e-s3-All'), 'Enter')
    scrollTo(1000)
    scrollTo(0)
    expect(cell('e-s3-All').value).toBe('forty')
    expect(cell('e-s3-All').getAttribute('aria-invalid')).toBe('true')
  })
})

/** A bakery: what goes into the dough and what comes of it. */
const BAKERY: readonly Link[] = [
  ['Flour', 'Dough', 12],
  ['Water', 'Dough', 8],
  ['Dough', 'Loaves', 11],
  ['Dough', 'Rolls', 6],
  ['Dough', 'Crumbs', 3],
]
/** The band of the row whose amount has the keyboard, or what else has it. */
const keyboardIn = (): string => document.activeElement?.closest('tr')?.getAttribute('data-band') ?? document.activeElement?.getAttribute('aria-label') ?? 'nothing'
const press = (name: string, init?: KeyboardEventInit): void => key(document.activeElement!, name, init)
/** The bands whose amounts the keyboard is in after each of so many presses of a key. */
const walked = (name: string, presses: number): string[] => Array.from({ length: presses }, () => (press(name), keyboardIn()))
const into = (band: ID): void => act(() => cell(band).focus())
/** The bands of the mounted amounts, down the sheet. */
const bands = (): string[] => cells().map((one) => one.closest('tr')!.dataset.band!)
/** The amounts of the rows that Tab stops at, by their bands. */
const stops = (): string[] => cells().filter((one) => one.tabIndex === 0).map((one) => one.closest('tr')!.dataset.band!)

describe('the amounts of a sheet by the keyboard', () => {
  beforeEach(() => act(() => useDoc.getState().setDocument(withSankeyOf(createDocument('Bakery'), BAKERY))))

  it('are walked by Down and Up, amount by amount and over the headings, and the keyboard stays at the last and at the first', () => {
    open(['Dough'])
    const down = bands()
    expect(down).toEqual(['e-Flour-Dough', 'e-Water-Dough', 'e-Dough-Loaves', 'e-Dough-Rolls', 'e-Dough-Crumbs'])
    into(down[0])
    expect(walked('ArrowDown', 5)).toEqual([...down.slice(1), 'e-Dough-Crumbs'])
    expect(walked('ArrowUp', 5)).toEqual([...down.slice(0, -1).reverse(), 'e-Flour-Dough'])
  })

  it('are walked over the heads of the bars in the whole Sankey, and Up and Down in the field of the unit walk nowhere', () => {
    open(['Dough'])
    choose(WHOLE)
    const down = bands()
    expect(sheet()!.querySelectorAll('tr[data-bar]').length).toBeGreaterThan(1)
    into(down[0])
    expect(walked('ArrowDown', down.length)).toEqual([...down.slice(1), down[down.length - 1]])
    act(() => field(UNIT)!.focus())
    expect([...walked('ArrowDown', 1), ...walked('ArrowUp', 1), ...walked('Enter', 1)]).toEqual([UNIT, UNIT, UNIT])
  })

  it('keep a typed amount in one step of Undo when Down or Enter leaves it: the keyboard is in the next amount, and at the last row Enter keeps and stays', () => {
    open(['Dough'])
    const before = undoSteps()
    type(cell('e-Flour-Dough'), '15')
    press('ArrowDown')
    expect([amount('e-Flour-Dough'), undoSteps(), keyboardIn()]).toEqual([15, before + 1, 'e-Water-Dough'])
    type(cell('e-Water-Dough'), '9')
    press('Enter')
    expect([amount('e-Water-Dough'), undoSteps(), keyboardIn()]).toEqual([9, before + 2, 'e-Dough-Loaves'])
    type(cell('e-Dough-Crumbs'), '4')
    press('Enter')
    expect([amount('e-Dough-Crumbs'), undoSteps(), keyboardIn()]).toEqual([4, before + 3, 'e-Dough-Crumbs'])
  })

  it('go one row on by Enter and by an arrow from an amount that was not changed, without a step', () => {
    open(['Dough'])
    const before = undoSteps()
    into('e-Flour-Dough')
    expect([...walked('Enter', 1), ...walked('ArrowDown', 1), ...walked('ArrowUp', 1)]).toEqual(['e-Water-Dough', 'e-Dough-Loaves', 'e-Water-Dough'])
    type(cell('e-Water-Dough'), '8')
    expect(walked('Enter', 1)).toEqual(['e-Dough-Loaves'])
    expect(undoSteps()).toBe(before)
  })

  it('hold the keyboard by Enter in a text that is no amount; Down leaves the text in its cell over its sentence, without a step, and the keyboard goes on', () => {
    open(['Dough'])
    const [before, held] = [undoSteps(), doc()]
    type(cell('e-Flour-Dough'), 'a sack')
    expect(walked('Enter', 1)).toEqual(['e-Flour-Dough'])
    expect(sheet()!.querySelector('.sankey-sheet__refusal td')!.textContent).toBe(NO_AMOUNT)
    act(() => useDoc.getState().undo())
    type(cell('e-Flour-Dough'), 'two sacks')
    expect(walked('ArrowDown', 1)).toEqual(['e-Water-Dough'])
    expect([cell('e-Flour-Dough').value, cell('e-Flour-Dough').getAttribute('aria-invalid')]).toEqual(['two sacks', 'true'])
    expect(sheet()!.querySelector('.sankey-sheet__refusal td')!.textContent).toBe(NO_AMOUNT)
    expect([undoSteps(), doc()]).toEqual([before, held])
  })

  it('are one stop of Tab among the stops of the dialog: before it stands the switch of the sheet, after it what follows the table', () => {
    open(['Dough'])
    expect(stops()).toEqual(['e-Flour-Dough'])
    into('e-Dough-Rolls')
    expect(stops()).toEqual(['e-Dough-Rolls'])
    const all = tabbables(dialog()!)
    const at = all.indexOf(cell('e-Dough-Rolls'))
    const table = sheet()!.querySelector('table')!
    expect(all.filter((one) => table.contains(one))).toEqual([cell('e-Dough-Rolls')])
    expect(reach()!.contains(all[at - 1])).toBe(true)
    expect(all[at + 1]).toBeDefined()
  })

  it('tell a screen reader their rows: the count of the table with the row of the column heads, each row its place, a refusal the place of its row', () => {
    open(['Dough'])
    const table = sheet()!.querySelector('table')!
    expect(table.getAttribute('aria-rowcount')).toBe('8')
    expect([...table.querySelectorAll('tr')].map((row) => row.getAttribute('aria-rowindex'))).toEqual(['1', '2', '3', '4', '5', '6', '7', '8'])
    enter(cell('e-Water-Dough'), 'a jug')
    expect(sheet()!.querySelector('.sankey-sheet__refusal')!.getAttribute('aria-rowindex')).toBe(cell('e-Water-Dough').closest('tr')!.getAttribute('aria-rowindex'))
    expect(table.hasAttribute('role')).toBe(false)
  })
})

describe('the amounts of a bar of as many bands as a Sankey holds, by the keyboard', () => {
  /** A mill that 2,000 farms bring their grain to. */
  beforeEach(() => act(() => useDoc.getState().setDocument(withSankeyOf(createDocument('Mill'), Array.from({ length: SANKEY_LIMITS.bands }, (_, at): Link => [`farm${at}`, 'Mill', 2])))))
  const mounted = () => sheet()!.querySelectorAll('tbody tr:not(.sheet-rows__room)').length
  function scrollTo(line: number): void {
    const box = sheet()!.querySelector<HTMLElement>('.sheet-rows--long')!
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 28))
    act(() => {
      box.scrollTop = line * 28
      box.dispatchEvent(new Event('scroll'))
    })
  }

  it('are walked down and up through the sheet: after 60 presses of Down the keyboard is in the amount of the 61st band, 40 lines being mounted, and 60 presses of Up bring it back', () => {
    open(['Mill'])
    into('e-farm0-Mill')
    expect(walked('ArrowDown', 60).pop()).toBe('e-farm60-Mill')
    expect(mounted()).toBe(MOUNTED_MOST)
    expect(walked('ArrowUp', 60).pop()).toBe('e-farm0-Mill')
    expect(mounted()).toBe(MOUNTED_MOST)
  })

  it('are one stop of Tab, also where the box is scrolled to its middle and the keyboard is outside the rows: the first amount in sight', () => {
    open(['Mill'])
    expect(stops()).toHaveLength(1)
    scrollTo(1000)
    expect(cells()).toHaveLength(MOUNTED_MOST)
    expect(stops()).toEqual(['e-farm999-Mill'])
  })

  it('tell a screen reader 2,002 rows, and of the first band that it is the third', () => {
    open(['Mill'])
    expect(sheet()!.querySelector('table')!.getAttribute('aria-rowcount')).toBe('2002')
    expect(cell('e-farm0-Mill').closest('tr')!.getAttribute('aria-rowindex')).toBe('3')
  })

  describe('after a scroll took the amount with the keyboard off the page', () => {
    /** A quay that 2,000 boats land their catch on. */
    beforeEach(() => act(() => useDoc.getState().setDocument(withSankeyOf(createDocument('Quay'), Array.from({ length: SANKEY_LIMITS.bands }, (_, at): Link => [`boat${at}`, 'Quay', 3])))))

    it('the keyboard is on the table of the rows, and one Tab puts it in the first amount in sight', () => {
      open(['Quay'])
      into('e-boat0-Quay')
      scrollTo(1000)
      expect(document.activeElement).toBe(sheet()!.querySelector('table'))
      expect(mounted()).toBe(MOUNTED_MOST)
      press('Tab')
      expect(keyboardIn()).toBe('e-boat999-Quay')
    })

    it('Shift+Tab instead puts the keyboard on what stands before the table: the field that finds a bar', () => {
      open(['Quay'])
      into('e-boat0-Quay')
      scrollTo(1000)
      press('Tab', { shiftKey: true })
      expect(document.activeElement).toBe(field(FIND))
    })

    it('what was typed in the amount that was left is kept as Tab keeps it, in one step of Undo; a text that is no amount stands over its sentence when its line comes back', () => {
      open(['Quay'])
      const before = undoSteps()
      type(cell('e-boat0-Quay'), '31')
      scrollTo(1000)
      expect([amount('e-boat0-Quay'), undoSteps()]).toEqual([31, before + 1])
      scrollTo(0)
      type(cell('e-boat2-Quay'), 'a net')
      scrollTo(1000)
      scrollTo(0)
      expect(cell('e-boat2-Quay').value).toBe('a net')
      expect(sheet()!.querySelector('.sankey-sheet__refusal td')!.textContent).toBe(NO_AMOUNT)
      expect([amount('e-boat2-Quay'), undoSteps()]).toEqual([3, before + 1])
    })
  })
})
