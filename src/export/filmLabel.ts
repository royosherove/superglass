import { showWhole } from '../api/fields'
import { CAPTION_CHARS } from '../factory/story/captionFit'
import { readingSeconds } from '../factory/words/reading'
import { phasesOf } from '../model/phases'
import { countAt, stateAt } from '../record/take'
import type { Take } from '../record/take'
import { plateFont } from '../scene/factory/plate'
import { PANEL, PANEL_EDGE, PANEL_INK, PANEL_MUTED } from '../scene/factory/platePaint'
import { CAPTION_SIDES, captionHeight, captionLines, captionLower, captionMetrics } from '../scene/factory/stageText'
import type { CaptionMetrics } from '../scene/factory/stageText'
import { placeOf } from '../ui/phases/words'
import type { Box } from '../ui/kit/placement'
import type { PixelSize } from './capture'

/**
 * The label of a film of a take: for a take and a moment, the words that stand, and the drawing of them on a
 * dark panel at the bottom centre of the film's frame, in the look and the numbers of a story's caption. The
 * words are of the take alone: the name of the phase that held the stage, with its place among the phases, and
 * for a while after a command was chosen the title of that command, with its group. A replay draws the same
 * on a canvas of the page that lies over the stage (../ui/record/LookMarks.tsx); the stage itself never does.
 *
 * Pure: no store, no stage, no page and no table of commands. A title is read through the function that is
 * handed in; the drawing goes to the pen that is handed in.
 */

export interface FilmLabel {
  /** The small muted line: where the phase stands among the phases, "Phase 2 of 3"; of a command its group, "Arrange". */
  readonly over: string
  /** The line under it: the name of the phase, or the title of the command. */
  readonly words: string
}

/** What a command says in a label. */
export interface CommandWords {
  readonly title: string
  readonly group: string
}

/** The words of a command by its id, as the app that makes the film has them; null for a command of which a label says nothing. */
export type CommandSays = (id: string) => CommandWords | null

/**
 * Words of a command as a label writes them. A title may be the name of a shape of an installed pack, which a
 * stranger wrote: it stays on one line, every line break and every mark that steers a text or that nobody sees
 * is written out by its number, and what is longer than a line of a caption ends in three dots.
 */
function written(words: string): string {
  const letters = [...showWhole(words).slice(1, -1).trim()]
  return letters.length > CAPTION_CHARS ? `${letters.slice(0, CAPTION_CHARS - 1).join('').trimEnd()}…` : letters.join('')
}

function labelOf(command: CommandWords): FilmLabel {
  return { over: written(command.group), words: written(command.title) }
}

/** How long the label of a command stands, in milliseconds: as long as its two lines take to read. */
function standsFor(label: FilmLabel): number {
  return readingSeconds(`${label.over} ${label.words}`) * 1000
}

/** The longest that the label of any command stands: both of its lines as long as a line of a caption. */
const STANDS_LONGEST = standsFor({ over: 'm'.repeat(CAPTION_CHARS), words: 'm'.repeat(CAPTION_CHARS) })

/**
 * The label of the command that was chosen last by `ms`, while it stands: from the millisecond it was chosen
 * for as long as its words take to read. The next command takes its place. A command that says nothing is
 * passed over: it ends no title that stands.
 */
function commandLabelAt(take: Take, ms: number, says: CommandSays): FilmLabel | null {
  const track = take.commands ?? []
  for (let last = countAt(track, ms) - 1; last >= 0; last--) {
    const since = ms - track[last].ms
    if (since >= STANDS_LONGEST) break
    const command = says(track[last].is.id)
    if (!command) continue
    const label = labelOf(command)
    return since < standsFor(label) ? label : null
  }
  return null
}

/** The label of the phase that holds the stage at `ms`, as the drawing of that moment names it and counts it. */
function phaseLabelAt(take: Take, ms: number): FilmLabel | null {
  const { state, look } = stateAt(take, ms)
  const held = look.rest?.phaseHolds?.phase
  const phases = phasesOf(state)
  const at = phases.findIndex((phase) => phase.id === held)
  return at < 0 ? null : { over: `Phase ${placeOf(at, phases.length)}`, words: phases[at].name }
}

/**
 * The words that stand `ms` after the press on Record. While the title of a command stands, that command; else
 * the phase that holds the stage. Null where no title stands and every phase is shown, where the drawing of
 * that moment has no such phase, and in a take that was made before the rest of looking was noted. With no
 * `says` no command is said.
 */
export function labelAt(take: Take, ms: number, says?: CommandSays): FilmLabel | null {
  return (says && commandLabelAt(take, ms, says)) ?? phaseLabelAt(take, ms)
}

/**
 * A label of a phase that some moment of a take says; null where none does. A take in which no phase ever held
 * the stage says none, whatever its drawing came to. In any other the words change only where the way of
 * looking or the drawing does, so the press and those moments are asked.
 */
function somePhase(take: Take): FilmLabel | null {
  const looks = [{ ms: 0, is: take.look }, ...take.looks]
  if (!looks.some((look) => look.is.rest?.phaseHolds)) return null
  for (const change of [...looks, ...take.states]) {
    const label = phaseLabelAt(take, change.ms)
    if (label) return label
  }
  return null
}

/** The label of the first command of a take that says one; null where none does. */
function someCommand(take: Take, says: CommandSays): FilmLabel | null {
  for (const chosen of take.commands ?? []) {
    const command = says(chosen.is.id)
    if (command) return labelOf(command)
  }
  return null
}

/** A label that some moment of a take says, of a phase before a command; null where none does. With no `says` no command is said. */
export function someLabel(take: Take, says?: CommandSays): FilmLabel | null {
  return somePhase(take) ?? (says ? someCommand(take, says) : null)
}

/** Whether some moment of a take says a label: only then can a film show one. With no `says` it is asked of the phases alone. */
export function holdsLabel(take: Take, says?: CommandSays): boolean {
  return someLabel(take, says) !== null
}

/** Whether some command of a take says its title. */
export function holdsCommand(take: Take, says: CommandSays): boolean {
  return someCommand(take, says) !== null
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
 * Answers the box of the panel in the film, off which a card keeps (./filmCard.ts); null where none is drawn.
 */
export function drawLabel(pen: LabelPen, label: FilmLabel | null, film: PixelSize): Box | null {
  if (!label) return null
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
  return { left, top, width, height }
}
