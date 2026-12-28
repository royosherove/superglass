// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { GRID_STYLES } from '../../model/choices'
import { BACKGROUNDS } from '../../model/defaults'
import { START_VIEW_NAME, startViewOf } from '../../model/startView'
import type { SavedView } from '../../model/types'
import { bridge } from '../../scene/bridge'
import { setMenuByKey } from '../../scene/overlay/menuByKey'
import { mountFakeStage } from '../../scene/overlay/testing/fakeStage'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { closeCanvasColour, useCanvasColour } from '../../ui/canvas/colourPanel'
import { GRID_COLOUR_COMMAND, gridStyleCommand } from '../../ui/canvas/gridStyleSaid'
import { commandHint, commandUnavailable } from '../meta'
import { paletteRows } from '../palette/model'
import type { PaletteItem } from '../palette/model'
import { allCommands, getCommand, isEnabled, isSingleKey, runCommand } from '../registry'
import { CANVAS_GRADIENT_COMMAND } from './canvasGradientWords'
import { registerAllCommands } from './index'
import { doc, resetApp, sampleDocument, toasts } from './testkit'
import type { FakeCamera } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

const SET = 'view.startView'
const CLEAR = 'view.startView.clear'
const COLOUR = 'view.background.custom'
const PICTURE = 'view.background.picture'
/** The five ready colours of the canvas, each a command titled by the words “Canvas colour” and its name. */
const READY_COLOURS = BACKGROUNDS.map((preset) => `view.background.${preset.id}`)
const PROPERTIES = 'view.canvas'
const MENU = 'stage.menu'
const enabled = (id: string) => isEnabled(getCommand(id)!)
/** The ids of the commands the list of commands finds for what was typed, best first. */
const found = (typed: string) =>
  paletteRows(allCommands(), typed)
    .filter((row): row is PaletteItem => row.type === 'command')
    .map((row) => row.command.id)
