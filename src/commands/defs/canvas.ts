import { nameInMarksWhole } from '../../api/labelSaid'
import { GRID_STYLES } from '../../model/choices'
import { isInsideSubDiagram } from '../../model/diagrams'
import { gridStyleOf } from '../../model/gridLook'
import { START_VIEW_NAME, startViewOf } from '../../model/startView'
import type { GridStyle } from '../../model/types'
import { bridge } from '../../scene/bridge'
import { MENU_COMMAND, openMenuByKey } from '../../scene/overlay/menuByKey'
import { CANVAS_COLOUR, showCanvasProperties } from '../../scene/overlay/showProperties'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { chooseCanvasPicture } from '../../ui/canvas/canvasPicture'
import { openCanvasColour, openGridColour } from '../../ui/canvas/colourPanel'
import { GRID_COLOUR, GRID_COLOUR_COMMAND, GRID_COLOUR_OFFERS, GRID_STYLE_DRAWS, GRID_STYLE_NAMES, gridStyleCommand } from '../../ui/canvas/gridStyleSaid'
import { MENU_WHILE_PRESENTING } from '../../ui/modes/words'
import { hasOwnCanvas, ONLY_THIS_DIAGRAM, turnOnlyThisDiagram, whyNoCanvasOfTheDrawing, whyNotOnlyThis } from '../canvasColour'
import { currentDoc, toast } from '../context'
import type { CommandDef } from '../meta'
import { shortNameInMarks } from '../shortNameInMarks'
import { canvasGradientCommand } from './canvasGradientCommand'
import { ICON_SET, OLD_WORDS } from './themeWords'

/**
 * The canvas's own commands: the view a drawing opens with, any colour, a gradient and a picture for the canvas, the style and the colour of its grid, the way to
 * the rest of its properties, and its right-click menu from the keyboard. "View" in "start view" is the camera (flat or 3D,
 * its place and its zoom), never Build or Story. The canvas's ready-made colours and its switches are commands
 * of ./view.ts.
 */

/** What opens with the start view of the diagram on the stage, as a message names it: the drawing at its top, the diagram inside a shape. */
function opening(): string {
  return isInsideSubDiagram(currentDoc()) ? 'This diagram' : 'This drawing'
}

/** The same, as the second line of a row names it. */
function opens(): string {
  return isInsideSubDiagram(currentDoc()) ? 'This diagram' : 'The drawing'
}

/** False while the stage is starting: there is no camera to keep and nowhere to open a panel. */
function stageIsUp(): boolean {
  return bridge.camera !== null
}

/** Keeps the camera as it is now as the view the diagram on the stage opens with, in the saved view "Start view". */
function setStartView(): void {
  const camera = bridge.camera
  if (!camera) return
  const before = startViewOf(currentDoc().views)
  const marked = useDoc.getState().setStartView(camera.getPose())
  const left = before && before.id !== marked ? `, no longer with ${nameInMarksWhole(before.name)}` : ''
  toast(`${opening()} now opens with this view${left}. It is “${START_VIEW_NAME}” under Saved views.`, 'success')
}

/** Takes the mark off: the saved view stays, and the diagram on the stage opens as the app frames it. */
function removeStartView(): void {
  const before = startViewOf(currentDoc().views)
  if (!before) return
  useDoc.getState().setStartView(null)
  toast(`${opening()} no longer opens with ${shortNameInMarks(before.name)}. That saved view is still there.`, 'success')
}

/**
 * Draws the grid in a style, as the row "Grid style" of the Design tab does: lines are the usual grid, so the drawing then says no
 * style. A hidden grid is shown in the same step: who chooses how the grid looks asks to see it. Where the shown grid is drawn so
 * already nothing is written, and a word that is no style of this app stays until another style is chosen.
 */
function drawGridIn(style: GridStyle): void {
  const { showGrid, gridStyle } = currentDoc().settings
  const drawn = gridStyleOf(gridStyle) === style
  if (drawn && showGrid) return
  useDoc.getState().updateSettings({ showGrid: true, ...(drawn ? {} : { gridStyle: style === 'lines' ? undefined : style }) })
}

