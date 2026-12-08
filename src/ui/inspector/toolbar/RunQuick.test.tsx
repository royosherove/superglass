// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createNode } from '../../../model/defaults'
import type { ArchDocument, ID, Selection } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { startStoreSync } from '../../../store/sync'
import { useUI } from '../../../store/uiStore'
import { registerInspectorSections } from '../../factory/slots'
import type { InspectorSections } from '../../factory/slots'
import { SelectionToolbar } from '../../SelectionToolbar'

/**
 * The left end of the floating selection toolbar in the AI factory interface: the Build view's few run
 * properties (docs/design/ai-factory-core.md, section 11). The real bar, wired to the real stores and
 * the real slot registry, in a DOM without layout (so nothing places it), with parts of the test's own standing
 * in for the Build view's.
 */

function sample(): ArchDocument {
  const doc = createDocument('Quick test')
  const layerId = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', layerId, kind: 'box', label: 'Alpha' })
  doc.nodes.b = createNode({ id: 'b', layerId, kind: 'box', x: 300, label: 'Beta' })
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
  return doc
}

let host: HTMLDivElement
let root: Root
let stopSync: () => void
let takeBack: Array<() => void>

const select = (selection: Partial<Selection>) => act(() => useUI.getState().select(selection))
const bar = () => host.querySelector<HTMLElement>('[data-testid="selection-toolbar"]')
/** The groups of the bar, left to right, by name. */
/** The bar's groups by their names, but for the one button it folds to: that one is on the page only in a bar that is folded (ui/stageRoom/foldedTools.css). */
const groups = () => [...(bar()?.children ?? [])].filter((el) => !el.classList.contains('seltool__folded')).map((el) => el.getAttribute('aria-label'))
const run = () => host.querySelector<HTMLElement>('[data-testid="selection-toolbar-run"]')

function register(next: InspectorSections): () => void {
  let undo = () => {}
  act(() => {
    undo = registerInspectorSections(next)
  })
  takeBack.push(undo)
  return () => act(() => undo())
}

/** Parts that say what they were given, and keep every list of ids they were handed. */
function recorders() {
  const given: Array<readonly ID[]> = []
  function ShapeQuick({ nodeIds, opens }: { nodeIds: readonly ID[]; opens: 'above' | 'below' }) {
    given.push(nodeIds)
    return (
      <button type="button" data-testid="shape-quick">
        {nodeIds.join(',')} {opens}
      </button>
    )
  }
  function ConnectorQuick({ edgeIds, opens }: { edgeIds: readonly ID[]; opens: 'above' | 'below' }) {
    return (
      <button type="button" data-testid="connector-quick">
        {edgeIds.join(',')} {opens}
      </button>
    )
  }
  return { ShapeQuick, ConnectorQuick, given }
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  takeBack = []
  useDoc.getState().setDocument(sample())
  useUI.setState({
    appMode: 'factory',
    factoryView: 'build',
    showUI: true,
    exporting: false,
    gesture: null,
    editing: null,
    diagramTransition: null,
    tool: 'select',
    selection: { nodeIds: [], edgeIds: [] },
    activeLayerId: useDoc.getState().doc.layers[0].id,
  })
  stopSync = startStoreSync()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<SelectionToolbar />))
})

afterEach(() => {
  act(() => {
    for (const undo of takeBack) undo()
  })
  act(() => root.unmount())
  host.remove()
  stopSync()
  vi.restoreAllMocks()
})

