import { isValidElement } from 'react'
import type { ReactElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { canvasCommands } from '../../commands/defs/canvas'
import { ADD_CANVAS_GRADIENT, CANVAS_GRADIENT_COMMAND, canvasIsOfTheLook, REMOVE_CANVAS_GRADIENT } from '../../commands/defs/canvasGradientWords'
import { fakeCamera } from '../../commands/defs/testkit'
import { viewCommands } from '../../commands/defs/view'
import { splitDefs } from '../../commands/meta'
import type { CommandDef } from '../../commands/meta'
import { isSingleKey, registerCommands, setSingleKeysEnabled, unregisterCommands } from '../../commands/registry'
import { GRID_STYLES } from '../../model/choices'
import { BACKGROUNDS } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { closeColourPanels, useCanvasColour, useGridColour } from '../../ui/canvas/colourPanel'
import { GRID_COLOUR_COMMAND, gridStyleCommand } from '../../ui/canvas/gridStyleSaid'
import { Chip } from '../../ui/kit'
import type { MenuActionItem, MenuItem } from '../../ui/kit'
import { bridge } from '../bridge'
import { canvasRows } from './canvasRows'
import { buildContextMenu } from './contextMenu'
import { mountFakeStage } from './testing/fakeStage'

/**
 * The canvas's rows of the empty stage's menu, against the REAL commands of the View group: a row is its
 * command, so what a row shows and does is read off the document and the registry here, not off a stand-in.
 */

const AT = { x: 400, y: 300 }
const settings = () => useDoc.getState().doc.settings
const colourOf = (id: string) => BACKGROUNDS.find((preset) => preset.id === id)!.color

/** The canvas's commands: the five colours, the four switches and the canvas's own (./canvas.ts), as the app registers them. */
const CANVAS: CommandDef[] = [...viewCommands().filter((def) => /^view\.(background\.|grid$|snap$|sheets$|shadows$)/.test(def.id)), ...canvasCommands()]
const CANVAS_IDS = CANVAS.map((def) => def.id)
/** One command of “Auto arrange”, the group the canvas’s rows follow: a stand-in, registered by the test that needs it. */
const ARRANGE = 'arrange.tidyConnectors'

function row(items: readonly MenuItem[], label: string): MenuActionItem {
  const found = items.find((item): item is MenuActionItem => item.type !== 'separator' && item.type !== 'label' && item.label === label)
  if (!found) throw new Error(`No menu entry "${label}"`)
  return found
}
const labels = (items: readonly MenuItem[]) => items.map((item) => (item.type === 'separator' ? '-' : item.label))
const colours = () => row(canvasRows(AT), 'Canvas colour').submenu!
const switches = () => row(canvasRows(AT), 'Canvas properties').submenu!
/** The rows of the ready-made colours, and of the four switches by their commands, wherever they stand before the line of “Canvas properties”. */
const presets = () => colours().slice(0, BACKGROUNDS.length) as MenuActionItem[]
const SWITCHES = ['view.grid', 'view.snap', 'view.sheets', 'view.shadows']
const four = () => switches().filter((item): item is MenuActionItem => item.type !== 'separator' && item.type !== 'label' && SWITCHES.includes(item.id))
/** The commands of the styles, the whole list that “Grid style” opens, and its rows of the styles. */
const STYLE_IDS = GRID_STYLES.map(gridStyleCommand)
const gridStyleList = () => row(switches(), 'Grid style').submenu!
const styles = () => gridStyleList().filter((item): item is MenuActionItem => item.type !== 'separator' && item.type !== 'label' && STYLE_IDS.includes(item.id))
/** The row of the list that leads on to the colour of the grid, under the title of its command. */
const GRID_COLOUR_ROW = 'Grid colour…'
/** The three commands that lead on from the submenus. */
const MORE = ['view.background.custom', 'view.background.picture', 'view.canvas']

beforeEach(() => {
  useDoc.getState().newDocument('Test')
  useUI.setState({ appMode: 'factory', factoryView: 'build', selection: { nodeIds: [], edgeIds: [] }, toasts: [] })
  setSingleKeysEnabled(true)
  bridge.camera = fakeCamera()
  bridge.store = null
  closeColourPanels()
  unregisterCommands([ARRANGE])
  registerCommands(splitDefs(CANVAS))
})

describe('the canvas’s rows on a right click', () => {
  it('are the colour, the properties and the start view, in their settled order', () => {
    expect(labels(canvasRows(AT))).toEqual(['Canvas colour', 'Canvas properties', 'Set this view as the start view'])
  })

  it('stand in the empty stage’s menu as a group of their own, after “Auto arrange” and before “Export”', () => {
    registerCommands([{ id: ARRANGE, title: 'Tidy connectors', group: 'Arrange', run: () => undefined }])
    expect(labels(buildContextMenu({ type: 'empty' }, AT)).slice(-7)).toEqual(['Auto arrange', '-', 'Canvas colour', 'Canvas properties', 'Set this view as the start view', '-', 'Export'])
  })

  it('are the same in Basic', () => {
    const factory = labels(buildContextMenu({ type: 'empty' }, AT))
    useUI.setState({ appMode: 'basic' })
    expect(labels(buildContextMenu({ type: 'empty' }, AT))).toEqual(factory)
  })

  it('leave the menu as it was while their commands are not registered', () => {
    unregisterCommands(CANVAS_IDS)
    expect(canvasRows(AT)).toEqual([])
    expect(labels(buildContextMenu({ type: 'empty' }, AT)).slice(-3)).toEqual(['Zoom to fit', '-', 'Export'])
  })
})

describe('“Canvas colour”', () => {
  it.each(['factory', 'basic'] as const)('lists the preset colours by their names, in their order, and after a line “More colours…”, the gradient and “A picture…”: %s', (appMode) => {
    useUI.setState({ appMode })
    expect(labels(colours())).toEqual([...BACKGROUNDS.map((preset) => preset.name), '-', 'More colours…', ADD_CANVAS_GRADIENT, 'A picture…'])
  })

  it.each([
    ['view.background.picture', ['More colours…', ADD_CANVAS_GRADIENT]],
    ['view.background.custom', [ADD_CANVAS_GRADIENT, 'A picture…']],
    [CANVAS_GRADIENT_COMMAND, ['More colours…', 'A picture…']],
  ])('leaves the row of %s out while that command is not registered: after the line stand the others', (id, left) => {
    unregisterCommands([id])
    expect(labels(colours())).toEqual([...BACKGROUNDS.map((preset) => preset.name), '-', ...left])
  })

  it('the row of the gradient runs a canvas of one colour and then reads that a press removes it', () => {
    const before = useDoc.getState().past.length
    row(colours(), ADD_CANVAS_GRADIENT).onSelect?.()
    expect([settings().backgroundFrom !== undefined, settings().backgroundTo !== undefined, useDoc.getState().past.length - before]).toEqual([true, true, 1])
    expect(labels(colours()).slice(-3)).toEqual(['More colours…', REMOVE_CANVAS_GRADIENT, 'A picture…'])
    row(colours(), REMOVE_CANVAS_GRADIENT).onSelect?.()
    expect(['backgroundFrom' in settings(), 'backgroundTo' in settings()]).toEqual([false, false])
  })

  it('under the look Dark the row of the gradient is greyed and bears the sentence of its command', () => {
    useDoc.getState().setDrawingLook('dark')
    const { disabled, description } = row(colours(), ADD_CANVAS_GRADIENT)
    expect([disabled, description]).toEqual([true, canvasIsOfTheLook('Dark', 'As drawn')])
  })

  it('the first level of the menu of the empty canvas keeps its rows', () => {
    const first = labels(buildContextMenu({ type: 'empty' }, AT))
    unregisterCommands([CANVAS_GRADIENT_COMMAND])
    expect(labels(buildContextMenu({ type: 'empty' }, AT))).toEqual(first)
    expect(labels(canvasRows(AT))).toHaveLength(3)
  })

  it('“A picture…” runs the command “Choose a canvas picture…”', () => {
    const chosen = CANVAS.find((def) => def.id === 'view.background.picture')!
    const ran = vi.fn()
    unregisterCommands([chosen.id])
    registerCommands(splitDefs([{ ...chosen, run: ran }]))
    row(colours(), 'A picture…').onSelect?.()
    expect(ran).toHaveBeenCalledOnce()
  })

  it('lists the preset colours alone, with no line, while “Choose a canvas colour…” is not registered', () => {
    unregisterCommands([...MORE, CANVAS_GRADIENT_COMMAND])
    expect(labels(colours())).toEqual(BACKGROUNDS.map((preset) => preset.name))
  })

  it('“More colours…” opens the colour’s panel where the canvas was right-clicked', () => {
    mountFakeStage({ box: { left: 0, top: 0, width: 1200, height: 700 } })
    row(colours(), 'More colours…').onSelect?.()
    expect(useCanvasColour.getState().at).toEqual(AT)
  })

  it('shows a sample of each colour beside its name', () => {
    const samples = presets().map((item) => {
      const icon = item.icon
      return isValidElement(icon) && icon.type === Chip ? (icon as ReactElement<{ color: string }>).props.color : undefined
    })
    expect(samples).toEqual(BACKGROUNDS.map((preset) => preset.color))
  })

  it('ticks the colour the drawing has, and no other', () => {
    useDoc.getState().updateSettings({ background: colourOf('graphite') })
    expect(presets().map((item) => item.checked)).toEqual([false, false, true, false, false])
  })

  it('colours the canvas in one undo step', () => {
    row(colours(), 'Paper').onSelect?.()
    expect(settings().background).toBe(colourOf('paper'))
    useDoc.getState().undo()
    expect(settings().background).toBe(colourOf('blueprint'))
  })
})

describe('“Canvas properties”', () => {
  it('lists the four switches under their commands’ own words, and after a line “More canvas properties…”', () => {
    expect(labels(switches())).toEqual(['Show grid', 'Grid style', 'Snap to grid', 'Show layer sheets', 'Show shadows', '-', 'More canvas properties…'])
  })

  it('lists the four switches alone, with no line, while “More canvas properties…” is not registered', () => {
    unregisterCommands(MORE)
    expect(labels(switches())).toEqual(['Show grid', 'Grid style', 'Snap to grid', 'Show layer sheets', 'Show shadows'])
  })

  it('“More canvas properties…” leaves nothing selected and shows the Design tab', () => {
    useUI.setState({ selection: { nodeIds: ['n1'], edgeIds: [] }, sidePanel: 'agent' })
    row(switches(), 'More canvas properties…').onSelect?.()
    expect([useUI.getState().selection.nodeIds, useUI.getState().sidePanel]).toEqual([[], 'design'])
  })

  it('ticks each switch as the drawing has it', () => {
    useDoc.getState().updateSettings({ showGrid: false, snapToGrid: true, showLayerPlanes: false, showShadows: true })
    expect(four().map((item) => item.checked)).toEqual([false, true, false, true])
  })

  it('turns the grid off, and the tick with it', () => {
    expect(settings().showGrid).toBe(true)
    row(switches(), 'Show grid').onSelect?.()
    expect(settings().showGrid).toBe(false)
    expect(row(switches(), 'Show grid').checked).toBe(false)
  })

  it('shows the key of each switch that has one', () => {
    expect(four().map((item) => item.shortcut)).toEqual(['G', 'Shift+G', 'Alt+U', 'Shift+W'])
  })

  it('names no key that does nothing while single keys are off', () => {
    setSingleKeysEnabled(false)
    const named = four().map((item) => item.shortcut)
    expect(named.filter((chord) => chord !== undefined && isSingleKey(chord))).toEqual([])
    expect(named).toEqual([undefined, undefined, 'Alt+U', undefined])
  })
})

describe('“Grid style”, right under “Show grid”', () => {
  it('opens a list of the three styles under the words of the Design tab, in their order, and runs nothing itself', () => {
    const item = row(switches(), 'Grid style')
    expect(labels(styles())).toEqual(['Lines', 'Dots', 'Scanlines'])
    expect([item.onSelect, item.disabled, item.shortcut, item.description]).toEqual([undefined, false, undefined, undefined])
  })

  it('ticks the one style that the drawing says, whether or not the grid shows', () => {
    expect(styles().map((item) => item.checked)).toEqual([true, false, false])
    useDoc.getState().updateSettings({ gridStyle: 'scanlines', showGrid: false })
    expect(styles().map((item) => item.checked)).toEqual([false, false, true])
  })

  it('shows no key, no reason and no second line on a row, and greys none while the grid is hidden', () => {
    useDoc.getState().updateSettings({ showGrid: false })
    expect(styles().map((item) => [item.shortcut, item.description, item.disabled])).toEqual(Array.from({ length: 3 }, () => [undefined, undefined, false]))
  })

  it('“Dots” draws the grid in dots in one undo step, and the tick follows', () => {
    row(styles(), 'Dots').onSelect?.()
    expect(settings().gridStyle).toBe('dots')
    expect(styles().map((item) => item.checked)).toEqual([false, true, false])
    useDoc.getState().undo()
    expect('gridStyle' in settings()).toBe(false)
  })

  it('“Scanlines” shows a hidden grid in the same step', () => {
    useDoc.getState().updateSettings({ showGrid: false })
    const steps = useDoc.getState().past.length
    row(styles(), 'Scanlines').onSelect?.()
    expect([settings().gridStyle, settings().showGrid, useDoc.getState().past.length]).toEqual(['scanlines', true, steps + 1])
  })

  it.each(STYLE_IDS.map((id, at) => [id, at] as const))('loses the row of %s while that command is not registered', (id, at) => {
    unregisterCommands([id])
    expect(labels(styles())).toEqual(['Lines', 'Dots', 'Scanlines'].filter((_, place) => place !== at))
  })

  it('is gone while none of the three and no command of the colour is registered: the list is the four switches and the row that leads on', () => {
    unregisterCommands([...STYLE_IDS, GRID_COLOUR_COMMAND])
    expect(labels(switches())).toEqual(['Show grid', 'Snap to grid', 'Show layer sheets', 'Show shadows', '-', 'More canvas properties…'])
  })

  it('holds the one row of the colour while none of the three is registered, with no line before it', () => {
    unregisterCommands(STYLE_IDS)
    expect(labels(switches()).slice(0, 3)).toEqual(['Show grid', 'Grid style', 'Snap to grid'])
    expect(labels(gridStyleList())).toEqual([GRID_COLOUR_ROW])
  })

  it('stands in the list while “Show grid” is not registered', () => {
    unregisterCommands(['view.grid'])
    expect(labels(switches()).slice(0, 2)).toEqual(['Grid style', 'Snap to grid'])
  })
})

describe('“Grid colour…”, at the foot of “Grid style”', () => {
  const colourRow = () => row(gridStyleList(), GRID_COLOUR_ROW)

  it('stands after a line under the three styles, under the title of its command, with no tick and no key', () => {
    expect(labels(gridStyleList())).toEqual(['Lines', 'Dots', 'Scanlines', '-', GRID_COLOUR_ROW])
    expect([colourRow().id, colourRow().checked, colourRow().shortcut, colourRow().disabled]).toEqual([GRID_COLOUR_COMMAND, undefined, undefined, false])
  })

  it('opens the panel of the grid’s colour where the canvas was right-clicked, and writes nothing', () => {
    mountFakeStage()
    const before = JSON.stringify(useDoc.getState().doc)
    colourRow().onSelect?.()
    expect(useGridColour.getState().at).toEqual(AT)
    expect(useCanvasColour.getState().at).toBeNull()
    expect(JSON.stringify(useDoc.getState().doc)).toBe(before)
  })

  it('is left out while its command is not registered: the list is the three styles, with no line', () => {
    unregisterCommands([GRID_COLOUR_COMMAND])
    expect(labels(gridStyleList())).toEqual(['Lines', 'Dots', 'Scanlines'])
  })
})

describe('“Set this view as the start view”', () => {
  const start = () => row(canvasRows(AT), 'Set this view as the start view')

  it('keeps the camera as the view the drawing opens with', () => {
    start().onSelect?.()
    expect(useDoc.getState().doc.views).toEqual([expect.objectContaining({ name: 'Start view', pose: bridge.camera?.getPose(), start: true })])
  })

  it('works inside a shape’s diagram: it keeps the camera as the view that diagram opens with', () => {
    const shape = useDoc.getState().addNode({ layerId: useDoc.getState().doc.layers[0].id })
    useDoc.getState().createSubDiagram(shape)
    useDoc.getState().enterDiagram(shape)
    expect(start().disabled).toBeFalsy()
    start().onSelect?.()
    expect(useDoc.getState().doc.views).toEqual([expect.objectContaining({ name: 'Start view', start: true })])
  })
})
