// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { copyImageToClipboard, quickExport } from '../../export'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import { LIMITS } from '../../model/validate'
import * as persistence from '../../persistence'
import { bridge } from '../../scene/bridge'
import { HANDLE } from '../../sim/handle'
import { useLiveFeed } from '../../sim/liveFeed'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { NAME_ROOM_ALONE } from '../../ui/phases/words'
import { commandHint, commandMeta, commandUnavailable } from '../meta'
import { openedToAddAShape } from '../palette/openedFor'
import { getCommand, installHotkeys, isEnabled, runCommand } from '../registry'
import { stepSpeed } from './flow'
import { registerAllCommands } from './index'
import { doc, press, resetApp, select, toasts, ui } from './testkit'
import type { FakeCamera } from './testkit'

const sim = vi.hoisted(() => ({
  playing: false,
  liveFeedOpen: false,
  toggle: vi.fn(),
  stop: vi.fn(),
  burst: vi.fn(),
  toggleLiveFeed: vi.fn(),
}))

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())
vi.mock('../../sim/simStore', () => ({ useSim: { getState: () => sim } }))

// Here there is a previous diagram to reopen: the stand-in's own answer is that there is none.
vi.mocked(persistence.canReopenPrevious).mockReturnValue(true)

let camera: FakeCamera
let uninstall = () => {}

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})

afterAll(() => uninstall())

beforeEach(() => {
  vi.clearAllMocks()
  sim.playing = false
  camera = resetApp()
})

const enabled = (id: string) => isEnabled(getCommand(id)!)
const checked = (id: string) => getCommand(id)!.checked?.()
const settings = () => doc().settings

describe('“Show everything” while a phase holds the stage', () => {
  it('says the phase by its name, whole: a phase has no longer name than a message has room for', () => {
    const longest = 'P'.repeat(LIMITS.phaseName)
    expect(LIMITS.phaseName).toBeLessThanOrEqual(NAME_ROOM_ALONE)
    resetApp(phasesFixture())
    useUI.setState({ appMode: 'factory', factoryView: 'phases', phaseAt: null })
    expect(useDoc.getState().setPhases([{ id: FIXTURE_PHASES.today, name: `${longest}Q` }]).ok).toBe(false)
    useDoc.getState().setPhases([{ id: FIXTURE_PHASES.today, name: longest }])
    ui().showPhase(FIXTURE_PHASES.today)
    select(['n_ticket', 'n_build'])
    runCommand('view.showOnlySelection')
    runCommand('view.showAll')
    expect(toasts().at(-1)).toBe(`Showing everything of “${longest}”.`)
  })
})

describe('view mode', () => {
  it('switches between the 2D and the 3D view', () => {
    press('3')
    expect(ui().viewMode).toBe('3d')
    expect(checked('view.3d')).toBe(true)
    press('2')
    expect(ui().viewMode).toBe('2d')
    expect(checked('view.2d')).toBe(true)
    press('`')
    expect(ui().viewMode).toBe('3d')
    press('`')
    expect(ui().viewMode).toBe('2d')
  })

  it('goes to a preset viewpoint, switching to the 3D view first when needed', () => {
    press('4')
    expect(ui().viewMode).toBe('3d')
    press('5')
    press('6')
    press('7')
    expect(camera.calls).toEqual([['setView', 'top'], ['setView', 'front'], ['setView', 'side'], ['setView', 'iso']])
  })

  it('toggles the projection of the 3D view only', () => {
    expect(enabled('view.projection')).toBe(false)
    ui().setViewMode('3d')
    press('Shift+O')
    expect(ui().projection).toBe('orthographic')
    expect(checked('view.projection')).toBe(true)
    press('Shift+O')
    expect(ui().projection).toBe('perspective')
  })
})

describe('camera', () => {
  it('fits everything, or the selection', () => {
    press('1')
    press('F')
    select(['a'])
    press('F')
    expect(camera.calls).toEqual([['fit', 'all'], ['fit', 'all'], ['fit', 'selection']])
  })

  it('zooms in and out, and back to 100%', () => {
    press('=')
    press('Shift+=')
    press('Mod+=')
    press('-')
    press('Mod+-')
    press('0')
    expect(camera.calls).toEqual([
      ['zoomBy', 1.25],
      ['zoomBy', 1.25],
      ['zoomBy', 1.25],
      ['zoomBy', 0.8],
      ['zoomBy', 0.8],
      ['zoomTo', 100],
    ])
  })

  it('orbits the 3D view in 15 degree steps', () => {
    press('Alt+Shift+ArrowLeft')
    expect(camera.calls).toEqual([])
    ui().setViewMode('3d')
    press('Alt+Shift+ArrowLeft')
    press('Alt+Shift+ArrowRight')
    press('Alt+Shift+ArrowUp')
    press('Alt+Shift+ArrowDown')
    expect(camera.calls).toEqual([
      ['orbitBy', -15, 0],
      ['orbitBy', 15, 0],
      ['orbitBy', 0, -15],
      ['orbitBy', 0, 15],
    ])
  })

  it('waits for the scene: camera commands are disabled until there is a camera', () => {
    bridge.camera = null
    for (const id of ['view.fit', 'view.top', 'view.zoomIn', 'view.pan.left', 'view.saveView']) {
      expect(enabled(id), id).toBe(false)
    }
  })
})

