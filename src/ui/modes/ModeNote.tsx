import { Square, SquareCheck } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import { commandHint, commandUnavailable } from '../../commands/meta'
import { END_PRESENTING_COMMAND, FIRST_SLIDE, NEXT_SLIDE, OUT_OF_DIAGRAM, SAVE_VIEW, SLIDE_BEFORE } from '../../commands/presentIds'
import { formatChord, runCommand } from '../../commands/registry'
import { onLastSlideHeld, onSlideInHandChanged, slidesNow } from '../../commands/slides'
import type { Slides } from '../../commands/slides'
import { useRun } from '../../factory'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { phaseOnStage } from '../phases/hold'
import { saysPresentingKeys } from '../chrome/toastList'
import { useCommand } from '../chrome/useCommand'
import { Button, Tooltip } from '../kit'
import { useScenarioName } from './scenarioName'
import { END_PRESENTING, PRESENTING_CONTROLS, presentingLine, SLIDE_BACK, SLIDE_NEXT, SPOTLIGHT } from './words'
import './modes.css'

/** How long the line stays after the pointer last moved, in milliseconds. */
export const STAYS_MS = 3000

/** The checkbox's command (src/commands/defs/roomLight.ts): read for its tick, its reason and whether it is there at all. */
const SPOTLIGHT_COMMAND = 'factory.present.spotlight'

/**
 * True from a move of the pointer, a button of it going down, a "next" that the last slide held or a change of
 * what the line says (`says`: another slide in hand, the keys' sentence gone), until `STAYS_MS` have passed with
 * none of them, and for as long as the pointer lies on the line itself (`over`): a person on the way to a button
 * is not left without it. So with a clicker in hand and the pointer at rest "view 3 of 7" is seen for three
 * seconds after every slide. Not while a run plays by itself: nobody turned that slide, and the stage stays bare.
 */
function useAwake(over: { current: boolean }, says: string): boolean {
  const [awake, setAwake] = useState(false)
  const wake = useRef(() => {})
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const rested = () => {
      if (over.current) timer = setTimeout(rested, STAYS_MS)
      else setAwake(false)
    }
    wake.current = () => {
      setAwake(true)
      clearTimeout(timer)
      timer = setTimeout(rested, STAYS_MS)
    }
    const onPointer = () => wake.current()
    window.addEventListener('pointermove', onPointer)
    window.addEventListener('pointerdown', onPointer)
    const stopHeld = onLastSlideHeld(onPointer)
    return () => {
      window.removeEventListener('pointermove', onPointer)
      window.removeEventListener('pointerdown', onPointer)
      stopHeld()
      clearTimeout(timer)
    }
  }, [over])
  const said = useRef(says)
  useEffect(() => {
    if (said.current === says) return
    said.current = says
    if (!useRun.getState().playing) wake.current()
  }, [says])
  return awake
}

/** Everything the slides' rule reads: the two stores, the run, and the view in hand, which the rule keeps itself. */
function watchSlides(listener: () => void): () => void {
  const stops = [useDoc.subscribe(listener), useUI.subscribe(listener), useRun.subscribe(listener), onSlideInHandChanged(listener)]
  return () => {
    for (const stop of stops) stop()
  }
}

/** What the line shows of the slides, as one value that is the same for as long as the line would read the same. */
function slidesShown(): string {
  const { word, count, at, name, inside, canGoBack, canGoOn } = slidesNow()
  return JSON.stringify([word, count, at, name, inside, canGoBack, canGoOn])
}

/** The slides on the stage (src/commands/slides.ts), read again whenever the line would read differently, and what tells one reading from another. */
function useSlides(): { slides: Slides; shown: string } {
  const shown = useSyncExternalStore(watchSlides, slidesShown, slidesShown)
  return { slides: slidesNow(), shown }
}

/** The chrome's messages as they stand on the page (src/ui/Toasts.tsx): the list, and the words of each. */
const MESSAGES = '.chrome-toasts'
const MESSAGE_WORDS = '.chrome-toast__text'

function keysAreOnPage(): boolean {
  return [...document.querySelectorAll(`${MESSAGES} ${MESSAGE_WORDS}`)].some((words) => saysPresentingKeys({ message: words.textContent ?? '' }))
}

function watchMessages(listener: () => void): () => void {
  const list = document.querySelector(MESSAGES)
  if (!list) return () => {}
  const changed = new MutationObserver(listener)
  changed.observe(list, { childList: true, subtree: true })
  return () => changed.disconnect()
}

