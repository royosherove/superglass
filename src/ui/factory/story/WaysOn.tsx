import { Fragment, memo, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { onCommandRan } from '../../../commands/registry'
import { Button } from '../../kit'
import { dropFocus } from '../../kit/focus'
import { runOr, useShellCommand } from '../useShellCommand'
import { addStep, can, takeWay, whyNot } from './actions'
import { addCaptionLast } from './addCaptionLast'
import { afterClick } from './afterClick'
import { useStoryHint } from './hint'
import { FIRST_STEP, goesOnFrom } from './nextStep'
import type { WayRow } from './nextStep'
import { nextStepNow, useNextStep } from './nextStepNow'
import { questionNow, useQuestion } from './question'
import { goInside, sayHere, startAt, take, wayNote } from './recording'
import type { WaysNow } from './recording'
import { useStory } from './store'

/**
 * "Ways on": the connectors that lead on from where the work is, each with what it is and the outcome it asks
 * for. Twice in the view, as one list (`Choices`):
 *
 * - `AddStepBlock`, which ends the list of steps in the Story tab: the button that adds a step, and under it
 *   the engine's ways on that a plain press does not take. A row adds that step, with its written sentence as
 *   its caption, and the stage shows it arrive.
 * - `WaysOn`, the list of the stage card while Record is on (docs/design/ai-factory-story.md, 3.3 and 3.7):
 *   recording's own ways, then "Go inside" for a shape with a diagram, then "Say something here". Before a
 *   story has a start it lists where work can start instead.
 *
 * One list for the pointer and the keyboard: a click on a row chooses it; with the keyboard in the list the
 * arrows move, Enter chooses, and the keyboard stays in the list for the next step.
 */

/** One row of a list of choices. */
export interface Choice {
  key: string
  label: string
  /** What it is, at the right: "hand-off", "call". */
  note?: string
  /** A line said over this row, for it and the rows after it: what they are, where the list's title no longer says it. No row: the arrows pass it. */
  before?: string
  choose(): void
}

interface ChoicesProps {
  /** What the list is called for someone who cannot see it. */
  label: string
  choices: readonly Choice[]
  /** False: another list of ways on is the one that takes the keyboard when it is asked for. Absent: this one does. */
  takesKeyboard?: boolean
  /** The keys keep the ring among the first so many rows. Absent: they walk the whole list. */
  within?: number
  /** The keyboard has left the list. */
  onLeave?: () => void
  /** The ring stands on this row: said for a new list and whenever it moves. */
  onRing?: (index: number) => void
}

/**
 * A list of choices that takes the keyboard as one stop: the arrows, Home and End move, Enter and Space choose.
 * When `useStory.focus` is `'waysOn'` it takes the keyboard and clears that. A choice made from the keyboard
 * leaves the keyboard here (or with whatever the card shows in its place).
 */
export function Choices({ label, choices, takesKeyboard = true, within, onLeave, onRing }: ChoicesProps) {
  const id = useId()
  const list = useRef<HTMLDivElement>(null)
  const keys = choices.map((choice) => choice.key).join('|')
  // The row in hand, for the list it was chosen in: another list (another step, another question) begins at its first row.
  const [mark, setMark] = useState({ keys, index: 0 })
  const wanted = useStory((state) => state.focus === 'waysOn') && takesKeyboard
  const at = mark.keys === keys ? Math.min(mark.index, choices.length - 1) : 0
  const setActive = (index: number): void => setMark({ keys, index })
  // Asked for anew, the list begins at its first row whatever row it was left on: the key, then Enter, walks the main way.
  if (wanted && mark.index !== 0) setActive(0)

  useEffect(() => {
    if (!wanted || !list.current) return
    list.current.focus({ preventScroll: true })
    useStory.setState({ focus: null })
  }, [wanted])

  useEffect(() => {
    onRing?.(at)
  }, [onRing, at, keys])

  /** The last row the keys reach. */
  const last = Math.min(within ?? choices.length, choices.length) - 1

  const move = (to: number): void => {
    const next = Math.min(last, Math.max(0, to))
    setActive(next)
    document.getElementById(`${id}-${next}`)?.scrollIntoView?.({ block: 'nearest' })
  }

  const choose = (index: number, byKeyboard: boolean): void => {
    const choice = choices[index]
    if (!choice) return
    choice.choose()
    // The keyboard stays with the card, unless the choice sent it somewhere else (the caption of the new step).
    if (byKeyboard && useStory.getState().focus === null) useStory.setState({ focus: 'waysOn' })
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || choices.length === 0) return
    if (e.key === 'ArrowDown') move(at + 1)
    else if (e.key === 'ArrowUp') move(at - 1)
    else if (e.key === 'Home') move(0)
    else if (e.key === 'End') move(last)
    else if (e.key === 'Enter' || e.key === ' ') choose(at, true)
    else return
    // These keys are the list's: they neither move a shape nor pan the stage.
    e.preventDefault()
    e.stopPropagation()
  }

  if (choices.length === 0) return null
  return (
    <div
      ref={list}
      role="listbox"
      aria-label={label}
      aria-activedescendant={`${id}-${at}`}
      className="story-ways"
      tabIndex={0}
      data-k-control=""
      data-testid="ways-on"
      onKeyDown={onKeyDown}
      onBlur={onLeave}
    >
      {choices.map((choice, index) => (
        <Fragment key={choice.key}>
          {choice.before && (
            <p role="presentation" className="story-note story-on__new">
              {choice.before}
            </p>
          )}
          <div
            id={`${id}-${index}`}
            role="option"
            aria-selected={index === at}
            className="story-ways__row"
            data-active={index === at ? '' : undefined}
            onPointerMove={() => {
              if (index !== at) setActive(index)
            }}
            onClick={() => choose(index, false)}
          >
            <span className="story-ways__label">{choice.label}</span>
            {choice.note && <span className="story-ways__note">{choice.note}</span>}
          </div>
        </Fragment>
      ))}
    </div>
  )
}

