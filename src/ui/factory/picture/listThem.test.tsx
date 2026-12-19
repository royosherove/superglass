// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useRun } from '../../../factory'
import { gapsDoc } from '../../../factory/advice/testkit'
import { createDocument, createNode } from '../../../model/defaults'
import { factoryOf } from '../../../model/factory'
import type { ArchDocument } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { applyFix } from '../build/actions'
import { BuildDock } from '../build/dock/BuildDock'
import '../build/index'

/*
 * "List them" in Build's dock, on the real stores and with the list as Build hands it to the runtime: on a
 * drawing that is marked as not meant to run as a factory, the line that says how many findings are not listed
 * carries a button, a press lists them, and they stay listed until another drawing is opened.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// jsdom lays nothing out and so scrolls nothing.
Element.prototype.scrollIntoView ??= () => {}

let host: HTMLDivElement
let root: Root

/** The drawing with the mark: its findings about running it rest. */
function marked(doc: ArchDocument, id?: string): ArchDocument {
  doc.factory = { ...factoryOf(doc), picture: true }
  if (id !== undefined) doc.id = id
  return doc
}

/** A marked drawing of one box: nothing starts work, and that is its one finding. */
function oneBox(): ArchDocument {
  const doc = createDocument('One box')
  doc.nodes.box = createNode({ id: 'box', kind: 'box', layerId: doc.layers[0].id, x: 0, z: 0, label: 'A box' })
  return marked(doc)
}

const open = (doc: ArchDocument) => act(() => useDoc.getState().setDocument(doc))
/** The ids of the rows the dock lists and the strip counts. */
const listed = (): string[] => useRun.getState().advice.map((row) => row.id)
/** What the dock says, as one text. */
const said = (): string => host.textContent ?? ''
const line = () => host.querySelector<HTMLElement>('[data-testid="build-dock-rest"]')
const button = () => host.querySelector<HTMLButtonElement>('[data-testid="build-dock-list"]')
const press = () => act(() => button()!.click())

beforeEach(() => {
  useUI.setState({ appMode: 'factory', factoryView: 'build', scenarioId: null, toasts: [], selection: { nodeIds: [], edgeIds: [] }, findingsListedOf: null })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<BuildDock />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  useUI.setState({ findingsListedOf: null, toasts: [] })
})

describe('the line of the dock that says how many findings are not listed', () => {
  it('carries a button "List them" that Tab reaches, named for a reader of the screen with what it lists', () => {
    const whole = gapsDoc()
    open(whole)
    const every = listed().length
    open(marked(gapsDoc()))
    const resting = every - listed().length
    expect(resting).toBeGreaterThan(1)
    expect(line()?.textContent).toBe(`${resting} findings about running this drawing are not listed.List them`)
    expect(button()?.textContent).toBe('List them')
    expect(button()?.getAttribute('aria-label')).toBe(`List them: ${resting} findings about running this drawing`)
    // The list takes its own buttons out of Tab and answers Enter itself: this one stands before the list.
    expect(button()?.closest('[data-build-fixlist]')).toBeNull()
    expect(button()?.tabIndex).toBe(0)
  })

  it('lists every finding at a press, in the order of a drawing without the mark, and says the line no more', () => {
    open(gapsDoc())
    const every = listed()
    open(marked(gapsDoc()))
    expect(listed().length).toBeLessThan(every.length)
    press()
    expect(listed()).toEqual(every)
    expect(line()).toBeNull()
    expect(host.querySelector('[data-testid="build-dock-count"]')?.textContent).toBe(String(useRun.getState().advice.filter((row) => row.level !== 'hint').length))
  })

  it('writes the press nowhere: the drawing is the same object, there is nothing to undo, and the browser keeps nothing', () => {
    open(marked(gapsDoc()))
    const { doc, past } = useDoc.getState()
    const kept = JSON.stringify(Object.entries(localStorage))
    press()
    expect(useDoc.getState().doc).toBe(doc)
    expect(useDoc.getState().past).toBe(past)
    expect(JSON.stringify(Object.entries(localStorage))).toBe(kept)
  })

  it('keeps the list after a fix of one finding: the others stay listed and the line does not come back', async () => {
    open(marked(gapsDoc()))
    const folded = listed()
    press()
    const fixable = useRun.getState().advice.find((row) => !folded.includes(row.id) && row.fixes.some((fix) => !fix.go && !fix.choices))
    expect(fixable).toBeDefined()
    const others = listed().filter((id) => id !== fixable!.id && !folded.includes(id))
    expect(others.length).toBeGreaterThan(0)
    await act(() => applyFix(fixable!, fixable!.fixes.find((fix) => !fix.go && !fix.choices)!))
    expect(listed()).not.toContain(fixable!.id)
    expect(listed()).toEqual(expect.arrayContaining(others))
    expect(line()).toBeNull()
  })

  it('is back when another drawing is opened, and again when the first one is opened after it', () => {
    open(marked(gapsDoc()))
    const folded = listed()
    press()
    open(marked(gapsDoc(), 'another'))
    expect(listed()).toEqual(folded)
    expect(button()).not.toBeNull()
    open(marked(gapsDoc()))
    expect(listed()).toEqual(folded)
    expect(button()).not.toBeNull()
  })

  it('counts one finding as one', () => {
    open(oneBox())
    expect(line()?.textContent).toBe('1 finding about running this drawing is not listed.List them')
    expect(button()?.getAttribute('aria-label')).toBe('List them: 1 finding about running this drawing')
  })

  it('says nothing where no finding is held back: no count of nought, no button, and no line of how the drawing runs', () => {
    open(marked(createDocument('An empty drawing')))
    expect(line()).toBeNull()
    expect(button()).toBeNull()
    expect(said()).not.toMatch(/0 findings/)
    expect(host.querySelectorAll('.build-dock__line')).toHaveLength(0)
  })

  it('never stands beside the sentence of the empty list that says the same finding', () => {
    open(oneBox())
    expect(said()).toContain('1 finding about running this drawing is not listed.')
    expect(said()).toContain('Nothing to fix')
    expect(said()).not.toContain('Nothing starts work yet.')
  })

  it('leaves a drawing without the mark as it was: no line, and the empty list says that nothing starts work', () => {
    const doc = oneBox()
    doc.factory = { ...factoryOf(doc) }
    delete doc.factory.picture
    open(doc)
    expect(line()).toBeNull()
    expect(said()).toContain('Nothing starts work yet.')
  })
})