/**
 * True while the keys of presenting are being said: from the moment the store raises them until their message
 * has left the PAGE, its fade included. The store alone does not say it: it lets go of the keys a little before
 * their three seconds on screen are up (src/commands/present.ts), and what a person sees is the page. The page
 * alone does not either: the message is drawn a moment after presenting starts.
 */
function useKeysAreSaid(): boolean {
  const inStore = useUI((s) => s.toasts.some(saysPresentingKeys))
  const onPage = useSyncExternalStore(watchMessages, keysAreOnPage, () => false)
  return inStore || onPage
}

/** The keys a control of the line needs for itself: the two that press it, and the one that leaves it. */
const OWN_KEYS = new Set(['Enter', ' ', 'Tab'])

/**
 * A key pressed while the keyboard is on a control of the line (Tab brought it there). The control keeps what
 * presses it and what leaves it. Every other key is offered to the stage first, pressed again on the page: where
 * a command hears it there (a clicker's key turns the slide, Esc is presenting's own), the key was the stage's, and
 * so is the keyboard from then on. Without this the keyboard keeps an arrow and a Page key for the control it is
 * on (src/commands/registry.ts), and the clicker would be dead for as long as a button of the line had it.
 *
 * THE KEYBOARD LEAVES THE CONTROL BEFORE THE KEY IS OFFERED: whoever hears a key on the page asks what has the
 * keyboard, and for a control the kit's rule is that Esc only leaves it (src/ui/kit/focus.ts). Offered while the
 * control still had it, the first Esc left the control and presenting went on, where Esc ends presenting before
 * it does anything else (the specification's 2.8). A modifier going down is no command's key by itself and is
 * not offered: the keyboard does not leave the control on the way to Shift+Tab.
 */
function backToStage(event: ReactKeyboardEvent<HTMLElement>): void {
  const control = event.target
  if (OWN_KEYS.has(event.key) || event.nativeEvent.getModifierState(event.key) || !(control instanceof HTMLElement)) return
  const { key, code, shiftKey, altKey, ctrlKey, metaKey, repeat } = event
  const onPage = new KeyboardEvent('keydown', { key, code, shiftKey, altKey, ctrlKey, metaKey, repeat, bubbles: true, cancelable: true })
  control.blur()
  if (document.body.dispatchEvent(onPage)) {
    // Not cancelled: no command took it there. The control has the keyboard again, and the key goes its own way from it.
    control.focus({ preventScroll: true })
    return
  }
  event.preventDefault()
  event.stopPropagation()
}

/**
 * A button of the line that runs a command and is that command's: its title, its key, greyed where it cannot run.
 * `shortcut` is the key to show where another key runs the command before a room.
 */
function CommandOfLine({ command, shortcut }: { command: string; shortcut?: string }) {
  const { title, chord, enabled } = useCommand(command)
  return (
    <Button shortcut={shortcut ?? chord} disabled={!enabled} data-command={command} onClick={() => runCommand(command)}>
      {title}
    </Button>
  )
}

/**
 * The checkbox "Spotlight" (a live switch, in sight while presenting): the look of what is active (in AI factory
 * the step in hand and the shapes at work of a run that goes in time; in Basic what the saved view in hand shows
 * whole), turned live by its own command, wherever that command is registered. Where the command cannot run the
 * box is greyed and says the command's own reason; it stays under the pointer for that, which a disabled button
 * would not.
 */
function SpotlightBox() {
  const { registered, chord, enabled, checked } = useCommand(SPOTLIGHT_COMMAND)
  if (!registered) return null
  return (
    <Tooltip content={enabled ? commandHint(SPOTLIGHT_COMMAND) : commandUnavailable(SPOTLIGHT_COMMAND)} side="bottom">
      <Button
        role="checkbox"
        aria-checked={checked === true}
        aria-disabled={!enabled}
        icon={checked ? <SquareCheck /> : <Square />}
        shortcut={chord}
        data-command={SPOTLIGHT_COMMAND}
        onClick={() => runCommand(SPOTLIGHT_COMMAND)}
      >
        {SPOTLIGHT}
      </Button>
    </Tooltip>
  )
}

