// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { doc, node, press, resetApp, select, toasts } from '../../commands/defs/testkit'
import { installHotkeys } from '../../commands/registry'
import { showAndActivate } from '../../scene/stage/sheets/tabHit'
import { useDoc } from '../../store/docStore'
import { FACTORY_VIEWS, useUI } from '../../store/uiStore'
import { deleteLayerByKey, deletingKeyName, keyLetsGo, keyNamedInMenu, layerTheKeyTakes, letLayerGo, takeLayerInHand } from './keyTakes'
import { GROUND_TOOLTIP, LAST_LAYER_MESSAGE, nameTooltip } from './layerMath'
import { layerMenuItems } from './layerMenu'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/** The commands' sample: layers base (shapes a, b, c), mid (shape m) and top (empty), bottom to top. */
const layerIds = () => doc().layers.map((l) => l.id)

let uninstall = () => {}

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})

afterAll(() => uninstall())

beforeEach(() => {
  resetApp()
})

afterEach(() => {
  letLayerGo()
})

describe('Backspace and Delete on a layer taken in hand', () => {
  it('deletes the layer whose tab was clicked on the stage, with its shapes, and says how many went', () => {
    showAndActivate('mid')
    press('Backspace')
    expect(layerIds()).toEqual(['base', 'top'])
    expect(node('m')).toBeUndefined()
    expect(toasts()).toEqual([expect.stringMatching(/^Deleted layer “Mid” with 1 shape\. .*bring it back\.$/)])
  })

  it('brings the layer and its shapes back with one undo', () => {
    showAndActivate('mid')
    press('Delete')
    useDoc.getState().undo()
    expect(layerIds()).toEqual(['base', 'mid', 'top'])
    expect(node('m')?.layerId).toBe('mid')
  })

  it('deletes the layer whose row was clicked in the pane, by Delete as by Backspace', () => {
    useUI.getState().setActiveLayer('top')
    takeLayerInHand('top')
    press('Delete')
    expect(layerIds()).toEqual(['base', 'mid'])
  })

  it('takes one layer for one click: a second press leaves the neighbour that became active', () => {
    showAndActivate('mid')
    press('Backspace')
    press('Backspace')
    expect(layerIds()).toEqual(['base', 'top'])
  })

  it('deletes the selected shapes and never the layer while something is selected', () => {
    select(['a'])
    showAndActivate('mid')
    press('Backspace')
    expect(node('a')).toBeUndefined()
    expect(layerIds()).toEqual(['base', 'mid', 'top'])
    // The selection has changed: the layer is no longer what the key takes.
    press('Backspace')
    expect(layerIds()).toEqual(['base', 'mid', 'top'])
  })

  it('leaves a locked layer and says why', () => {
    useDoc.getState().apply((d) => {
      d.layers[1].locked = true
    })
    showAndActivate('mid')
    press('Backspace')
    expect(layerIds()).toEqual(['base', 'mid', 'top'])
    expect(toasts()).toEqual(['Mid is locked: unlock it to delete it.'])
  })

  it('leaves the only layer of a diagram and says why', () => {
    useDoc.getState().apply((d) => {
      d.layers = [d.layers[0]]
    })
    showAndActivate('base')
    press('Backspace')
    expect(layerIds()).toEqual(['base'])
    expect(toasts()).toEqual([LAST_LAYER_MESSAGE])
  })

  it('leaves the key to a text field', () => {
    showAndActivate('mid')
    const field = document.createElement('input')
    document.body.append(field)
    field.focus()
    const event = press('Backspace', field)
    field.remove()
    expect(event.defaultPrevented).toBe(false)
    expect(layerIds()).toEqual(['base', 'mid', 'top'])
  })
})

describe('a layer is in hand only until something else happens', () => {
  it('takes no layer that was not clicked: the active layer stays under Backspace', () => {
    useUI.getState().setActiveLayer('mid')
    press('Backspace')
    press('Delete')
    expect(layerIds()).toEqual(['base', 'mid', 'top'])
    expect(toasts()).toEqual([])
  })

  it.each([
    ['a press of the pointer anywhere', () => window.dispatchEvent(new Event('pointerdown'))],
    ['Escape', () => press('Escape')],
    ['Shift+2, the chord of Story', () => press('Shift+2')],
    ['Shift+3, the chord of Simulate', () => press('Shift+3')],
    ['an arrow', () => press('ArrowRight')],
    ['Tab', () => press('Tab')],
    ['a letter', () => press('G')],
    ['F6', () => press('F6')],
    ['Enter', () => press('Enter')],
    ['the interface changed with no key', () => useUI.getState().setAppMode(useUI.getState().appMode === 'basic' ? 'factory' : 'basic')],
    ['another layer made active', () => useUI.getState().setActiveLayer('top')],
    ['a shape selected', () => select(['a'])],
    ['a change of the drawing', () => useDoc.getState().apply((d) => void (d.layers[0].name = 'Ground'))],
  ])('lets the layer go at %s', (_what, happens) => {
    showAndActivate('mid')
    expect(layerTheKeyTakes()).toBe('mid')
    happens()
    select([])
    expect(layerTheKeyTakes()).toBeNull()
    press('Backspace')
    expect(layerIds()).toEqual(['base', 'mid', 'top'])
  })

  it('holds the layer of the last click alone', () => {
    showAndActivate('mid')
    showAndActivate('top')
    expect(layerTheKeyTakes()).toBe('top')
  })
})

