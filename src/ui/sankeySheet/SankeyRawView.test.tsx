// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installClipboard } from '../../commands/clipboard'
import { createDocument, createEdge } from '../../model/defaults'
import { patchedSankey, readSankeys, withSankey } from '../../model/sankey'
import { SANKEY_TABLE_LIMITS } from '../../model/sankeyTable'
import { BUDGET, withSankeyOf } from '../../model/testing/sankeys'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { click, key, mount, prepare, type, undoSteps, unmountAll } from '../factory/build/panel/testkit'
import { ShapeOptionsDialog } from '../shapeOptions/ShapeOptionsDialog'
import { forgetShapeOptions, openShapeOptions, OPTIONS } from '../shapeOptions/store'
import { CLOSE_WITHOUT, GO_BACK, notKept } from '../shapeOptions/words'
import { APPLY, NO_RAW_TABLE, NOT_APPLIED, RAW_TABLE, SHOW_AS, SHOWN_AS, START_AGAIN } from './sankeyRawWords'
import { AMOUNTS, FIND, UNIT, WHOLE } from './words'

/*
 * The whole Sankey as one table of text in the dialog of the options, on the real stores: where the switch
 * stands, that typing writes nothing, what the line under the field says, when Apply is dark, that Apply is
 * one step, where the typed text stays, and what a paste does. Every name and amount is made up.
 */

function inDollars(): ArchDocument {
  const doc = withSankeyOf(createDocument('Budget'), BUDGET)
  return withSankey(doc, patchedSankey(doc, 'sk1', { unit: '$' })!)
}

const doc = (): ArchDocument => useDoc.getState().doc
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')
const sheet = () => dialog()?.querySelector<HTMLElement>('[data-testid="sankey-sheet"]') ?? null
const settle = () => act(async () => {})
const radio = (words: string) => [...sheet()!.querySelectorAll('[role="radio"]')].find((one) => one.textContent === words)
const button = (words: string) => [...dialog()!.querySelectorAll('button')].find((one) => one.textContent?.startsWith(words)) as HTMLButtonElement | undefined
const tab = (words: string) => [...dialog()!.querySelectorAll<HTMLElement>('[role="tab"]')].find((one) => one.textContent === words)!
const field = () => sheet()!.querySelector<HTMLTextAreaElement>(`textarea[aria-label="${RAW_TABLE}"]`)!
const said = () => sheet()!.querySelector('[role="status"]')?.textContent
const bands = (): string[] =>
  readSankeys(doc())
    .bandsOf('sk1')
    .map((band) => `${doc().nodes[band.source.nodeId].label} > ${doc().nodes[band.target.nodeId].label} = ${band.value}`)
    .sort()

function open(nodeIds: ID[] = ['Budget']): void {
  act(() => {
    useUI.getState().select({ nodeIds, edgeIds: [] })
    openShapeOptions()
  })
}

/** The options of Budget on the raw table of its whole Sankey. */
function openRaw(): void {
  open()
  click(radio(WHOLE)!)
  click(radio(SHOWN_AS.raw)!)
}

/** A paste in the field with these flavours on the clipboard; answers whether the field laid it itself. */
function paste(plain: string, tagged = ''): boolean {
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', { value: { files: [], items: [], types: [], getData: (kind: string) => (kind === 'text/plain' ? plain : kind === 'text/html' ? tagged : '') } })
  act(() => void field().dispatchEvent(event))
  return event.defaultPrevented
}

/** The whole text of the field marked, as Select all leaves it. */
const markAll = (): void => act(() => field().setSelectionRange(0, field().value.length))

const laidOut = HTMLElement.prototype.getClientRects

beforeEach(() => {
  prepare()
  HTMLElement.prototype.getClientRects = () => [new DOMRect()] as unknown as DOMRectList
  forgetShapeOptions()
  useDoc.getState().setDocument(inDollars())
  useUI.setState({ appMode: 'factory', factoryView: 'build', selection: { nodeIds: [], edgeIds: [] }, editing: null, dialog: null })
  mount(<ShapeOptionsDialog />)
})
afterEach(() => {
  HTMLElement.prototype.getClientRects = laidOut
  vi.restoreAllMocks()
  unmountAll()
})

