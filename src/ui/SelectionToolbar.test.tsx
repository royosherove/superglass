// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { REVERSE_TITLE } from '../commands/reverseConnectors'
import { createEdge, createNode } from '../model/defaults'
import { budget } from '../model/testing/sankeys'
import type { ArchDocument, ID } from '../model/types'
import { useDoc } from '../store/docStore'
import { startStoreSync } from '../store/sync'
import { useUI } from '../store/uiStore'
import { SelectionToolbar } from './SelectionToolbar'
import { FOLDED_TOOLS } from './stageRoom/FoldedTools'

/**
 * What the bar over the selection holds for a band of a Sankey, beside what it holds for a plain connector of the
 * same drawing: the budget of the model's tests and two shapes with a connector between them. On the real stores,
 * in a DOM without layout; no command is registered, so a button would take its way straight to the stores.
 */

const BAND = 'e-Salary-Budget'
const PLAIN = 'plain'

function drawing(): ArchDocument {
  const doc = budget()
  const layerId = doc.layers[0].id
  doc.nodes.left = createNode({ id: 'left', layerId, kind: 'box', x: 0, z: 900, label: 'Left' })
  doc.nodes.right = createNode({ id: 'right', layerId, kind: 'box', x: 400, z: 900, label: 'Right' })
  doc.edges[PLAIN] = createEdge({ id: PLAIN, source: 'left', target: 'right' })
  return doc
}

let host: HTMLElement
let root: Root
let stopSync: () => void

/** The buttons of the bar by their names, in the bar's order, with these connectors selected; without the button that holds what a narrow stage folds away. */
function tools(edgeIds: ID[]): string[] {
  act(() => useUI.getState().select({ nodeIds: [], edgeIds }))
  const names = [...host.querySelectorAll('[data-testid="selection-toolbar"] button')].map((button) => button.getAttribute('aria-label') ?? button.textContent ?? '')
  return names.filter((name) => name !== FOLDED_TOOLS)
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useDoc.getState().setDocument(drawing())
  useUI.setState({
    appMode: 'basic',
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
  act(() => root.unmount())
  host.remove()
  stopSync()
})

/** The tools of a plain connector, as the bar held them before a band had tools of its own. */
const PLAIN_TOOLS = ['Line colour: Auto', 'Connector path', 'Connector dashes', 'Arrowheads', 'Arrow at both ends', REVERSE_TITLE, 'Edit label', 'Delete']

describe('the bar over the selection', () => {
  it('holds for a band of a Sankey its direction and the way to take it out: no colour, path, dashes, width, arrowheads or text of a line', () => {
    expect(tools([BAND])).toEqual([REVERSE_TITLE, 'Delete'])
    expect(tools([BAND, 'e-Other-Budget'])).toEqual([REVERSE_TITLE, 'Delete'])
  })

  it('holds for a plain connector of the same drawing every tool that it held, also while a band is selected with it', () => {
    expect(tools([PLAIN])).toEqual(PLAIN_TOOLS)
    expect(tools([PLAIN, BAND])).toContain('Connector path')
  })
})
