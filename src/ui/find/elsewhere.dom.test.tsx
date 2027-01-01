// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { ui } from '../../commands/defs/testkit'
import { ELSEWHERE } from '../../commands/palette/onDrawing'
import { recentCommandIds } from '../../commands/palette/recent'
import { ALL_LISTS_HERE, allOfThemHere, GO_TO, IN_OTHER_DRAWINGS, INSIDE_SHAPES, SHOW_ALL } from '../../find/words'
import { conceptById, createNode } from '../../model/defaults'
import { trailOf } from '../../model/diagrams'
import { serializeDocument } from '../../model/validate'
import { openDiagramOf } from '../../scene/diagramTransition'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { CommandPalette } from '../CommandPalette'
import { atRest, freshPage } from '../visited/testkit'
import { reachOf } from './drawingItems'
import { itemsFound } from './useItemsFound'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/**
 * What is in the document's other drawings, in the list of commands as it is drawn: the app's own commands on
 * the places' small document (../visited/testkit.ts): “Client” (a), “Route” (b) and “Store” (c) on the top
 * drawing, and ONE diagram inside, “Inside Client”, which a and c both open: it holds “Guardrail” (x) and
 * “Evaluator” (y).
 */

let host: HTMLDivElement
let root: Root

beforeAll(() => registerAllCommands())

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  freshPage()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<CommandPalette />))
})

afterEach(() => {
  act(() => useUI.getState().openDialog(null))
  act(() => root.unmount())
  host.remove()
})

const field = () => document.querySelector<HTMLInputElement>('.palette [role="combobox"]')!

/** Opens the list and types into it. */
function type(text: string): void {
  act(() => useUI.getState().openDialog('palette'))
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  act(() => {
    set.call(field(), text)
    field().dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const key = (name: string): void => act(() => void field().dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true })))

/** The rows of the list from its top, each as what it is and its words: a heading, an item, a command. */
const rows = (): string[] =>
  [...document.querySelectorAll<HTMLElement>('.palette__rows > *')].map((row) => {
    const is = row.hasAttribute('data-heading') ? 'heading' : row.hasAttribute('data-item') ? 'item' : 'command'
    return `${is}: ${is === 'command' ? row.getAttribute('data-command') : row.textContent}`
  })
const inHand = () => document.querySelector<HTMLElement>('.palette [role="option"][aria-selected="true"]')
/** Presses Down until the row of that item is in hand: it stands under the commands that say the typed word. */
const downTo = (item: string): void => {
  while (inHand()?.getAttribute('data-item') !== item) key('ArrowDown')
}
const foot = () => document.querySelector('.palette__count')?.textContent ?? ''
const doc = () => useDoc.getState().doc
const way = () => trailOf(doc()).map((frame) => frame.viaNodeId)
/** What a going must leave as it was: the document as a file holds it, to the byte; the length of Undo's list; the keeping mark. */
const written = () => ({ drawing: serializeDocument(doc()), undo: useDoc.getState().past.length, dirty: useDoc.getState().dirty })
const GUARDRAIL = `item: Guardrailin Inside Client · Rounded box${GO_TO}`

