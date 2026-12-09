// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { registerInspectorSections } from '../factory/slots'
import { CONNECTOR_PART } from '../inspector/connectorParts'
import type { ConnectorSelection } from '../inspector/connectorParts'
import { PART } from '../inspector/partNames'
import type { PartSelection } from '../inspector/shapeParts'
import { useOpenPart } from './openPart'
import { PartWord } from './PartWord'

/*
 * A word of the tool line that opens one part of what a shape has, or of what a connector has, in a panel above the word (./PartWord.tsx):
 * that the panel is the house's own mount of that part and nothing beside it, where the keyboard goes as it
 * opens and where it goes back, and what the word says. The word stands in a holder that keeps which panel is
 * open (./openPart.ts), as the holder of the pressed thing's words does (./PressedTools.tsx). In a page without layout, with the real list of parts
 * and the real registry of the views' fields. A file of this folder imports no file of a view
 * (./firstPaint.test.ts), so the fields that the registry hands over here are a stand-in that wears the Build
 * view's marks; that view's own rows in the panel, and a number set in one, are the browser cases'
 * (e2e/lean-pressed.spec.ts).
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const WORD = 'What it does'
/** The row “At once” as the Build view names it: its run property, then the kind of its field. */
const AT_ONCE = 'workers:count'
const FIRST = '[data-build-row^="workers:"]'

/** The rows that the stand-in draws, by their names; and what the registry handed it, drawing by drawing. */
let rows: readonly string[]
let handed: Array<{ nodeIds: readonly ID[]; only?: string }>

/** In place of the Build view's fields of shapes: a control over the rows, then one field a row, under the view's own marks. */
function RunRows({ nodeIds, only }: { nodeIds: readonly ID[]; only?: 'run' | 'about' }) {
  handed.push({ nodeIds, only })
  return (
    <div data-build-run="">
      <button type="button">Its team</button>
      {rows.map((row) => (
        <label key={row} data-build-row={row}>
          {row}
          <input aria-label={row} defaultValue="1" />
        </label>
      ))}
    </div>
  )
}

/** Two shapes, and a connector each way between them. */
function drawing(): ArchDocument {
  const doc = createDocument('A part above its word')
  const layerId = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', layerId, kind: 'box', label: 'Alpha' })
  doc.nodes.b = createNode({ id: 'b', layerId, kind: 'box', x: 300, label: 'Beta' })
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
  doc.edges.ba = createEdge({ id: 'ba', source: 'b', target: 'a' })
  return doc
}

let page: { host: HTMLDivElement; root: Root }
let takeBack: Array<() => void>

/** The selection of one shape as the page Properties hands it to the list of parts, in AI factory. */
const pressed = (id: ID): PartSelection => ({ nodes: [useDoc.getState().doc.nodes[id]], ids: [id], factory: true, together: false })
/** The word in its holder, for the shape `id`; `first`: where the keyboard is to go as its panel opens, where a place is named; `says`: what it says at a rest of the pointer, where it is handed anything to say. */
function Held({ id, first, says }: { id: ID; first?: string; says?: string }) {
  const selection = pressed(id)
  return <PartWord word={WORD} says={says} part={PART.run} selection={selection} panels={useOpenPart(selection, [PART.run])} first={first} />
}
const draw = (id: ID = 'a', place: { first?: string; says?: string } = { first: FIRST }) => act(() => page.root.render(<Held id={id} {...place} />))
const WORD_OF_CONNECTORS = 'What it is'
/** The selection of connectors as the page Properties hands it to the list of a connector's parts, in AI factory. */
const joined = (ids: ID[]): ConnectorSelection => ({ edges: ids.map((id) => useDoc.getState().doc.edges[id]), ids, factory: true, together: false })
/** A word in its holder that opens the part of a run of the connectors `ids`. */
function HeldOfConnectors({ ids }: { ids: ID[] }) {
  const connectors = joined(ids)
  return <PartWord word={WORD_OF_CONNECTORS} part={CONNECTOR_PART.run} connectors={connectors} panels={useOpenPart(connectors, [CONNECTOR_PART.run])} />
}
const drawConnectors = (...ids: ID[]) => act(() => page.root.render(<HeldOfConnectors ids={ids} />))
const word = () => page.host.querySelector<HTMLButtonElement>('button')!
const panel = () => document.querySelector<HTMLElement>('.lean-part')
const field = (row: string) => panel()!.querySelector<HTMLInputElement>(`[data-build-row="${row}"] input`)
const press = (on: Element) => act(() => void on.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
const key = (name: string) => act(() => void document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })))
const theViewBrings = (Shape: typeof RunRows) => act(() => void takeBack.push(registerInspectorSections({ Shape })))

