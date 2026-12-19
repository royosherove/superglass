// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { paletteRows } from '../../commands/palette/model'
import { allCommands, getCommand } from '../../commands/registry'
import { bridge } from '../../scene/bridge'
import { openMenuByKey, setMenuByKey } from '../../scene/overlay/menuByKey'
import { StageContextMenu } from '../../scene/overlay/StageContextMenu'
import { trackPresses } from '../../scene/overlay/stageDom'
import { mountFakeStage } from '../../scene/overlay/testing/fakeStage'
import { noteMenuPress, setTabUnderPointer } from '../../scene/stage/sheets/tabHit'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { MenuItem } from '../kit'
import { layerMenuItems } from './layerMenu'
import { askTagMenu, eyeCommand, eyeLabel, openTagMenu, TAG_MENU_LABEL, tagMenuItems } from './tagMenu'
import { useTicks } from './ticks'

/**
 * The menu of a layer's name tag on the 3D stage (a click or a right click on a layer's name hides the layer,
 * or focuses on it, which hides all the others): its
 * first rows, the pane's own rows under them, and when the stage opens it in place of its own.
 */

const AT = { x: 40, y: 60 }
let base = ''
let middle = ''
let top = ''

const layers = () => useDoc.getState().doc.layers
const shown = () => layers().filter((l) => l.visible).map((l) => l.id)
const layer = (id: string) => layers().find((l) => l.id === id)!
/** The words of a menu's rows, a line as "---", greyed rows marked. */
const words = (items: MenuItem[]) =>
  items.map((row) => (row.type === 'separator' ? '---' : row.type === 'label' ? row.label : `${row.label}${row.disabled ? ' (greyed)' : ''}`))
const row = (items: MenuItem[], label: string) => {
  const found = items.find((r) => (r.type === undefined || r.type === 'item') && r.label === label)
  if (!found || found.type === 'separator' || found.type === 'label') throw new Error(`No row "${label}" among: ${words(items).join(' | ')}`)
  return found
}
/** The title of a command, read from the command: a title is never typed here (the titles are being renamed). */
const titleOf = (id: string) => getCommand(id)!.title

beforeAll(() => {
  registerAllCommands()
})

beforeEach(() => {
  useDoc.getState().newDocument('Tags')
  base = layers()[0].id
  middle = useDoc.getState().addLayer({ relativeTo: base, where: 'above' })
  top = useDoc.getState().addLayer({ relativeTo: middle, where: 'above' })
  useUI.setState({ selection: { nodeIds: [], edgeIds: [] }, soloRestore: null, focusLayerIds: [], layerCutId: null, layerCutHeldId: null, toasts: [] })
  useUI.getState().setActiveLayer(base)
  useTicks.setState({ ids: [], alone: null })
  // What the last test left: a press of the other button on a tab is forgotten at the next press anywhere.
  window.dispatchEvent(new Event('pointerdown'))
  for (const id of [base, middle, top]) setTabUnderPointer(id, false)
})

