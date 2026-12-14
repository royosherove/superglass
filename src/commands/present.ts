import { isInsideSubDiagram } from '../model/diagrams'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { presentingKeys } from '../ui/modes/words'
import { untoast } from './context'
import type { CommandDef } from './meta'
import { END_PRESENTING_COMMAND, FIRST_SLIDE, NEXT_SLIDE, OUT_OF_DIAGRAM, SLIDE_BEFORE } from './presentIds'
import { keepScreenAwake } from './presentAwake'
import { holdPointerAtRest, keepWhatIsInHand } from './presentPointer'
import { chordThatRuns, runCommand } from './registry'
import { askForScreen, keepEscape, leaveScreen, onScreen, onScreenChanged } from './screen'
import { beginSlides, endSlides, nextSlide, restBeforeSlides, slidesNow } from './slides'

/**
 * Presenting (docs/design/ai-factory-spec.md, 2.8): the stage with
 * nothing around it, on the whole screen, in both interfaces. What is
 * presented is a row of slides, and what a slide is in each interface is ./slides.ts's one rule: this file
 * knows nothing of a run or of a saved view.
 *
 * ONE WAY IN: `startPresenting()`, which `factory.present` runs (src/commands/defs/factory.ts).
 *
 * ONE WAY OUT: `useUI.presenting` turns false. Everything that ends presenting does that one thing and nothing
 * else: `factory.present` pressed again, `factory.present.end` (Esc, on the top diagram), the browser leaving the
 * whole screen (this file listens, through ./screen.ts), and `src/store/sync.ts` when the interface is shown
 * again or the other interface is opened (by the list of commands or a script: their keys are silent in front of
 * a room, ./presentKeys.ts). This file follows the store, and when `presenting` turns false it gives the one
 * answer: the interface is shown again, the whole screen is left and the slides give back what they took (in AI
 * factory the camera's hold; in Basic the data flow and the view that was on the stage: ./slides.ts), whoever
 * ended it, once.
 *
 * While presenting, and before every other command (`presentCommands()`): Esc goes out of the diagram inside a
 * shape, one level a press, and on the top diagram ends presenting (`outOrEnd`); and the arrows, Enter,
 * Backspace, the Page keys and Home are a clicker's keys, whatever is selected. Space plays and pauses, as everywhere. A key of the editor does
 * nothing meanwhile: ./presentKeys.ts lists the few commands a key still runs in front of a room.
 *
 * The pointer points and changes nothing in the drawing (./presentPointer.ts holds it and the editor at rest for
 * as long as presenting lasts, and keeps off the drawing what the browser would lay on it by itself: a paste, a
 * dropped file); a right click is the next slide (src/scene/overlay/StageContextMenu.tsx).
 *
 * No size is set on a caption here: the scene draws it a third larger from `useUI.presenting` (6.5).
 */

/**
 * AI factory's sentence of the keys, for whoever needs one message that says them. What is said when presenting
 * starts is the sentence of the interface that is presented (`presentingKeys` of src/ui/modes/words.ts).
 */
export const PRESENTING = presentingKeys('step')

/**
 * When the store lets go of the keys, in milliseconds: a little before their three seconds on screen are up.
 * Those three seconds are the chrome's own (`PRESENTING_KEYS_MS` in src/ui/chrome/toastList.ts): it shows this
 * message for three seconds from when it is drawn, whatever the store does with it meanwhile, and lets it go the
 * moment presenting is over. So this timer does not decide what is seen. It keeps the store from saying the keys
 * after the screen has stopped: left to itself the store holds a message a little over three seconds.
 */
const SAID_FOR_MS = 2900
let saidTimer: ReturnType<typeof setTimeout> | null = null
/** The sentence of the keys as it was said last: what is taken back. */
let said = PRESENTING

/** Takes the keys back, if they are still up. */
function unsayKeys(): void {
  if (saidTimer !== null) clearTimeout(saidTimer)
  saidTimer = null
  untoast(said)
}

/** Says the keys of the slides on the stage for three seconds, in place of what was said of them before. */
function sayKeys(): void {
  unsayKeys()
  const { word, inside } = slidesNow()
  said = presentingKeys(word, inside !== undefined)
  useUI.getState().toast(said)
  saidTimer = setTimeout(unsayKeys, SAID_FOR_MS)
}

/* ------------------------------------------------------------ the whole screen */

