// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NO_AMOUNT } from '../../commands/defs/sankeyWords'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { patchedSankey, SANKEY_LIMITS, withSankey } from '../../model/sankey'
import { BUDGET, withSankeyOf } from '../../model/testing/sankeys'
import type { Link } from '../../model/testing/sankeys'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { sankeyPickSays } from '../chrome/sankeyPicked'
import { key, leave, mount, prepare, type, undoSteps, unmountAll } from '../factory/build/panel/testkit'
import { Inspector } from '../Inspector'
import { ShapeOptionsDialog } from '../shapeOptions/ShapeOptionsDialog'
import { forgetShapeOptions, openShapeOptions } from '../shapeOptions/store'
import { MOUNTED_MOST } from './rows'
import { AMOUNTS } from './words'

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
  [...sheet()!.querySelectorAll('tbody tr:not(.sankey-sheet__room)')].map((row) => {
    const cell = row.querySelector('input')
    return cell ? `${row.querySelector('th')?.textContent} [${cell.value}] ${row.querySelector('.sankey-sheet__share')?.textContent}` : (row.textContent ?? '')
  })
const sums = (): string[] => [...sheet()!.querySelectorAll('.sankey-sheet__sums')].map((sum) => sum.textContent ?? '')
const cell = (band: ID): HTMLInputElement => sheet()!.querySelector<HTMLInputElement>(`tr[data-band="${band}"] input`)!
const cells = (): HTMLInputElement[] => [...sheet()!.querySelectorAll<HTMLInputElement>('tr[data-band] input')]
/** Lets what a key decided after its field was left be drawn. */
const settle = () => act(async () => {})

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
  it('is not there for a plain shape, for a plain connector, nor for two bars, of one Sankey or of two; a bar picked with its band has it, the options being of the bar', () => {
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
    for (const [nodeIds, edgeIds] of [[['plain'], []], [[], ['line']], [['Budget', 'Gas'], []], [['Budget', 'Rent'], []]] as Array<[ID[], ID[]]>) {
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
  const mounted = () => sheet()!.querySelectorAll('tbody tr:not(.sankey-sheet__room)').length
  const box = () => sheet()!.querySelector<HTMLElement>('.sankey-sheet__box--long')!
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
