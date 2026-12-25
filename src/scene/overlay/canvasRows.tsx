import { GRID_STYLES } from '../../model/choices'
import { CANVAS_GRADIENT_COMMAND } from '../../commands/defs/canvasGradientWords'
import { BACKGROUNDS } from '../../model/defaults'
import type { Color } from '../../model/types'
import { moveCanvasColour, moveGridColour } from '../../ui/canvas/colourPanel'
import { GRID_COLOUR_COMMAND, GRID_STYLE, GRID_STYLE_NAMES, gridStyleCommand } from '../../ui/canvas/gridStyleSaid'
import { Chip } from '../../ui/kit'
import type { MenuActionItem } from '../../ui/kit'
import { ofRegistry, present, SEPARATOR, submenu } from './menuRows'
import type { Point } from './menuTarget'
import { CANVAS_COLOUR } from './showProperties'

/**
 * The canvas's own rows of the empty stage's menu, in their settled order: "Canvas colour", "Canvas
 * properties" and "Set this view as the start view".
 *
 * Every row is a command that exists, and nothing else (`ofRegistry`): its tick is the command's, its chord the
 * one that works, and a command that is not registered leaves its row out. So the colours here are the colours
 * of the View menu and of the palette, and nothing about the canvas is written a second time. Each submenu ends,
 * after a line, with the rows that lead on from it: "More colours…" (any colour, in a panel where the canvas was
 * clicked), the command that adds a gradient to the canvas or takes it off, under the title that says which, and
 * "A picture…" (a file from the person's computer, repeated behind the drawing), and "More canvas
 * properties…" (the Design tab). "Grid style" stands right under "Show grid", as in the Design tab: it opens the
 * list of the styles and runs nothing itself; that list ends with "Grid colour…" (any colour for the grid, in a
 * panel where the canvas was clicked).
 */

/** The canvas's switches, as the ids of their commands, in the order the menu lists them. */
const CANVAS_SWITCHES = ['view.grid', 'view.snap', 'view.sheets', 'view.shadows']
/** The switch that "Grid style" stands under. */
const SHOWS_THE_GRID = 'view.grid'

/** A row with a sample of a colour before its words: how every menu of the stage shows a colour to choose. A row that is left out stays out. */
export function withSample(row: MenuActionItem | undefined, color: Color): MenuActionItem | undefined {
  return row && { ...row, icon: <Chip color={color} auto={false} /> }
}

/** The preset colours, each under its own name beside a sample of it. */
function colourRows(at: Point): MenuActionItem[] {
  return present(BACKGROUNDS.map((preset) => withSample(ofRegistry(`view.background.${preset.id}`, at, { label: preset.name }), preset.color)))
}

/**
 * A row whose command opens a panel: chosen here, the panel stands where the canvas was right-clicked (`move`),
 * where the command alone puts it at the middle of the stage. A row that is left out stays out.
 */
function opensWhereClicked(row: MenuActionItem | undefined, move: (at: Point) => void, at: Point): MenuActionItem | undefined {
  return (
    row && {
      ...row,
      onSelect: () => {
        row.onSelect?.()
        move(at)
      },
    }
  )
}

/** "More colours…": the command "Choose a canvas colour…" under the menu's own words. */
function moreColours(at: Point): MenuActionItem | undefined {
  return opensWhereClicked(ofRegistry('view.background.custom', at, { label: 'More colours…' }), moveCanvasColour, at)
}

/** "Grid colour…": the command that opens the panel of the grid's colour, under its own title. */
function gridColour(at: Point): MenuActionItem | undefined {
  return opensWhereClicked(ofRegistry(GRID_COLOUR_COMMAND, at), moveGridColour, at)
}

/** The gradient of the canvas: its command under its own title, which says what a press does; greyed with its reason where it waits. */
function aGradient(at: Point): MenuActionItem | undefined {
  return ofRegistry(CANVAS_GRADIENT_COMMAND, at)
}

/** "A picture…": the command "Choose a canvas picture…" under the menu's own words. */
function aPicture(at: Point): MenuActionItem | undefined {
  return ofRegistry('view.background.picture', at, { label: 'A picture…' })
}

/**
 * A submenu of the canvas's group: its rows and, after a line, the rows that lead on from them (`more`: each is
 * left out while its command is not registered). Left out while none of its commands is registered.
 */
function group(id: string, label: string, rows: MenuActionItem[], more: Array<MenuActionItem | undefined>): MenuActionItem | undefined {
  const onward = present(more)
  const all = [...rows, ...onward]
  if (all.length === 0) return undefined
  const item = submenu(id, label, all)
  return onward.length > 0 && rows.length > 0 ? { ...item, submenu: [...rows, SEPARATOR, ...onward] } : item
}

/**
 * "Grid style": the styles of the grid, each the command that draws it under the name of its style, and after a line the way to
 * the colour of the grid. Left out while none of their commands is registered.
 */
function gridStyles(at: Point): MenuActionItem | undefined {
  const styles = present(GRID_STYLES.map((style) => ofRegistry(gridStyleCommand(style), at, { label: GRID_STYLE_NAMES[style] })))
  return group('gridStyle', GRID_STYLE, styles, [gridColour(at)])
}

/** The switches, with "Grid style" right under the one that shows the grid. */
function switchRows(at: Point): MenuActionItem[] {
  return present(CANVAS_SWITCHES.flatMap((id) => (id === SHOWS_THE_GRID ? [ofRegistry(id, at), gridStyles(at)] : [ofRegistry(id, at)])))
}

/** The canvas's rows for a right click at `at`; none while none of their commands is registered. */
export function canvasRows(at: Point): MenuActionItem[] {
  return present([
    group('canvasColour', CANVAS_COLOUR, colourRows(at), [moreColours(at), aGradient(at), aPicture(at)]),
    group('canvasProperties', 'Canvas properties', switchRows(at), [ofRegistry('view.canvas', at)]),
    ofRegistry('view.startView', at),
  ])
}
