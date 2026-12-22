import type { ArchDocument, CameraPose } from '../model/types'
import { bridge } from '../scene/bridge'
import { beforeGesture, keptNow, previewHeld, stillOnStage, useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { samePose, stateAt } from './take'
import type { Take } from './take'

/**
 * The player: shows a take on the stage again, on a loan. The drawing of the person, their steps of Undo, their
 * mark of unsaved changes, their view and their selection are as they were when the replay ends, however it
 * ends: at the end of the take, by `end`, by a key or a press anywhere on the page, when a move between diagrams
 * begins, when something else changes the drawing or closes the bracket, or by an error.
 *
 * THE LOAN. The states of a take are laid on the stage as the objects they are, inside ONE bracket of the
 * document store that is marked as a preview (`previewHeld`): what a preview shows is kept nowhere, sent
 * nowhere and no step of Undo, and `cancel` ends it with the document and the mark of before. A state is never
 * laid through `apply` (it would be settled a second time against the frame before), and a way into a diagram
 * is never taken by `enterDiagram` (it ends the bracket): a state carries the diagram that was open and the way
 * to it. The flag of a capture is set, so the stage draws what a picture of it would hold; the flat view or 3D
 * is written without its setter and put back.
 *
 * WHAT A PERSON DOES ENDS IT FIRST. A key or a press reaches the page only after the drawing is back, so no
 * command runs on a state of a take. On the replay's own buttons a press and the plain keys of a button go on;
 * a chord or any other key there ends it as anywhere else.
 *
 * THE BRACKET IS CLOSED BY THE REPLAY ALONE. A move between diagrams closes whatever bracket is open, so the
 * replay ends when one begins and does not begin while one runs. Where somebody else closes the bracket all the
 * same, no further state is laid; and where they closed it by a commit, which makes what the stage shows the
 * drawing, the drawing of before goes back with its steps of Undo and Redo and its mark.
 */

export interface Replay {
  /** Ends the replay now. Nothing where it has ended already. */
  end: () => void
  /** Milliseconds of the take that have been shown. */
  elapsed: () => number
}

export interface ReplayOptions {
  /** The clock, in milliseconds. */
  now?: () => number
  /** Says of a key or a press that it is the replay's own (its buttons): it does not end the replay. */
  spares?: (event: Event) => boolean
  /** Told once, when the replay has ended and everything is back. */
  ended?: () => void
}

/** What of the page ends a replay before it reaches whoever it was meant for. */
const ENDS = ['pointerdown', 'keydown', 'drop', 'popstate'] as const
/** A key that only holds another does nothing by itself. */
const HOLDS = new Set(['Shift', 'Control', 'Alt', 'Meta'])
/** The keys that press a button or walk on from it. */
const OF_A_BUTTON = new Set(['Enter', ' ', 'Tab'])

/** Whether a button would take it as its own: a press, or a plain key of a button (Tab with Shift walks back). */
function isOfAButton(event: Event): boolean {
  if (event.type === 'pointerdown') return true
  if (!(event instanceof KeyboardEvent) || !OF_A_BUTTON.has(event.key)) return false
  return !(event.ctrlKey || event.metaKey || event.altKey || (event.shiftKey && event.key !== 'Tab'))
}

/**
 * Plays `take` on the stage from its press to its end. Null, and nothing is touched, while a drag or a capture
 * holds the drawing or a move between diagrams runs.
 */
export function play(take: Take, { now = () => performance.now(), spares, ended }: ReplayOptions = {}): Replay | null {
  const store = useDoc.getState()
  const ui = useUI.getState()
  if (store.inGesture() || ui.exporting || ui.diagramTransition !== null) return null

  const found = store.doc
  /** The drawing has no unsaved changes: its mark is off and stays off. */
  const clean = !store.dirty
  /** The steps of Undo and Redo of the person: a bracket changes neither. */
  const steps = { past: store.past, future: store.future }
  const view = { viewMode: ui.viewMode, projection: ui.projection, selection: ui.selection }
  const home = bridge.camera?.getPose() ?? null
  const began = now()
  /** The state of the take that the stage shows, and the object that stands for it in the store. */
  let shown: ArchDocument = found
  let onStage: ArchDocument = found
  let posed: CameraPose | null = home
  /** Frames for which the pose is set again after the way of looking changed: the camera follows that change a frame later. */
  let again = 0
  let laying = false
  let frame = 0
  let over = false

  /** Runs a change of the player's own: the watcher below takes it for nobody else's. */
  const mine = (change: () => void): void => {
    laying = true
    try {
      change()
    } finally {
      laying = false
      onStage = useDoc.getState().doc
    }
  }

  /**
   * Puts a document on the stage without a step of Undo. On a drawing with unsaved changes: the object itself,
   * and the mark stays set. On one with none the mark must stay off, and a change of content with no mark and
   * no step of Undo is what the page takes for another drawing that was opened: so the object goes on marked,
   * and in the same breath the mark goes off under a second object of the same content (a mark that goes off
   * under the same object would be taken for a save to a file). `last` is the object that stays.
   */
  const put = (doc: ArchDocument, last: ArchDocument, also: Partial<typeof steps> = {}): void => {
    if (!clean) return useDoc.setState((s) => ({ ...also, doc, revision: s.revision + 1 }))
    useDoc.setState((s) => ({ ...also, doc: last === doc ? { ...doc } : doc, dirty: true, revision: s.revision + 1 }))
    useDoc.setState((s) => ({ doc: last, dirty: false, revision: s.revision + 1 }))
  }

  const lay = (state: ArchDocument): void => mine(() => put(state, clean ? { ...state } : state))

  /**
   * Whether the bracket that is open is the one of this replay: it began on the drawing found (or on what the
   * store laid in its place for room) and still holds a preview alone.
   */
  const holds = (): boolean => {
    const base = beforeGesture()
    return base !== null && keptNow().doc === base && (base === found || stillOnStage(found))
  }

  /**
   * The drawing of before is on the stage again, and the bracket of the replay is ended. Where somebody else
   * closed the bracket by a commit, the drawing had become a step of Undo: it goes back with its steps and its
   * mark. A state that the replay laid never stays, in whoever's bracket. False where another drawing came: it
   * stays as it came.
   */
  const giveBack = (): boolean => {
    const own = holds()
    const { doc, past } = useDoc.getState()
    const committed = !own && past !== steps.past && past.includes(found)
    if (own) {
      mine(() => {
        if (clean && doc !== found) put(found, found)
        useDoc.getState().cancel()
      })
    } else if (committed) mine(() => put(found, found, steps))
    else if (doc === onStage && doc !== found) mine(() => put(found, found))
    return stillOnStage(found)
  }

  const show = (ms: number): void => {
    const moment = stateAt(take, ms)
    if (moment.state !== shown) {
      lay(moment.state)
      shown = moment.state
    }
    const viewMode = moment.look.flat ? '2d' : '3d'
    const looking = useUI.getState()
    if (looking.viewMode !== viewMode || looking.projection !== moment.look.projection) {
      useUI.setState({ viewMode, projection: moment.look.projection })
      again = 2
    }
    if (moment.pose && (again > 0 || !posed || !samePose(moment.pose, posed))) {
      void bridge.camera?.setPose(moment.pose, { animate: false })
      posed = moment.pose
    }
    if (again > 0) again -= 1
  }

  const end = (): void => {
    if (over) return
    over = true
    cancelAnimationFrame(frame)
    for (const kind of ENDS) window.removeEventListener(kind, onInput, true)
    stopWatching()
    stopWatchingMoves()
    let back = false
    // Each thing goes back by itself: one that fails does not keep the next from going back.
    const steps = [
      () => void (back = giveBack()),
      () => {
        const selection = back && useUI.getState().selection !== view.selection ? { selection: view.selection } : {}
        useUI.setState({ exporting: false, viewMode: view.viewMode, projection: view.projection, ...selection })
      },
      () => bridge.camera?.setInputEnabled(true),
      // Where another drawing came, the camera is where that drawing put it.
      () => void (back && home && bridge.camera?.setPose(home, { animate: false })),
      () => ended?.(),
    ]
    for (const step of steps) {
      try {
        step()
      } catch (error) {
        console.error('A replay could not put the stage back', error)
      }
    }
  }

  const onInput = (event: Event): void => {
    const key = event instanceof KeyboardEvent ? event.key : null
    if (key !== null && HOLDS.has(key)) return
    // On the replay's own buttons only what a button takes goes on: a chord there would run on a state of the take.
    if (isOfAButton(event) && spares?.(event)) return
    end()
    // Escape ends the replay and nothing else.
    if (key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
    }
  }

  const step = (): void => {
    const ms = now() - began
    try {
      // Asked before a state is laid and after: a state goes on the stage in the bracket of the replay alone.
      if (!holds()) return end()
      show(Math.min(ms, take.length))
      if (!holds()) return end()
    } catch (error) {
      console.error('The replay of a take ended by an error', error)
      return end()
    }
    if (ms >= take.length) end()
    else frame = requestAnimationFrame(step)
  }

  // The flag first: what waits to be kept in the browser is kept now, as the person left it.
  useUI.setState({ exporting: true })
  store.begin()
  previewHeld(true)
  bridge.camera?.setInputEnabled(false)
  for (const kind of ENDS) window.addEventListener(kind, onInput, true)
  /**
   * Anybody else's change of the drawing ends the replay: a state of a take is no ground for it. So does the
   * bracket closed by anybody else: the store says so in the middle of their commit, before they read the drawing.
   */
  const stopWatching = useDoc.subscribe((state) => {
    if (!laying && (state.doc !== onStage || !holds())) end()
  })
  /** A move between diagrams says that it begins before it touches the drawing. */
  const stopWatchingMoves = useUI.subscribe((state) => {
    if (state.diagramTransition !== null) end()
  })
  step()
  return { end, elapsed: () => Math.min(now() - began, take.length) }
}
