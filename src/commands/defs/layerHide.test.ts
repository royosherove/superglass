// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../../api/ops'
import { createDocument } from '../../model/defaults'
import type { ID } from '../../model/types'
import { hideLayersAsPerson, setLayersAside } from '../../remote/viewReach'
import { useDoc } from '../../store/docStore'
import { hiddenByPerson, useUI } from '../../store/uiStore'
import { commandHint, commandUnavailable } from '../meta'
import { heardWhilePresenting } from '../presentKeys'
import { commandsForChord, getCommand, installHotkeys, isEnabled, runCommand } from '../registry'
import { layersListed } from '../../ui/layersHidden/stands'
import { registerAllCommands } from './index'
import { HIDE_LAYER_HERE, HIDE_LAYER_HERE_HINT, HIDE_LAYER_HERE_TITLE } from './layerHide'
import { press } from './testkit'

/** "Hide layer here": the layer in hand goes from this window alone, and Escape leaves it hidden. */

const layer = (name: string): ID => useDoc.getState().doc.layers.find((one) => one.name === name)!.id
const startUi = useUI.getState()
const startDoc = useDoc.getState()

beforeEach(() => {
  const doc = applyOps(createDocument('Hide'), [
    { op: 'addLayer', name: 'Data' },
    { op: 'addLayer', name: 'Archive' },
    { op: 'addShape', concept: 'database', label: 'Orders DB', layer: 'Data' },
  ]).doc
  useDoc.setState((s) => ({ doc, past: [], future: [], revision: s.revision + 1 }))
  useUI.setState({ selection: { nodeIds: [], edgeIds: [] }, shownNodeIds: null, asideLayerIds: [], toasts: [], activeLayerId: layer('Data') })
  registerAllCommands()
})

afterEach(() => {
  useUI.setState(startUi, true)
  useDoc.setState(startDoc, true)
})

describe('Hide layer here', () => {
  it('hides the layer in hand in this window alone: the drawing and the steps of Undo are as they were, nothing is said, and a layer on the stage is in hand', () => {
    const before = JSON.stringify(useDoc.getState().doc)
    expect(runCommand(HIDE_LAYER_HERE)).toBe(true)
    expect(useUI.getState().asideLayerIds).toEqual([layer('Data')])
    expect(hiddenByPerson(useUI.getState())).toEqual([layer('Data')])
    expect(JSON.stringify(useDoc.getState().doc)).toBe(before)
    expect(useDoc.getState().past).toEqual([])
    expect(useUI.getState().toasts).toEqual([])
    expect(useUI.getState().asideLayerIds).not.toContain(useUI.getState().activeLayerId)
  })

  it('says in its second line that nothing is saved, and is grey with one sentence only where the layer in hand is hidden here already', () => {
    const command = getCommand(HIDE_LAYER_HERE)!
    expect([command.title, command.group, commandHint(HIDE_LAYER_HERE)]).toEqual([HIDE_LAYER_HERE_TITLE, 'Layers', HIDE_LAYER_HERE_HINT])
    expect([HIDE_LAYER_HERE_TITLE, HIDE_LAYER_HERE_HINT]).toEqual(['Hide layer here', 'In this window only. Nothing is saved'])
    expect(commandUnavailable(HIDE_LAYER_HERE)).toBeUndefined()
    hideLayersAsPerson([layer('Data')])
    useUI.setState({ activeLayerId: layer('Data') })
    expect(commandUnavailable(HIDE_LAYER_HERE)).toBe('This layer is hidden here already')
    expect(runCommand(HIDE_LAYER_HERE)).toBe(false)
  })

  it('stands alone on its chord, which a Mac reads by the place of the key, whatever sign Option and Shift type there', async () => {
    expect(commandsForChord('Alt+Shift+U').map((command) => command.id)).toEqual([HIDE_LAYER_HERE])
    vi.stubGlobal('navigator', { platform: 'MacIntel', userAgent: '' })
    vi.resetModules()
    try {
      const registry = await import('../registry')
      expect(registry.IS_MAC).toBe(true)
      // A US keyboard types an umlaut's sign there with Shift held, a German one an acute accent, a French one a superscript.
      const read = ['¨', 'Dead', 'Á', 'ª'].map((key) => registry.chordsFromEvent(new KeyboardEvent('keydown', { key, code: 'KeyU', altKey: true, shiftKey: true })))
      expect(read).toEqual([['Alt+Shift+U'], ['Alt+Shift+U'], ['Alt+Shift+U'], ['Alt+Shift+U']])
    } finally {
      vi.unstubAllGlobals()
      vi.resetModules()
    }
  })

  it('stays silent on its key while a person presents, and does not run from a text field', () => {
    expect(heardWhilePresenting(HIDE_LAYER_HERE)).toBe(false)
    expect(getCommand(HIDE_LAYER_HERE)?.allowInInputs).toBeFalsy()
  })
})

