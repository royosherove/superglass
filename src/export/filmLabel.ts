import { phasesOf } from '../model/phases'
import { stateAt } from '../record/take'
import type { Take } from '../record/take'
import { plateFont } from '../scene/factory/plate'
import { PANEL, PANEL_EDGE, PANEL_INK, PANEL_MUTED } from '../scene/factory/platePaint'
import { CAPTION_SIDES, captionHeight, captionLines, captionLower, captionMetrics } from '../scene/factory/stageText'
import type { CaptionMetrics } from '../scene/factory/stageText'
import { placeOf } from '../ui/phases/words'
import type { PixelSize } from './capture'

/**
 * The label of a film of a take: for a take and a moment, the words that stand, and the drawing of them on a
 * dark panel at the bottom centre of the film's frame, in the look and the numbers of a story's caption. The
 * words are of the take alone: the name of the phase that held the stage, with its place among the phases.
 * Nothing of it is ever on the stage.
 *
 * Pure: no store, no stage and no page. The drawing goes to the pen that it is handed.
 */

export interface FilmLabel {
  /** The small muted line: where the phase stands among the phases, "Phase 2 of 3". */
  readonly over: string
  /** The line under it: the name of the phase. */
  readonly words: string
}

/**
 * The words that stand `ms` after the press on Record: the phase that holds the stage, as the drawing of that
 * moment names it and counts it. Null where every phase is shown, where the drawing of that moment has no such
 * phase, and in a take that was made before the rest of looking was noted.
 */
export function labelAt(take: Take, ms: number): FilmLabel | null {
  const { state, look } = stateAt(take, ms)
  const held = look.rest?.phaseHolds?.phase
  const phases = phasesOf(state)
  const at = phases.findIndex((phase) => phase.id === held)
  return at < 0 ? null : { over: `Phase ${placeOf(at, phases.length)}`, words: phases[at].name }
}

/**
 * A label that some moment of a take says; null where none does. A take in which no phase ever held the stage
 * says none, whatever its drawing came to. In any other the words change only where the way of looking or the
 * drawing does, so the press and those moments are asked.
 */
export function someLabel(take: Take): FilmLabel | null {
  const looks = [{ ms: 0, is: take.look }, ...take.looks]
  if (!looks.some((look) => look.is.rest?.phaseHolds)) return null
  for (const change of [...looks, ...take.states]) {
    const label = labelAt(take, change.ms)
    if (label) return label
  }
  return null
}

/** Whether some moment of a take says a label: only then can a film show one. */
export function holdsLabel(take: Take): boolean {
  return someLabel(take) !== null
}

/** What the label is drawn with: the part of the 2D context of a canvas that it needs. */
export type LabelPen = Pick<
  CanvasRenderingContext2D,
  'beginPath' | 'roundRect' | 'fill' | 'stroke' | 'fillText' | 'measureText' | 'fillStyle' | 'strokeStyle' | 'lineWidth' | 'font' | 'textAlign' | 'textBaseline'
>

/**
 * The most of a film's height that the panel of a label takes. A film as recorded may be far lower than any
 * stage on which a caption keeps its least letters, and the picture is the drawing's.
 */
const PANEL_MOST = 0.2

/**
 * The lengths of a label in a film this high. A film is made to be shown to others, so they are those of a
 * caption for an audience; where the panel would then be higher than `PANEL_MOST` of the film, every length
 * is made smaller by one factor, under the least of a caption too.
 */
function labelLengths(filmHeight: number): CaptionMetrics {
  const asked = captionMetrics(filmHeight, true)
  const by = Math.min(1, (filmHeight * PANEL_MOST) / captionHeight(asked, 1, true))
  const lengths = Object.entries(asked) as Array<[keyof CaptionMetrics, number]>
  return Object.fromEntries(lengths.map(([name, length]) => [name, length * by])) as Record<keyof CaptionMetrics, number>
}

/**
 * Draws a label into a frame of `film` pixels, and nothing where none stands: the panel of a caption with one
 * small muted line over one line of words, each cut with three dots where it is longer than a line of a caption
 * or wider than the frame leaves it. The panel is centred, its lower edge 6% of the height above the bottom.
 */
export function drawLabel(pen: LabelPen, label: FilmLabel | null, film: PixelSize): void {
  if (!label) return
  const metrics = labelLengths(film.height)
  const room = Math.max(120, film.width - CAPTION_SIDES - metrics.padX * 2)
  /** One line in the font that the pen holds, and how wide it is drawn. */
  const fitted = (text: string): [line: string, wide: number] => {
    const line = captionLines(text, room, (words) => pen.measureText(words).width, 1)[0] ?? ''
    return [line, pen.measureText(line).width]
  }
  pen.font = plateFont(700, metrics.titleFont)
  const [over, overWide] = fitted(label.over)
  pen.font = plateFont(500, metrics.font)
  const [words, wordsWide] = fitted(label.words)
  const width = Math.ceil(Math.max(overWide, wordsWide) + metrics.padX * 2)
  const height = captionHeight(metrics, 1, true)
  const left = (film.width - width) / 2
  const top = film.height - captionLower(film.height, true, 0) - height
  pen.beginPath()
  pen.roundRect(left, top, width, height, metrics.corner)
  pen.fillStyle = PANEL
  pen.fill()
  pen.beginPath()
  pen.roundRect(left + 0.5, top + 0.5, width - 1, height - 1, Math.max(0, metrics.corner - 0.5))
  pen.strokeStyle = PANEL_EDGE
  pen.lineWidth = 1
  pen.stroke()
  pen.textAlign = 'center'
  pen.textBaseline = 'alphabetic'
  const middle = film.width / 2
  const row = top + metrics.padY + metrics.titleLine
  pen.font = plateFont(700, metrics.titleFont)
  pen.fillStyle = PANEL_MUTED
  pen.fillText(over, middle, row - metrics.titleFont * 0.42)
  pen.font = plateFont(500, metrics.font)
  pen.fillStyle = PANEL_INK
  pen.fillText(words, middle, row + metrics.line - metrics.font * 0.4)
}
