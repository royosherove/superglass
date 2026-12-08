// @vitest-environment jsdom
import { act, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetCommandMeta, splitDefs } from '../../../commands/meta'
import { registerCommands, unregisterCommands } from '../../../commands/registry'
import { createDocument, createNode } from '../../../model/defaults'
import type { ArchDocument, ID } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useSelectedNodes } from '../../../store/selectors'
import { startStoreSync } from '../../../store/sync'
import { useUI } from '../../../store/uiStore'
import { Toolbar } from '../../kit'
import { TURN_INTO, turnIntoCommands } from '../../turnInto/commands'
import { TITLE } from '../../turnInto/words'
import { ShapeTools } from './ShapeTools'

/**
 * What the floating toolbar offers about the diagram inside a shape, wired to the real stores in a DOM without
 * layout (so without the scene that places the bar). No commands are registered here: the buttons take their
 * fallback path, straight to the stores.
 */

function sample(): ArchDocument {
  const doc = createDocument('Toolbar test')
  const layerId = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', layerId, kind: 'box', label: 'Alpha' })
  doc.nodes.b = createNode({ id: 'b', layerId, kind: 'box', x: 300, label: 'Beta' })
  return doc
}

function Bar() {
  const nodes = useSelectedNodes()
  const ids = useMemo(() => nodes.map((n) => n.id), [nodes])
  if (nodes.length === 0) return null
  return (
    <Toolbar aria-label="Selection">
      <ShapeTools nodes={nodes} ids={ids} away="top" />
    </Toolbar>
  )
}

let host: HTMLDivElement
let root: Root
let stopSync: () => void

const doc = () => useDoc.getState().doc
const select = (nodeIds: ID[]) => act(() => useUI.getState().select({ nodeIds }))
const buttons = () => [...host.querySelectorAll<HTMLButtonElement>('button')]
const open = () => buttons().find((b) => b.textContent?.trim() === 'Open')
const more = () => buttons().find((b) => b.getAttribute('aria-label') === 'More actions')
/** Opens the "More actions" menu the way the keyboard does and returns its entries by their text. */
const menu = (): Map<string, HTMLElement> => {
  act(() => more()!.click())
  return new Map([...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].map((item) => [item.textContent?.trim() ?? '', item]))
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  // A menu opened from the keyboard scrolls its first entry into view; a DOM without layout cannot scroll.
  Element.prototype.scrollIntoView ??= () => {}
  useDoc.getState().setDocument(sample())
  useUI.setState({ selection: { nodeIds: [], edgeIds: [] }, activeLayerId: doc().layers[0].id, diagramTransition: null })
  stopSync = startStoreSync()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Bar />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  stopSync()
})

describe('a shape made of artwork, on the floating toolbar', () => {
  const TOKEN =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 64">' +
    '<rect x="4" y="4" width="88" height="56" rx="8" fill="#2fc55e" data-role="body"/></svg>'
  const names = () => buttons().map((b) => b.getAttribute('aria-label') ?? b.textContent?.trim() ?? '')

  beforeEach(() => {
    act(() => void useDoc.getState().addNode({ id: 'art', layerId: doc().layers[0].id, artSvg: TOKEN, x: 0, z: 300, label: 'Token' }))
  })

  it('offers a body colour instead of a fill and no border', () => {
    select(['art'])
    expect(names().slice(0, 9)).toEqual([
      'White body',
      'Ink body',
      'Red body',
      'Orange body',
      'Yellow body',
      'Green body',
      'Blue body',
      'Violet body',
      // The kit names a colour that is one of the swatches by that swatch, not by its code.
      'Background and text colours: Green, none',
    ])
    expect(names().some((name) => name.startsWith('Border colour'))).toBe(false)
    // The colour of its name is the chip's row "Name under the shape": no button of its own.
    expect(names().some((name) => name.startsWith('Colour of the name') || name.startsWith('Text colour'))).toBe(false)
    // A basic shape keeps its fill and its border.
    select(['a'])
    expect(names()).toContain('Red')
    expect(names().some((name) => name.startsWith('Border colour'))).toBe(true)
  })

  it('recolours the body from a chip and names the fill plainly for a mixed selection', () => {
    select(['art'])
    act(() => buttons().find((b) => b.getAttribute('aria-label') === 'Red body')!.click())
    expect(doc().nodes.art.style.fill).toBe('#ff6b63')
    select(['art', 'a'])
    expect(names()).toContain('Red')
    expect(names()).not.toContain('Red body')
  })

})