/** The command that draws the grid in one style: ticked by the style of the drawing, whether or not the grid shows. */
function gridStyleDef(style: GridStyle): CommandDef {
  return {
    id: gridStyleCommand(style),
    title: `Grid: ${GRID_STYLE_NAMES[style].toLowerCase()}`,
    group: 'View',
    keywords: 'style',
    run: () => drawGridIn(style),
    checked: () => gridStyleOf(currentDoc().settings.gridStyle) === style,
    meta: { hint: GRID_STYLE_DRAWS[style] },
  }
}

export function canvasCommands(): CommandDef[] {
  return [
    {
      id: 'view.startView',
      title: 'Set this view as the start view',
      group: 'View',
      keywords: 'canvas camera opens opening open with home default initial first begin landing remember',
      run: setStartView,
      enabled: stageIsUp,
      meta: { hint: () => `${opens()} opens here: flat or 3D, this place, this zoom` },
    },
    {
      id: 'view.startView.clear',
      title: 'Remove the start view',
      group: 'View',
      // Its own words only. What describes a start view (canvas, home, opening) is the other command's, so
      // that a look for the thing does not lead to taking it away.
      keywords: 'forget clear reset unset off none',
      run: removeStartView,
      enabled: () => startViewOf(currentDoc().views) !== undefined,
      meta: {
        hint: () => `${opens()} opens as the app frames it`,
        unavailable: () => `${opening()} has no start view`,
      },
    },
    {
      id: 'view.background.custom',
      title: 'Choose a canvas colour…',
      group: 'View',
      keywords: 'background backdrop color hex custom picker more colours',
      run: openCanvasColour,
      enabled: stageIsUp,
      meta: { hint: 'Any colour: type its code or pick it' },
    },
    canvasGradientCommand(),
    {
      id: 'view.background.picture',
      title: 'Choose a canvas picture…',
      group: 'View',
      keywords: 'background image wallpaper tile photo',
      run: () => void chooseCanvasPicture(),
      enabled: () => stageIsUp() && whyNoCanvasOfTheDrawing(currentDoc()) === undefined,
      meta: { hint: 'A picture from your computer, repeated behind the drawing', unavailable: () => whyNoCanvasOfTheDrawing(currentDoc()) },
    },
    ...GRID_STYLES.map(gridStyleDef),
    {
      id: GRID_COLOUR_COMMAND,
      title: `${GRID_COLOUR}…`,
      group: 'View',
      keywords: 'color',
      run: openGridColour,
      enabled: stageIsUp,
      meta: { hint: GRID_COLOUR_OFFERS },
    },
    {
      id: 'view.canvas',
      title: 'More canvas properties…',
      group: 'View',
      keywords: `canvas properties settings background grid ${OLD_WORDS}`,
      run: showCanvasProperties,
      meta: { hint: `Grid size, shadows, labels and the ${ICON_SET.toLowerCase()}, in the Design tab` },
    },
    {
      id: 'view.background.onlyHere',
      title: `${ONLY_THIS_DIAGRAM}: ${CANVAS_COLOUR.toLowerCase()}`,
      group: 'View',
      keywords: 'background backdrop own inside inner sub-diagram room',
      run: () => toast(turnOnlyThisDiagram() ? 'The canvas colour now changes this diagram alone.' : 'This diagram has the canvas colour of the drawing again.', 'success'),
      enabled: () => whyNotOnlyThis(currentDoc()) === undefined,
      checked: () => hasOwnCanvas(currentDoc()),
      meta: {
        hint: () => (hasOwnCanvas(currentDoc()) ? 'It takes the canvas colour of the drawing again' : 'Give this diagram a canvas colour of its own'),
        unavailable: () => whyNotOnlyThis(currentDoc()),
      },
    },
    {
      id: MENU_COMMAND,
      title: 'Open the right-click menu',
      group: 'View',
      keys: ['Alt+Shift+Enter', 'Shift+F10'],
      keywords: 'context menu right click keyboard shape connector canvas',
      run: openMenuByKey,
      // While presenting a right click turns the slides (../present.ts): the menu and its key wait until it ends.
      enabled: () => !useUI.getState().presenting,
      meta: { hint: 'For what is selected, or for the canvas when nothing is', unavailable: MENU_WHILE_PRESENTING },
    },
  ]
}