describe('view settings', () => {
  it('toggles the grid, snapping, layer sheets and label mode in the document', () => {
    press('G')
    expect(settings().showGrid).toBe(false)
    expect(checked('view.grid')).toBe(false)
    press('Shift+G')
    expect(settings().snapToGrid).toBe(false)
    runCommand('view.sheets')
    expect(settings().showLayerPlanes).toBe(false)
    runCommand('view.labels')
    expect(settings().labelMode).toBe('billboard')
    expect(checked('view.labels')).toBe(true)
    runCommand('view.labels')
    expect(settings().labelMode).toBe('flat')
  })

  it('says the state of the layer sheets where they are not seen: Alt+U in the flat view says on or off and that they show in 3D; in 3D the key says nothing', () => {
    useUI.setState({ viewMode: '2d' })
    press('Alt+U')
    press('Alt+U')
    expect([settings().showLayerPlanes, toasts()]).toEqual([true, ['Layer sheets off. They show in 3D.', 'Layer sheets on. They show in 3D.']])
    useUI.setState({ viewMode: '3d', toasts: [] })
    press('Alt+U')
    expect([settings().showLayerPlanes, toasts()]).toEqual([false, []])
  })

  it('toggles shadows, which are off until asked for', () => {
    expect(settings().showShadows).toBe(false)
    expect(checked('view.shadows')).toBe(false)
    runCommand('view.shadows')
    expect(settings().showShadows).toBe(true)
    expect(checked('view.shadows')).toBe(true)
  })

  it('switches diving through layers on and off', () => {
    expect(ui().dive).toBe(true)
    expect(checked('view.dive')).toBe(true)
    runCommand('view.dive')
    expect(ui().dive).toBe(false)
    expect(checked('view.dive')).toBe(false)
    runCommand('view.dive')
    expect(ui().dive).toBe(true)
  })

  it('switches revealing lower layers on and off, on its own and together with the dive', () => {
    expect(ui().reveal).toBe(false)
    expect(checked('view.reveal')).toBe(false)
    runCommand('view.reveal')
    expect(ui().reveal).toBe(true)
    expect(checked('view.reveal')).toBe(true)
    // The two are separate switches: layers can appear as the camera comes down whether or not they fade.
    expect(ui().dive).toBe(true)
    runCommand('view.dive')
    expect([ui().dive, ui().reveal]).toEqual([false, true])
    runCommand('view.reveal')
    expect([ui().dive, ui().reveal]).toEqual([false, false])
    // Neither is part of the diagram: nothing to undo.
    expect(useDoc.getState().past).toHaveLength(0)
  })

  it('toggles the gizmo, the panels and the theme', () => {
    press('W')
    expect(ui().gizmo).toBe(false)
    runCommand('view.panel.layers')
    expect(ui().panels).toEqual({ layers: false, inspector: true })
    expect(checked('view.panel.layers')).toBe(false)
    runCommand('view.panel.inspector')
    expect(ui().panels).toEqual({ layers: false, inspector: false })
    runCommand('view.theme')
    expect(ui().theme).toBe('light')
    runCommand('view.theme')
    expect(ui().theme).toBe('dark')
  })

  it('hides the interface, says how to get it back, and works while it is hidden', () => {
    press('Mod+\\')
    expect(ui().showUI).toBe(false)
    expect(toasts()[0]).toMatch(/^The interface is hidden\. Press .+ to bring it back\.$/)
    press('Mod+\\')
    expect(ui().showUI).toBe(true)
  })

  it('brings the interface back when a panel is asked for while it is hidden', () => {
    ui().setShowUI(false)
    expect(checked('view.panel.layers')).toBe(false)
    runCommand('view.panel.layers')
    expect(ui().showUI).toBe(true)
    expect(ui().panels.layers).toBe(true)
  })

  it('sets the background from a preset', () => {
    runCommand('view.background.paper')
    expect(settings().background).toBe('#f3f5f9')
    expect(checked('view.background.paper')).toBe(true)
    expect(checked('view.background.blueprint')).toBe(false)
  })
})

