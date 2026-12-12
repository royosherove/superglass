import { ArrowDown, ArrowUp, ChevronLeft, TriangleAlert, X } from 'lucide-react'
import { memo, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { CSSProperties, FocusEvent, KeyboardEvent, PointerEvent, ReactNode } from 'react'
import { keyWord } from '../../../commands/registry'
import { firstWords } from '../../../factory/story/captions'
import type { StepRow } from '../../../factory/story/facts'
import { outcomeWords } from '../../../factory/words'
import { TONE_COLORS } from '../../../model/factory'
import { StepFlag } from '../../flags/StepFlag'
import type { ID } from '../../../model/types'
import { IconButton, Section } from '../../kit'
import { control, dropFocus } from '../../kit/focus'
import { gridMove } from '../../kit/gridMove'
import { runOr, useShellCommand } from '../useShellCommand'
import { deleteStep, editCaption, goToStep, moveStep, pickStep, whyNot } from './actions'
import { NO_STEPS_YET } from './nextStep'
import { useStory } from './store'
import { OWN_PATH } from './storyWords'
import { AddStepBlock } from './WaysOn'

/**
 * "Steps": the story as an outline (docs/design/ai-factory-spec.md, 9.4). One row a stop: its number, its
 * title, a dot in the tone of the outcome it leaves on, a mark when it cannot happen; the step on the stage is
 * marked. A step told together with the one before it (4.6) is a row of its own under that stop, indented and
 * with no number: a click on it goes to its stop and takes that step in hand (`useStory.picked`), so that it
 * can be captioned, moved and removed by itself. The list is always there while a shape is drawn: after the
 * rows, in every state, stands the block that adds a step (`AddStepBlock`). A scenario with no steps says so
 * and counts none; under the block it has the other ways to a story (`doors`) and, folded, the stops of the
 * path the work takes by itself, which are the rows it is handed.
 *
 * A stop with no title is called by the first words of its caption. Those are Story's choice, so the list takes
 * as many of them as its narrowest row holds (`fittingWords`): no row cuts what Story itself shortened. A title
 * a person wrote stands as written; too long for its row, it ends in an ellipsis there and shows whole under
 * the pointer.
 *
 * A listbox with one Tab stop. With the keyboard walked into it by keys: Up, Down, Home and End move and take
 * the stage along, Space goes to the row, Enter puts the cursor in the Caption field, Delete removes the step,
 * Alt+Up and Alt+Down move it, typing a number jumps to that stop. Every key the list knows is prevented,
 * whether or not it does anything here, so that Delete and the digits are never the diagram's while the
 * keyboard is in the list. After a pointer's click on a row of a story the LIST ITSELF holds the keyboard, not
 * the row: the key a row's tip names then takes the row in hand and never a shape of the drawing, and the list
 * takes its own acts alone (`ownAfterPointer`). Every other key is the app's as if the click had left the
 * keyboard on the stage (3 is the 3D view, an arrow to the side nudges what is selected): the list is no
 * control, so neither the kit nor the commands keep a key for it. Escape, or a click elsewhere, hands the
 * keyboard back. The row in hand wears three small buttons at its end for a pointer: earlier, later, delete (the same
 * commands as Alt+Up, Alt+Down and Delete here), drawn while the pointer or the keyboard is in the list
 * (story.css). `story.steps` puts the keyboard here (`useStory.focus` is `'steps'`): the list unfolds, takes it and
 * clears the wish.
 */
export interface StepListProps {
  /** One row for each stop: the story's steps, or, for a scenario with no steps, the stops of the path the work takes by itself. */
  rows: readonly StepRow[]
  /** The beat on the stage; -1 at the start. */
  index: number
  /** The step in hand: the first the stop on the stage tells, or the one picked among those it tells. Null where no step of the document is on the stage. */
  inHand: ID | null
  /** The scenario has steps of its own: they can be captioned, moved and removed. */
  told: boolean
  /** The rows are of the run as it was: it is being worked out again. */
  stale?: boolean
  /** For a scenario with no steps, under the button that adds the first: the other ways to a story. */
  doors?: ReactNode
  /** For a scenario with no steps: what the path the work takes by itself comes to ("32 min, $1.43"). */
  pathSums?: string
}

/** One line of the list: a stop, or a step that is told together with the stop above it. */
interface Line {
  /** Which of `rows` it belongs to. */
  row: number
  /** The step told together with the one before it; null for the stop's own line. */
  step: ID | null
  title: string
}

/**
 * How many characters of a caption's first words a row holds, the ellipsis counted: what fits the row on the
 * stage (its letters bold, its dot or its mark and the marker of the stage beside them) in a side panel at its
 * narrowest, 296 px, where the title has 199 px.
 */
const WORDS_FIT = 30

/**
 * The first words of a caption as a row has them: whole words, as many as `rowsOf` chose and as fit a row, with
 * an ellipsis when the caption goes on. A first word that is longer than a row is kept whole: the row cuts it.
 */
function fittingWords(caption: string): string {
  const all = caption.trim().split(/\s+/)
  // As many words as `rowsOf` chose, as the caption has them (its own last word may end in an ellipsis).
  const chosen = all.slice(0, firstWords(caption).split(/\s+/).length)
  let taken = 1
  // One more word fits when, with the ellipsis that follows unless it is the caption's last, it stays within the row.
  while (taken < chosen.length && chosen.slice(0, taken + 1).join(' ').length + (taken + 1 < all.length ? 1 : 0) <= WORDS_FIT) taken += 1
  const words = chosen.slice(0, taken).join(' ')
  return taken < all.length ? `${words}…` : words
}

/**
 * What a row calls its stop: its title, or, where `rowsOf` gave it the first words of its caption, those of them
 * that fit. `typed`: what is being typed for the stop's step and is not in the document yet: the row says it
 * as it is typed, a title before a caption, as it will once the words are kept.
 */
function titleOf(row: StepRow, typed: { title?: string; say?: string } | null): string {
  if (typed?.title !== undefined && typed.title.trim() !== '') return typed.title.trim()
  const say = typed?.say !== undefined && typed.say.trim() !== '' ? typed.say : row.say
  return typed?.title !== undefined || row.title === firstWords(row.say) ? fittingWords(say) : row.title
}

/** What the row in hand can be done to, each a command with the key the list has for it. */
const ROW_DEEDS = [
  { command: 'story.stepEarlier', key: `${keyWord('Alt')}+Up`, icon: <ArrowUp />, otherwise: () => moveStep(-1) },
  { command: 'story.stepLater', key: `${keyWord('Alt')}+Down`, icon: <ArrowDown />, otherwise: () => moveStep(1) },
  { command: 'story.deleteStep', key: 'Delete', icon: <X />, otherwise: deleteStep },
] as const

/**
 * One small button at the end of the row in hand: it runs its command, and its tip is the command's title with
 * the list's key in words, or the command's reason while it cannot run. A press is the button's, not the row's.
 */
function RowDeed({ deed }: { deed: (typeof ROW_DEEDS)[number] }) {
  const command = useShellCommand(deed.command)
  const why = command.registered ? command.unavailable : whyNot(deed.command)
  return (
    <IconButton
      size="sm"
      className="story-steps__deed"
      icon={deed.icon}
      label={why ?? `${command.title ?? ''} (${deed.key} in the list)`}
      disabled={why !== undefined}
      data-command={deed.command}
      tabIndex={-1}
      onClick={(event) => {
        event.stopPropagation()
        // The keyboard goes to the list, as at a click on the row: its keys then act on the step that was moved.
        event.currentTarget.closest<HTMLElement>('[role="listbox"]')?.focus({ preventScroll: true })
        runOr(deed.command, deed.otherwise)
      }}
    />
  )
}

/** The three buttons of the row in hand: earlier, later, delete. */
function RowDeeds() {
  return (
    <span className="story-steps__deeds">
      {ROW_DEEDS.map((deed) => (
        <RowDeed key={deed.command} deed={deed} />
      ))}
    </span>
  )
}

/**
 * The list's own acts, which it takes after a pointer's click on a row: it walks the steps (Up, Down), deletes
 * the row in hand (the two keys the app deletes with) and moves it (Alt+Up, Alt+Down). Nothing with Shift.
 */
function ownAfterPointer(event: KeyboardEvent<HTMLElement>): boolean {
  if (event.shiftKey) return false
  const walks = event.key === 'ArrowUp' || event.key === 'ArrowDown'
  return walks || (!event.altKey && (event.key === 'Delete' || event.key === 'Backspace'))
}

/** Digits typed this close together are one number. */
const NUMBER_PAUSE_MS = 900

/**
 * A row is one line: a title too long for it is cut short with an ellipsis. With the pointer on such a title it
 * is shown whole (the browser's own tooltip); a title that fits says nothing twice.
 */
function wholeWhenCut(event: PointerEvent<HTMLElement>): void {
  const title = event.currentTarget
  if (title.scrollWidth > title.clientWidth) title.title = title.textContent ?? ''
  else title.removeAttribute('title')
}

/** Scrolls the list, and only the list, so that a row is in view with one row to spare on either side. */
function keepInView(list: HTMLElement, row: HTMLElement): void {
  const spare = row.offsetHeight
  const top = row.offsetTop
  const bottom = top + row.offsetHeight
  if (top < list.scrollTop + spare) list.scrollTop = Math.max(0, top - spare)
  else if (bottom > list.scrollTop + list.clientHeight - spare) list.scrollTop = bottom - list.clientHeight + spare
}

export const StepList = memo(function StepList({ rows, index, inHand, told, stale = false, doors, pathSums }: StepListProps) {
  const list = useRef<HTMLDivElement>(null)
  /** The keyboard is in the list: the row with the focus then follows the stage. */
  const keyboardHere = useRef(false)
  const rowId = useId()
  const typed = useRef({ digits: '', at: 0 })
  const wanted = useStory((state) => state.focus === 'steps')
  const draft = useStory((state) => state.draft)
  const [open, setOpen] = useState(true)
  /** The fold of the path the work takes by itself, under the doors of a scenario with no steps. */
  const [pathOpen, setPathOpen] = useState(false)

  // A command asks for the list: folded away, it comes onto the screen first.
  if (wanted && !open) setOpen(true)
  if (wanted && !told && !pathOpen) setPathOpen(true)

  const lines = useMemo(() => {
    const all: Line[] = []
    rows.forEach((row, at) => {
      all.push({ row: at, step: null, title: titleOf(row, draft !== null && row.steps[0] === draft.step ? draft : null) })
      for (const folded of row.folded) all.push({ row: at, step: folded.id, title: folded.title })
    })
    return all
  }, [rows, draft])

  // The line on the stage: the stop the playhead is in, or under it the step told with it that is in hand.
  const stop = lines.findIndex((line) => rows[line.row].index === index && line.step === null)
  const together = stop < 0 || inHand === null ? -1 : lines.findIndex((line) => line.row === lines[stop].row && line.step === inHand)
  const here = together >= 0 ? together : stop
  // One Tab stop: the line on the stage, or the first before the story has begun.
  const tabStop = here >= 0 ? here : 0

  useEffect(() => {
    const box = list.current
    const row = box?.querySelector<HTMLElement>(`[data-row="${tabStop}"]`)
    if (!box || !row) return
    keepInView(box, row)
    // The keyboard follows the row on the stage; held by the list itself (after a pointer's click), it stays there.
    if (keyboardHere.current && document.activeElement !== row && document.activeElement !== box) row.focus({ preventScroll: true })
  }, [tabStop, lines.length])

  // `story.steps`: the keyboard goes to the line on the stage, the list comes into view, and the wish is cleared.
  useEffect(() => {
    if (!wanted || !open || !(told || pathOpen)) return
    const row = list.current?.querySelector<HTMLElement>(`[data-row="${tabStop}"]`)
    if (row) {
      keyboardHere.current = true
      row.focus()
    }
    useStory.setState({ focus: null })
  }, [wanted, open, told, pathOpen, tabStop])

  /** Takes the stage to a line, and its step in hand, when they are not there already. */
  const goTo = (at: number): void => {
    const line = lines[at]
    if (!line) return
    // A step told together with the one before it: its stop, with that step in hand.
    if (line.step !== null) {
      pickStep(line.step)
      return
    }
    const row = rows[line.row]
    if (row.index !== index) goToStep(row.index)
    // The stop's own line: the first step it tells is the one in hand.
    if (useStory.getState().picked !== null) useStory.setState({ picked: null })
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey) return
    // The list itself has the keyboard, from a pointer's click on a row: the row in hand is the one on the stage.
    const afterPointer = event.target === event.currentTarget
    const focused = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('[data-row]') : null
    if (!focused && !afterPointer) return
    const at = focused ? Number(focused.dataset.row) : tabStop
    const { key } = event
    if (afterPointer && !ownAfterPointer(event)) {
      if (key === 'Escape') dropFocus()
      return
    }
    const mine = (): void => {
      event.preventDefault()
      event.stopPropagation()
    }

    if (event.altKey) {
      if (event.shiftKey || (key !== 'ArrowUp' && key !== 'ArrowDown')) return
      mine()
      if (!told) return
      goTo(at)
      moveStep(key === 'ArrowUp' ? -1 : 1)
      return
    }
    if (event.shiftKey) return

    if (key === 'ArrowUp' || key === 'ArrowDown' || key === 'Home' || key === 'End') {
      mine()
      // Before the story has begun the first press goes to the row that has the keyboard.
      if (here < 0) {
        if (key !== 'ArrowUp') goTo(key === 'End' ? lines.length - 1 : key === 'Home' ? 0 : at)
        return
      }
      const next = gridMove(key, at, lines.map(() => true), 1, true)
      if (next >= 0) goTo(next)
    } else if (key === ' ') {
      mine()
      goTo(at)
    } else if (key === 'Enter') {
      mine()
      goTo(at)
      // A path with no story: the cursor goes to its caption, and the first key typed there keeps the path.
      if (told) editCaption()
      else useStory.setState({ focus: 'caption' })
    } else if (key === 'Delete' || key === 'Backspace') {
      mine()
      if (!told) return
      goTo(at)
      deleteStep()
    } else if (/^[0-9]$/.test(key)) {
      mine()
      const now = event.timeStamp
      const before = now - typed.current.at < NUMBER_PAUSE_MS ? typed.current.digits : ''
      // A number larger than the story starts again from the digit just typed.
      let digits = before + key
      if (Number(digits) > rows.length) digits = key
      typed.current = { digits, at: now }
      const number = Number(digits)
      if (number >= 1 && number <= rows.length) goTo(lines.findIndex((line) => line.row === number - 1 && line.step === null))
    }
  }

  const onBlur = (event: FocusEvent<HTMLDivElement>): void => {
    // A row that was taken out from under the keyboard (its step was removed) is not the keyboard leaving.
    const leaving = event.target.isConnected && !(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))
    if (leaving) keyboardHere.current = false
  }

  const listed = (label: string) => (
    <div
      ref={list}
      role="listbox"
      aria-label={label}
      className="story-steps__list"
      tabIndex={-1}
      aria-activedescendant={here >= 0 ? `${rowId}${here}` : undefined}
      // A row of a story that a pointer clicked: the list holds the keyboard for the acts on that row.
      onClick={told ? (event) => event.currentTarget.focus({ preventScroll: true }) : undefined}
      onKeyDown={onKeyDown}
      onFocus={() => {
        keyboardHere.current = true
      }}
      onBlur={onBlur}
    >
      {lines.map((line, at) => {
        const row = rows[line.row]
        const onStage = at === here
        if (line.step !== null) {
          return (
            <div
              key={`${line.row}:${line.step}`}
              role="option"
              data-row={at}
              data-folded=""
              id={`${rowId}${at}`}
              {...control}
              tabIndex={at === tabStop ? 0 : -1}
              aria-selected={onStage}
              className="story-steps__row story-steps__row--folded"
              onClick={() => goTo(at)}
            >
              <span className="story-steps__title" onPointerEnter={wholeWhenCut}>
                {line.title}
              </span>
              <span className="story-hidden">, told together with the step before</span>
              {onStage && told && <RowDeeds />}
              {onStage && <ChevronLeft className="story-steps__here" aria-hidden="true" />}
            </div>
          )
        }
        return (
          <div
            key={line.row}
            role="option"
            data-row={at}
            id={`${rowId}${at}`}
            {...control}
            tabIndex={at === tabStop ? 0 : -1}
            aria-selected={onStage}
            className="story-steps__row"
            data-problem={row.problem === null ? undefined : ''}
            onClick={() => goTo(at)}
          >
            <span className="story-steps__number">{row.number}</span>
            <span className="story-steps__title" onPointerEnter={wholeWhenCut}>
              {line.title}
            </span>
            {row.tone !== 'plain' && (
              <span className="story-steps__tone" style={{ '--tone': TONE_COLORS[row.tone] } as CSSProperties}>
                <span className="story-hidden">{outcomeWords(row.facts.outcome)}</span>
              </span>
            )}
            {row.problem !== null && (
              <span className="story-steps__flag" title={row.problem}>
                <TriangleAlert aria-hidden="true" />
                <span className="story-hidden">cannot happen</span>
              </span>
            )}
            <StepFlag steps={row.steps} />
            {onStage && told && <RowDeeds />}
            {onStage && <ChevronLeft className="story-steps__here" aria-hidden="true" />}
          </div>
        )
      })}
    </div>
  )

  return (
    <Section
      title="Steps"
      collapsible
      open={open}
      onOpenChange={setOpen}
      className={stale ? 'story-steps story-counted is-stale' : 'story-steps story-counted'}
      actions={<span className="story-count">{told ? rows.length : 0}</span>}
    >
      {told ? listed('Steps') : <p className="story-note">{NO_STEPS_YET}</p>}
      <AddStepBlock />
      {!told && doors}
      {!told && rows.length > 0 && (
        <Section title={OWN_PATH} level={4} collapsible open={pathOpen} onOpenChange={setPathOpen} className="story-steps__path">
          {pathSums !== undefined && <p className="story-note">{pathSums}</p>}
          {listed(OWN_PATH)}
        </Section>
      )}
    </Section>
  )
})