const OVERVIEW: SavedView = { id: 'v_over', name: 'Overview', pose: { position: [0, 900, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 2 }, start: true }

/** The sample drawing with “Overview” saved and marked as its start view. */
function withOverview(): void {
  const drawing = sampleDocument()
  drawing.views = [structuredClone(OVERVIEW)]
  camera = resetApp(drawing)
}

/** Goes into a diagram inside the shape `a`. */
function goInside(): void {
  useDoc.getState().createSubDiagram('a')
  useDoc.getState().enterDiagram('a')
}

let camera: FakeCamera

beforeAll(() => registerAllCommands())

beforeEach(() => {
  camera = resetApp()
})

describe('the canvas’s commands', () => {
  it('are of the View group, in both interfaces, and have no key', () => {
    for (const id of [SET, CLEAR]) {
      expect(getCommand(id)).toMatchObject({ group: 'View' })
      expect(getCommand(id)?.keys).toBeUndefined()
    }
    useUI.setState({ appMode: 'basic' })
    expect(enabled(SET)).toBe(true)
  })

  it('stand right after the view’s own commands', () => {
    const ids = allCommands().map((command) => command.id)
    expect(ids.indexOf(SET)).toBe(ids.indexOf('view.saved.9') + 1)
    expect(ids.indexOf(CLEAR)).toBe(ids.indexOf(SET) + 1)
  })

  it('are the first two rows of the list of commands for “start view”', () => {
    expect(found('start view').slice(0, 2).sort()).toEqual([SET, CLEAR].sort())
  })

  it('“set start view” finds the one that sets it first', () => {
    expect(found('set start view')[0]).toBe(SET)
  })

  it.each(['home view', 'opening view'])('“%s” leads to setting it, also while a start view is there to remove', (typed) => {
    withOverview()
    expect(enabled(CLEAR)).toBe(true)
    expect(found(typed)[0]).toBe(SET)
  })

  it('“canvas” leads with the commands that carry the word (the five ready colours, a colour of one’s own, a picture, the properties), and finds setting the start view, never removing it', () => {
    withOverview()
    const rows = found('canvas')
    expect(rows.slice(0, 8).sort()).toEqual([...READY_COLOURS, COLOUR, PICTURE, PROPERTIES].sort())
    expect(rows).toContain(SET)
    expect(rows).not.toContain(CLEAR)
  })

  it('no word that describes a start view finds the command that removes it before the one that sets it', () => {
    withOverview()
    const words = (getCommand(SET)?.keywords ?? '').split(' ')
    const removeFirst = words.filter((word) => {
      const rows = found(word)
      return rows.includes(CLEAR) && rows.indexOf(CLEAR) < rows.indexOf(SET)
    })
    expect(removeFirst).toEqual([])
  })
})

describe('“Set this view as the start view”', () => {
  it('says what it will do: the camera, not a view of AI factory', () => {
    expect(getCommand(SET)?.title).toBe('Set this view as the start view')
    expect(commandHint(SET)).toBe('The drawing opens here: flat or 3D, this place, this zoom')
  })

  it('keeps the camera as the saved view “Start view”, marks it and says where it is', () => {
    runCommand(SET)
    expect(doc().views).toEqual([{ id: expect.any(String), name: START_VIEW_NAME, pose: camera.getPose(), start: true }])
    expect(toasts()).toEqual(['This drawing now opens with this view. It is “Start view” under Saved views.'])
  })

  it('is one undo step, and the camera is not moved by the undo', () => {
    runCommand(SET)
    useDoc.getState().undo()
    expect(doc().views).toEqual([])
    expect(camera.calls).toEqual([])
  })

  it('never changes a view the person named: “Overview” keeps its camera and its name, and the mark moves', () => {
    withOverview()
    runCommand(SET)
    const { start: _mark, ...unmarked } = OVERVIEW
    expect(doc().views[0]).toEqual(unmarked)
    expect(startViewOf(doc().views)?.name).toBe(START_VIEW_NAME)
    expect(toasts()).toEqual(['This drawing now opens with this view, no longer with “Overview”. It is “Start view” under Saved views.'])
  })

  it('run again, writes the camera into the same saved view', () => {
    runCommand(SET)
    runCommand(SET)
    expect(doc().views.map((view) => view.name)).toEqual([START_VIEW_NAME])
  })

  it('works inside a shape’s diagram: that diagram opens with this view, and the message says so', () => {
    goInside()
    expect(enabled(SET)).toBe(true)
    expect(commandHint(SET)).toBe('This diagram opens here: flat or 3D, this place, this zoom')
    runCommand(SET)
    expect(doc().views.map((view) => [view.name, view.start])).toEqual([[START_VIEW_NAME, true]])
    expect(toasts()).toEqual(['This diagram now opens with this view. It is “Start view” under Saved views.'])
  })

  it('is greyed while the stage is starting', () => {
    bridge.camera = null
    expect(enabled(SET)).toBe(false)
  })
})

describe('“Remove the start view”', () => {
  it('takes the mark off, leaves the saved view and says so', () => {
    withOverview()
    runCommand(CLEAR)
    expect(doc().views.map((view) => [view.name, view.start])).toEqual([['Overview', undefined]])
    expect(toasts()).toEqual(['This drawing no longer opens with “Overview”. That saved view is still there.'])
  })

  it('is greyed while the drawing has no start view, and says so', () => {
    expect(enabled(CLEAR)).toBe(false)
    expect(commandUnavailable(CLEAR)).toBe('This drawing has no start view')
    expect(commandHint(CLEAR)).toBe('The drawing opens as the app frames it')
  })

  it('takes the mark off inside a shape’s diagram, and says it of that diagram', () => {
    goInside()
    runCommand(SET)
    runCommand(CLEAR)
    expect(doc().views.map((view) => [view.name, view.start])).toEqual([[START_VIEW_NAME, undefined]])
    expect(toasts().at(-1)).toBe('This diagram no longer opens with “Start view”. That saved view is still there.')
  })

  it('is greyed inside a shape’s diagram that has no start view, whatever the top diagram has, and says so of that diagram', () => {
    withOverview()
    goInside()
    expect(enabled(CLEAR)).toBe(false)
    expect(commandUnavailable(CLEAR)).toBe('This diagram has no start view')
    expect(commandHint(CLEAR)).toBe('This diagram opens as the app frames it')
  })
})

describe('the store’s action behind them', () => {
  it('marks a saved view by its id and answers it, in one undo step', () => {
    withOverview()
    const other = useDoc.getState().saveView('Along the line', camera.getPose())
    expect(useDoc.getState().setStartView(other)).toBe(other)
    expect(doc().views.map((view) => view.start)).toEqual([undefined, true])
    useDoc.getState().undo()
    expect(doc().views.map((view) => view.start)).toEqual([true, undefined])
  })

  it('marks a view of the diagram inside a shape, and leaves the top diagram’s start view alone', () => {
    withOverview()
    goInside()
    const inner = useDoc.getState().saveView('Close up', camera.getPose())
    expect(useDoc.getState().setStartView(inner)).toBe(inner)
    expect(doc().views.map((view) => view.start)).toEqual([true])
    useDoc.getState().exitDiagram()
    expect(doc().views.map((view) => [view.name, view.start])).toEqual([['Overview', true]])
  })

  it('loses the mark with the view that carried it', () => {
    withOverview()
    useDoc.getState().removeView(OVERVIEW.id)
    expect(startViewOf(doc().views)).toBeUndefined()
  })

  it('keeps the mark on a view that is renamed', () => {
    withOverview()
    useDoc.getState().renameView(OVERVIEW.id, 'The whole line')
    expect(startViewOf(doc().views)?.name).toBe('The whole line')
  })
})

describe('the commands behind the right-click menu’s other rows', () => {
  it('are of the View group, in both interfaces, after the start view’s two', () => {
    const ids = allCommands().map((command) => command.id)
    expect(ids.slice(ids.indexOf(CLEAR) + 1, ids.indexOf(CLEAR) + 11)).toEqual([COLOUR, CANVAS_GRADIENT_COMMAND, PICTURE, ...GRID_STYLES.map(gridStyleCommand), GRID_COLOUR_COMMAND, PROPERTIES, 'view.background.onlyHere', MENU])
    for (const id of [COLOUR, PICTURE, PROPERTIES, MENU]) expect(getCommand(id)).toMatchObject({ group: 'View' })
    useUI.setState({ appMode: 'basic' })
    expect([COLOUR, PICTURE, PROPERTIES, MENU].map(enabled)).toEqual([true, true, true, true])
  })

  it('have one command with keys between them, and neither is a single key: Shift+F10 opens the menu, and Alt+Shift+Enter where a keyboard has no function key in reach', () => {
    expect([COLOUR, PICTURE, PROPERTIES, MENU].map((id) => getCommand(id)?.keys)).toEqual([undefined, undefined, undefined, ['Alt+Shift+Enter', 'Shift+F10']])
    expect(isSingleKey('Alt+Shift+Enter')).toBe(false)
    expect(isSingleKey('Shift+F10')).toBe(false)
  })

  it.each([
    ['choose a canvas colour', COLOUR],
    ['choose a canvas picture', PICTURE],
    ['canvas picture', PICTURE],
    ['background picture', PICTURE],
    ['background image', PICTURE],
    ['wallpaper', PICTURE],
    ['canvas properties', PROPERTIES],
    ['right-click menu', MENU],
    ['right click menu', MENU],
  ])('the list of commands leads with it for “%s”', (typed, id) => {
    expect(found(typed)[0]).toBe(id)
  })

  it('offers the five ready colours and a colour of one’s own for “canvas colour”: the six lead the list', () => {
    expect(found('canvas colour').slice(0, 6).sort()).toEqual([...READY_COLOURS, COLOUR].sort())
  })
})

describe('“Choose a canvas colour…”', () => {
  afterEach(() => {
    closeCanvasColour()
    bridge.store = null
  })

  it('says what it is for', () => {
    expect(commandHint(COLOUR)).toBe('Any colour: type its code or pick it')
  })

  it('opens the colour’s panel at the middle of the stage', () => {
    mountFakeStage()
    expect(runCommand(COLOUR)).toBe(true)
    expect(useCanvasColour.getState().at).toEqual({ x: 400, y: 300 })
  })

  it('is greyed while the stage is starting', () => {
    bridge.camera = null
    expect(enabled(COLOUR)).toBe(false)
  })
})

describe('“Choose a canvas picture…”', () => {
  afterEach(() => vi.restoreAllMocks())

  it('says what it is for, and ends in the sign of a command that asks before it does anything', () => {
    expect(getCommand(PICTURE)?.title).toBe('Choose a canvas picture…')
    expect(commandHint(PICTURE)).toBe('A picture from your computer, repeated behind the drawing')
  })

  it('opens the file chooser of the system for one picture', () => {
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {})
    expect(runCommand(PICTURE)).toBe(true)
    expect(click.mock.contexts).toHaveLength(1)
    expect(click.mock.contexts[0]).toMatchObject({ type: 'file', accept: 'image/*', multiple: false })
    ;(click.mock.contexts[0] as HTMLInputElement).dispatchEvent(new Event('cancel'))
  })

  it('is greyed while the stage is starting', () => {
    bridge.camera = null
    expect(enabled(PICTURE)).toBe(false)
  })
})