/** The list for where the work is now, with what else can be done there. */
export function WaysOn({ now }: { now: WaysNow }) {
  const choices = useMemo((): Choice[] => {
    if (!now.begun) {
      return now.starts.map((start) => ({ key: `start:${start.at.node}`, label: start.label, note: 'starts work', choose: () => startAt(start.at) }))
    }
    const rows: Choice[] = now.ways.map((way) => ({
      key: `way:${way.kind}:${way.hops.map((hops) => hops.map((hop) => `${hop.back ? '<' : ''}${hop.edge}`).join('+')).join('>')}`,
      label: way.label,
      note: wayNote(way),
      choose: () => take(way),
    }))
    const { inside } = now
    if (inside) rows.push({ key: 'inside', label: `Go inside ${inside.label}`, choose: () => goInside(inside.node) })
    if (now.canSay) rows.push({ key: 'say', label: 'Say something here', choose: sayHere })
    return rows
  }, [now])

  if (!now.begun) {
    if (choices.length === 0) return null
    return (
      <>
        <p className="story-recording__from">Work can start at</p>
        <Choices label="Where the work can start" choices={choices} />
      </>
    )
  }
  return (
    <>
      <p className="story-recording__from">{now.from === '' ? 'The work is nowhere at this step' : goesOnFrom(now.from)}</p>
      {now.from !== '' && now.ways.length === 0 && now.cannot === null && <p className="story-recording__more">No connector leads on from here.</p>}
      {now.cannot !== null && <p className="story-recording__more">{now.cannot}</p>}
      <Choices label={goesOnFrom(now.from)} choices={choices} />
      {now.elsewhere > 0 && (
        <p className="story-recording__more">{now.elsewhere === 1 ? '1 more way on is in another diagram.' : `${now.elsewhere} more ways on are in another diagram.`}</p>
      )}
    </>
  )
}

/* ------------------------------------------------------------------ the tab's block */

/**
 * The button that adds a step, in the tab and on the stage card: `nextStep`'s words, the command's key, its
 * title under the pointer, and greyed with the command's reason while a press would add nothing. The command
 * runs once the click is over (`afterClick`): the rows or a new caption then keep the keyboard they take.
 * `place`: the name a tutorial finds the tab's button by; the stage card's wears none.
 */
export function AddStepButton({ place }: { place?: 'add' }) {
  const next = useNextStep()
  const command = useShellCommand(next.command)
  const enabled = command.registered ? command.enabled : can(next.command)
  const why = enabled ? undefined : (command.unavailable ?? whyNot(next.command))
  return (
    <Button
      size="sm"
      variant={next.press.does !== 'nothing' && next.button === FIRST_STEP ? 'primary' : 'default'}
      shortcut={command.chord}
      disabled={!enabled}
      title={why ?? command.title}
      data-command={next.command}
      data-story-place={place}
      onClick={() => afterClick(() => (next.command === 'story.note' ? addCaptionLast() : runOr(next.command, addStep)))}
    >
      {next.button}
    </Button>
  )
}