beforeEach(() => {
  rows = ['by:choice', AT_ONCE, 'takes:time']
  handed = []
  takeBack = []
  useDoc.getState().setDocument(drawing())
  countWhatIsInThePageAsOnScreen()
  page = placeInPage()
})

afterEach(() => {
  takeOutOfPage(page)
  for (const back of takeBack) back()
  vi.restoreAllMocks()
})

describe('a word of the tool line that opens a part of what a shape has', () => {
  it('a word that opens a part mounts that part by the house’s one way and holds no field of its own: the panel’s rows are the part’s, under their names, for the shape that is pressed', () => {
    theViewBrings(RunRows)
    draw('b')
    expect([panel(), word().getAttribute('aria-haspopup'), word().getAttribute('aria-expanded')]).toEqual([null, 'dialog', 'false'])
    press(word())
    expect([panel()!.getAttribute('role'), panel()!.getAttribute('aria-label'), word().getAttribute('aria-expanded')]).toEqual(['dialog', WORD, 'true'])
    // The part as the list of parts mounts it: its fields inside the element that names the part, handed the pressed shape and the rows of a run alone.
    const part = panel()!.querySelector<HTMLElement>(`[data-part="${PART.run}"]`)!
    expect([...part.querySelectorAll<HTMLElement>('[data-build-row]')].map((row) => row.dataset.buildRow)).toEqual(rows)
    expect(handed.at(-1)).toEqual({ nodeIds: ['b'], only: 'run' })
    // Nothing beside it: every control and every letter of the panel is the part's.
    expect([...panel()!.querySelectorAll('button, input, select, textarea, label, [tabindex="0"]')].filter((control) => !part.contains(control))).toEqual([])
    expect(panel()!.textContent).toBe(part.textContent)
  })

  it('a word that opens a part of what a connector has mounts that part by the house’s one way for connectors and holds no field of its own: the panel’s rows are the part’s, for the connectors that are pressed, the keyboard in the first; another connector pressed closes it; several are handed together', () => {
    /** In place of the Build view's fields of connectors: which connectors the registry handed it, drawing by drawing. */
    const lines: Array<readonly ID[]> = []
    act(
      () =>
        void takeBack.push(
          registerInspectorSections({
            Connector: ({ edgeIds }) => {
              lines.push(edgeIds)
              return (
                <div data-build-run="">
                  <input aria-label="This is" />
                </div>
              )
            },
          }),
        ),
    )
    drawConnectors('ab')
    press(word())
    expect([panel()!.getAttribute('role'), panel()!.getAttribute('aria-label'), word().getAttribute('aria-expanded')]).toEqual(['dialog', WORD_OF_CONNECTORS, 'true'])
    // The part as the list of a connector's parts mounts it: its fields inside the element that names the part, handed the pressed connector.
    const part = panel()!.querySelector<HTMLElement>(`[data-part="${CONNECTOR_PART.run}"]`)!
    expect([lines.at(-1), part.querySelector('input') === document.activeElement, part.parentElement!.className]).toEqual([['ab'], true, 'lean-part__body insp-parts'])
    expect([...panel()!.querySelectorAll('button, input, select, textarea, label, [tabindex="0"]')].filter((control) => !part.contains(control))).toEqual([])
    expect(panel()!.textContent).toBe(part.textContent)
    // It was opened for the connector that was pressed then: the word stands closed for the next, and for several.
    drawConnectors('ba')
    expect([panel(), word().getAttribute('aria-expanded')]).toEqual([null, 'false'])
    drawConnectors('ab', 'ba')
    expect(panel()).toBeNull()
    press(word())
    expect(lines.at(-1)).toEqual(['ab', 'ba'])
  })

  it('as it opens the keyboard stands in At once where the part has that row, else in the part’s first control; Return in a field leaves the panel open and the keyboard in the field; Esc closes it and the keyboard is the drawing’s', () => {
    theViewBrings(RunRows)
    draw()
    press(word())
    expect(document.activeElement).toBe(field(AT_ONCE))
    key('Enter')
    expect([panel() !== null, document.activeElement === field(AT_ONCE)]).toEqual([true, true])
    key('Escape')
    expect([panel(), document.activeElement === document.body, word().getAttribute('aria-expanded')]).toEqual([null, true, 'false'])
    // A part without that row, and a word that names no place: the part's first control.
    rows = ['by:choice', 'takes:time']
    press(word())
    expect(document.activeElement?.textContent).toBe('Its team')
    key('Escape')
    rows = ['by:choice', AT_ONCE]
    draw('a', {})
    press(word())
    expect(document.activeElement?.textContent).toBe('Its team')
    key('Escape')
    // Opened from the keyboard, Esc gives the keyboard back to the word, as the kit's panels do.
    act(() => word().focus())
    press(word())
    key('Escape')
    expect([panel(), document.activeElement === word()]).toEqual([null, true])
  })

  it('at a rest of the pointer the word says what it is handed to say, and nothing where it is handed nothing; on it stands What it does; it wears the class of the pressed thing’s words and not the class of the line’s tools', () => {
    draw('a', { says: 'What its panel holds' })
    expect(word().title).toBe('What its panel holds')
    draw()
    expect([word().getAttribute('title'), word().querySelector('.k-btn__label')?.textContent]).toEqual([null, WORD])
    expect([word().classList.contains('lean-pressed__button'), word().classList.contains('lean-tools__button'), word().querySelector('kbd')]).toEqual([true, false, null])
    // And the mark of a word that opens something above the line, where the others do their deed at once.
    expect(word().classList.contains('lean-pressed__opens')).toBe(true)
    expect(word().className).toMatch(/\bk-btn\b.*\bk-btn--default\b/)
  })

  it('the panel closes when another thing is pressed: it was opened for the shape that was pressed then, and the word stands closed for the next', () => {
    theViewBrings(RunRows)
    draw('a')
    press(word())
    expect(panel()).not.toBeNull()
    draw('b')
    expect([panel(), word().getAttribute('aria-expanded')]).toEqual([null, 'false'])
    // Not open again by itself when the first shape is pressed anew.
    draw('a')
    expect(panel()).toBeNull()
    press(word())
    expect(handed.at(-1)).toEqual({ nodeIds: ['a'], only: 'run' })
  })

  it('until the Build view has brought its fields the panel holds nothing and does not throw, and the keyboard goes into them as they come; a part that throws is caught by the part’s own boundary and the word stands on (a guard)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    draw()
    press(word())
    expect([panel()!.textContent, panel()!.querySelector('button, input'), panel()!.contains(document.activeElement)]).toEqual(['', null, true])
    await act(async () => void takeBack.push(registerInspectorSections({ Shape: RunRows })))
    expect(document.activeElement).toBe(field(AT_ONCE))
    key('Escape')
    // The fields throw as they are drawn: the list's own boundary round them says so inside the panel, and the word is as it was.
    theViewBrings(() => {
      throw new Error('the fields of a run failed')
    })
    press(word())
    expect([panel()!.querySelector('.boundary-error') !== null, panel()!.querySelector('[data-build-run]'), word().isConnected, word().querySelector('.k-btn__label')?.textContent]).toEqual([true, null, true, WORD])
  })
})