describe('the Build view on the floating selection toolbar', () => {
  it('leads the bar for shapes, in a group of its own, with the ids and the side the popovers open on', () => {
    const { ShapeQuick, ConnectorQuick } = recorders()
    register({ ShapeQuick, ConnectorQuick })
    select({ nodeIds: ['a'] })
    expect(groups()[0]).toBe('In a run')
    expect(groups().length).toBeGreaterThan(2)
    expect(bar()?.firstElementChild).toBe(run())
    // Nothing has placed the bar here, so it is on the side it starts on: above, its popovers opening upwards.
    expect(run()?.querySelector('[data-testid="shape-quick"]')?.textContent).toBe('a above')
    expect(host.querySelector('[data-testid="connector-quick"]')).toBeNull()

    // In the order they were selected.
    select({ nodeIds: ['b', 'a'] })
    expect(run()?.textContent).toBe('b,a above')
  })

  it('leads the bar for connectors with the part for connectors', () => {
    const { ShapeQuick, ConnectorQuick } = recorders()
    register({ ShapeQuick, ConnectorQuick })
    select({ edgeIds: ['ab'] })
    expect(groups()[0]).toBe('In a run')
    expect(run()?.querySelector('[data-testid="connector-quick"]')?.textContent).toBe('ab above')
    expect(host.querySelector('[data-testid="shape-quick"]')).toBeNull()
  })

  it('stays away while the Build view has brought nothing, and for the kind it has brought nothing for', () => {
    select({ nodeIds: ['a'] })
    const before = groups()
    expect(before).not.toContain('In a run')

    const { ShapeQuick } = recorders()
    const remove = register({ ShapeQuick })
    expect(groups()).toEqual(['In a run', ...before])
    select({ edgeIds: ['ab'] })
    expect(groups()).not.toContain('In a run')

    select({ nodeIds: ['a'] })
    remove()
    expect(groups()).toEqual(before)
  })

  it('stays away from shapes and connectors selected together, and from a locked selection', () => {
    const { ShapeQuick, ConnectorQuick } = recorders()
    register({ ShapeQuick, ConnectorQuick })
    select({ nodeIds: ['a', 'b'], edgeIds: ['ab'] })
    expect(groups()).not.toContain('In a run')

    act(() => useDoc.getState().updateNodes(['a'], { locked: true }))
    select({ nodeIds: ['a'] })
    expect(groups()).toEqual(['Lock'])
    // One of two is locked: the other can still be changed.
    select({ nodeIds: ['a', 'b'] })
    expect(groups()[0]).toBe('In a run')
  })

  it('is not in Basic', () => {
    const { ShapeQuick, ConnectorQuick } = recorders()
    register({ ShapeQuick, ConnectorQuick })
    select({ nodeIds: ['a'] })
    const inFactory = groups()
    act(() => useUI.getState().setAppMode('basic'))
    expect(groups()).toEqual(inFactory.slice(1))
    expect(host.querySelector('[data-testid="shape-quick"]')).toBeNull()
    select({ edgeIds: ['ab'] })
    expect(groups()).not.toContain('In a run')
  })

  it('hands over one list of ids for as long as the selection lasts, and starts afresh with the next', () => {
    const { ShapeQuick, given } = recorders()
    register({ ShapeQuick })
    select({ nodeIds: ['a', 'b'] })
    const first = given[0]
    act(() => useDoc.getState().updateNodes(['a'], { label: 'Renamed' }))
    expect(given.length).toBeGreaterThan(1)
    expect(given.every((ids) => ids === first)).toBe(true)

    const was = host.querySelector('[data-testid="shape-quick"]')
    select({ nodeIds: ['b'] })
    expect(given[given.length - 1]).toEqual(['b'])
    expect(host.querySelector('[data-testid="shape-quick"]')).not.toBe(was)
  })

  it('leaves an empty group when the part has nothing to offer, for the stylesheet to take away', () => {
    register({ ShapeQuick: () => null })
    select({ nodeIds: ['a'] })
    expect(groups()[0]).toBe('In a run')
    expect(run()?.childNodes).toHaveLength(0)
    expect(run()?.matches(':empty')).toBe(true)
  })

  it('keeps the rest of the bar when the part fails, and tries it again with the next selection', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    function ShapeQuick({ nodeIds }: { nodeIds: readonly ID[] }) {
      if (nodeIds.includes('a')) throw new Error('No run properties for Alpha')
      return <button type="button" data-testid="shape-quick">{nodeIds.join(',')}</button>
    }
    register({ ShapeQuick })
    select({ nodeIds: ['a'] })
    expect(groups()).toContain('Actions')
    expect(run()?.matches(':empty')).toBe(true)
    expect(host.querySelector('[aria-label="Delete"]')).not.toBeNull()

    select({ nodeIds: ['b'] })
    expect(host.querySelector('[data-testid="shape-quick"]')?.textContent).toBe('b')
  })
})
