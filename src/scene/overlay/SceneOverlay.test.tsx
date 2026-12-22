// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDoc } from '../../store/docStore'
import { startShell } from '../../store/shellChoice'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import { asWhereNoFolderCame, folderHasCome } from '../../ui/chrome/leanStands'
import { SceneOverlay } from '../SceneOverlay'

/**
 * The overlay wired to the real stores, in a DOM without layout or a scene: which hint an empty stage shows,
 * and that everything steps aside while one diagram is swapped for another. Where things sit and how they
 * look is checked against the running app instead.
 */

vi.mock('../../persistence', () => ({ openFromFile: vi.fn(async () => {}) }))
vi.mock('../../commands/images', () => ({ addImageFromFile: vi.fn(async () => null) }))
// The tabs' keeper would bring the playback's listener with it, which gives a story's set back while no story is told.
vi.mock('../../ui/docTabs/openTabs', () => ({ inNewTab: (open: () => unknown) => open() }))
// So would the commands of the view, of which the list of layers hidden here needs two lengths alone, by the reach that brings a layer back.
vi.mock('../../commands/defs/view', () => ({ PAN_STEP: 0, ZOOM_STEP: 0 }))
// And so would the hand of a program, which asks the take of Record whether it holds the stage: the session of a take comes with its player.
vi.mock('../../record/takeSession', () => ({ useTake: { getState: () => ({ phase: 'idle', take: null }) } }))

let host: HTMLDivElement
let root: Root
let stopSync: () => void
let layer = ''

const store = () => useDoc.getState()
const ui = () => useUI.getState()
const find = (testId: string) => host.querySelector<HTMLElement>(`[data-testid="${testId}"]`)
const words = (testId: string) => find(testId)?.textContent?.replace(/\s+/g, ' ').trim()

/** Explodes a new shape of the open diagram, the way scene/diagramTransition.ts does once its veil is down. */
function explode(label: string): string {
  let id = ''
  act(() => {
    id = store().addNode({ layerId: store().doc.layers[0].id, label })
    store().createSubDiagram(id)
    store().enterDiagram(id)
  })
  return id
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  store().newDocument('Shop')
  layer = store().doc.layers[0].id
  useUI.setState({
    // Basic, where an empty stage says how to start. What AI factory leaves out has a group of its own below.
    appMode: 'basic',
    factoryView: 'build',
    selection: { nodeIds: [], edgeIds: [] },
    activeLayerId: layer,
    editing: null,
    exporting: false,
    diagramTransition: null,
    placing: null,
    tool: 'select',
    showUI: true,
    viewMode: '2d',
    shownNodeIds: null,
    shownBy: null,
  })
  stopSync = startStoreSync()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<SceneOverlay />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  stopSync()
  useUI.setState({ editing: null, diagramTransition: null })
})

describe('the hint on an empty stage', () => {
  it('says how to start, on a new diagram', () => {
    expect(words('first-run-hints')).toMatch(/^This diagram is empty/)
    expect(find('inside-diagram-hints')).toBeNull()
  })

  it('says where this is and how to get back, inside a shape', () => {
    explode('Orders\nservice')
    expect(find('first-run-hints')).toBeNull()
    expect(words('inside-diagram-hints')).toBe(
      'This is the inside of “Orders service”Add shapes here to show what it is made ofPress Esc to go back to “Shop”',
    )
  })

  it('names the diagram in between, two levels in, and copes with a shape that has no text', () => {
    explode('Orders')
    act(() => store().renameSubDiagram(store().doc.openDiagramId!, 'Order pipeline'))
    explode('')
    expect(words('inside-diagram-hints')).toBe(
      'This is the inside of a shapeAdd shapes here to show what it is made ofPress Esc to go back to “Order pipeline”',
    )
  })

  it('goes away with the first shape, and for an armed one', () => {
    explode('Orders')
    act(() => ui().startPlacing({ kind: 'box' }))
    expect(find('inside-diagram-hints')).toBeNull()
    act(() => ui().setTool('select'))
    expect(find('inside-diagram-hints')).not.toBeNull()
    act(() => void store().addNode({ layerId: store().doc.layers[0].id }))
    expect(find('inside-diagram-hints')).toBeNull()
  })

  it('is the first-run hint again back at the root', () => {
    explode('Orders')
    act(() => {
      store().exitDiagram()
      store().removeNodes(Object.keys(store().doc.nodes))
    })
    expect(find('inside-diagram-hints')).toBeNull()
    expect(find('first-run-hints')).not.toBeNull()
  })
})