/** One time of presenting, from `startPresenting()` until `presenting` turns false. */
interface Session {
  /** The whole screen was asked for and given: it is given back at the end. */
  tookScreen: boolean
  /** The page had the whole screen already: leaving it still ends presenting, and it is left as it was found. */
  foundOnScreen: boolean
  /** The interface was hidden already (Ctrl+\): it stays hidden when presenting ends, as it was found. */
  foundBare: boolean
  /** Gives the pointer and the editor back, which are held at rest from the moment `presenting` turns true. */
  letGoOfPointer?: () => void
  /** Lets the screen sleep again, which is kept awake from the moment `presenting` turns true (./presentAwake.ts). */
  letGoOfAwake?: () => void
  /** Gives back the layer and the selection that the editor had in hand before presenting put it at rest. */
  giveBackInHand: () => void
}

let session: Session | null = null

/**
 * Takes the whole screen for this time of presenting (./screen.ts asks the browser). A whole screen the page has
 * already is noted as found and not asked for. Refused, presenting goes on in the window, and nothing more is
 * said of it. Resolves when the browser has answered: until then the stage may still change its size, and the
 * first slide waits for it (./slides.ts).
 *
 * Given, Esc is kept for the page where the browser can do that (./screen.ts): on the whole screen a browser
 * takes Esc for itself and leaves, the page never hears the key, and presenting would end at every Esc, inside
 * the diagram of a shape too. Kept, Esc does what `outOrEnd` says, and holding it leaves the whole screen.
 */
function takeScreen(mine: Session): Promise<void> {
  if (onScreen()) {
    mine.foundOnScreen = true
    return Promise.resolve()
  }
  return askForScreen().then((given) => {
    if (!given) return
    // Whoever presents now has the screen that was given. Over before the browser answered: it is not kept.
    if (session) {
      session.tookScreen = true
      void keepEscape()
    } else leaveScreen()
  })
}

/*
 * The browser left the whole screen (its own Esc where the page could not keep the key, Esc held where it could,
 * its own button): presenting is over.
 */
onScreenChanged(() => {
  if (session && (session.tookScreen || session.foundOnScreen) && !onScreen()) endPresenting()
})

/* ------------------------------------------------------------- in and out */

/**
 * Starts presenting (2.8), in this order: what plays pauses, the selection is cleared, the interface is hidden,
 * the browser is asked for the whole screen (refused, it goes on in the window), `useUI.presenting` is set and
 * the keys are said for three seconds. Then the first slide is made ready (./slides.ts): in AI factory the
 * first run is made where there is none yet and the camera is held on the step; in Basic the camera goes to
 * the first saved view, in one trip, once the stage has the size it presents at.
 *
 * Does nothing while presenting already.
 */
export function startPresenting(): void {
  const ui = useUI.getState()
  if (ui.presenting) return
  restBeforeSlides()
  const giveBackInHand = keepWhatIsInHand()
  ui.clearSelection()
  // A dialog would stand on the bare stage, and keep the keys to itself.
  if (ui.dialog !== null) ui.openDialog(null)
  if (ui.showUI) ui.setShowUI(false)
  const mine: Session = { tookScreen: false, foundOnScreen: false, foundBare: !ui.showUI, giveBackInHand }
  session = mine
  const screenAnswered = takeScreen(mine)
  ui.setPresenting(true)
  sayKeys()
  beginSlides(screenAnswered)
}

/** Ends presenting: one thing only, `useUI.presenting` turns false. What follows from that is below. */
export function endPresenting(): void {
  const ui = useUI.getState()
  if (ui.presenting) ui.setPresenting(false)
}

/*
 * The one answer to presenting being over, whoever ended it: the editor has again what it had in hand, the
 * interface is shown where presenting hid it (hidden before, it stays hidden) and the whole screen left.
 * Once: the answer belongs to the time of presenting that ended, and that is over when it is given (showing the
 * interface tells every listener of the store again, this one among them).
 */