describe('saved views', () => {
  it('saves the camera pose and goes back to it by number', async () => {
    expect(enabled('view.saved.1')).toBe(false)
    press('Alt+Shift+S')
    expect(doc().views).toHaveLength(1)
    expect(doc().views[0]).toMatchObject({ name: 'View 1', pose: { position: [100, 200, 300] } })
    expect(toasts()[0]).toMatch(/^Saved this view as “View 1”\. Press .+ to come back to it\.$/)
    expect(enabled('view.saved.1')).toBe(true)
    expect(enabled('view.saved.2')).toBe(false)
    press('Alt+1')
    // A pose seen from an angle needs the 3D view. The camera is sent there once the view has switched.
    expect(ui().viewMode).toBe('3d')
    await vi.waitFor(() => expect(camera.calls.at(-1)).toEqual(['setPose', doc().views[0].pose, { animate: true }]))
  })

  it('stays in the 2D view for a view that looks straight down', async () => {
    useDoc.getState().saveView('Plan', { position: [50, 900, 20], target: [50, 0, 20], projection: 'orthographic', zoom: 2 })
    press('Alt+1')
    expect(ui().viewMode).toBe('2d')
    await vi.waitFor(() => expect(camera.calls.at(-1)?.[0]).toBe('setPose'))
  })

  it('goes to a view saved in the 2D view the way its button in the panel does: back into the 2D view', async () => {
    useDoc.getState().saveView('Plan', { position: [50, 900, 20], target: [50, 0, 20], projection: 'orthographic', zoom: 2 })
    ui().setViewMode('3d')
    press('Alt+1')
    expect(ui().viewMode).toBe('2d')
    await vi.waitFor(() => expect(camera.calls.at(-1)).toEqual(['setPose', doc().views[0].pose, { animate: true }]))
  })

  it('never gives two views one name: the lowest free number is taken', () => {
    press('Alt+Shift+S')
    press('Alt+Shift+S')
    useDoc.getState().removeView(doc().views[0].id)
    press('Alt+Shift+S')
    expect(doc().views.map((view) => view.name)).toEqual(['View 2', 'View 3'])
  })
})