describe('an empty stage in AI factory', () => {
  const VIEWS = ['build', 'story', 'simulate', 'observe'] as const

  it('does not say how to start: the card on the stage is the invitation', () => {
    for (const factoryView of VIEWS) {
      act(() => useUI.setState({ appMode: 'factory', factoryView }))
      expect(find('first-run-hints'), factoryView).toBeNull()
      expect(host.querySelector('.so-hints'), factoryView).toBeNull()
    }
    // Basic keeps it, and it is back the moment Basic is.
    act(() => useUI.setState({ appMode: 'basic' }))
    expect(words('first-run-hints')).toMatch(/^This diagram is empty/)
  })

  it('still says where this is and how to get back, inside a shape: no card says that', () => {
    act(() => useUI.setState({ appMode: 'factory' }))
    explode('Orders\nservice')
    for (const factoryView of VIEWS) {
      act(() => useUI.setState({ factoryView }))
      expect(words('inside-diagram-hints'), factoryView).toBe(
        'This is the inside of “Orders service”Add shapes here to show what it is made ofPress Esc to go back to “Shop”',
      )
    }
    // Back at the root, emptied: nothing again.
    act(() => {
      store().exitDiagram()
      store().removeNodes(Object.keys(store().doc.nodes))
    })
    expect(find('inside-diagram-hints')).toBeNull()
    expect(find('first-run-hints')).toBeNull()
  })
})

describe('while one diagram is swapped for another', () => {
  it('shows no hint, in either direction', () => {
    act(() => ui().setDiagramTransition('leaving'))
    expect(find('first-run-hints')).toBeNull()
    act(() => ui().setDiagramTransition(null))
    expect(find('first-run-hints')).not.toBeNull()

    explode('Orders')
    act(() => ui().setDiagramTransition('entering'))
    expect(find('inside-diagram-hints')).toBeNull()
    act(() => ui().setDiagramTransition(null))
    expect(find('inside-diagram-hints')).not.toBeNull()
  })

  it('takes the label editor away, with what was typed kept', () => {
    let id = ''
    act(() => {
      id = store().addNode({ layerId: layer, label: 'Orders' })
      store().createSubDiagram(id)
      ui().setEditing({ type: 'node', id })
    })
    const field = find('label-editor')?.querySelector('textarea')
    expect(field).toBeTruthy()
    field!.value = 'Orders service'

    act(() => ui().setDiagramTransition('entering'))
    expect(find('label-editor')).toBeNull()
    expect(store().doc.nodes[id].label).toBe('Orders service')
    expect(ui().editing).toBeNull()
  })

  it('opens an editor asked for meanwhile at once, so a name typed during the swap is not lost', () => {
    // A shape dropped from the keyboard while the new diagram is still bursting open (finding keyboard-15):
    // without a field to take them, the letters of its name ran as single-key shortcuts.
    let id = ''
    act(() => {
      ui().setDiagramTransition('entering')
      id = store().addNode({ layerId: layer, label: 'Box' })
      ui().setEditing({ type: 'node', id })
    })
    const field = find('label-editor')?.querySelector('textarea')
    expect(field).toBeTruthy()
    expect(document.activeElement).toBe(field)
    field!.value = 'Mid'
    act(() => {
      field!.dispatchEvent(new Event('input', { bubbles: true }))
    })

    // The end of the swap leaves the edit alone.
    act(() => ui().setDiagramTransition(null))
    expect(find('label-editor')).not.toBeNull()
    expect(ui().editing).toEqual({ type: 'node', id })
    act(() => {
      field!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    })
    expect(store().doc.nodes[id].label).toBe('Mid')
    expect(ui().editing).toBeNull()
    expect(find('label-editor')).toBeNull()
  })
})

