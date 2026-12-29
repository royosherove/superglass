import { isTextInput } from '../commands/registry'
import type { ArchDocument, CameraPose } from '../model/types'
import { bridge } from '../scene/bridge'
import { beforeGesture, keptNow, previewHeld, stillOnStage, useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { samePose, stateAt, STILL_FLOW } from './take'
import type { FlowMoment, Take, TakeLook } from './take'
import { lendFlow } from './takeFlow'
import { lookingOf, notYet, shownOfHead } from './takeLooking'
import type { Looking } from './takeLooking'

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
 * to it. The flag of a capture is set, so the stage draws what a picture of it would hold.
 *
 * THE WAY OF LOOKING IS WRITTEN WITHOUT A SETTER AND PUT BACK: the flat view or 3D, the phase in hand, show only,
 * the layers in focus and readable names (./takeLooking.ts); the canvas keeps the theme of the person. A setter
 * may write what the browser keeps for the person; a replay writes nothing there. What the store's own keepers
 * turn while a state of a take stands on the stage goes back with them, after the drawing and before the flag
 * of a capture goes off.
 *
 * THE DATA FLOW IS ON THE LOAN TOO. The stage shows the flow of the take, as it flowed at each moment of it,
 * and never the flow of the person (./takeFlow.ts): their run stands from the first frame, and after the drawing
 * and show only are back it is theirs again, playing or not as it was, with its packets where they were. A take that holds
 * nothing of the flow shows none.
 *
 * WHAT ENDS IT IS SPENT ON ENDING IT. A key, a chord, a paste or a cut ends the replay and reaches nobody else:
 * no command, no button that has the keyboard. The next one is the person's again. A press of the pointer that
 * ends it is spent whole, to its click, so it never presses what came under it. On the replay's own buttons a
 * press and the plain keys of a button go on; a chord or any other key there ends it as anywhere else. A key
 * that is held down presses nothing: its repeats are spent while the replay runs and, after it, until the key
 * is let go.
 *
 * A REPLAY WITH A CLOCK OF ITS OWN STANDS AND IS PULLED. While it stands no frame lays anything, its time stands
 * and the data flow of the take stands; gone on, it runs from the moment at which it stood. A pull shows another
 * moment of the take at the next frame of the page, of several asked in one frame the last, and the replay
 * stands or runs on from there as it did before. Under a hand that pulls it stands until the hand lets go. One
 * that stands at the end of the take stays until it is ended. A plain Space makes it stand and go on wherever
 * the keyboard is, and is spent; on a button of the replay Space is the button's, and on a track of the replay
 * the keys that move a track go on to it. A replay that its caller steps has none of this: there Space ends it.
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
  /** Lays what the take shows `ms` after its press, now. With `anew` the data flow starts again at the press first. False once the replay has ended. */
  at: (ms: number, anew?: boolean) => boolean
  /** The replay stands at the moment that it shows. Nothing where it stands already, has ended, or is stepped by its caller. */
  stand: () => void
  /** The replay runs on from the moment at which it stood: the time that passed meanwhile is not of the take. */
  goOn: () => void
  /** Whether it stands by `stand`. */
  stands: () => boolean
  /**
   * Shows the moment `ms` after the press at the next frame of the page; of several asked in one frame, the last.
   * Before the press is the press, past the end is the end. The replay stands or runs on from there as before.
   */
  pull: (ms: number) => void
  /** A hand begins to pull: the replay stands under it, whatever it did before. */
  pullBegins: () => void
  /** The hand lets go: a replay that ran runs on from the moment pulled to, and ends where that is the end of the take. */
  pullEnds: () => void
}

export interface ReplayOptions {
  /** The clock, in milliseconds. */
  now?: () => number
  /** Says of a key or a press that it is the replay's own (its buttons): it does not end the replay. */
  spares?: (event: Event) => boolean
  /** Told once, when the replay has ended and everything is back. */
  ended?: () => void
  /** Told whenever the replay stands by `stand` or by Space, and whenever it goes on. */
  stood?: (stands: boolean) => void
  /** The replay has no clock of its own: it shows what `at` is asked for, and ends as every replay ends or when it is told to. */
  stepped?: boolean
}

