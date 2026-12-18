import type { Form, FormName, FormStep } from '../../cornerMark/forms'
import { FORM_GRID } from '../../cornerMark/forms'
import { statesShown } from '../../cornerMark/key'
import type { StateRow, StatesKey } from '../../cornerMark/key'
import { marksOf } from '../../cornerMark/worn'
import { visibleNodes } from '../../model/layers'
import type { ArchDocument, ID } from '../../model/types'

/**
 * What the card "States" of the stage shows: the key of the states of the shapes that the stage draws, and the
 * mark of each row. The rows are those of src/cornerMark/key.ts and the mark of a row is asked of
 * src/cornerMark/worn.ts: nothing here compares a word. Its words are in ./words.ts. Pure.
 */

/**
 * The key of the states that the stage shows: of the shapes on a layer that is shown, less those that "show
 * only" has taken off the stage. No row where none of them has a state.
 */
export function statesOnStage(doc: ArchDocument, shownNodeIds: readonly ID[] | null): StatesKey {
  const shown = shownNodeIds && new Set(shownNodeIds)
  return statesShown(visibleNodes(doc).filter((node) => !shown || shown.has(node.id)))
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