describe('"show only" on the stage', () => {
  const add = (count: number) => {
    const ids: string[] = []
    act(() => {
      for (let i = 0; i < count; i++) ids.push(store().addNode({ layerId: layer, kind: 'box', label: `Shape ${i + 1}` }))
    })
    return ids
  }

  it('says nothing while everything is shown', () => {
    add(3)
    expect(find('show-only-bar')).toBeNull()
  })

  it('says how many shapes are showing, and follows the diagram', () => {
    const ids = add(5)
    act(() => ui().showOnly(ids.slice(0, 2)))
    expect(find('show-only-bar')?.querySelector('[role="status"]')?.textContent).toBe('Showing 2 of 5 shapes')
    // A shape that is out of sight is removed (by an agent, say): the total follows.
    act(() => store().removeNodes([ids[4]]))
    expect(find('show-only-bar')?.querySelector('[role="status"]')?.textContent).toBe('Showing 2 of 4 shapes')
  })

  it('shows everything again from its button', () => {
    const ids = add(4)
    act(() => ui().showOnly([ids[0]]))
    const button = find('show-everything')
    expect(button?.textContent).toMatch(/^Show everything/)
    act(() => button!.click())
    expect(ui().shownNodeIds).toBeNull()
    expect(find('show-only-bar')).toBeNull()
  })

  it('steps aside with the rest of the interface, and during a capture', () => {
    const ids = add(4)
    act(() => ui().showOnly([ids[0]]))
    act(() => useUI.setState({ showUI: false }))
    expect(find('show-only-bar')).toBeNull()
    act(() => useUI.setState({ showUI: true, exporting: true }))
    expect(find('show-only-bar')).toBeNull()
    act(() => useUI.setState({ exporting: false }))
    expect(find('show-only-bar')).not.toBeNull()
  })
})

describe('who holds "show only" (useUI.shownBy)', () => {
  const add = (count: number) => {
    const ids: string[] = []
    act(() => {
      for (let i = 0; i < count; i++) ids.push(store().addNode({ layerId: layer, kind: 'box', label: `Shape ${i + 1}` }))
    })
    return ids
  }
  const status = () => find('show-only-bar')?.querySelector('[role="status"]')?.textContent
  /** The element the stylesheet keeps the selection toolbar out of the bar's band by (overlay.css). */
  const band = () => host.querySelector('.so-shown')

  beforeEach(() => {
    act(() => useUI.setState({ appMode: 'factory', factoryView: 'story' }))
  })

  it('nobody: everything is shown, and there is no bar', () => {
    add(5)
    expect(ui().shownBy).toBeNull()
    expect(find('show-only-bar')).toBeNull()
    expect(band()).toBeNull()
  })

  it('a person (the command, the agent): the bar says how many are showing and offers the way back', () => {
    const ids = add(5)
    act(() => ui().showOnly(ids.slice(0, 2), 'person'))
    expect(ui().shownBy).toBe('person')
    expect(status()).toBe('Showing 2 of 5 shapes')
    expect(find('show-everything')).not.toBeNull()
    expect(band()).not.toBeNull()
  })

  it('a story that brings its parts onto the stage: no bar, and its band is given up', () => {
    const ids = add(7)
    act(() => ui().showOnly(ids.slice(0, 2), 'story'))
    expect(ui().shownBy).toBe('story')
    expect(ui().shownNodeIds).toEqual(ids.slice(0, 2))
    expect(find('show-only-bar')).toBeNull()
    expect(find('show-everything')).toBeNull()
    expect(band()).toBeNull()
    // Step after step, the story's set grows and shrinks: never a bar.
    for (const count of [3, 5, 7, 4, 1]) {
      act(() => ui().showOnly(ids.slice(0, count), 'story'))
      expect(find('show-only-bar'), `${count} of 7`).toBeNull()
    }
    // The story is over and gives the set back: still nothing to say.
    act(() => ui().showOnly(null))
    expect(ui().shownBy).toBeNull()
    expect(find('show-only-bar')).toBeNull()
  })

  it('a story’s set a person then takes over: the bar is there, and speaks of the person’s set', () => {
    const ids = add(7)
    act(() => ui().showOnly(ids.slice(0, 5), 'story'))
    expect(find('show-only-bar')).toBeNull()
    // "Show only the selection", as the command and the agent call it: no second argument.
    act(() => ui().showOnly(ids.slice(0, 3)))
    expect(ui().shownBy).toBe('person')
    expect(status()).toBe('Showing 3 of 7 shapes')
    // Its button gives everything back, and the set is nobody's again.
    act(() => find('show-everything')!.click())
    expect(ui().shownNodeIds).toBeNull()
    expect(ui().shownBy).toBeNull()
    expect(find('show-only-bar')).toBeNull()
    // The story takes the set again at its next step: no bar.
    act(() => ui().showOnly(ids.slice(0, 6), 'story'))
    expect(find('show-only-bar')).toBeNull()
  })

  it('is the same in every view and in Basic: it goes by who holds the set, not by where the person is', () => {
    const ids = add(4)
    for (const state of [
      { appMode: 'factory', factoryView: 'build' },
      { appMode: 'factory', factoryView: 'simulate' },
      { appMode: 'factory', factoryView: 'observe' },
      { appMode: 'basic', factoryView: 'build' },
    ] as const) {
      act(() => useUI.setState(state))
      act(() => ui().showOnly([ids[0]], 'story'))
      expect(find('show-only-bar'), JSON.stringify(state)).toBeNull()
      act(() => ui().showOnly([ids[0]]))
      expect(status(), JSON.stringify(state)).toBe('Showing 1 of 4 shapes')
      act(() => ui().showOnly(null))
    }
  })
})

