import { useNameTyped } from '../../scene/nodes/nameTyped'
import { useUI } from '../../store/uiStore'
import type { EditingTarget } from '../../store/uiStore'

/**
 * IN THE SIMPLE UI THE ENTER AFTER A LIST'S ENTER IS PASSED OVER ONCE, for the hand that presses Enter twice. The
 * landing of a list's pick (./pickLands.ts) says here that its Enter opened a shape's name; the field of that
 * name (src/scene/overlay/editorSession.ts) asks at a plain Enter, while the name is as it opened, whether that
 * Enter is passed over; and the foot line of the simple UI (src/ui/lean/FootLine.tsx) says what the next Enter
 * does, from the pass until the name is typed in, closed or left. A press on a row, a pulled connector and every
 * other road to a shape say nothing here.
 *
 * It stands apart from the landing so that the field of a name loads no command with it.
 */

/** The shape whose name a list's Enter opened, until that name is closed or left; null at every other time. */
let openedByEnter: string | null = null
/** The shape in whose name an Enter was passed over last: the repeats of that Enter are passed over with it. */
let heldIn: string | null = null

/** The name that a passed-over Enter keeps open, as the shape came with it, and who draws by it: told when it changes. */
let keptOpen: string | null = null
const hearers = new Set<() => void>()

export function onEnterPassedOver(hearer: () => void): () => void {
  hearers.add(hearer)
  return () => hearers.delete(hearer)
}

/** That name, from the pass until it is typed in or its field is closed or left; null at every other time. */
export function nameKeptOpen(): string | null {
  return keptOpen
}

function keepOpen(name: string | null): void {
  if (name === keptOpen) return
  keptOpen = name
  for (const hearer of [...hearers]) hearer()
}

/** Tells `then` once, when the open name of this shape is closed or left. Answers the deed that calls the telling off. */
function whenNameCloses(shapeId: string, then: () => void): () => void {
  const end = useUI.subscribe(({ editing }) => {
    if (editing?.type === 'node' && editing.id === shapeId) return
    end()
    then()
  })
  return end
}

/** The landing says it: the Enter of a list has just opened the name of this shape. */
export function enterOpenedTheName(shapeId: string): void {
  openedByEnter = shapeId
  whenNameCloses(shapeId, () => {
    if (openedByEnter === shapeId) openedByEnter = null
  })
}

/**
 * Whether a plain Enter in this open name, which is still as it opened and reads `name`, is passed over: yes
 * once, in the name that a list's Enter opened, and for the repeats of that Enter while it is held. The foot line
 * then says what the next Enter does, until the name is typed in or its field is closed or left.
 */
export function passesOverEnter(target: EditingTarget, name: string, repeat: boolean): boolean {
  if (repeat) return target.id === heldIn
  heldIn = null
  if (target.type !== 'node' || target.id !== openedByEnter || name === '') return false
  openedByEnter = null
  heldIn = target.id
  keepOpen(name)
  const leave = (): void => {
    for (const end of ends) end()
    keepOpen(null)
  }
  const ends = [whenNameCloses(target.id, leave), useNameTyped.subscribe(({ words }) => words !== name && leave())]
  return true
}