/** What of the page ends a replay before it reaches whoever it was meant for. */
const ENDS = ['pointerdown', 'keydown', 'paste', 'cut', 'drop', 'popstate'] as const
/** Which of them are spent on ending it. A dropped file and a step of the browser's history go on to the page. */
const SPENT: ReadonlySet<string> = new Set(['pointerdown', 'keydown', 'paste', 'cut'])
/** What follows the first event of a press of the pointer. */
const REST_OF_A_PRESS = ['pointerup', 'click', 'contextmenu'] as const
/** The longest that the rest of a spent press is waited for: a pointerup that never comes does not leave the page deaf. */
const PRESS_MOST_MS = 2000
/** The longest that a key which is held down takes to its next repeat, the first one too: with none in that time no key is down. */
const REPEAT_MOST_MS = 2000
/** A key that only holds another does nothing by itself. */
const HOLDS = new Set(['Shift', 'Control', 'Alt', 'Meta'])
/** The keys that press a button or walk on from it. */
const OF_A_BUTTON = new Set(['Enter', ' ', 'Tab'])
/** The keys that move a track, as the slider of the kit takes them (../ui/kit/Slider.tsx), with Shift or without. */
const OF_A_TRACK = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'])

/** Whether a button would take it as its own: a press, or a plain key of a button (Tab with Shift walks back). */
function isOfAButton(event: Event): boolean {
  if (event.type === 'pointerdown') return true
  if (!(event instanceof KeyboardEvent) || !OF_A_BUTTON.has(event.key)) return false
  return !(event.ctrlKey || event.metaKey || event.altKey || (event.shiftKey && event.key !== 'Tab'))
}

/** Whether the event is on a track: the element that a slider is to a screen reader. */
function isOnATrack(event: Event): boolean {
  return event.target instanceof Element && event.target.getAttribute('role') === 'slider'
}

/** Whether a track would take it as its own: a key that moves it, pressed on it. */
function isOfATrack(event: Event): boolean {
  if (!(event instanceof KeyboardEvent) || !OF_A_TRACK.has(event.key) || !isOnATrack(event)) return false
  return !(event.ctrlKey || event.metaKey || event.altKey)
}

/** Space with no key held beside it. */
function isPlainSpace(event: Event): boolean {
  return event instanceof KeyboardEvent && event.key === ' ' && !(event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)
}

/**
 * Whether the event is in a field that takes typed text: an input of text, a textarea, a thing that is edited
 * in place. A select takes none. The attribute is asked beside the page's own answer, which not every page gives.
 */
function isInATextField(event: Event): boolean {
  const { target } = event
  if (!(target instanceof HTMLElement) || target instanceof HTMLSelectElement) return false
  return isTextInput(target) || target.closest('[contenteditable]:not([contenteditable="false"])') !== null
}

/** The event reaches nobody else and the browser does nothing for it. */
function spend(event: Event): void {
  event.preventDefault()
  event.stopImmediatePropagation()
}

/**
 * The rest of a press whose first event was spent reaches nobody either. The press is over with its click, else
 * once the turn of its pointerup is (a click, and a menu that opens at the release, come in that turn), at the
 * next press, and after `PRESS_MOST_MS` at the latest.
 */
function spendRestOfPress(): void {
  let latest = setTimeout(stop, PRESS_MOST_MS)
  function stop(): void {
    clearTimeout(latest)
    for (const kind of REST_OF_A_PRESS) window.removeEventListener(kind, onRest, true)
    window.removeEventListener('pointerdown', stop, true)
  }
  function onRest(event: Event): void {
    // A click that counts no press of a button was made by a key or by the page: it is not of this press.
    if (event.type === 'click' && !(event instanceof MouseEvent && event.detail > 0)) return
    spend(event)
    if (event.type === 'click') return stop()
    if (event.type !== 'pointerup') return
    clearTimeout(latest)
    latest = setTimeout(stop)
  }
  for (const kind of REST_OF_A_PRESS) window.addEventListener(kind, onRest, true)
  window.addEventListener('pointerdown', stop, true)
}

/**
 * After a replay: the repeats of a key that is still held down are spent, until it is let go, another key is
 * pressed, or none has come for `REPEAT_MOST_MS`. So no listener of a replay outlives it on a page whose keys are up.
 */
