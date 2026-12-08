import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerCommands } from '../../commands/registry'
import type { Command } from '../../commands/registry'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import {
  addLayer,
  deleteLayer,
  focusOnLayer,
  renameLayer,
  setDive,
  setLayerFocus,
  setReveal,
  toggleLayerVisible,
  toggleSolo,
} from './layerOps'

/**
 * The same actions with commands in the registry: the panel must run the command (not its own fallback),
 * make the row active first because layer commands act on the active layer, and cope with the different
 * ways a command might reasonably be written.
 */

function sample(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Base', 0, 'base'), createLayer('Mid', 1, 'mid'), createLayer('Top', 2, 'top')]
  doc.groundLayerId = 'base'
  const node = createNode({ id: 'c', layerId: 'mid' })
  doc.nodes[node.id] = node
  return doc
}

const doc = () => useDoc.getState().doc
const ui = () => useUI.getState()
const visible = () => Object.fromEntries(doc().layers.map((l) => [l.id, l.visible]))

function command(id: string, run: () => void, extra: Partial<Command> = {}): Command {
  return { id, title: id, group: 'Layers', run, ...extra }
}

/** A straightforward `layer.solo`: a pure toggle for the active layer that knows nothing about switching. */
function plainSolo(): void {
  const { soloRestore, activeLayerId, setSoloRestore } = useUI.getState()
  if (soloRestore) {
    useDoc.getState().apply((d) => {
      for (const layer of d.layers) layer.visible = soloRestore[layer.id] ?? true
    })
    setSoloRestore(null)
    return
  }
  setSoloRestore(Object.fromEntries(useDoc.getState().doc.layers.map((l) => [l.id, l.visible])))
  useDoc.getState().apply((d) => {
    for (const layer of d.layers) layer.visible = layer.id === activeLayerId
  })
}

let stopSync = () => {}

beforeEach(() => {
  vi.useFakeTimers()
  useDoc.getState().setDocument(sample())
  useUI.setState({
    activeLayerId: 'base',
    selection: { nodeIds: [], edgeIds: [] },
    soloRestore: null,
    renamingLayerId: null,
    focusLayerIds: [],
    dive: true,
    reveal: false,
    toasts: [],
  })
  stopSync = startStoreSync()
})

afterEach(() => {
  stopSync()
  vi.useRealTimers()
})

describe('with a layer.solo command', () => {
  const runs = vi.fn()

  beforeEach(() => {
    runs.mockClear()
    registerCommands([
      command('layer.solo', () => {
        runs()
        plainSolo()
      }),
    ])
  })

  it('makes the row active, then lets the command do the work', () => {
    toggleSolo('mid')
    expect(runs).toHaveBeenCalledTimes(1)
    expect(ui().activeLayerId).toBe('mid')
    expect(visible()).toEqual({ base: false, mid: true, top: false })
  })

  it('brings everything back when the soloed row is asked again', () => {
    toggleSolo('mid')
    toggleSolo('mid')
    expect(runs).toHaveBeenCalledTimes(2)
    expect(visible()).toEqual({ base: true, mid: true, top: true })
    expect(ui().soloRestore).toBeNull()
  })

  it('ends up on the new row when a different layer was soloed', () => {
    toggleSolo('mid')
    toggleSolo('top')
    expect(visible()).toEqual({ base: false, mid: false, top: true })
    // and what it remembers is the picture from before any solo
    toggleSolo('top')
    expect(visible()).toEqual({ base: true, mid: true, top: true })
  })

  it('leaves solo through the eye of the soloed layer', () => {
    toggleSolo('mid')
    toggleLayerVisible('mid')
    expect(visible()).toEqual({ base: true, mid: true, top: true })
    expect(ui().soloRestore).toBeNull()
  })
})

describe('with a layer.solo command that switches by itself', () => {
  it('does not run it a second time', () => {
    const runs = vi.fn()
    registerCommands([
      command('layer.solo', () => {
        runs()
        const { soloRestore, activeLayerId, setSoloRestore } = useUI.getState()
        const layers = useDoc.getState().doc.layers
        const alone = layers.filter((l) => l.visible)
        if (soloRestore && alone.length === 1 && alone[0].id === activeLayerId) {
          plainSolo()
          return
        }
        if (!soloRestore) setSoloRestore(Object.fromEntries(layers.map((l) => [l.id, l.visible])))
        useDoc.getState().apply((d) => {
          for (const layer of d.layers) layer.visible = layer.id === activeLayerId
        })
      }),
    ])
    toggleSolo('mid')
    toggleSolo('top')
    expect(runs).toHaveBeenCalledTimes(2)
    expect(visible()).toEqual({ base: false, mid: false, top: true })
  })
})