useUI.subscribe((state, prev) => {
  if (state.presenting === prev.presenting) return
  if (state.presenting) {
    // Turned on past `startPresenting()` (the store's setter is anybody's): it gets its answer all the same.
    session ??= { tookScreen: false, foundOnScreen: false, foundBare: false, giveBackInHand: keepWhatIsInHand() }
    session.letGoOfPointer = holdPointerAtRest()
    session.letGoOfAwake = keepScreenAwake()
    return
  }
  const mine = session
  if (!mine) return
  session = null
  mine.letGoOfPointer?.()
  mine.letGoOfAwake?.()
  mine.giveBackInHand()
  endSlides()
  unsayKeys()
  if (!mine.foundBare && !useUI.getState().showUI) useUI.getState().setShowUI(true)
  if (mine.tookScreen) leaveScreen()
})

/* ------------------------------------------------------- heard first while presenting */

function presenting(): boolean {
  return useUI.getState().presenting
}

const NOT_PRESENTING = 'Only while presenting'

/**
 * WHAT Esc DOES WHILE PRESENTING, IN ORDER. First, as everywhere, whatever has the key before any command hears
 * it keeps it: a dialog, a menu or a card that is open closes, a drag is called off. Then, inside the diagram of
 * a shape, Esc goes back out to the diagram around it, one level a press, and presenting goes on. On the top
 * diagram Esc ends presenting.
 *
 * Only the key goes out first. Whatever else runs this command (the line's "End presenting", the list of
 * commands, a script) ends presenting wherever the stage is.
 */
function outOrEnd(): void {
  if (chordThatRuns() === 'Escape' && isInsideSubDiagram(useDoc.getState().doc)) runCommand(OUT_OF_DIAGRAM)
  else endPresenting()
}

/**
 * The commands that are heard before every other while presenting (2.8), in both interfaces:
 * `factory.present.end` on Esc, which goes out of a diagram inside a shape and ends presenting on the top diagram
 * before Esc does anything else (`outOrEnd`), and the clicker's keys as
 * hidden commands of their own, which run while presenting WHATEVER IS SELECTED: → ↓ Enter PageDown the
 * next slide (a control that has the keyboard keeps Enter to press it, as everywhere: `WIDGET_KEYS` of
 * ./registry.ts; Space is the key of Play in front of a room too, and no key of the slides),
 * ← ↑ Backspace PageUp the one before, Home the first (./slides.ts says what a slide is). A click that
 * selected a shape in front of a room does not hand the arrows and Enter to the editor. `commandDefs()` puts
 * them at its head, before the tools, the nudging, the panning, the text and the delete commands that share
 * their keys, since the first enabled command on a chord wins (`presentingBlock` in ./defs/factory.ts).
 *
 * Their titles are their own, so that the cheat sheet does not fold an arrow into the row of "Next step": the
 * toast teaches these keys. The three that turn the slides run while the stage swaps one diagram for another
 * (`duringSwap`), like the playback commands they stand for. They turn once for each press: these are a
 * clicker's keys, and an arrow or Enter held a moment too long must not run through the steps of a telling (a
 * held ' or ; still walks through them). While nobody is presenting they cannot run, and the keyboard passes
 * over a command that cannot run before it looks at a held key, so a held arrow goes on nudging the selection
 * and panning the view as it always did.
 */
export function presentCommands(): CommandDef[] {
  return [
    {
      id: END_PRESENTING_COMMAND,
      title: 'Stop presenting',
      group: 'Factory',
      keys: ['Escape'],
      hidden: true,
      run: outOrEnd,
      enabled: presenting,
      meta: { unavailable: NOT_PRESENTING },
    },
    {
      id: NEXT_SLIDE,
      title: 'Next step while presenting',
      group: 'Factory',
      keys: ['ArrowRight', 'ArrowDown', 'Enter', 'PageDown'],
      hidden: true,
      duringSwap: true,
      run: nextSlide,
      enabled: presenting,
      meta: { unavailable: NOT_PRESENTING },
    },
    {
      id: SLIDE_BEFORE,
      title: 'Previous step while presenting',
      group: 'Factory',
      keys: ['ArrowLeft', 'ArrowUp', 'Backspace', 'PageUp'],
      hidden: true,
      duringSwap: true,
      run: () => slidesNow().back(),
      enabled: presenting,
      meta: { unavailable: NOT_PRESENTING },
    },
    {
      id: FIRST_SLIDE,
      title: 'Back to the start while presenting',
      group: 'Factory',
      keys: ['Home'],
      hidden: true,
      duringSwap: true,
      run: () => slidesNow().first(),
      enabled: presenting,
      meta: { unavailable: NOT_PRESENTING },
    },
  ]
}