describe('flow', () => {
  // Data flow is the Basic interface's (ai-factory-core.md, 1.5).
  beforeEach(() => useUI.setState({ appMode: 'basic' }))

  it('belongs to the Basic interface: in AI factory its commands are greyed, say so, and its keys leave the data flow alone', () => {
    useUI.setState({ appMode: 'factory' })
    // All but the live feed, which runs in both interfaces (below).
    for (const id of ['flow.toggle', 'flow.stop', 'flow.burst', 'flow.faster', 'flow.slower', 'flow.counters']) {
      expect(enabled(id), id).toBe(false)
      expect(commandUnavailable(id), id).toBe('Data flow belongs to the Basic interface')
      expect(runCommand(id), id).toBe(false)
    }
    for (const chord of ['Space', 'Shift+P', 'E', '.', ',', 'Shift+N']) press(chord)
    expect(sim.toggle).not.toHaveBeenCalled()
    expect(sim.stop).not.toHaveBeenCalled()
    expect(sim.burst).not.toHaveBeenCalled()
    expect(settings().sim.speed).toBe(1)
    expect(settings().sim.showCounters).toBe(false)
    // Back in Basic each is as it was, and gives its own reason when it has one.
    useUI.setState({ appMode: 'basic' })
    for (const id of ['flow.toggle', 'flow.stop', 'flow.burst', 'flow.faster', 'flow.slower', 'flow.counters', 'flow.liveFeed']) {
      expect(enabled(id), id).toBe(true)
    }
    press('.')
    press('.')
    expect(enabled('flow.faster')).toBe(false)
    expect(commandUnavailable('flow.faster')).toBe('The data flow is at its fastest')
  })

  it('plays, stops and bursts through the simulation', () => {
    press('Space')
    expect(sim.toggle).toHaveBeenCalledTimes(1)
    press('Shift+P')
    expect(sim.stop).toHaveBeenCalledTimes(1)
    press('E')
    expect(sim.burst).toHaveBeenLastCalledWith(undefined)
    select(['a', 'b'])
    press('E')
    expect(sim.burst).toHaveBeenLastCalledWith(['a', 'b'])
    sim.playing = true
    expect(checked('flow.toggle')).toBe(true)
  })

  it('steps the speed through 0.25, 0.5, 1, 2 and 4 without touching the undo history', () => {
    expect([0.25, 0.5, 1, 2, 4].map((s) => stepSpeed(s, 1))).toEqual([0.5, 1, 2, 4, 4])
    expect([0.25, 0.5, 1, 2, 4].map((s) => stepSpeed(s, -1))).toEqual([0.25, 0.25, 0.5, 1, 2])
    expect(stepSpeed(1.5, 1)).toBe(2)
    expect(stepSpeed(1.5, -1)).toBe(1)
    press('.')
    press('.')
    expect(settings().sim.speed).toBe(4)
    expect(enabled('flow.faster')).toBe(false)
    press(',')
    expect(settings().sim.speed).toBe(2)
    expect(useDoc.getState().past).toHaveLength(0)
  })

  it('shows and hides the counters without touching the undo history', () => {
    runCommand('flow.counters')
    expect(settings().sim.showCounters).toBe(true)
    expect(checked('flow.counters')).toBe(true)
    expect(useDoc.getState().past).toHaveLength(0)
  })

  it('opens the live feed controls of the flow bar, bringing the interface back first', () => {
    ui().setShowUI(false)
    runCommand('flow.liveFeed')
    expect(sim.toggleLiveFeed).toHaveBeenCalledTimes(1)
    expect(ui().showUI).toBe(true)
    expect(commandHint('flow.liveFeed')).toBe('Show real events as packets')
  })

  it('says how a script feeds the data flow, with the handle that the declaration writes, where the store has no door to the controls of the live feed', () => {
    const door = sim.toggleLiveFeed
    Object.assign(sim, { toggleLiveFeed: undefined })
    try {
      runCommand('flow.liveFeed')
      expect(toasts()).toEqual([`Drive the data flow from real events in the browser console: ${HANDLE}.flow.connect("ws://localhost:8787") for a WebSocket, or ${HANDLE}.flow.emit({ from: "A", to: "B" }).`])
    } finally {
      sim.toggleLiveFeed = door
    }
  })

  it('turns the live feed on and off in AI factory too, where it is the one data flow command that runs (the specification’s 2.10)', () => {
    useUI.setState({ appMode: 'factory' })
    expect(enabled('flow.liveFeed')).toBe(true)
    expect(commandUnavailable('flow.liveFeed')).toBeUndefined()
    // It is a command of both interfaces: nothing says it belongs to one.
    expect(commandMeta('flow.liveFeed')?.only).toBeUndefined()
    // Its hint says whether the feed is on: once the command's message has gone, nothing else there shows it.
    expect(commandHint('flow.liveFeed')).toBe('Real events light the drawing. The feed is off')
    try {
      for (const state of ['connecting', 'open', 'retrying'] as const) {
        useLiveFeed.setState({ state })
        expect(commandHint('flow.liveFeed'), state).toBe('Real events light the drawing. The feed is on. Again: turns it off')
      }
      // Basic has the flow bar's button for that, and keeps its words.
      useUI.setState({ appMode: 'basic' })
      expect(commandHint('flow.liveFeed')).toBe('Show real events as packets')
    } finally {
      useLiveFeed.setState({ state: 'off' })
      useUI.setState({ appMode: 'factory' })
    }
    expect(runCommand('flow.liveFeed')).toBe(true)
    expect(sim.toggleLiveFeed).toHaveBeenCalledTimes(1)
    // There is no flow bar there to hang a popover from, so the interface is left as it is: hidden stays hidden,
    // and a stage that is being presented stays bare.
    ui().setShowUI(false)
    useUI.setState({ presenting: true })
    expect(runCommand('flow.liveFeed')).toBe(true)
    expect(sim.toggleLiveFeed).toHaveBeenCalledTimes(2)
    expect(ui()).toMatchObject({ showUI: false, presenting: true })
    useUI.setState({ presenting: false })
  })
})