function spendRepeats(): void {
  let latest = setTimeout(stop, REPEAT_MOST_MS)
  function stop(): void {
    clearTimeout(latest)
    window.removeEventListener('keydown', onKey, true)
    window.removeEventListener('keyup', stop, true)
  }
  function onKey(event: KeyboardEvent): void {
    if (!event.repeat) return stop()
    spend(event)
    clearTimeout(latest)
    latest = setTimeout(stop, REPEAT_MOST_MS)
  }
  window.addEventListener('keydown', onKey, true)
  window.addEventListener('keyup', stop, true)
}

/**
 * Hears what ends a replay, from now until the function it hands back is called: `end` is told of a key, a
 * chord, a paste, a cut, a press, a dropped file and a step of the browser's history, and what is spent of them
 * is spent with the rest of its press. A key that is held down ends nothing: its repeats are spent, and still
 * are after the hearing until the key is let go. `spares` says of a key or a press that it is of the hearer's
 * own buttons, where only what a button takes goes on: a chord there would run on a state of the take; and of
 * the hearer's own track, where the keys that move a track go on, held down too. With `space`, a plain Space
 * ends nothing: it is handed to `space` and spent, wherever the keyboard is but on a button of the hearer's own
 * and in a field that takes typed text, where it goes on to the field as the blank that it types, held down too.
 */
export function hearEnds(end: () => void, spares?: (event: Event) => boolean, space?: () => void): () => void {
  let hears = true
  const onInput = (event: Event): void => {
    const key = event instanceof KeyboardEvent ? event.key : null
    if (key !== null && HOLDS.has(key)) return
    if (isOfATrack(event) && spares?.(event)) return
    const turns = space !== undefined && isPlainSpace(event)
    if (turns && isInATextField(event)) return
    if (event instanceof KeyboardEvent && event.repeat) return spend(event)
    if (!(turns && isOnATrack(event)) && isOfAButton(event) && spares?.(event)) return
    if (turns) {
      space()
      return spend(event)
    }
    end()
    if (SPENT.has(event.type)) spend(event)
    if (event.type === 'pointerdown') spendRestOfPress()
  }
  for (const kind of ENDS) window.addEventListener(kind, onInput, true)
  return () => {
    if (!hears) return
    hears = false
    for (const kind of ENDS) window.removeEventListener(kind, onInput, true)
    spendRepeats()
  }
}

/** Writes values of looking into the store as one change. What a keeper of the store turns in answer is written once more. */
function layLooking(to: Partial<Looking>): void {
  for (let turn = 0; turn < 2; turn += 1) {
    const rest = notYet(useUI.getState(), to)
    if (!rest) return
    useUI.setState(rest)
  }
}

/** Whether the stage holds the drawing that `take` was recorded on: its states are that drawing's own. */
export function onItsDrawing(take: Take): boolean {
  return take.drawing.id === useDoc.getState().doc.id
}

/**
 * Plays `take` on the stage from its press to its end. Null, and nothing is touched, while a drag or a capture
 * holds the drawing, while a move between diagrams runs, and where the stage holds another drawing than the
 * one of the take.
 */
