import { bridge } from '../scene/bridge'
import { useUI } from '../store/uiStore'
import type { Held } from './waitWords'

/**
 * The waiting of the tutorials, the engine's (./engine.ts) and the offer's (src/ui/tutorials/Offer.tsx): for
 * something of the app's to come about, for the view to come to rest, for the person's hands to be still or free.
 * Always frame by frame and with a limit, never for a number of milliseconds that was once enough. One waiting
 * has no limit, `handsFree`: what a person took into their hands is theirs for as long as they keep it.
 */

/**
 * `wait`: the longest the engine waits for something of the app's to come about as a tutorial opens, in
 * milliseconds. `quiet`: how long the person's hands must have been still before a drawing they touched while it
 * was being put back is put back again, and out of what they had taken into them before a stage is set
 * (`handsFree`). `still`: the longest it waits for hands to be still: hands that do not rest hold the card's
 * buttons for that long each time, and no longer. `again`: how many times more the drawing is put back at the
 * most. `rest`: how long the view must have stood still before a task begins on it.
 */
export const LIMITS = { wait: 10_000, quiet: 400, still: 1_200, again: 3, rest: 250 }

export function frame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve())
    else setTimeout(resolve, 0)
  })
}

/** Waits, frame by frame, until something holds or the limit has passed. */
export async function until(holds: () => boolean): Promise<boolean> {
  const from = Date.now()
  while (!holds()) {
    if (Date.now() - from >= LIMITS.wait) return false
    await frame()
  }
  return true
}

/** What the view's framing follows: the zoom, and how large the stage is on the page. */
function framing(): string {
  const zoom = useUI.getState().zoomPercent
  if (typeof document === 'undefined') return String(zoom)
  const stage = document.querySelector('.app__stage')?.getBoundingClientRect()
  return stage ? `${zoom} ${Math.round(stage.width)}x${Math.round(stage.height)}` : String(zoom)
}

/**
 * Where the view stands: the framing, and the camera's own place. A move that only pans changes neither the
 * zoom nor the stage's size, and nothing a store holds.
 */
export function standing(): string {
  let pose = ''
  try {
    pose = JSON.stringify(bridge.camera?.getPose() ?? null)
  } catch {
    // No camera to ask: the framing alone says whether the view moves.
  }
  return `${framing()} ${pose}`
}

/**
 * The camera rests: the zoom and the stage's size the same for two frames running, and for `LIMITS.rest`. Two
 * frames alone are not enough where the interface is still settling under the stage: a tutorial started from
 * the end of another (the view's dock and card going) was framed anew by the app a few frames AFTER two
 * frames had been the same, and that framing did a first task that asks for a zoom. `read` says what must
 * stand still: the framing as a tutorial opens, the camera's own place too after a command that moves the view.
 */
export async function cameraRests(read: () => string = framing): Promise<void> {
  const from = Date.now()
  let last = ''
  let same = 0
  let since = from
  while ((same < 2 || Date.now() - since < LIMITS.rest) && Date.now() - from < LIMITS.wait) {
    await frame()
    const now = read()
    if (now === last) same++
    else {
      same = 0
      since = Date.now()
      last = now
    }
  }
}

/**
 * Waits, frame by frame, until the person's hands have been still for `LIMITS.quiet`, and for `LIMITS.still` at
 * the most: keys that do not stop are not waited out.
 */
export async function handsRest(noted: { last: number }): Promise<void> {
  const from = Date.now()
  while (Date.now() - noted.last < LIMITS.quiet && Date.now() - from < LIMITS.still) await frame()
}

/** How `handsIn` begins the name of a dialog; every other name of its own is of a name that is being typed. */
const DIALOG = 'dialog '

/** What kind of thing the hands are in, of what `handsIn` names: a dialog where one is among them, else a name. Null with none. */
export function kindHeld(held: readonly string[]): Held | null {
  if (held.length === 0) return null
  return held.some((one) => one.startsWith(DIALOG)) ? 'dialog' : 'name'
}

/**
 * What the person's hands are in, each by a name of its own: the dialog that is open, the name that is being
 * typed on a shape or a connector, the rename of a layer, of the document or of the diagram. Their next letters
 * go into it; with none of these the letters are the drawing's keys.
 */
export function handsIn(): string[] {
  const ui = useUI.getState()
  const held: string[] = []
  if (ui.dialog !== null) held.push(`${DIALOG}${ui.dialog}`)
  if (ui.editing !== null) held.push(`name ${ui.editing.type} ${ui.editing.id}`)
  if (ui.renamingLayerId !== null) held.push(`layer ${ui.renamingLayerId}`)
  if (ui.renamingDocument) held.push('document')
  if (ui.renamingDiagram) held.push('diagram')
  return held
}

/**
 * Waits, frame by frame, until the person's hands have been out of what `theirs` asks about for `LIMITS.quiet`: a
 * row of the list of commands closes its list a moment before what it runs opens the next thing. With no limit:
 * a stage set as a page starts it would close what they are typing into, and their next letters would be the
 * drawing's keys.
 */
export async function handsFree(theirs: () => boolean): Promise<void> {
  let since: number | null = null
  while (since === null || Date.now() - since < LIMITS.quiet) {
    await frame()
    since = theirs() ? null : (since ?? Date.now())
  }
}
