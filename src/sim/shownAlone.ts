import { create } from 'zustand'
import type { Color } from '../model/types'
import { useUI } from '../store/uiStore'
import { THE_LOOPS } from './flowLines'
import type { ColourCounts } from './pulses'
import { wakeScene } from './runtime'

/**
 * Which colours of the data flow are shown alone while it plays, and whether the loops of the diagram are shown
 * with them: the line of the loops is picked as a line of a colour is, by `THE_LOOPS` (./flowLines.ts) in the
 * place of a colour. It is a look at the run and nothing of the run:
 * the engine sends, moves and counts every dot whatever is shown. It stands beside the store of the data flow
 * because the scene, the list of colours above the flow's bar and the bar's line of numbers all ask it, and it
 * is kept nowhere: no field of the drawing, no step of Undo, nothing in the browser.
 */
export interface ShownAlone {
  /** The colours picked to be shown alone, in the order they were picked. None: every colour is shown. */
  readonly picked: readonly Color[]
  /** The colour that a held press looks at for as long as it is held; null while none is. */
  readonly look: Color | null
}

const EVERY_COLOUR: ShownAlone = { picked: [], look: null }

export const useShownAlone = create<ShownAlone>(() => EVERY_COLOUR)

/** Whether a dot that carries this colour is drawn now. A dot that carries none is drawn only while every colour is. */
export function colourShown(color: Color | null, { picked, look }: ShownAlone = useShownAlone.getState()): boolean {
  if (look !== null) return color === look
  return picked.length === 0 || (color !== null && picked.includes(color))
}

/**
 * Whether the arrowheads travel round the loops now: while nothing is shown alone, or where the line of the
 * loops is one of what is shown.
 */
export function loopsShown(shown: ShownAlone = useShownAlone.getState()): boolean {
  return colourShown(THE_LOOPS, shown)
}

/** Whether some colours are shown alone now, picked or looked at. */
export function someShownAlone({ picked, look }: ShownAlone = useShownAlone.getState()): boolean {
  return look !== null || picked.length > 0
}

/**
 * What the stage draws by: what is shown alone, and every colour while a picture, a clip or a film of the stage
 * is taken (`exporting`). Afterwards what was shown alone is shown alone again.
 */
export function shownOnStage(): ShownAlone {
  return useUI.getState().exporting ? EVERY_COLOUR : useShownAlone.getState()
}

/** The question of the stage as it was asked last, kept for as long as the stage draws by the same choice. */
let asked: { shown: ShownAlone; counts: ColourCounts | undefined } | null = null

/**
 * The question that the engine of the data flow is asked with for what a shape shows of its dots (its flash, its
 * ring): whether a dot that carries this colour is on the stage now. None while the stage draws every colour.
 * It is the same function until what is shown alone changes, so whoever keeps an answer knows by it when to ask anew.
 */
export function countsOnStage(): ColourCounts | undefined {
  const shown = shownOnStage()
  if (asked?.shown !== shown) asked = { shown, counts: someShownAlone(shown) ? (colour) => colourShown(colour, shown) : undefined }
  return asked.counts
}

/** Shows this colour alone; where it is the only one shown already, every colour again. */
export function showOnly(color: Color): void {
  const { picked } = useShownAlone.getState()
  useShownAlone.setState({ picked: picked.length === 1 && picked[0] === color ? [] : [color] })
}

/** Adds this colour to the ones shown alone, or takes it away where it is one of them: with the last one gone every colour is shown. */
export function addOrTake(color: Color): void {
  const { picked } = useShownAlone.getState()
  useShownAlone.setState({ picked: picked.includes(color) ? picked.filter((one) => one !== color) : [...picked, color] })
}

/** Shows exactly these colours alone, each once, whatever was picked before; none: every colour again. A colour that a held press looks at stays looked at. */
export function showExactly(colours: readonly Color[]): void {
  useShownAlone.setState({ picked: [...new Set(colours)] })
}

/** Looks at this colour alone until `lookAt(null)`, which shows again what was picked before. */
export function lookAt(color: Color | null): void {
  useShownAlone.setState({ look: color })
}

/** Shows every colour again. */
export function showAll(): void {
  useShownAlone.setState(EVERY_COLOUR)
}

// The stage draws a paused run only when something asks for a frame: a press must be seen in the next one.
useShownAlone.subscribe(() => wakeScene())