/** One row for each way a click adds, by its name; a hand-off says that it is one. */
function choicesOf(rows: readonly WayRow[]): Choice[] {
  return rows.map(({ way, name, before }) => ({
    key: `${way.kind}:${way.hop.diagram ?? ''}:${way.hop.back ? '<' : ''}${way.hop.edge}`,
    label: name,
    note: way.role === 'flow' ? 'a hand-off' : undefined,
    before,
    choose: () => takeWay(way),
  }))
}

/** The question a press left (`useStory.asked`) ends: its rows no longer hold the keyboard. */
function noLongerAsked(): void {
  if (useStory.getState().asked !== null) useStory.setState({ asked: null })
}

/** The commands that step or play the run: the stage goes on from where the press asked. */
const MOVE_THE_STAGE: ReadonlySet<string> = new Set(['run.stepForward', 'run.stepForward.page', 'run.stepBack', 'run.stepBack.page', 'run.toggle', 'run.restart'])

/**
 * A key that steps or plays the run is no key of the rows: it goes on to its command, and the stage would go on
 * under a question that still stood, on a card that no longer has the button that asked. So when such a command
 * has run while a question stands, the rows give the keyboard back to the stage, as Esc does, and the question
 * ends by its one rule: the keyboard has left them.
 */
function useQuestionEndsAsTheStageMoves(): void {
  useEffect(
    () =>
      onCommandRan((id) => {
        if (MOVE_THE_STAGE.has(id) && questionNow() !== null) dropFocus()
      }),
    [],
  )
}

/** The ring of the tab's rows stands on this row: the question names it as the one Return takes (./question.ts). */
function ringOn(index: number): void {
  const way = nextStepNow().rows[index]?.way ?? null
  if (useStory.getState().ringed !== way) useStory.setState({ ringed: way })
}

/**
 * What ends the list of steps, in every state: the button that adds a step, the line that says what a press
 * will do, and under it the ways a plain press does not take, each a row that adds that step. Where the
 * person must choose, `story.addStep` asks for the keyboard here (`useStory.focus` is `'waysOn'`) and the rows
 * take it, the first framed; the status bar then says the question, until the keyboard leaves the rows or the
 * tab leaves the front, and for as long the arrows keep to the ways the question names. While Record is on the
 * stage card has its own list, and that one takes the keyboard.
 * While there is no step yet the line ends in "Start elsewhere", the way to the head's "Starts at".
 */
export const AddStepBlock = memo(function AddStepBlock() {
  const next = useNextStep()
  const recording = useStory((state) => state.recording)
  const wanted = useStory((state) => state.focus === 'waysOn') && !recording
  const hint = useStoryHint()
  const question = useQuestion()
  const block = useRef<HTMLDivElement>(null)
  const choices = useMemo(() => choicesOf(next.rows), [next])
  useQuestionEndsAsTheStageMoves()

  // The rows have taken the keyboard: the block comes into view. Nothing is listed: the wish for the keyboard is
  // dropped, so that no list takes it later.
  useEffect(() => {
    if (!wanted) return
    if (choices.length === 0) useStory.setState({ focus: null })
    else if (typeof block.current?.scrollIntoView === 'function') block.current.scrollIntoView({ block: 'nearest' })
  }, [wanted, choices.length])

  // The tab has left the front with the keyboard in its rows: nothing tells the rows so. (A tab that is drawn
  // twice while developing runs this with the block still on the page, and keeps its question.)
  useEffect(() => {
    const drawn = block.current
    return () => {
      if (!drawn?.isConnected) noLongerAsked()
    }
  }, [])

  return (
    <div ref={block} className="story-next" data-testid="add-step">
      <AddStepButton place="add" />
      <p className="story-note" data-testid="add-step-line" aria-live="polite">
        {recording ? hint : next.line}
        {next.button === FIRST_STEP && !recording && (
          <>
            {' '}
            <Button size="sm" variant="ghost" className="story-next__elsewhere" onClick={() => afterClick(() => useStory.setState({ focus: 'start' }))}>
              Start elsewhere
            </Button>
          </>
        )}
      </p>
      {next.aside !== undefined && <p className="story-note story-next__aside">{next.aside}</p>}
      <Choices label="Other steps you can add" choices={choices} takesKeyboard={!recording} within={question?.ways.length} onLeave={noLongerAsked} onRing={ringOn} />
    </div>
  )
})
