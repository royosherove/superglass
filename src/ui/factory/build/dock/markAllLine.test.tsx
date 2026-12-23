// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRun } from '../../../../factory'
import { canBeMarked } from '../../../../factory/advice'
import { seedNurseryDoc } from '../../../../factory/advice/intendedForAll.testkit'
import { canBeLeftWords, MARK_ALL, markAllName } from '../../../../factory/words/allIntended'
import { createDocument, createEdge, createNode } from '../../../../model/defaults'
import { madeToSayNothing } from '../../../../model/testing/madeToSayNothing'
import type { ArchDocument } from '../../../../model/types'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { restWords } from '../../quietDrawing/words'
import * as actions from '../actions'
import { useBuild } from '../store'
import { BuildDock } from './BuildDock'
import '../index'

/*
 * The line of Build's dock that counts the listed findings that can be left as they are, with its button "Mark
 * all as intended": on the real stores and with the list as Build hands it to the runtime.
 */

vi.mock('../actions', async (original) => {
  const real = await original<typeof import('../actions')>()
  return { ...real, markAllIntended: vi.fn(real.markAllIntended) }
})

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// jsdom lays nothing out and so scrolls nothing.
Element.prototype.scrollIntoView ??= () => {}

let host: HTMLDivElement
let root: Root

/** A potting bench that hands to a root check, with nothing in front of it: so many rows that can be left, one for each shape. */
function bench(shapes: 1 | 2): ArchDocument {
  const doc = createDocument('A bench')
  const layerId = doc.layers[0].id
  doc.nodes.bench = createNode({ id: 'bench', concept: 'ephemeral-agent', label: 'Potting bench', layerId, x: 0, z: 0 })
  if (shapes === 2) {
    doc.nodes.check = createNode({ id: 'check', concept: 'unit-tests', label: 'Root check', layerId, x: 240, z: 0 })
    const edge = createEdge({ id: 'bench-check', source: 'bench', target: 'check' })
    edge.factory = { role: 'flow' }
    doc.edges[edge.id] = edge
  }
  return doc
}

const open = (doc: ArchDocument) => act(() => useDoc.getState().setDocument(doc))
/** How many rows of the list as it is shown can be left as they are. */
const canBeLeft = (ideas: boolean): number => useRun.getState().advice.filter((row) => (ideas || row.level !== 'hint') && canBeMarked(row)).length
const line = () => host.querySelector<HTMLElement>('[data-testid="build-dock-leave"]')
const button = () => host.querySelector<HTMLButtonElement>('[data-testid="build-dock-mark-all"]')

beforeEach(() => {
  useUI.setState({ appMode: 'factory', factoryView: 'build', scenarioId: null, toasts: [], selection: { nodeIds: [], edgeIds: [] }, findingsListedOf: null })
  useBuild.setState({ showIdeas: false, openFinding: null })
  vi.mocked(actions.markAllIntended).mockClear()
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

describe('the line of the dock that counts the listed findings that can be left as they are', () => {
  it('is not there with no finding, and not with one that can be left: its row has its own button', () => {
    open(createDocument('An empty drawing'))
    expect(line()).toBeNull()
    expect(button()).toBeNull()
    open(bench(1))
    expect(canBeLeft(false)).toBe(1)
    expect(line()).toBeNull()
    expect(button()).toBeNull()
  })

  it('stands with two, says the count, and carries a button that Tab reaches, named for a reader of the screen with the count', () => {
    open(bench(2))
    expect(canBeLeft(false)).toBe(2)
    expect(line()?.textContent).toBe(`${canBeLeftWords(2)}${MARK_ALL}`)
    expect(button()?.textContent).toBe(MARK_ALL)
    expect(button()?.getAttribute('aria-label')).toBe(markAllName(2))
    // The list takes its own buttons out of Tab: this one stands before the list.
    expect(button()?.closest('[data-build-fixlist]')).toBeNull()
    expect(button()?.tabIndex).toBe(0)
    expect(line()?.compareDocumentPosition(host.querySelector('[data-build-fixlist]')!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('counts the ideas only while they are shown', () => {
    open(seedNurseryDoc())
    const without = canBeLeft(false)
    const withIdeas = canBeLeft(true)
    expect(withIdeas).toBeGreaterThan(without)
    expect(line()?.textContent).toBe(`${canBeLeftWords(without)}${MARK_ALL}`)
    act(() => useBuild.getState().setShowIdeas(true))
    expect(line()?.textContent).toBe(`${canBeLeftWords(withIdeas)}${MARK_ALL}`)
    expect(button()?.getAttribute('aria-label')).toBe(markAllName(withIdeas))
  })

  it('calls the action once at a press: the rows are marked, the line is gone and the list has the keyboard', () => {
    open(seedNurseryDoc())
    const before = useRun.getState().advice.length
    const marked = canBeLeft(false)
    act(() => {
      button()!.focus()
      button()!.click()
    })
    expect(actions.markAllIntended).toHaveBeenCalledTimes(1)
    expect(useRun.getState().advice).toHaveLength(before - marked)
    expect(line()).toBeNull()
    expect(document.activeElement).toBe(host.querySelector('[data-build-fixlist]'))
  })

  it('is back with its count after Undo', () => {
    open(seedNurseryDoc())
    const count = canBeLeft(false)
    act(() => button()!.click())
    expect(line()).toBeNull()
    act(() => useDoc.getState().undo())
    expect(line()?.textContent).toBe(`${canBeLeftWords(count)}${MARK_ALL}`)
  })

  it('stands under the line of the findings that are not listed, and each says its own', () => {
    // Nothing in this drawing says how work runs, so its findings rest; two rows that can be left are handed to the list.
    const rows = (() => {
      open(seedNurseryDoc())
      return useRun.getState().advice.filter(canBeMarked).slice(0, 2)
    })()
    open(madeToSayNothing(seedNurseryDoc()))
    const resting = host.querySelector<HTMLElement>('[data-testid="build-dock-rest"]')
    expect(resting).not.toBeNull()
    expect(line()).toBeNull()
    act(() => useRun.setState({ advice: rows }))
    const restingNow = host.querySelector<HTMLElement>('[data-testid="build-dock-rest"]')
    expect(restingNow?.textContent).toBe(resting?.textContent)
    expect(restingNow?.textContent).toMatch(new RegExp(`^${restWords(1).replace(/^1 finding/, '\\d+ findings').replace(' is ', ' are ')}`))
    expect(line()?.textContent).toBe(`${canBeLeftWords(2)}${MARK_ALL}`)
    expect(restingNow?.compareDocumentPosition(line()!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(host.querySelector('[data-testid="build-dock-list"]')).not.toBe(button())
  })
})