describe('the switch to the raw table', () => {
  it('stands in "Whole Sankey" alone, on "Rows"', () => {
    open()
    expect(sheet()!.querySelector(`[aria-label="${SHOW_AS}"]`)).toBeNull()
    click(radio(WHOLE)!)
    const shown = [...sheet()!.querySelectorAll(`[aria-label="${SHOW_AS}"] [role="radio"]`)].map((one) => `${one.textContent}${one.getAttribute('aria-checked') === 'true' ? ' (on)' : ''}`)
    expect(shown).toEqual([`${SHOWN_AS.rows} (on)`, SHOWN_AS.raw])
    expect(sheet()!.querySelector('textarea')).toBeNull()
  })

  it('stands over the whole sheet of several bars', () => {
    open(['Budget', 'Rent'])
    expect(radio(SHOWN_AS.raw)).toBeDefined()
  })

  it('shows the whole Sankey as one text in the place of the rows, of the unit and of the field that finds a bar', () => {
    openRaw()
    expect(field().value.split('\n')).toHaveLength(1 + BUDGET.length)
    expect(field().value.split('\n').slice(0, 2)).toEqual(['From, To, Amount', 'Salary, Budget, $80'])
    expect(sheet()!.querySelector('table')).toBeNull()
    expect(sheet()!.querySelector(`input[aria-label="${UNIT}"]`)).toBeNull()
    expect(sheet()!.querySelector(`input[aria-label="${FIND}"]`)).toBeNull()
    expect(said()).toBe(`${BUDGET.length} rows, the same as the Sankey.`)
    expect(button(APPLY)!.disabled).toBe(true)
    expect(button(START_AGAIN)).toBeUndefined()
    expect(field().getAttribute('aria-describedby')).toContain(sheet()!.querySelector('[role="status"]')!.id)
  })

  it('says in the place of the field that a Sankey whose bars share a name fits no table', () => {
    act(() => useDoc.getState().updateNode('Rent', { label: 'Food' }))
    openRaw()
    expect(sheet()!.querySelector('textarea')).toBeNull()
    expect(sheet()!.textContent).toContain(NO_RAW_TABLE)
  })
})