describe('the rows of a tag’s menu', () => {
  it('begin with hide, focus and show all layers; the pane’s own rows follow under a line', () => {
    const items = tagMenuItems(middle, AT)
    expect(words(items).slice(0, 4)).toEqual(['Hide this layer', titleOf('layer.solo'), `${titleOf('layer.showAll')} (greyed)`, '---'])
    const pane = words(layerMenuItems(middle))
    expect(words(items).slice(4, 7)).toEqual(pane.slice(0, 3))
  })

  it('"Show all layers" is the command of the list: greyed with its reason while every layer shows, live once one is hidden', () => {
    expect(row(tagMenuItems(middle, AT), titleOf('layer.showAll'))).toMatchObject({ disabled: true, description: 'Every layer is showing' })
    useDoc.getState().updateLayer(top, { visible: false })
    expect(row(tagMenuItems(middle, AT), titleOf('layer.showAll')).disabled).toBe(false)
  })

  it('its first row hides the layer, in one undo step', () => {
    const steps = useDoc.getState().past.length
    row(tagMenuItems(middle, AT), 'Hide this layer').onSelect?.()
    expect(layer(middle).visible).toBe(false)
    expect(useDoc.getState().past.length).toBe(steps + 1)
  })

  it('on a hidden layer its first row shows the layer again, in one undo step', () => {
    useDoc.getState().updateLayer(middle, { visible: false })
    const steps = useDoc.getState().past.length
    row(tagMenuItems(middle, AT), 'Show this layer').onSelect?.()
    expect(layer(middle).visible).toBe(true)
    expect(useDoc.getState().past.length).toBe(steps + 1)
  })

  describe('hidden from its tag while it is the layer in hand, the layer hands the work on (so that the layer beneath it is easy to work on)', () => {
    /** The messages the app has put up. */
    const said = () => useUI.getState().toasts.map((toast) => toast.message)
    /** Takes the layer in hand and hides it by the first row of its tag's menu. */
    const hideInHand = (id: string) => {
      useUI.getState().setActiveLayer(id)
      row(tagMenuItems(id, AT), 'Hide this layer').onSelect?.()
    }

    it('to the shown layer beneath it, and a message names the layer that is in hand now', () => {
      useDoc.getState().updateLayer(base, { name: 'Data' })
      hideInHand(middle)
      expect(layer(middle).visible).toBe(false)
      expect(useUI.getState().activeLayerId).toBe(base)
      expect(said()).toEqual(['Now on layer “Data”.'])
    })

    it('to the nearest shown layer beneath: a hidden one between them is passed over', () => {
      useDoc.getState().updateLayer(middle, { visible: false })
      hideInHand(top)
      expect(useUI.getState().activeLayerId).toBe(base)
    })

    it('to the next shown layer above, where none is beneath', () => {
      hideInHand(base)
      expect(useUI.getState().activeLayerId).toBe(middle)
    })

    it('never to a layer that a cut has taken off the stage: with no other layer on it, the layer stays in hand and nothing is said', () => {
      useUI.setState({ layerCutId: base })
      hideInHand(base)
      expect(useUI.getState().activeLayerId).toBe(base)
      expect(said()).toEqual([])
    })

    it('stays in hand where no other layer is shown, as it always did, and nothing is said', () => {
      useDoc.getState().updateLayer(base, { visible: false })
      useDoc.getState().updateLayer(top, { visible: false })
      hideInHand(middle)
      expect(useUI.getState().activeLayerId).toBe(middle)
      expect(said()).toEqual([])
    })
  })

  it('lets go of what was selected on the layer that is hidden, as the pane’s eye does', () => {
    const shape = useDoc.getState().addNode({ layerId: middle, x: 0, z: 0 })
    useUI.getState().select({ nodeIds: [shape] })
    row(tagMenuItems(middle, AT), 'Hide this layer').onSelect?.()
    expect(useUI.getState().selection.nodeIds).toEqual([])
  })

  it('the focus row hides every other layer and remembers them, with no undo step; the same row gives them back', () => {
    useDoc.getState().updateLayer(top, { visible: false })
    const steps = useDoc.getState().past.length
    row(tagMenuItems(middle, AT), titleOf('layer.solo')).onSelect?.()
    expect(shown()).toEqual([middle])
    expect(useDoc.getState().past.length).toBe(steps)
    expect(useUI.getState().activeLayerId).toBe(middle)
    // The layer that is alone: no row hides it, and the focus row is the way back, in the pane's words.
    const alone = tagMenuItems(middle, AT)
    const back = layerMenuItems(middle).find((r) => (r.type === undefined || r.type === 'item') && r.id === 'solo')
    expect(words(alone).slice(0, 3)).toEqual([words([back!])[0], titleOf('layer.showAll'), '---'])
    row(alone, words([back!])[0]).onSelect?.()
    expect(shown()).toEqual([base, middle])
  })

  it('"Show all layers" after a focus shows every layer', () => {
    row(tagMenuItems(middle, AT), titleOf('layer.solo')).onSelect?.()
    row(tagMenuItems(top, AT), titleOf('layer.showAll')).onSelect?.()
    expect(shown()).toEqual([base, middle, top])
  })

  it('says "focus" once, for hiding the others; the pane’s rows for dimming them are on the tag under words that say "dim"', () => {
    useUI.setState({ focusLayerIds: [base] })
    const items = words(tagMenuItems(middle, AT))
    expect(items.filter((w) => /focus/i.test(w))).toEqual([titleOf('layer.solo')])
    const dimming = words(layerMenuItems(middle)).filter((w) => /\bdim|bright/i.test(w))
    expect(dimming).toHaveLength(2)
    expect(items).toEqual(expect.arrayContaining(dimming))
  })

  it('the list of commands answers "focus" with the deed a tag calls focus as well: it is found under the owner\'s word', () => {
    const found = paletteRows(allCommands(), 'focus').flatMap((r) => (r.type === 'command' ? [r.command.id] : []))
    expect(found).toContain('layer.solo')
  })

  it('has no line with nothing to separate', () => {
    for (const id of [base, middle, top]) {
      const items = words(tagMenuItems(id, AT))
      expect(items.some((w, i) => w === '---' && items[i - 1] === '---')).toBe(false)
      expect(items[0]).not.toBe('---')
      expect(items[items.length - 1]).not.toBe('---')
    }
  })

  it('is empty for a layer that has gone', () => {
    expect(tagMenuItems('nowhere', AT)).toEqual([])
  })

  it('with two layers ticked, on the tag of one of them: a row merges the ticked layers into that one, in one undo step; with one ticked there is no such row', () => {
    useTicks.setState({ ids: [top], alone: null })
    expect(words(tagMenuItems(top, AT)).some((label) => label.startsWith('Merge the ticked'))).toBe(false)
    useTicks.setState({ ids: [top, base], alone: null })
    const steps = useDoc.getState().past.length
    row(tagMenuItems(base, AT), 'Merge the ticked layers into this one').onSelect?.()
    expect([layers().map((l) => l.id), useTicks.getState().ids, useDoc.getState().past.length - steps]).toEqual([[base, middle], [], 1])
  })
})

