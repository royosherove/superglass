import type { Form, FormName, FormStep } from '../../cornerMark/forms'
import { FORM_GRID } from '../../cornerMark/forms'
import { statesShown } from '../../cornerMark/key'
import type { StateRow, StatesKey } from '../../cornerMark/key'
import { marksOf } from '../../cornerMark/worn'
import { visibleNodes } from '../../model/layers'
import type { ArchDocument, ID, NodeItem } from '../../model/types'

/**
 * What the card "States" of the stage shows: the key of the states of the shapes that the stage draws, and the
 * mark of each row. The rows are those of src/cornerMark/key.ts and the mark of a row is asked of
 * src/cornerMark/worn.ts: nothing here compares a word. A row is pressed to show only its shapes: which shapes
 * those are, and which row is on. Its words are in ./words.ts. Pure.
 */

/** The shapes that the stage draws among these: those on a layer that is shown; all of them where no list is given. */
function drawnAmong(doc: ArchDocument, ids: readonly ID[] | null): NodeItem[] {
  const among = ids && new Set(ids)
  return visibleNodes(doc).filter((node) => !among || among.has(node.id))
}

/**
 * The key of the states that the stage shows: of the shapes on a layer that is shown, less those that "show
 * only" has taken off the stage. No row where none of them has a state.
 */
export function statesOnStage(doc: ArchDocument, shownNodeIds: readonly ID[] | null): StatesKey {
  return statesShown(drawnAmong(doc, shownNodeIds))
}

/** The shapes of a list that count in a row. Asked of the key itself: a shape is of the row where the row's word and the shape make one row of two. */
function ofRow(row: StateRow, shapes: readonly NodeItem[]): NodeItem[] {
  return shapes.filter((shape) => statesShown([{ state: row.word }, shape]).rows[0]?.count === 2)
}

/**
 * The shapes that a press on a row shows alone: every shape of that state that is there. `there`: the shapes
 * of the phase that holds the stage; null where no phase holds it: every shape on a layer that is shown.
 */
export function shapesOfRow(doc: ArchDocument, row: StateRow, there: readonly ID[] | null): ID[] {
  return ofRow(row, drawnAmong(doc, there)).map((shape) => shape.id)
}

/**
 * The row that is on: the one whose shapes are exactly the shapes that are shown alone (`alone`: null while
 * everything shows). None where what is shown alone is a part of a state, or more than one. The row is one
 * of the key of everything that is there (`there` as for `shapesOfRow`).
 */
export function rowOn(doc: ArchDocument, alone: readonly ID[] | null, there: readonly ID[] | null): StateRow | undefined {
  if (!alone) return undefined
  const shown = drawnAmong(doc, alone)
  return statesOnStage(doc, there).rows.find((row) => row.count === shown.length && ofRow(row, shown).length === shown.length)
}

/** The mark of a row: the one that a shape with this state wears on the stage. */
export function markOfRow(row: StateRow): FormName | undefined {
  return marksOf({ state: row.word })[0]?.form
}

/** Two keys that say the same: the same rows in the same order, and as many states more. */
export function sameKey(a: StatesKey, b: StatesKey): boolean {
  return a.more === b.more && a.rows.length === b.rows.length && a.rows.every((row, at) => row.word === b.rows[at].word && row.count === b.rows[at].count)
}

const MIDDLE = FORM_GRID / 2
/** A number of a path, with no more digits than a small picture shows. */
const n = (value: number): string => String(Math.round(value * 100) / 100)

/** The point of the circle round the middle of the grid at an angle in degrees, as two numbers of a path. */
function onCircle(radius: number, degrees: number): string {
  const angle = (degrees * Math.PI) / 180
  return `${n(MIDDLE + radius * Math.cos(angle))} ${n(MIDDLE + radius * Math.sin(angle))}`
}

/** The steps of one closed line as the commands of an SVG path. An arc is drawn in halves of a turn at the most: a whole circle is no single arc of a path. */
function lineData(line: readonly FormStep[]): string {
  const said: string[] = []
  const to = (point: string) => said.push(`${said.length === 0 ? 'M' : 'L'}${point}`)
  for (const step of line) {
    if (!('radius' in step)) {
      to(`${n(step.x)} ${n(step.y)}`)
      continue
    }
    to(onCircle(step.radius, step.from))
    const turn = step.to - step.from
    const pieces = Math.max(1, Math.ceil(Math.abs(turn) / 180))
    for (let piece = 1; piece <= pieces; piece += 1) {
      said.push(`A${n(step.radius)} ${n(step.radius)} 0 0 ${turn > 0 ? 1 : 0} ${onCircle(step.radius, step.from + (turn * piece) / pieces)}`)
    }
  }
  return `${said.join('')}Z`
}

/** A form as the data of one SVG path on the grid of the forms: each closed line after the other, filled together. */
export function formData(form: Form): string {
  return form.map(lineData).join('')
}