describe('"Change shape…" on the floating toolbar (what choosing does is the dialog\'s: ui/turnInto)', () => {
  const button = () => buttons().find((b) => b.getAttribute('aria-label')?.startsWith(TITLE))

  afterEach(() => {
    unregisterCommands([TURN_INTO])
    forgetCommandMeta([TURN_INTO])
    act(() => useUI.getState().openDialog(null))
  })

  it('is left out while the command is not there, and is the command once it is: a press opens the list of every shape', () => {
    select(['a'])
    expect(button()).toBeUndefined()
    registerCommands(splitDefs(turnIntoCommands()))
    select(['b'])
    expect(button()!.getAttribute('aria-label')).toBe(TITLE)
    expect(button()!.getAttribute('aria-keyshortcuts')).toBeTruthy()
    expect(button()!.disabled).toBe(false)
    act(() => button()!.click())
    expect(useUI.getState().dialog).toBe('turnInto')
    // The popover of basic outlines is gone: the press opens no list of its own.
    expect(document.querySelector('.seltool-kinds__grid')).toBeNull()
  })

  it('opens the list for a sticky note too, as the popover of outlines did', () => {
    registerCommands(splitDefs(turnIntoCommands()))
    act(() => void useDoc.getState().addNode({ id: 'note', layerId: doc().layers[0].id, kind: 'note', x: 0, z: 600, label: 'Remember' }))
    select(['note'])
    expect(button()!.disabled).toBe(false)
    act(() => button()!.click())
    expect(useUI.getState().dialog).toBe('turnInto')
  })

  it('stands over several shapes of several sorts, and a press opens the list for them all', () => {
    registerCommands(splitDefs(turnIntoCommands()))
    act(() => void useDoc.getState().addNode({ id: 'queue', layerId: doc().layers[0].id, concept: 'queue', x: 0, z: 600 }))
    select(['a', 'b', 'queue'])
    expect(button()!.getAttribute('aria-label')).toBe(TITLE)
    expect(button()!.disabled).toBe(false)
    act(() => button()!.click())
    expect(useUI.getState().dialog).toBe('turnInto')
  })

  it('stands over a picture, where the command is live too', () => {
    registerCommands(splitDefs(turnIntoCommands()))
    act(() => void useDoc.getState().addNode({ id: 'photo', layerId: doc().layers[0].id, kind: 'image', x: 0, z: 600 }))
    select(['photo'])
    expect(button()!.disabled).toBe(false)
    act(() => button()!.click())
    expect(useUI.getState().dialog).toBe('turnInto')
  })

  it('is on no bar that offers the lock alone: every selected shape is locked', () => {
    registerCommands(splitDefs(turnIntoCommands()))
    act(() => useDoc.getState().updateNodes(['a', 'b'], { locked: true }))
    select(['a', 'b'])
    expect(button()).toBeUndefined()
  })

  it('is greyed for a shape on a locked layer, and says the command\'s sentence', () => {
    registerCommands(splitDefs(turnIntoCommands()))
    act(() => useDoc.getState().updateLayer(doc().nodes.b.layerId, { locked: true }))
    select(['b'])
    expect(button()!.disabled).toBe(true)
    expect(button()!.getAttribute('aria-label')).toBe(`${TITLE} The selected shape is on a hidden or locked layer.`)
    act(() => button()!.click())
    expect(useUI.getState().dialog).toBeNull()
  })
})

describe('the diagram inside a shape, on the floating toolbar', () => {
  it('offers "Open" only for one shape that has a diagram', () => {
    select(['a'])
    expect(open()).toBeUndefined()
    act(() => void useDoc.getState().createSubDiagram('a'))
    expect(open()).toBeDefined()
    expect(open()!.disabled).toBe(false)
    select(['b'])
    expect(open()).toBeUndefined()
    select(['a', 'b'])
    expect(open()).toBeUndefined()
    expect(more()).toBeUndefined()
  })

  it('creates a diagram from the menu of a shape without one, in one undo step', () => {
    select(['a'])
    const items = menu()
    expect([...items.keys()]).toEqual(['Create a diagram inside'])
    act(() => items.get('Create a diagram inside')!.click())
    expect(doc().diagrams?.[doc().nodes.a.explodesTo!]?.name).toBe('Inside Alpha')
    expect(useDoc.getState().past).toHaveLength(1)
    expect(open()).toBeDefined()
  })

  it('offers the diagrams that exist to a shape without one', () => {
    act(() => void useDoc.getState().createSubDiagram('a'))
    select(['b'])
    expect([...menu().keys()]).toEqual(['Create a diagram inside', 'Use an existing diagram'])
  })

  it('removes the diagram from the menu of a shape that has one', () => {
    act(() => void useDoc.getState().createSubDiagram('a'))
    select(['a'])
    const items = menu()
    expect([...items.keys()]).toEqual(['Remove the diagram inside'])
    act(() => items.get('Remove the diagram inside')!.click())
    expect(doc().nodes.a.explodesTo).toBeUndefined()
    expect(doc().diagrams).toBeUndefined()
    expect(open()).toBeUndefined()
  })

  it('keeps "Open" beside the lock of a locked shape', () => {
    act(() => {
      useDoc.getState().createSubDiagram('a')
      useDoc.getState().updateNodes(['a'], { locked: true })
    })
    select(['a'])
    expect(buttons().map((b) => b.getAttribute('aria-label') ?? b.textContent?.trim())).toEqual(['Open', 'Unlock'])
  })

  it('opens the diagram, and waits while the stage is between two diagrams', async () => {
    act(() => void useDoc.getState().createSubDiagram('a'))
    const id = doc().nodes.a.explodesTo!
    select(['a'])
    act(() => useUI.getState().setDiagramTransition('leaving'))
    expect(open()!.disabled).toBe(true)
    act(() => useUI.getState().setDiagramTransition(null))
    expect(open()!.disabled).toBe(false)
    await act(async () => {
      open()!.click()
      await vi.waitFor(() => expect(doc().openDiagramId).toBe(id), { timeout: 3000 })
    })
  })
})
