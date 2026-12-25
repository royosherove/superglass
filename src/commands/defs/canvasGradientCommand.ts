import { LOOKS, lookGround } from '../../look/palette'
import type { Look } from '../../look/palette'
import { canvasRun, FILL_DIRECTION_USUAL, fillRunShade, withCanvasRun, withoutCanvasRun } from '../../model/fillRun'
import type { DocSettings } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { LOOK_NAMES } from '../../ui/look/words'
import type { CommandDef } from '../meta'
import { getCommand, registerCommands } from '../registry'
import { ADD_CANVAS_GRADIENT, CANVAS_GRADIENT_COMMAND, CANVAS_GRADIENT_KEYWORDS, canvasIsOfTheLook, REMOVE_CANVAS_GRADIENT } from './canvasGradientWords'
import { ADD_GRADIENT_AGAIN, REMOVE_GRADIENT_AGAIN } from './gradientWords'

/**
 * A gradient on the canvas: the one command that adds it and takes it off (./canvas.ts lists it,
 * ./canvasGradientWords.ts says its words). A first press runs the canvas downward from its colour into a shade
 * of that colour; while the canvas runs, the same command takes the gradient off and the canvas has its first
 * colour again, as it was written. Whether the canvas runs, the writer, the remover and the shade are asked of
 * ../../model/fillRun.ts. A drawing has one canvas, so the press writes the settings of the drawing whichever
 * of its diagrams is on the stage.
 *
 * UNDER A LOOK OF THE DRAWING THE COMMAND WAITS while the canvas has the colour of the look. A gradient laid
 * there would start at that colour, and the colour that the canvas was drawn in would be gone when the gradient
 * is taken off. So the command is greyed there, under whichever title it bears, and says the way out. A canvas
 * colour that a person chose under the look takes a gradient as under no look.
 */

const settingsNow = (): DocSettings => useDoc.getState().doc.settings

/** The look whose colour the canvas has; nothing where the drawing is as drawn or its canvas has another colour. */
function lookOfTheCanvas(settings: DocSettings): Look | undefined {
  const look = LOOKS.find((one) => one === settings.palette)
  return look && settings.background.toLowerCase() === lookGround(look).toLowerCase() ? look : undefined
}

/** Why no gradient is laid on the canvas or taken off it: the look of the drawing colours the canvas. */
export function whyNoCanvasGradient(): string | undefined {
  const look = lookOfTheCanvas(settingsNow())
  return look && canvasIsOfTheLook(LOOK_NAMES[look], LOOK_NAMES.none)
}

/** Whether a press takes the gradient off: the canvas draws one. */
const pressRemoves = (): boolean => canvasRun(settingsNow()) !== undefined

/** What the command is called right now: what a press does to the canvas. */
function canvasGradientTitle(): string {
  return pressRemoves() ? REMOVE_CANVAS_GRADIENT : ADD_CANVAS_GRADIENT
}

/** What another press does, as the second line of the row says it; nothing while the command waits: its reason stands there alone. */
function canvasGradientAgain(): string | undefined {
  if (whyNoCanvasGradient() !== undefined) return undefined
  return pressRemoves() ? REMOVE_GRADIENT_AGAIN : ADD_GRADIENT_AGAIN
}

/** The canvas running downward from its colour into a shade of that colour. The usual direction is said, so a direction that stood goes off. */
function withGradient(settings: DocSettings): DocSettings {
  const { background } = settings
  return withCanvasRun(settings, { from: background, to: fillRunShade(background), direction: FILL_DIRECTION_USUAL })
}

/**
 * The whole settings laid in one step of the store: one Undo, and a word that goes off leaves no key behind.
 * Nothing is written where the settings are the ones that stand.
 */
export function laySettings(settings: DocSettings): void {
  if (settings === settingsNow()) return
  useDoc.getState().apply((draft) => {
    draft.settings = settings
  })
}

/**
 * The press. Where the canvas draws a gradient it loses it; else it gains one from the colour that stands, and
 * ends that the canvas no longer draws are written over. Where the command is greyed a press writes nothing,
 * whoever presses.
 */
export function turnCanvasGradient(): void {
  if (whyNoCanvasGradient() !== undefined) return
  const settings = settingsNow()
  laySettings(canvasRun(settings) ? withoutCanvasRun(settings) : withGradient(settings))
}

export function canvasGradientCommand(): CommandDef {
  return {
    id: CANVAS_GRADIENT_COMMAND,
    // The title follows the canvas (the command is registered again below where it turns).
    title: canvasGradientTitle(),
    group: 'View',
    keywords: CANVAS_GRADIENT_KEYWORDS,
    run: turnCanvasGradient,
    enabled: () => whyNoCanvasGradient() === undefined,
    meta: { hint: canvasGradientAgain, unavailable: whyNoCanvasGradient },
  }
}

/**
 * A command's title is a fixed text in the registry, and what this one does follows the canvas. So it is
 * registered again, in its place and with everything else as it was, where its title turns (as `retitle` of
 * ./gradientCommand.ts does).
 */
function retitle(): void {
  const registered = getCommand(CANVAS_GRADIENT_COMMAND)
  if (!registered) return
  const title = canvasGradientTitle()
  if (registered.title !== title) registerCommands([{ ...registered, title }])
}

/* The title is asked again where the settings of the drawing changed, and nowhere else. */
useDoc.subscribe((state, prev) => {
  if (state.doc.settings !== prev.doc.settings) retitle()
})