describe('what leaves the layer in hand', () => {
  it.each(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta'])('a lone %s: a modifier on its own is no key yet', (modifier) => {
    showAndActivate('mid')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: modifier, bubbles: true }))
    expect(layerTheKeyTakes()).toBe('mid')
    press('Backspace')
    expect(layerIds()).toEqual(['base', 'top'])
  })

  it('the wheel: a person looks before they delete', () => {
    showAndActivate('mid')
    window.dispatchEvent(new WheelEvent('wheel', { deltaY: -240, bubbles: true }))
    expect(layerTheKeyTakes()).toBe('mid')
  })

  it('the two keys themselves on a layer that stays: a locked layer is still in hand after it said why', () => {
    useDoc.getState().apply((d) => {
      d.layers[1].locked = true
    })
    showAndActivate('mid')
    press('Delete')
    expect(layerTheKeyTakes()).toBe('mid')
  })

  it('names the keys that end it and the ones that do not', () => {
    expect(['Escape', 'ArrowLeft', 'Tab', 'a', '@', 'F6', 'Enter', ' '].filter(keyLetsGo)).toHaveLength(8)
    expect(['Backspace', 'Delete', 'Shift', 'Control', 'Alt', 'AltGraph', 'Meta'].filter(keyLetsGo)).toEqual([])
  })
})

describe('a change of view ends the layer in hand', () => {
  it.each(FACTORY_VIEWS.map((view) => [view]))('the view %s, reached with no key and no press', (view) => {
    useUI.getState().setFactoryView(view === 'build' ? 'story' : 'build')
    showAndActivate('mid')
    useUI.getState().setFactoryView(view)
    expect(layerTheKeyTakes()).toBeNull()
    press('Backspace')
    expect(layerIds()).toEqual(['base', 'mid', 'top'])
  })
})

describe('the page tells of the key while a layer is in hand', () => {
  const deleteRow = (id: string) => layerMenuItems(id).find((row) => 'id' in row && row.id === 'delete')

  it('the row “Delete layer” of the layer’s own menu shows the key, and of no other layer’s', () => {
    showAndActivate('mid')
    expect(deleteRow('mid')).toMatchObject({ label: 'Delete layer', shortcut: 'Backspace' })
    expect(deleteRow('top')).toMatchObject({ label: 'Delete layer', shortcut: undefined })
  })

  it('shows no key in the menu of a layer that is not in hand', () => {
    useUI.getState().setActiveLayer('mid')
    expect(deleteRow('mid')).toMatchObject({ shortcut: undefined })
  })

  it('still shows it in the menu that the press on the layer in hand asks for, until the next press or key', () => {
    showAndActivate('mid')
    window.dispatchEvent(new Event('pointerdown'))
    expect(layerTheKeyTakes()).toBeNull()
    expect(keyNamedInMenu('mid')).toBe('Backspace')
    press('ArrowDown')
    expect(keyNamedInMenu('mid')).toBeUndefined()
    showAndActivate('mid')
    window.dispatchEvent(new Event('pointerdown'))
    window.dispatchEvent(new Event('pointerdown'))
    expect(keyNamedInMenu('mid')).toBeUndefined()
  })

  it('names no key for a layer the key would leave: a locked layer, the only layer', () => {
    useDoc.getState().apply((d) => {
      d.layers[1].locked = true
    })
    showAndActivate('mid')
    expect([keyNamedInMenu('mid'), deletingKeyName('mid')]).toEqual([undefined, undefined])
    useDoc.getState().apply((d) => {
      d.layers = [d.layers[0]]
    })
    showAndActivate('base')
    expect([keyNamedInMenu('base'), deletingKeyName('base')]).toEqual([undefined, undefined])
  })

  it('the help of the layer’s row ends with the key for as long as the layer is in hand', () => {
    showAndActivate('mid')
    expect(deletingKeyName('mid')).toBe('Backspace')
    expect(deletingKeyName('top')).toBeUndefined()
    press('Escape')
    expect(deletingKeyName('mid')).toBeUndefined()
  })

  it('says the name first, then what the row’s help said, then the key', () => {
    expect(nameTooltip('Agents', false, false, 'Backspace')).toBe('Agents. Backspace deletes it.')
    expect(nameTooltip('A very long name of a layer', true, false, 'Backspace')).toBe('A very long name of a layer. Backspace deletes it.')
    expect(nameTooltip('Systems of record', false, true, 'Backspace')).toBe(`${GROUND_TOOLTIP} Backspace deletes it.`)
    expect(nameTooltip(' ', false, false, 'Backspace')).toBe('This layer. Backspace deletes it.')
  })
})

describe('the key with the keyboard in the list of layers', () => {
  it('deletes the row the keyboard is on', () => {
    deleteLayerByKey('mid')
    expect(layerIds()).toEqual(['base', 'top'])
  })

  it('deletes the selected shapes first and leaves the layer', () => {
    select(['a'])
    deleteLayerByKey('mid')
    expect(node('a')).toBeUndefined()
    expect(layerIds()).toEqual(['base', 'mid', 'top'])
  })

  it('leaves a locked layer with its shapes and says why', () => {
    useDoc.getState().apply((d) => {
      d.layers[1].locked = true
    })
    deleteLayerByKey('mid')
    expect(layerIds()).toEqual(['base', 'mid', 'top'])
    expect(node('m')).toBeDefined()
    expect(toasts()).toEqual(['Mid is locked: unlock it to delete it.'])
  })

  it('leaves the only layer of a diagram and says why', () => {
    useDoc.getState().apply((d) => {
      d.layers = [d.layers[0]]
    })
    deleteLayerByKey('base')
    expect(layerIds()).toEqual(['base'])
    expect(toasts()).toEqual([LAST_LAYER_MESSAGE])
  })
})