describe('typing in the raw table', () => {
  const typed = (turn: (text: string) => string): void => type(field(), turn(field().value))

  it('writes nothing: the line says what Apply would do, and Apply lights', () => {
    openRaw()
    const before = doc()
    typed((text) => text.replace('Salary, Budget, $80', 'Salary, Budget, $95'))
    expect(doc()).toBe(before)
    expect(undoSteps()).toBe(0)
    expect(said()).toBe(`Reads as ${BUDGET.length} rows. Apply changes 1 amount.`)
    expect(button(APPLY)!.disabled).toBe(false)
    expect(field().getAttribute('aria-invalid')).toBeNull()
  })

  it('says before Apply how many other connectors go with a bar that the table takes away', () => {
    // A plain connector at a bar, which is no band of the Sankey.
    act(() => useDoc.getState().setDocument({ ...doc(), edges: { ...doc().edges, note: createEdge({ id: 'note', source: 'Fun', target: 'Rent' }) } }))
    openRaw()
    typed((text) => text.replace('\nBudget, Fun, $15', ''))
    expect(said()).toBe(`Reads as ${BUDGET.length - 1} rows. Apply takes away 1 bar and 1 band with 1 other connector at it.`)
    click(button(APPLY)!)
    expect(doc().edges.note).toBeUndefined()
  })

  it('names a line that does not read, marks the field and keeps Apply dark; the chord then lays nothing', () => {
    openRaw()
    const before = doc()
    typed((text) => text.replace('Salary, Budget, $80', 'Salary, Budget, lots'))
    expect(said()).toBe('Line 2 does not read: no amount. A row is a from, a to and an amount, like Rent, Bills, 40.')
    expect(field().getAttribute('aria-invalid')).toBe('true')
    expect(button(APPLY)!.disabled).toBe(true)
    key(field(), 'Enter', { ctrlKey: true })
    expect(doc()).toBe(before)
  })

  it('names a new last line whose amount was forgotten, marks the field and keeps Apply dark', () => {
    openRaw()
    typed((text) => `${text}\nPond, Reed`)
    expect(said()).toBe(`Line ${BUDGET.length + 2} does not read: too few cells. A row is a from, a to and an amount, like Rent, Bills, 40.`)
    expect(field().getAttribute('aria-invalid')).toBe('true')
    expect(button(APPLY)!.disabled).toBe(true)
  })

  it('keeps Apply dark past the most rows of a table, and says the bound', () => {
    openRaw()
    type(field(), Array.from({ length: SANKEY_TABLE_LIMITS.rows + 1 }, (_, at) => `Budget, Jar ${at}, 1`).join('\n'))
    expect(said()).toBe('A table is 2,000 rows at the most.')
    expect(button(APPLY)!.disabled).toBe(true)
  })

  it('is laid by Apply in one step that Undo takes back; the field then shows the Sankey and Apply is dark', () => {
    openRaw()
    const before = bands()
    typed((text) => `${text.replace('Salary, Budget, $80', 'Salary, Budget, $95')}\nBudget, Pets, $4`)
    click(button(APPLY)!)
    expect(bands()).toContain('Salary > Budget = 95')
    expect(bands()).toContain('Budget > Pets = 4')
    expect(undoSteps()).toBe(1)
    expect(field().value).toContain('Budget, Pets, $4')
    expect(said()).toBe(`${BUDGET.length + 1} rows, the same as the Sankey.`)
    expect(button(APPLY)!.disabled).toBe(true)
    expect(button(START_AGAIN)).toBeUndefined()
    act(() => useDoc.getState().undo())
    expect(bands()).toEqual(before)
  })

  it.each([
    ['Ctrl', { ctrlKey: true }],
    ['Cmd', { metaKey: true }],
  ])('is laid by %s with Enter in the field; Enter alone is a new line', (_, chord) => {
    openRaw()
    typed((text) => text.replace('Salary, Budget, $80', 'Salary, Budget, $95'))
    key(field(), 'Enter')
    expect(undoSteps()).toBe(0)
    key(field(), 'Enter', chord)
    expect(bands()).toContain('Salary > Budget = 95')
    expect(undoSteps()).toBe(1)
  })

  it('stays in the field over the switch to the rows, over another tab and over closing the options; "Start again" shows the Sankey', async () => {
    openRaw()
    typed((text) => `${text}\nBudget, Pets, $4`)
    const mine = field().value
    click(radio(SHOWN_AS.rows)!)
    expect(sheet()!.querySelector('textarea')).toBeNull()
    click(radio(SHOWN_AS.raw)!)
    expect(field().value).toBe(mine)

    click(tab('Look'))
    click(tab(AMOUNTS))
    click(radio(WHOLE)!)
    click(radio(SHOWN_AS.raw)!)
    expect(field().value).toBe(mine)

    click(button('Done')!)
    await settle()
    expect(useUI.getState().dialog).toBeNull()
    openRaw()
    expect(field().value).toBe(mine)
    expect(said()).toBe(`Reads as ${BUDGET.length + 1} rows. Apply adds 1 bar and 1 band.`)
    expect(undoSteps()).toBe(0)

    click(button(START_AGAIN)!)
    expect(field().value).not.toContain('Pets')
    expect(button(START_AGAIN)).toBeUndefined()
  })

  it('is shown over the table that it was typed over alone: a drawing of the same id whose Sankey reads otherwise shows its own table', async () => {
    openRaw()
    typed((text) => `${text}\nBudget, Pets, $4`)
    const mine = field().value
    click(button('Done')!)
    await settle()
    // The same drawing as an earlier save of its file has it: the same ids, another amount.
    const here = doc()
    act(() => useDoc.getState().setDocument({ ...here, edges: { ...here.edges, 'e-Budget-Rent': { ...here.edges['e-Budget-Rent'], value: 31 } } }))
    openRaw()
    expect(field().value).not.toContain('Pets')
    expect(field().value).toContain('Budget, Rent, $31')
    expect(said()).toBe(`${BUDGET.length} rows, the same as the Sankey.`)
    expect(button(START_AGAIN)).toBeUndefined()
    click(button('Done')!)
    await settle()
    // The drawing that the text was typed in comes back, and its text with it.
    act(() => useDoc.getState().setDocument(here))
    openRaw()
    expect(field().value).toBe(mine)
  })

  it('makes the options ask once before they close over a text that does not read', async () => {
    openRaw()
    typed((text) => `${text}\nBudget, Pets, some`)
    click(button('Done')!)
    await settle()
    expect(useUI.getState().dialog).toBe(OPTIONS)
    expect(dialog()!.querySelector('[data-shape-options="asks"]')?.textContent).toContain(notKept(RAW_TABLE))
    click(button(GO_BACK)!)
    await settle()
    expect(document.activeElement).toBe(field())
    click(button('Done')!)
    await settle()
    click(button(CLOSE_WITHOUT)!)
    await settle()
    expect(useUI.getState().dialog).toBeNull()
    expect(undoSteps()).toBe(0)
    // What was closed without is gone: the field shows the Sankey at the next opening.
    openRaw()
    expect(field().value).not.toContain('Pets')
    expect(button(START_AGAIN)).toBeUndefined()
  })
})

