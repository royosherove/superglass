// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetCommandMeta, splitDefs } from '../../../commands/meta'
import { registerCommands, unregisterCommands } from '../../../commands/registry'
import { REVERSE_TITLE } from '../../../commands/reverseConnectors'
import { createDocument, createEdge, createNode } from '../../../model/defaults'
import { useDoc } from '../../../store/docStore'
import { useSelectedEdges, useSelectedNodes } from '../../../store/selectors'
import { startStoreSync } from '../../../store/sync'
import { useUI } from '../../../store/uiStore'
import { Toolbar } from '../../kit'
import { BOTH_ENDS } from '../options'
import { TURN_INTO, turnIntoCommands } from '../../turnInto/commands'
import { TITLE } from '../../turnInto/words'
import { MixedTools } from './MixedTools'

/**
 * The floating toolbar over shapes selected with their connectors, wired to the real stores in a DOM without
 * layout: "Change shape…" stands there as on every bar over shapes (what choosing does is the dialog's).
 */

function Bar() {
  const nodes = useSelectedNodes()
  const edges = useSelectedEdges()
  if (nodes.length === 0 || edges.length === 0) return null
  return (
    <Toolbar aria-label="Selection">
      <MixedTools nodes={nodes} edges={edges} edgeIds={edges.map((e) => e.id)} away="top" />
    </Toolbar>
  )
}

let host: HTMLDivElement
let root: Root
let stopSync: () => void

const button = () => [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.getAttribute('aria-label')?.startsWith(TITLE))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const drawing = createDocument('Mixed bar test')
  const layerId = drawing.layers[0].id
  drawing.nodes.a = createNode({ id: 'a', layerId, kind: 'box', label: 'Alpha' })
  drawing.nodes.b = createNode({ id: 'b', layerId, kind: 'diamond', x: 300, label: 'Beta' })
  drawing.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
  useDoc.getState().setDocument(drawing)
  useUI.setState({ selection: { nodeIds: [], edgeIds: [] }, activeLayerId: layerId })
  stopSync = startStoreSync()
  registerCommands(splitDefs(turnIntoCommands()))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Bar />))
})

afterEach(() => {
  act(() => useUI.getState().openDialog(null))
  act(() => root.unmount())
  host.remove()
  stopSync()
  unregisterCommands([TURN_INTO])
  forgetCommandMeta([TURN_INTO])
})

describe('"Change shape…" on the floating toolbar over shapes with their connectors', () => {
  it('stands there, and a press opens the list of every shape for the shapes', () => {
    act(() => useUI.getState().select({ nodeIds: ['a', 'b'], edgeIds: ['ab'] }))
    expect(button()!.getAttribute('aria-label')).toBe(TITLE)
    expect(button()!.disabled).toBe(false)
    act(() => button()!.click())
    expect(useUI.getState().dialog).toBe('turnInto')
  })

  it('is greyed with the command’s sentence where every selected shape is locked', () => {
    act(() => useDoc.getState().updateNodes(['a', 'b'], { locked: true }))
    act(() => useUI.getState().select({ nodeIds: ['a', 'b'], edgeIds: ['ab'] }))
    expect(button()!.disabled).toBe(true)
    expect(button()!.getAttribute('aria-label')).toMatch(/^Change shape… The selected shapes are locked\./)
  })
})

describe('"Reverse" on the floating toolbar over shapes with their connectors', () => {
  const REVERSE = 'style.reverse'
  const reverse = () => [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.getAttribute('aria-label') === REVERSE_TITLE)
  const groups = () => [...host.querySelectorAll('[role="group"]')].map((group) => group.getAttribute('aria-label'))

  afterEach(() => unregisterCommands([REVERSE]))

  it('stands there with its word, in a group of its own before the actions', () => {
    act(() => useUI.getState().select({ nodeIds: ['a', 'b'], edgeIds: ['ab'] }))
    expect(reverse()!.textContent).toBe('Reverse')
    expect(groups().slice(-2)).toEqual(['Direction', 'Actions'])
    expect(reverse()!.closest('[role="group"]')!.querySelectorAll('button')).toHaveLength(1)
  })

  it('has no "Arrow at both ends": that button is on the bar of connectors alone', () => {
    act(() => useUI.getState().select({ nodeIds: ['a', 'b'], edgeIds: ['ab'] }))
    const names = [...host.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'))
    expect(names).toContain(REVERSE_TITLE)
    expect(names).not.toContain(BOTH_ENDS)
  })

  it('runs the command that turns the selected connectors', () => {
    const run = vi.fn()
    registerCommands([{ id: REVERSE, title: REVERSE_TITLE, group: 'Style', keys: ['Shift+X'], run }])
    act(() => useUI.getState().select({ nodeIds: ['a'], edgeIds: ['ab'] }))
    act(() => reverse()!.click())
    expect(run).toHaveBeenCalledTimes(1)
  })
})