describe('a shape of a diagram inside a shape, in the list of commands of the top drawing', () => {
  it('is listed under “Inside shapes”, straight under the commands that say the typed word, saying which drawing it is in; the first command stays in hand and the foot counts both', () => {
    type('guardrail')
    const listed = rows()
    const at = listed.indexOf(`heading: ${INSIDE_SHAPES}`)
    expect(at).toBeGreaterThan(0)
    // A command says the word by its id or, where it places a shape, by the words that find that shape.
    const says = (row: string): boolean => /guardrail/.test(`${row} ${conceptById(row.replace('command: insert.concept.', ''))?.words ?? ''}`)
    expect(listed.slice(0, at).filter((row) => !row.startsWith('command: ') || !says(row))).toEqual([])
    expect(listed.slice(at + 1).filter((row) => /guardrail/.test(row) || row === GUARDRAIL)).toEqual([GUARDRAIL])
    expect(listed[at + 1]).toBe(GUARDRAIL)
    expect(document.querySelector(`[data-heading="${ELSEWHERE}"]`)?.textContent).toBe(INSIDE_SHAPES)
    expect(inHand()?.hasAttribute('data-command')).toBe(true)
    expect(foot()).toMatch(/^\d+ commands?, 1 inside a shape$/)
    expect(document.querySelector('[data-item="x"]')?.getAttribute('aria-label')).toBe('Guardrail, Rounded box, in Inside Client')
  })

  it('is reached by Down; Return opens its diagram through the first shape that holds it, lights the shape alone, and writes nothing', async () => {
    const before = written()
    type('guardrail')
    downTo('x')
    expect(inHand()?.getAttribute('data-item')).toBe('x')
    expect(ui().hoveredNodeId, 'a shape that is not on the stage wears no ring').toBeNull()
    key('Enter')
    await act(atRest)
    expect([ui().dialog, way(), ui().selection.nodeIds]).toEqual([null, ['a'], ['x']])
    expect(written()).toEqual(before)
  })

  it('is entered through the selected shape where that one holds the diagram', async () => {
    act(() => useUI.getState().select({ nodeIds: ['c'], edgeIds: [] }))
    type('guardrail')
    downTo('x')
    key('Enter')
    await act(atRest)
    expect([way(), ui().selection.nodeIds]).toEqual([['c'], ['x']])
  })

  it('is the first row where no command and nothing on the open drawing is found: “find” before its name asks for the name', () => {
    const { doc } = useDoc.getState()
    expect(itemsFound(doc, reachOf(doc), 'find evaluator')).toMatchObject({ rows: [], total: 0, name: 'evaluator', afterGoing: true, elsewhere: { total: 1, fromInside: false } })
  })

  it('is found by its name with a slip in it where the document holds nothing as it was typed, on the open drawing or in another', () => {
    const { doc } = useDoc.getState()
    const names = (typed: string) => {
      const { rows, elsewhere } = itemsFound(useDoc.getState().doc, reachOf(doc), typed)
      return [rows.map((row) => row.says.name), elsewhere?.rows.map((row) => row.says.name)]
    }
    expect(names('gaurdrail')).toEqual([[], ['Guardrail']])
    useDoc.getState().addNode({ id: 'z', layerId: doc.layers[0].id, x: 4000, z: 4000, label: 'Guardrall' })
    expect(names('guardrail'), 'typed right it is that name alone').toEqual([[], ['Guardrail']])
    expect(names('guardrxil')).toEqual([[], ['Guardrail']])
    expect(names('guardraxl')).toEqual([['Guardrall'], ['Guardrail']])
  })

  it('is not listed in front of a room, where nothing is highlighted', () => {
    act(() => useUI.setState({ presenting: true }))
    type('guardrail')
    expect(document.querySelector('[data-item]')).toBeNull()
    expect(document.querySelector(`[data-heading="${ELSEWHERE}"]`)).toBeNull()
  })
})

describe('a shape of the drawing above, in the list of commands of a diagram inside', () => {
  beforeEach(async () => {
    await act(async () => {
      await openDiagramOf('c', { create: false })
      await atRest()
    })
  })

  it('is listed under “In other drawings” by the name of its drawing, after what the open diagram holds; Return goes back up to it and writes nothing', async () => {
    const before = written()
    type('route')
    // The list draws the rows near the one in hand: the row stands under every command that says “route”.
    downTo('b')
    const listed = rows()
    const at = listed.indexOf(`heading: ${IN_OTHER_DRAWINGS}`)
    expect(at).toBeGreaterThan(0)
    expect(listed[at + 1]).toBe(`item: Routein ${doc().name} · Diamond · Base${GO_TO}`)
    expect(foot()).toMatch(/^\d+ commands?, 1 in another drawing$/)
    key('Enter')
    await act(atRest)
    expect([way(), ui().selection.nodeIds]).toEqual([[], ['b']])
    expect(written()).toEqual(before)
  })

  it('lists what the open diagram holds under “On this drawing”, not a second time among the others', () => {
    type('guardrail')
    expect(document.querySelectorAll('[data-item="x"]')).toHaveLength(1)
    expect(document.querySelector(`[data-heading="${ELSEWHERE}"]`)).toBeNull()
  })
})