describe('Hide layer here, where the list on the stage could not show the way back', () => {
  let uninstall = () => {}
  beforeEach(() => {
    uninstall = installHotkeys(window)
  })
  afterEach(() => uninstall())

  /** The key of the command, as a keyboard sends it to the page. */
  const key = () => press('Alt+Shift+U')
  const hidden = () => useUI.getState().asideLayerIds

  it('is grey while a person presents, by the list of commands and by the key alike, and says to stop presenting first', () => {
    useUI.setState({ presenting: true })
    expect(commandUnavailable(HIDE_LAYER_HERE)).toMatch(/^Stop presenting( \(.+\))? first$/)
    expect(runCommand(HIDE_LAYER_HERE)).toBe(false)
    key()
    expect(hidden()).toEqual([])
    useUI.setState({ presenting: false })
    expect(commandUnavailable(HIDE_LAYER_HERE)).toBeUndefined()
    key()
    expect(hidden()).toEqual([layer('Data')])
  })

  it('is grey with the interface hidden, by the key and by the list of commands alike, and says to show the interface first', () => {
    useUI.setState({ showUI: false })
    expect(commandUnavailable(HIDE_LAYER_HERE)).toMatch(/^Show the interface first( \(.+\))?$/)
    key()
    expect(runCommand(HIDE_LAYER_HERE)).toBe(false)
    expect(hidden()).toEqual([])
    useUI.setState({ showUI: true })
    expect(commandUnavailable(HIDE_LAYER_HERE)).toBeUndefined()
    key()
    expect(hidden()).toEqual([layer('Data')])
  })

  it('is grey while a picture of the stage is made, and says so', () => {
    useUI.setState({ exporting: true })
    expect(commandUnavailable(HIDE_LAYER_HERE)).toBe('An export is still being made')
    key()
    expect(runCommand(HIDE_LAYER_HERE)).toBe(false)
    expect(hidden()).toEqual([])
  })

  it('is live exactly where the list would stand with the layer in it: in each of the eight states of the interface, of presenting and of a picture being made, and in the distraction-free build', () => {
    const { layers } = useDoc.getState().doc
    for (const showUI of [true, false]) {
      for (const presenting of [false, true]) {
        for (const exporting of [false, true]) {
          // One state at a time from the open interface: the end of presenting is followed by the store's own steps.
          useUI.setState({ showUI: true, presenting: false, exporting: false })
          useUI.setState({ showUI, presenting, exporting })
          const now = useUI.getState()
          expect([now.showUI, now.presenting, now.exporting]).toEqual([showUI, presenting, exporting])
          const stands = layersListed(layers, { ...now, asideLayerIds: [layer('Data')] }).length === 1
          expect(stands).toBe(showUI && !presenting && !exporting)
          expect([showUI, presenting, exporting, isEnabled(getCommand(HIDE_LAYER_HERE)!), commandUnavailable(HIDE_LAYER_HERE) === undefined]).toEqual([showUI, presenting, exporting, stands, stands])
        }
      }
    }
    useUI.setState({ showUI: true, presenting: false, exporting: false, buildOnly: true })
    expect(layersListed(layers, { ...useUI.getState(), asideLayerIds: [layer('Data')] })).toHaveLength(1)
    expect(runCommand(HIDE_LAYER_HERE)).toBe(true)
    expect(hidden()).toEqual([layer('Data')])
  })
})

describe('Escape, with a layer that the person hid', () => {
  it('leaves that layer hidden, and still brings back what an agent hid beside it', () => {
    runCommand(HIDE_LAYER_HERE)
    runCommand('tool.cancel')
    expect(useUI.getState().asideLayerIds).toEqual([layer('Data')])
    setLayersAside([layer('Archive')])
    expect(useUI.getState().asideLayerIds).toEqual([layer('Data'), layer('Archive')])
    runCommand('tool.cancel')
    expect(useUI.getState().asideLayerIds).toEqual([layer('Data')])
    expect(hiddenByPerson(useUI.getState())).toEqual([layer('Data')])
    runCommand('view.showAll')
    expect(useUI.getState().asideLayerIds).toEqual([])
  })

  it('ends the person’s own “show only” and leaves that layer hidden: what an agent hid comes back, and what is said names the layer that stays and the way back', () => {
    const doc = applyOps(useDoc.getState().doc, [{ op: 'addShape', concept: 'database', label: 'Old DB', layer: 'Archive' }, { op: 'addLayer', name: 'Logs' }]).doc
    useDoc.setState((s) => ({ doc, revision: s.revision + 1 }))
    runCommand(HIDE_LAYER_HERE)
    setLayersAside([layer('Logs')])
    useUI.getState().showOnly([Object.values(doc.nodes).find((node) => node.label === 'Old DB')!.id])
    useUI.setState({ toasts: [] })
    runCommand('tool.cancel')
    expect(useUI.getState().shownNodeIds).toBeNull()
    expect(useUI.getState().asideLayerIds).toEqual([layer('Data')])
    expect(hiddenByPerson(useUI.getState())).toEqual([layer('Data')])
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual(['Show only is off. The layer Data, which you hid here, stays hidden: Show everything (Alt+Shift+Q) brings it back.'])
    // The next press has nothing of the drawing's to let go: the layer is still hidden, and "Show everything" brings it back.
    runCommand('tool.cancel')
    expect(useUI.getState().asideLayerIds).toEqual([layer('Data')])
    runCommand('view.showAll')
    expect(useUI.getState().asideLayerIds).toEqual([])
  })

  it('says “Showing everything again” with the count of shapes only where no layer stays hidden by hand', () => {
    const doc = applyOps(useDoc.getState().doc, [{ op: 'addShape', concept: 'database', label: 'Old DB', layer: 'Archive' }]).doc
    useDoc.setState((s) => ({ doc, revision: s.revision + 1 }))
    setLayersAside([layer('Data')])
    useUI.getState().showOnly([Object.values(doc.nodes).find((node) => node.label === 'Old DB')!.id])
    useUI.setState({ toasts: [] })
    runCommand('tool.cancel')
    expect([useUI.getState().shownNodeIds, useUI.getState().asideLayerIds]).toEqual([null, []])
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual(['Showing everything again: all 2 shapes.'])
  })
})