export function play(take: Take, { now = () => performance.now(), spares, ended, stood, stepped = false }: ReplayOptions = {}): Replay | null {
  const store = useDoc.getState()
  const ui = useUI.getState()
  if (store.inGesture() || ui.exporting || ui.diagramTransition !== null || !onItsDrawing(take)) return null

  const found = store.doc
  /** The drawing has no unsaved changes: its mark is off and stays off. */
  const clean = !store.dirty
  /** The steps of Undo and Redo of the person: a bracket changes neither. */
  const steps = { past: store.past, future: store.future }
  const view = { viewMode: ui.viewMode, projection: ui.projection }
  /** The rest of the person's looking, as the very values of before. */
  const looking = lookingOf(ui)
  const home = bridge.camera?.getPose() ?? null
  /** The moment of the take that the replay was at when its clock was last read, and the clock then. */
  let from = 0
  let since = now()
  /** It stands by `stand`, and under a hand that pulls. */
  let standing = false
  let pulling = false
  /** The moment that a pull asked for and no frame has laid yet. */
  let asked: number | null = null
  /** The state of the take that the stage shows, and the object that stands for it in the store. */
  let shown: ArchDocument = found
  let onStage: ArchDocument = found
  let posed: CameraPose | null = home
  /** The look of the take whose rest of looking the store was last given. */
  let looked: TakeLook | null = null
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

  const runs = (): boolean => !standing && !pulling
  /** The moment of the take that the replay is at, which may lie past its end. */
  const reached = (): number => (runs() ? from + now() - since : from)

  const show = (ms: number, flowTo: (moment: FlowMoment) => void): void => {
    const moment = stateAt(take, ms)
    // The rest of looking goes on with a state as with a look: the store's keepers turn it under a new state.
    const turned = moment.state !== shown || moment.look !== looked
    if (moment.state !== shown) {
      lay(moment.state)
      shown = moment.state
    }
    if (turned && moment.look.rest) layLooking(moment.look.rest)
    looked = moment.look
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
    // After the state and show only: the flow runs on the connectors that the stage of the take shows now.
    flowTo(moment.flow)
  }

  const end = (): void => {
    if (over) return
    over = true
    cancelAnimationFrame(frame)
    stopHearing()
    stopWatching()
    stopWatchingMoves()
    let back = false
    // Each thing goes back by itself: one that fails does not keep the next from going back.
    const steps = [
      () => void (back = giveBack()),
      // Where another drawing came, what is looked at is that drawing's: readable names alone go back.
      () => layLooking(back ? looking : take.head ? shownOfHead(looking) : {}),
      // After the drawing and show only: the run of the person goes on the connectors that their stage shows.
      () => flow.giveBack(back),
      () => useUI.setState({ exporting: false, viewMode: view.viewMode, projection: view.projection }),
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

  /** Shows the take at `ms`, at the most its end; `flowTo` brings the flow of the stage there. False where the replay is over. */
  const shows = (ms: number, flowTo: (moment: FlowMoment, ms: number) => void): boolean => {
    if (over) return false
    try {
      const within = Math.min(ms, take.length)
      // Asked before a state is laid and after: a state goes on the stage in the bracket of the replay alone.
      if (holds()) show(within, (moment) => flowTo(moment, within))
      if (!holds()) end()
    } catch (error) {
      console.error('The replay of a take ended by an error', error)
      end()
    }
    return !over
  }

  /** The moment that the clock of the replay or its caller reached: the flow is handed what the take asked of it since the moment before. */
  const at = (ms: number, anew = false): boolean => shows(ms, (moment) => flow.lay(moment, anew))

  /** The next frame of the page is asked for where the replay runs or a pull waits, and none is asked for yet. */
  const wake = (): void => {
    if (!over && !stepped && frame === 0 && (asked !== null || runs())) frame = requestAnimationFrame(step)
  }

  /** A frame of the page: the moment that a pull asked for, else the moment that a replay that runs has reached. */
  function step(): void {
    frame = 0
    if (asked !== null) {
      const ms = asked
      asked = null
      // A moment that was pulled to came by no clock: the flow is brought there whole, its packets at their places.
      if (!shows(ms, (_, within) => flow.bring(within))) return
    } else if (runs()) {
      const ms = reached()
      if (!at(ms)) return
      if (ms >= take.length) return end()
    }
    wake()
  }

  /** Turns whether the replay stands: its clock is read before and set after, and the flow of the take stands with it. */
  const turn = (change: () => void): void => {
    if (over || stepped) return
    from = Math.min(reached(), take.length)
    change()
    since = now()
    flow.stand(!runs())
    wake()
  }

  /** Stands or goes on by `stand`, `goOn` and Space; whoever asked is told where that turned it. */
  const standBy = (stands: boolean): void => {
    if (over || stepped || standing === stands) return
    turn(() => void (standing = stands))
    stood?.(stands)
  }

  const pull = (ms: number): void =>
    turn(() => {
      from = Math.min(Math.max(ms, 0), take.length)
      asked = from
    })

  // The flag first: what waits to be kept in the browser is kept now, as the person left it.
  useUI.setState({ exporting: true })
  if (take.head) layLooking(shownOfHead(take.head))
  store.begin()
  previewHeld(true)
  bridge.camera?.setInputEnabled(false)
  const flow = lendFlow(take.flow ?? STILL_FLOW)
  const stopHearing = hearEnds(end, spares, stepped ? undefined : () => standBy(!standing))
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
  if (!stepped) step()
  return {
    end,
    elapsed: () => Math.min(reached(), take.length),
    at,
    stand: () => standBy(true),
    goOn: () => standBy(false),
    stands: () => standing,
    pull,
    pullBegins: () => turn(() => void (pulling = true)),
    pullEnds: () => turn(() => void (pulling = false)),
  }
}