/*
 * The simple UI (UI-v2): where its place line stands, a chip of that line says that shapes are not shown
 * (src/ui/lean/Chips.tsx), and the bar on the drawing is not drawn. Each case ends with the classic UI in use
 * and no folder come.
 */
describe('the bar of "show only" and the place line of the simple UI', () => {
  const showOne = () => {
    const ids: string[] = []
    act(() => {
      for (let i = 0; i < 4; i++) ids.push(store().addNode({ layerId: layer, kind: 'box', label: `Shape ${i + 1}` }))
    })
    act(() => ui().showOnly([ids[0]]))
  }

  afterEach(() => {
    act(() => {
      startShell(null)
      asWhereNoFolderCame()
      useUI.setState({ buildOnly: false })
    })
  })

  it('is not drawn while the place line stands, and is drawn again the moment the line goes: in the distraction-free build, and after the switch back', () => {
    showOne()
    expect(find('show-only-bar')).not.toBeNull()
    act(() => {
      startShell('lean')
      folderHasCome()
    })
    expect(find('show-only-bar')).toBeNull()
    // The mode is Build's, in AI factory: the place line is away there, and the bar says it again.
    act(() => useUI.setState({ appMode: 'factory', factoryView: 'build' }))
    expect(find('show-only-bar')).toBeNull()
    act(() => useUI.setState({ buildOnly: true }))
    expect(find('show-only-bar')?.querySelector('[role="status"]')?.textContent).toBe('Showing 1 of 4 shapes')
    act(() => useUI.setState({ buildOnly: false }))
    expect(find('show-only-bar')).toBeNull()
    act(() => startShell(null))
    expect(find('show-only-bar')).not.toBeNull()
  })

  it('stands as before with no place line: in the classic UI, and in the simple UI until its folder has come (a guard)', () => {
    showOne()
    act(() => startShell('lean'))
    expect(find('show-only-bar')?.querySelector('[role="status"]')?.textContent).toBe('Showing 1 of 4 shapes')
    expect(find('show-everything')?.textContent).toMatch(/^Show everything/)
  })
})

describe('the list of layers hidden here on the stage', () => {
  const list = () => find('layers-hidden')
  const hideTheLayer = () => act(() => ui().setLayersAside([layer]))

  afterEach(() => {
    act(() => {
      ui().setLayersAside([])
      startShell(null)
      asWhereNoFolderCame()
    })
  })

  it('is not in the page while no layer is hidden here: the stage draws nothing of it', () => {
    expect(list()).toBeNull()
    expect(host.innerHTML).not.toContain('layers-hidden')
  })

  it('stands for as long as a layer is hidden here, with a row that brings the layer back', () => {
    hideTheLayer()
    expect(words('layers-hidden')).toBe(`Layers hidden here${store().doc.layers[0].name}`)
    act(() => list()!.querySelector('button')!.click())
    expect([ui().asideLayerIds, list()]).toEqual([[], null])
  })

  it('steps aside during a capture and while one diagram is swapped for another, and is back after each', () => {
    hideTheLayer()
    act(() => useUI.setState({ exporting: true }))
    expect(list()).toBeNull()
    act(() => useUI.setState({ exporting: false }))
    expect(list()).not.toBeNull()
    act(() => ui().setDiagramTransition('leaving'))
    expect(list()).toBeNull()
    act(() => ui().setDiagramTransition(null))
    expect(list()).not.toBeNull()
  })

  it('stands in the simple UI too, where the place line takes the bar of “show only” away', () => {
    act(() => {
      startShell('lean')
      folderHasCome()
    })
    act(() => ui().showOnly([store().addNode({ layerId: layer, kind: 'box', label: 'Shape' })]))
    hideTheLayer()
    expect([find('show-only-bar'), list() !== null]).toEqual([null, true])
  })
})