describe('the last row under “Inside shapes” where more are found than the three listed', () => {
  /** Lays so many shapes called “Quokka 1”, “Quokka 2”… side by side: into the diagram inside, or onto the top drawing. */
  function quokkas(count: number, onTop = false): void {
    const { doc } = useDoc.getState()
    const [id, inside] = Object.entries(doc.diagrams!)[0]
    const made = Array.from({ length: count }, (_, at) => createNode({ layerId: onTop ? doc.layers[0].id : inside.groundLayerId, label: `Quokka ${at + 1}`, x: 4000 + at * 300, z: 4000 }))
    const more = Object.fromEntries(made.map((node) => [node.id, node]))
    const next = onTop ? { ...doc, nodes: { ...doc.nodes, ...more } } : { ...doc, diagrams: { ...doc.diagrams, [id]: { ...inside, nodes: { ...inside.nodes, ...more } } } }
    act(() => useDoc.setState({ doc: next }))
  }
  const heading = () => document.querySelector(`[data-heading="${ELSEWHERE}"]`)?.textContent
  /** The names of the finds on the page, from the top. */
  const finds = (): string[] => [...document.querySelectorAll('[data-item]:not([data-item^="all"]) .palette__title')].map((title) => title.textContent ?? '')
  const theRow = () => document.querySelector<HTMLElement>('[data-item="all-here"]')
  /** Presses Down until that row is in hand: a few presses at the most, so that a list without the row ends the walk. */
  const downToTheRow = (): void => {
    for (let presses = 0; presses < 12 && inHand() !== theRow(); presses++) key('ArrowDown')
    expect(inHand()?.getAttribute('data-item')).toBe('all-here')
  }
  const about = () => document.querySelector('.palette__about')?.textContent
  const enterSays = () => document.querySelectorAll('.palette__legend')[1]?.textContent
  /** What the row must leave as it was: the drawing, Undo's list, the keeping mark, where one stands, what is selected and the commands noted as used. */
  const untouched = () => ({ ...written(), way: way(), selected: ui().selection.nodeIds, used: [...recentCommandIds()] })

  it('says how many were found, in the colour of the finds; in hand, the line under the list says what it does and the foot what Return does', () => {
    quokkas(5)
    type('quokka')
    expect([heading(), finds().length, theRow()?.textContent, foot()]).toEqual([`${INSIDE_SHAPES}: 3 of 5`, 3, allOfThemHere(5), '0 commands, 5 inside shapes'])
    expect(theRow()?.classList.contains('find-row--all')).toBe(true)
    expect(rows().at(-1)).toBe(`item: ${allOfThemHere(5)}`)
    expect(enterSays()).toContain(GO_TO)
    downToTheRow()
    expect([about(), enterSays()?.endsWith(SHOW_ALL)]).toEqual([ALL_LISTS_HERE, true])
  })

  it('Return on it lists every one in the same list, which stays open with what was typed: the three stand first, the fourth is in hand, the heading has no count, and nothing is written, gone to or noted as used', () => {
    quokkas(5)
    const before = untouched()
    type('quokka')
    const three = finds()
    downToTheRow()
    key('Enter')
    expect([ui().dialog, field().value, heading(), theRow(), foot()]).toEqual(['palette', 'quokka', INSIDE_SHAPES, null, '0 commands, 5 inside shapes'])
    expect(finds()).toHaveLength(5)
    expect(finds().slice(0, 3)).toEqual(three)
    expect(inHand()?.querySelector('.palette__title')?.textContent).toBe(finds()[3])
    expect(untouched()).toEqual(before)
    // Down walks on through them, and Return goes to the one in hand, as from any find.
    key('ArrowDown')
    expect(inHand()?.querySelector('.palette__title')?.textContent).toBe(finds()[4])
  })

  it('a press on it lists them alike', () => {
    quokkas(5)
    type('quokka')
    act(() => theRow()!.click())
    expect([ui().dialog, heading(), finds().length, theRow(), inHand()?.querySelector('.palette__title')?.textContent]).toEqual(['palette', INSIDE_SHAPES, 5, null, finds()[3]])
  })

  it('lasts as long as the typing: a letter less gives three and the row again, and so does a list that is opened again', () => {
    quokkas(5)
    type('quokka')
    downToTheRow()
    key('Enter')
    type('quokk')
    expect([heading(), finds().length, theRow()?.textContent]).toEqual([`${INSIDE_SHAPES}: 3 of 5`, 3, allOfThemHere(5)])
    downToTheRow()
    key('Enter')
    expect(finds()).toHaveLength(5)
    act(() => useUI.getState().openDialog(null))
    type('quokk')
    expect([finds().length, theRow()?.textContent]).toEqual([3, allOfThemHere(5)])
  })

  it('stays opened while the drawing changes under it', () => {
    quokkas(5)
    type('quokka')
    downToTheRow()
    key('Enter')
    quokkas(1)
    expect([heading(), finds().length, theRow()]).toEqual([INSIDE_SHAPES, 6, null])
  })

  it('does not stand where three or fewer are found', () => {
    quokkas(3)
    type('quokka')
    expect([heading(), finds().length, theRow()]).toEqual([INSIDE_SHAPES, 3, null])
  })

  it('stands under “In other drawings” alike, from a diagram inside', async () => {
    quokkas(4, true)
    await act(async () => {
      await openDiagramOf('c', { create: false })
      await atRest()
    })
    type('quokka')
    expect([heading(), finds().length, theRow()?.textContent]).toEqual([`${IN_OTHER_DRAWINGS}: 3 of 4`, 3, allOfThemHere(4)])
    downToTheRow()
    key('Enter')
    expect([heading(), finds().length, theRow()]).toEqual([IN_OTHER_DRAWINGS, 4, null])
  })

  it('opened on some hundreds of finds, puts on the page only the rows near what is in sight', () => {
    quokkas(300)
    type('quokka')
    downToTheRow()
    key('Enter')
    expect([heading(), theRow(), foot()]).toEqual([INSIDE_SHAPES, null, '0 commands, 300 inside shapes'])
    expect(finds().length).toBeGreaterThan(3)
    expect(finds().length).toBeLessThan(40)
  })
})