describe('file', () => {
  it('starts, opens and saves diagrams through the persistence module', () => {
    press('Alt+Mod+N')
    expect(persistence.startNewDocument).toHaveBeenCalledTimes(1)
    press('Mod+O')
    expect(persistence.openFromFile).toHaveBeenCalledTimes(1)
    press('Mod+S')
    expect(persistence.saveToFile).toHaveBeenCalledTimes(1)
  })

  it('saves from inside a text field too, instead of letting the browser save the page', () => {
    const input = document.createElement('input')
    document.body.appendChild(input)
    const event = press('Mod+S', input)
    expect(event.defaultPrevented).toBe(true)
    expect(persistence.saveToFile).toHaveBeenCalledTimes(1)
    input.remove()
  })

  it('offers to reopen the previous diagram when the persistence module can', () => {
    runCommand('file.reopenPrevious')
    expect((persistence as unknown as { reopenPrevious: () => void }).reopenPrevious).toHaveBeenCalledTimes(1)
  })

  it('opens the examples and the export dialog', () => {
    press('Alt+Mod+O')
    expect(ui().dialog).toBe('examples')
    ui().openDialog(null)
    press('Mod+E')
    expect(ui().dialog).toBe('export')
  })

  it('exports straight to a format', () => {
    press('Shift+Mod+E')
    expect(quickExport).toHaveBeenLastCalledWith('png')
    for (const format of ['jpeg', 'svg', 'pdf', 'pptx', 'mp4', 'webm', 'gif', 'glb', 'json']) {
      runCommand(`file.export.${format}`)
      expect(quickExport).toHaveBeenLastCalledWith(format)
    }
    press('Alt+Shift+C')
    expect(copyImageToClipboard).toHaveBeenCalledTimes(1)
  })

  it('does not start another export while one is running', () => {
    ui().setExporting(true)
    expect(enabled('file.export.png')).toBe(false)
    expect(enabled('file.copyImage')).toBe(false)
  })

  it('copies the selected shapes as an image by its key', () => {
    select(['a', 'b'])
    press('Alt+Shift+Mod+C')
    expect(copyImageToClipboard).toHaveBeenCalledTimes(1)
    expect(copyImageToClipboard).toHaveBeenLastCalledWith('selection')
  })

  it('rests the copy of the selected shapes while no shape is selected, and while an export is made, each with the sentence of the command that rests so', () => {
    const copy = 'file.copyImage.selection'
    for (const nothing of [() => select([]), () => select([], ['ab'])]) {
      nothing()
      expect(enabled(copy)).toBe(false)
      expect(commandUnavailable(copy)).toBe(commandUnavailable('edit.copy'))
      press('Alt+Shift+Mod+C')
    }
    expect(copyImageToClipboard).not.toHaveBeenCalled()
    select(['a'])
    expect(enabled(copy)).toBe(true)
    ui().setExporting(true)
    expect(enabled(copy)).toBe(false)
    expect(commandUnavailable(copy)).toBe(commandUnavailable('file.copyImage'))
  })

  it('starts renaming the diagram, bringing the interface back when it is hidden', () => {
    ui().setShowUI(false)
    runCommand('file.rename')
    expect(ui().renamingDocument).toBe(true)
    expect(ui().showUI).toBe(true)
  })
})

describe('help', () => {
  it('opens and closes the palette with the same keys', () => {
    press('Mod+K')
    expect(ui().dialog).toBe('palette')
    press('Mod+K')
    expect(ui().dialog).toBeNull()
    press('/')
    expect(ui().dialog).toBe('palette')
  })

  it('says what the list was opened for: by "/" to add a shape by its name, by any other door for anything', () => {
    press('/')
    expect([ui().dialog, openedToAddAShape()]).toEqual(['palette', true])
    press('Mod+K')
    press('Mod+K')
    expect([ui().dialog, openedToAddAShape()]).toEqual(['palette', false])
    ui().openDialog(null)
    press('/')
    ui().openDialog(null)
    runCommand('help.palette')
    expect([ui().dialog, openedToAddAShape()]).toEqual(['palette', false])
  })

  it('opens the palette from a text field with Mod+K, and leaves "/" to be typed', () => {
    const input = document.createElement('input')
    document.body.appendChild(input)
    const slash = press('/', input)
    expect(slash.defaultPrevented).toBe(false)
    expect(ui().dialog).toBeNull()
    press('Mod+K', input)
    expect(ui().dialog).toBe('palette')
    // …and closes it again from the palette's own search field.
    press('Mod+K', input)
    expect(ui().dialog).toBeNull()
    input.remove()
  })

  it('opens and closes the cheat sheet with ?', () => {
    press('Shift+/')
    expect(ui().dialog).toBe('shortcuts')
    press('Shift+/')
    expect(ui().dialog).toBeNull()
  })

  it('can be chosen in the palette: the cheat sheet takes the place of the palette', () => {
    ui().openDialog('palette')
    expect(enabled('help.shortcuts')).toBe(true)
    runCommand('help.shortcuts')
    expect(ui().dialog).toBe('shortcuts')
  })

  it('does not take over another dialog', () => {
    ui().openDialog('export')
    press('Mod+K')
    press('Shift+/')
    expect(ui().dialog).toBe('export')
  })

  it('keeps every other hotkey quiet while a dialog is open', () => {
    ui().openDialog('palette')
    press('R')
    press('Mod+A')
    expect(ui().tool).toBe('select')
    expect(ui().selection.nodeIds).toEqual([])
  })
})
