import { browserKey, savedNumber, saveText } from '../../../store/browserMemory'

/**
 * Whether this person has learned that a line is pulled from a connection dot. The sentence that says so
 * (`DRAG_A_DOT` of src/pointer/words.ts) stands only until they have pulled a dot twice: the interface is to show
 * less in sight, not more. The count is theirs and not the drawing's: this browser keeps it, as it keeps their
 * gestures (src/ui/settings/choices.ts), and no file, export or agent sees it.
 */
const KEY = browserKey('dotsPulled')

/** The pulls after which the sentence falls silent. */
const PULLS_TO_LEARN = 2

/** The pulls counted so far: the browser's memory is read once, since the sentence is asked for at every move of the pointer. */
let pulls: number | null = null

/** Who says the sentence: told when it falls silent. */
const readers = new Set<() => void>()

function pullsSoFar(): number {
  pulls ??= savedNumber(KEY, 0)
  return pulls
}

/** True once a dot has been pulled twice in this browser. */
export function dotsAreLearned(): boolean {
  return pullsSoFar() >= PULLS_TO_LEARN
}

/** A drag out of a dot has made its connector (gestures/connect.ts): counted and kept, until the dots are learned. */
export function dotWasPulled(): void {
  if (dotsAreLearned()) return
  pulls = pullsSoFar() + 1
  saveText(KEY, String(pulls))
  if (dotsAreLearned()) for (const reader of [...readers]) reader()
}

/** Tells a reader the moment the dots are learned; the answer ends the telling. */
export function onDotsLearned(reader: () => void): () => void {
  readers.add(reader)
  return () => readers.delete(reader)
}