describe('“More canvas properties…”', () => {
  it('says where it leads', () => {
    expect(commandHint(PROPERTIES)).toBe('Grid size, shadows, labels and the icon set, in the Design tab')
  })

  it('is found by the word its second line says, "icon set", and still by the words that line said before', () => {
    expect(['icon set', 'shape theme', 'theme'].map((typed) => found(typed).includes(PROPERTIES))).toEqual([true, true, true])
  })

  it('leaves nothing selected and shows the properties of the Design tab', () => {
    useUI.getState().select({ nodeIds: ['a'] })
    useUI.setState({ showUI: false, sidePanel: 'agent' })
    expect(runCommand(PROPERTIES)).toBe(true)
    expect(useUI.getState().selection.nodeIds).toEqual([])
    expect([useUI.getState().showUI, useUI.getState().sidePanel, useUI.getState().panels.inspector]).toEqual([true, 'design', true])
  })
})

describe('“Open the right-click menu”', () => {
  afterEach(() => setMenuByKey(null))

  it('says what the menu will be for', () => {
    expect(commandHint(MENU)).toBe('For what is selected, or for the canvas when nothing is')
  })

  it('asks the stage’s menu to open, once', () => {
    const open = vi.fn()
    setMenuByKey(open)
    expect(runCommand(MENU)).toBe(true)
    expect(open).toHaveBeenCalledTimes(1)
  })

  it('is greyed while presenting, where a right click is the next slide, and says so', () => {
    const open = vi.fn()
    setMenuByKey(open)
    useUI.setState({ presenting: true })
    expect(enabled(MENU)).toBe(false)
    expect(commandUnavailable(MENU)).toBe('Presenting makes a right click the next slide: Esc ends it')
    expect(runCommand(MENU)).toBe(false)
    expect(open).not.toHaveBeenCalled()
  })
})