describe('with a layer.delete command', () => {
  it('deletes the row that was asked for, not whichever layer was active', () => {
    registerCommands([command('layer.delete', () => useDoc.getState().removeLayer(useUI.getState().activeLayerId))])
    deleteLayer('mid')
    expect(doc().layers.map((l) => l.id)).toEqual(['base', 'top'])
  })

  it('adds the undo toast when the command stays silent', () => {
    registerCommands([command('layer.delete', () => useDoc.getState().removeLayer(useUI.getState().activeLayerId))])
    deleteLayer('mid')
    expect(ui().toasts.map((t) => t.message)).toEqual([expect.stringMatching(/^Deleted layer “Mid” with 1 shape\./)])
  })

  it('does not say it twice when the command announces the deletion itself', () => {
    registerCommands([
      command('layer.delete', () => {
        useDoc.getState().removeLayer(useUI.getState().activeLayerId)
        useUI.getState().toast('Layer deleted')
      }),
    ])
    deleteLayer('mid')
    expect(ui().toasts.map((t) => t.message)).toEqual(['Layer deleted'])
  })

  it('says nothing when the command is disabled and the layer stays', () => {
    registerCommands([command('layer.delete', () => useDoc.getState().removeLayer('mid'), { enabled: () => false })])
    deleteLayer('mid')
    expect(doc().layers).toHaveLength(3)
    expect(ui().toasts).toHaveLength(0)
  })
})

describe('with other layer commands', () => {
  it('runs layer.addAbove instead of its own fallback', () => {
    const run = vi.fn()
    registerCommands([command('layer.addAbove', run)])
    addLayer('above')
    expect(run).toHaveBeenCalledTimes(1)
    expect(doc().layers).toHaveLength(3)
  })

  it('makes the row active before layer.rename runs', () => {
    registerCommands([command('layer.rename', () => useUI.getState().setRenamingLayer(useUI.getState().activeLayerId))])
    renameLayer('top')
    expect(ui().renamingLayerId).toBe('top')
  })
})

/** `layer.focus` as the contract has it: focus on for the active layer, or off. */
function plainFocus(): void {
  const { focusLayerIds, activeLayerId, setFocusLayers } = useUI.getState()
  setFocusLayers(focusLayerIds.length > 0 ? [] : [activeLayerId])
}

describe('with a layer.focus command', () => {
  const runs = vi.fn()

  beforeEach(() => {
    runs.mockClear()
    registerCommands([
      command('layer.focus', () => {
        runs()
        plainFocus()
      }),
    ])
  })

  it('lets the command switch focus on and off', () => {
    useUI.getState().setActiveLayer('mid')
    setLayerFocus(true)
    expect(runs).toHaveBeenCalledTimes(1)
    expect(ui().focusLayerIds).toEqual(['mid'])
    setLayerFocus(false)
    expect(runs).toHaveBeenCalledTimes(2)
    expect(ui().focusLayerIds).toEqual([])
  })

  it('does not run it when the switch is already where it was put', () => {
    setLayerFocus(false)
    useUI.getState().setFocusLayers(['base', 'top'])
    setLayerFocus(true)
    expect(runs).not.toHaveBeenCalled()
    expect(ui().focusLayerIds).toEqual(['base', 'top'])
  })

  it('makes the row active first when its menu asks for focus, so the command focuses on that row', () => {
    focusOnLayer('top')
    expect(runs).toHaveBeenCalledTimes(1)
    expect(ui().activeLayerId).toBe('top')
    expect(ui().focusLayerIds).toEqual(['top'])
  })

  it('moves the focus by itself when it is already on: the command would switch it off', () => {
    useUI.getState().setFocusLayers(['base', 'mid'])
    focusOnLayer('top')
    expect(runs).not.toHaveBeenCalled()
    expect(ui().focusLayerIds).toEqual(['top'])
  })
})

describe('with a toggle command that does not get there', () => {
  it('still ends with focus where the switch was put when the command is disabled', () => {
    const run = vi.fn()
    registerCommands([command('layer.focus', run, { enabled: () => false })])
    setLayerFocus(true)
    expect(run).not.toHaveBeenCalled()
    expect(ui().focusLayerIds).toEqual(['base'])
    setLayerFocus(false)
    expect(ui().focusLayerIds).toEqual([])
  })

  it('still ends with focus where the switch was put when the command fails', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    registerCommands([
      command('layer.focus', () => {
        throw new Error('not today')
      }),
    ])
    setLayerFocus(true)
    expect(ui().focusLayerIds).toEqual(['base'])
    quiet.mockRestore()
  })
})

describe('with a view.dive command', () => {
  it('lets the command switch the fading off and on', () => {
    const runs = vi.fn()
    registerCommands([
      command('view.dive', () => {
        runs()
        useUI.getState().setDive(!useUI.getState().dive)
      }),
    ])
    setDive(false)
    expect(ui().dive).toBe(false)
    setDive(false)
    setDive(true)
    expect(ui().dive).toBe(true)
    expect(runs).toHaveBeenCalledTimes(2)
  })

  it('still ends where the switch was put when the command declines to run', () => {
    registerCommands([command('view.dive', () => {}, { enabled: () => false })])
    setDive(false)
    expect(ui().dive).toBe(false)
  })
})

describe('with a view.reveal command', () => {
  it('lets the command switch the reveal on and off', () => {
    const runs = vi.fn()
    registerCommands([
      command('view.reveal', () => {
        runs()
        useUI.getState().setReveal(!useUI.getState().reveal)
      }),
    ])
    setReveal(true)
    expect(ui().reveal).toBe(true)
    setReveal(true)
    setReveal(false)
    expect(ui().reveal).toBe(false)
    expect(runs).toHaveBeenCalledTimes(2)
  })

  it('still ends where the switch was put when the command declines to run', () => {
    registerCommands([command('view.reveal', () => {}, { enabled: () => false })])
    setReveal(true)
    expect(ui().reveal).toBe(true)
  })
})