describe('what the eye at a tag’s end says', () => {
  it('names the layer and what a click does', () => {
    useDoc.getState().updateLayer(middle, { name: 'Agents' })
    expect(eyeLabel(layer(middle), false)).toBe('Hide the layer Agents')
    useDoc.getState().updateLayer(middle, { visible: false })
    expect(eyeLabel(layer(middle), false)).toBe('Show the layer Agents')
  })

  it('on the layer that is shown alone: the way back to the others, in the words of the pane’s row', () => {
    row(tagMenuItems(middle, AT), titleOf('layer.solo')).onSelect?.()
    expect(eyeLabel(layer(middle), true)).toBe(words(tagMenuItems(middle, AT))[0])
  })

  it('shows the key of the row with its words: of hiding and showing, and on the layer shown alone of the way back', () => {
    row(tagMenuItems(middle, AT), titleOf('layer.solo')).onSelect?.()
    expect(getCommand(eyeCommand(true))!.keys).toEqual(getCommand('layer.solo')!.keys)
    expect(getCommand(eyeCommand(false))!.keys).toEqual(getCommand('layer.toggleVisible')!.keys)
  })
})

describe('when the stage’s menu is a tag’s', () => {
  it('not while it is asked on no tag', () => {
    expect(openTagMenu(AT)).toBeNull()
  })

  it('for the tab the other button went down on: that layer’s menu, where the pointer is, and the layer comes in hand', () => {
    noteMenuPress(top)
    const menu = openTagMenu(AT)
    expect(menu).toMatchObject({ label: TAG_MENU_LABEL, at: AT })
    expect(words(menu!.items)[0]).toBe('Hide this layer')
    expect(useUI.getState().activeLayerId).toBe(top)
  })

  it('not for the tab the pointer was left on: the menu’s key is the keyboard’s, and asks no tag but through its eye', () => {
    setTabUnderPointer(middle, true)
    const menu = openTagMenu(AT)
    setTabUnderPointer(middle, false)
    expect(menu).toBeNull()
    expect(useUI.getState().activeLayerId).toBe(base)
  })

  it('for the tab a press that is still down rests on, asked without the other button (a Mac’s Ctrl-click, a finger held still): that layer’s menu, where it was asked', () => {
    const untrack = trackPresses()
    window.dispatchEvent(Object.assign(new Event('pointerdown'), { buttons: 1 }))
    setTabUnderPointer(middle, true)
    const menu = openTagMenu(AT)
    setTabUnderPointer(middle, false)
    untrack()
    expect(menu).toMatchObject({ label: TAG_MENU_LABEL, at: AT })
    expect(useUI.getState().activeLayerId).toBe(middle)
  })

  it('that press has its menu once: the next menu, asked for by a key, is not that tab’s', () => {
    noteMenuPress(top)
    openTagMenu(AT)
    expect(openTagMenu(AT)).toBeNull()
  })

  it('hiding a layer from its menu gives the work back to the layer it was on: the hidden one would refuse the next shape', () => {
    useUI.getState().setActiveLayer(base)
    noteMenuPress(top)
    row(openTagMenu(AT)!.items, 'Hide this layer').onSelect?.()
    expect(layer(top).visible).toBe(false)
    expect(useUI.getState().activeLayerId).toBe(base)
  })

  it('showing a hidden layer from its menu leaves it in hand: it is there to work on', () => {
    useDoc.getState().updateLayer(top, { visible: false })
    noteMenuPress(top)
    row(openTagMenu(AT)!.items, 'Show this layer').onSelect?.()
    expect(useUI.getState().activeLayerId).toBe(top)
  })

  describe('asked by the eye at a tag’s end', () => {
    /** What the stage's menu would show: the eye asks through the one opening (overlay/menuByKey.ts). */
    let opened: ReturnType<typeof openTagMenu> = null

    beforeEach(() => {
      opened = null
      setMenuByKey(() => {
        opened = openTagMenu(AT)
      })
    })

    afterEach(() => setMenuByKey(null))

    it('that eye’s layer, where the eye asked, wherever the pointer was left', () => {
      setTabUnderPointer(base, true)
      askTagMenu(top, { x: 5, y: 6 })
      expect(opened).toMatchObject({ label: TAG_MENU_LABEL, at: { x: 5, y: 6 } })
      expect(useUI.getState().activeLayerId).toBe(top)
    })

    it('for that one opening: the next menu is not the eye’s', () => {
      askTagMenu(top, { x: 5, y: 6 })
      expect(openTagMenu(AT)).toBeNull()
    })
  })

  it('not for a layer that has gone since the press', () => {
    noteMenuPress('nowhere')
    expect(openTagMenu(AT)).toBeNull()
  })

  describe('on the page', () => {
    let root: Root

    beforeEach(() => {
      ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
      // jsdom has no layout, so it leaves this out; an open menu calls it for its highlighted row.
      Element.prototype.scrollIntoView = () => {}
      useUI.setState({ exporting: false, diagramTransition: null, dialog: null })
      mountFakeStage()
      document.body.innerHTML = '<div class="app__stage"><div class="app__canvas"></div><div id="overlay"></div></div>'
      const overlay = document.getElementById('overlay')!
      root = createRoot(overlay.appendChild(document.createElement('div')))
      act(() => root.render(<StageContextMenu host={{ current: overlay }} />))
    })

    afterEach(() => {
      act(() => root.unmount())
      document.body.innerHTML = ''
      bridge.store = null
    })

    const menuNames = () => [...document.querySelectorAll('[role="menu"]')].map((menu) => menu.getAttribute('aria-label'))

    it('the menu’s key opens the stage’s own menu while it is asked on no tag', () => {
      act(() => openMenuByKey())
      expect(menuNames()).toEqual(['Stage menu'])
    })

    it('the menu’s key with a shape selected opens the shape’s menu, wherever the pointer was left: on a layer’s name too', () => {
      const shape = useDoc.getState().addNode({ layerId: base, x: 0, z: 0 })
      useUI.getState().select({ nodeIds: [shape] })
      setTabUnderPointer(top, true)
      act(() => openMenuByKey())
      setTabUnderPointer(top, false)
      expect(menuNames()).toEqual(['Shape menu'])
      expect(useUI.getState().activeLayerId).toBe(base)
    })

    it('the menu’s key with nothing selected and the pointer left on a layer’s name opens the stage’s own menu', () => {
      setTabUnderPointer(top, true)
      act(() => openMenuByKey())
      setTabUnderPointer(top, false)
      expect(menuNames()).toEqual(['Stage menu'])
    })

    it('an eye that asks opens its layer’s menu, not the stage’s', () => {
      act(() => askTagMenu(middle, { x: 30, y: 40 }))
      expect(menuNames()).toEqual([TAG_MENU_LABEL])
      expect(document.querySelector('[role="menuitem"]')?.textContent).toContain('Hide this layer')
    })

    it('after a tab’s menu has closed, the menu’s key opens the stage’s own again', () => {
      noteMenuPress(top)
      act(() => openMenuByKey())
      act(() => void document.querySelector('[role="menu"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
      act(() => openMenuByKey())
      expect(menuNames()).toEqual(['Stage menu'])
    })

    it('a press of the other button on a tab opens that layer’s menu, not the stage’s', () => {
      noteMenuPress(top)
      act(() => openMenuByKey())
      expect(menuNames()).toEqual([TAG_MENU_LABEL])
      expect(useUI.getState().activeLayerId).toBe(top)
    })
  })
})