describe('Apply at the edges', () => {
  it.each([APPLY, START_AGAIN])('leaves the keyboard in the field after "%s" was pressed: the button goes dark or goes away', (words) => {
    openRaw()
    type(field(), `${field().value}\nBudget, Pets, $4`)
    act(() => button(words)!.focus())
    click(button(words)!)
    expect(document.activeElement).toBe(field())
  })

  it('picks the bars of the Sankey where the bar that the options are about went with the table; the options close', async () => {
    openRaw()
    type(field(), 'Alpha, Beta, 1\nAlpha, Gamma, 2')
    click(button(APPLY)!)
    await settle()
    expect(bands()).toEqual(['Alpha > Beta = 1', 'Alpha > Gamma = 2'])
    expect(undoSteps()).toBe(1)
    expect(useUI.getState().dialog).toBeNull()
    const picked = useUI.getState().selection.nodeIds.map((id) => doc().nodes[id]?.label).sort()
    expect(picked).toEqual(['Alpha', 'Beta', 'Gamma'])
  })

  it('says that a bar is locked where the Sankey has one, and changes nothing', async () => {
    const drawing = structuredClone(doc())
    drawing.nodes.Rent.locked = true
    act(() => useDoc.getState().setDocument(drawing))
    openRaw()
    const before = doc()
    type(field(), field().value.replace('80', '95'))
    click(button(APPLY)!)
    await settle()
    expect(said()).toBe('This Sankey has a locked bar. Unlock it to apply this table.')
    expect(doc()).toBe(before)
    expect(undoSteps()).toBe(0)
    expect(field().value).toContain('95')
  })

  it('says that the drawing has no room where it takes none of a table, and changes nothing', async () => {
    openRaw()
    const before = doc()
    type(field(), Array.from({ length: SANKEY_TABLE_LIMITS.rows }, (_, at) => `Source ${at}, Sink ${at}, 1`).join('\n'))
    expect(said()).toBe('Reads as 2,000 rows. Apply adds 4,000 bars and 2,000 bands and takes away 9 bars and 8 bands.')
    click(button(APPLY)!)
    await settle()
    expect(said()).toBe(NOT_APPLIED)
    expect(doc()).toBe(before)
    expect(undoSteps()).toBe(0)
    expect(field().value).toContain('Source 1999, Sink 1999, 1')
  })
})

describe('a paste into the raw table', () => {
  it('lays a table of a sheet, cells between tabs, as rows of the field: over the whole text with its heading', () => {
    openRaw()
    markAll()
    expect(paste('Wages\tBudget\t10\nBudget\tRent\t10')).toBe(true)
    expect(field().value).toBe('From, To, Amount\nWages, Budget, 10\nBudget, Rent, 10')
    expect(undoSteps()).toBe(0)
    expect(said()).toMatch(/^Reads as 2 rows\. Apply /)
  })

  it('lays the rows under the rows that stand, without a second heading', () => {
    openRaw()
    const before = field().value
    act(() => field().setSelectionRange(before.length, before.length))
    expect(paste('From\tTo\tAmount\nBudget\tPets\t4\nBudget\tToys\t2')).toBe(true)
    expect(field().value).toBe(`${before}\nBudget, Pets, 4\nBudget, Toys, 2`)
    expect(said()).toBe(`Reads as ${BUDGET.length + 2} rows. Apply adds 2 bars and 2 bands.`)
  })

  it('reads the tagged cells of a clipboard whose plain text is no table', () => {
    openRaw()
    markAll()
    const cells = '<table><tr><th>From</th><th>To</th><th>Amount</th></tr><tr><td>Wages</td><td>Budget</td><td>10</td></tr><tr><td>Budget</td><td>Rent</td><td>10</td></tr></table>'
    expect(paste('Wages Budget 10 Budget Rent 10', cells)).toBe(true)
    expect(field().value).toBe('From, To, Amount\nWages, Budget, 10\nBudget, Rent, 10')
  })

  it('leaves a text that does not read whole as a table to the browser, which pastes it as it is', () => {
    openRaw()
    markAll()
    expect(paste('Wages, Budget, 10\nBudget, Rent, lots')).toBe(false)
    expect(paste('Wages, Budget, 10\nBudget, Rent, 10\nTotal, , 20')).toBe(false)
  })

  it('lays nothing on the drawing: the stage does not take a paste that is in the field', () => {
    const uninstall = installClipboard()
    try {
      openRaw()
      const before = doc()
      markAll()
      paste('Wages\tBudget\t10\nBudget\tRent\t10')
      paste('Wages, Budget, 10\nBudget, Rent, lots')
      expect(doc()).toBe(before)
      expect(undoSteps()).toBe(0)
    } finally {
      uninstall()
    }
  })
})