/**
 * The line while presenting (presenting needs its controls in sight: a way on to the next slide for a hand on
 * the mouse, and the spotlight as a live switch). One quiet line at the top right of the stage: what
 * is presented, how far it is and where, and the controls a person with only a mouse in hand needs: "Back" and
 * "Next", the way out of a diagram inside a shape while the stage is in one, "Save this view" in Basic (a saved
 * view is a slide there), the checkbox "Spotlight" (not in a walk of phases in Basic, where it would turn
 * nothing), and "End presenting". With the pointer at rest the stage is bare, as the specification's 2.8 has
 * it.
 *
 * Esc IS ON THE BUTTON IT PRESSES: inside the diagram of a shape Esc goes back out (src/commands/present.ts), so
 * the way out shows Esc there and "End presenting" names no key; on the top diagram Esc is on "End presenting".
 *
 * It comes with a move of the pointer, with a button of it pressed, with a "next" that the last slide held and,
 * the pointer at rest, with every change of slide (`useAwake`), and waits until the keys are no longer said
 * (`useKeysAreSaid`): the two never stand together. What it says of the slides is the slides' one rule
 * (src/commands/slides.ts), and it says it to a screen reader as it changes.
 *
 * THE KEYBOARD: the keys are the clicker's, so a press with the pointer leaves the keyboard where it is. Tab
 * brings it to the line's controls, one after the other, and the line stands for as long as one of them has it;
 * Enter and Space press the control in hand, and every other key is the stage's again (`backToStage`).
 *
 * A right click on it is what a right click on the stage under it is, the next slide: the line has no answer of
 * its own, presenting's one door hears it on the window (`onMenuAsked` of src/commands/presentPointer.ts), and
 * the browser's own menu never opens before a room. It is part of the
 * page and not of the scene, so no picture or clip that is made of the stage has it.
 */
export default function ModeNote() {
  const over = useRef(false)
  const keysAreSaid = useKeysAreSaid()
  const { slides, shown: slidesSaid } = useSlides()
  const awake = useAwake(over, `${slidesSaid} ${keysAreSaid}`)
  const [hasKeyboard, setHasKeyboard] = useState(false)
  const factory = useUI((s) => s.appMode === 'factory')
  const scenario = useScenarioName()
  const drawing = useDoc((s) => s.doc.name)
  const asOf = useUI((s) => (s.phaseHolds ? phaseOnStage()?.name : undefined))
  const back = useCommand(SLIDE_BEFORE)
  const next = useCommand(NEXT_SLIDE)
  const saveView = useCommand(SAVE_VIEW)
  const end = useCommand(END_PRESENTING_COMMAND)
  const first = useCommand(FIRST_SLIDE)
  // Inside the diagram of a shape Esc goes back out: the way out shows the key there, and "End presenting" none.
  const endKey = slides.inside === undefined ? end.chord : undefined
  // A control that has the keyboard is always seen, beside the keys' sentence too.
  const shown = hasKeyboard || (awake && !keysAreSaid)
  return (
    <div
      role="group"
      aria-label={PRESENTING_CONTROLS}
      className="modes-note"
      data-shown={shown ? '' : undefined}
      onFocus={() => setHasKeyboard(true)}
      onBlur={(event) => setHasKeyboard(event.currentTarget.contains(event.relatedTarget))}
      onKeyDown={backToStage}
      onPointerEnter={() => {
        over.current = true
      }}
      onPointerLeave={() => {
        over.current = false
      }}
      onMouseDown={(event) => event.preventDefault()}
    >
      <span role="status" className="modes-note__line">
        {presentingLine(factory && slides.word !== 'phase' ? scenario : drawing, slides, saveView.title ?? '', first.chord ? formatChord(first.chord) : '', slides.word === 'step' ? asOf : undefined)}
      </span>
      <span className="modes-note__controls">
        <Button shortcut={back.chord} disabled={!slides.canGoBack} data-command={SLIDE_BEFORE} onClick={() => runCommand(SLIDE_BEFORE)}>
          {SLIDE_BACK}
        </Button>
        <Button shortcut={next.chord} disabled={!slides.canGoOn} data-command={NEXT_SLIDE} onClick={() => runCommand(NEXT_SLIDE)}>
          {SLIDE_NEXT}
        </Button>
        {slides.inside !== undefined && <CommandOfLine command={OUT_OF_DIAGRAM} shortcut={end.chord} />}
        {!factory && <CommandOfLine command={SAVE_VIEW} />}
        {(factory || slides.word !== 'phase') && <SpotlightBox />}
        <Button shortcut={endKey} data-command={END_PRESENTING_COMMAND} onClick={() => runCommand(END_PRESENTING_COMMAND)}>
          {END_PRESENTING}
        </Button>
      </span>
    </div>
  )
}
