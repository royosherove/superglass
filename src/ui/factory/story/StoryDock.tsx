import { useEffect, useId, useMemo, useRef } from 'react'
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent } from 'react'
import { graphOfRun, runReader, useRun } from '../../../factory'
import { nothingStarts } from '../../../factory/advice'
import { rowsOf } from '../../../factory/story/facts'
import type { StepRow } from '../../../factory/story/facts'
import { stopWords } from '../../../factory/words/stops'
import { isTour } from '../../../model/factory'
import { useDoc } from '../../../store/docStore'
import { Button, cx, isImeKey, Progress } from '../../kit'
import { openView } from '../shell'
import { useShellCommand } from '../useShellCommand'
import { can, deleteStep, editCaption, goToStep, moveStep, recordFrom } from './actions'
import { AddStep } from './AddStep'
import { StepCard, TitleCard } from './StepCard'
import { useOnStage } from './store'
import { STORY_IS } from './storyWords'
import './dock.css'

/**
 * The storyboard (docs/design/ai-factory-story.md, 3.6): the Story view's dock, closed until a person opens it
 * (Y). A row of cards scrolled sideways, one a stop, under a band that says which layer, or which shape's
 * inside, each stop arrives on. A stop that tells several steps together (the specification's 4.6) is one card,
 * with the first step's title and caption. Before the first the story's name, which stands for the start; after
 * the last the cell that adds a step, or keeps the path the lead found by itself as a story, or, for a tour,
 * adds a caption.
 *
 * It is a list box named "Steps of the story". The keyboard comes to it as it comes to any dock, through the
 * shell (F6, `focusDock()`): "Go to the list of steps" goes to the Story tab's list, not here. Once it is here
 * it is in the list itself and the card on the stage is its active option, so the two never part: Left and
 * Right, Home and End go to a stop and take the stage along, Page Down and Page Up step as a clicker does,
 * Enter writes the caption, Delete removes the step, Alt with Left and Right moves it, typing a number jumps
 * to it, Escape hands the keyboard back to the stage. A click goes to the stop and leaves the keyboard with
 * the stage; a double-click also goes to its caption.
 *
 * What is to be said of the story as a whole (nothing starts work, the story's connectors are gone, the open
 * diagram is run alone) is one sentence each, in a cell at the head of the row, before the title: the first
 * thing read at the start of the story, and out of the way once it is told. A scenario that sends a stream has
 * no sentence here: Story tells its lead alone (2.3), so there is no other piece of work on the stage to follow.
 */

/** One piece of the band and the steps under it. */
interface Chapter {
  label: string
  color: string | null
  inside: boolean
  rows: StepRow[]
}

/** One sentence about the story as a whole, and which of the design's cases it is. */
interface DockNote {
  about: 'noSource' | 'gone' | 'alone'
  say: string
}

const NO_ROWS: readonly StepRow[] = Object.freeze([])

/** The sentences of the design's 3.9 that are the view's own; the Story tab says the same. */
const GONE = "This story's connectors are no longer in the diagram. Its captions are kept."
const ALONE = 'This diagram alone: no work reaches it from outside in this scenario.'

/** The room kept after the card on the stage (before it, going back): one card and the gap between two. */
const ROOM = 132 + 6

/** What a wheel that counts in lines moves the row by for each line, in pixels. */
const WHEEL_LINE = 40

/** Digits typed with no more than this between them, in milliseconds, are one number. */
const TYPING_PAUSE = 1000

/** Consecutive steps on the same band share one piece of it: the chapters of the story. */
function chaptersOf(rows: readonly StepRow[]): Chapter[] {
  const chapters: Chapter[] = []
  for (const row of rows) {
    const last = chapters.at(-1)
    const { label, color, inside } = row.band
    if (last && last.label === label && last.color === color && last.inside === inside) last.rows.push(row)
    else chapters.push({ label, color, inside, rows: [row] })
  }
  return chapters
}

/**
 * Scrolls the row, when it must, so that the card is in view with room for one more card beyond it. `glide`:
 * as the style sheet says a row moves (it slides, unless less motion is asked for); otherwise at once.
 */
function keepInView(box: HTMLElement, card: HTMLElement, glide: boolean): void {
  const view = box.getBoundingClientRect()
  const at = card.getBoundingClientRect()
  if (view.width <= 0) return
  const behavior = glide ? 'auto' : 'instant'
  // The start of the story is the head of the row, with whatever is said before the title.
  if (card.dataset.index === '-1') {
    if (box.scrollLeft > 0) box.scrollTo({ left: 0, behavior })
    return
  }
  // In a dock too narrow for three cards the room is what there is.
  const room = Math.max(0, Math.min(ROOM, (view.width - at.width) / 2))
  const past = at.right + room - view.right
  const before = view.left + room - at.left
  const by = past > 0 ? past : before > 0 ? -before : 0
  if (by !== 0) box.scrollBy({ left: by, behavior })
}

/** "Fix it in Build": goes to the Build view, where what is in the way of a run is listed with its fixes. */
function FixInBuild() {
  const build = useShellCommand('factory.view.build')
  return (
    <Button size="sm" shortcut={build.chord} disabled={!build.enabled} data-command="factory.view.build" onClick={() => openView('build')}>
      Fix it in Build
    </Button>
  )
}

/** The beat a pointer event is about: the index its card carries; null off the cards. */
function indexAt(target: EventTarget): number | null {
  const card = target instanceof Element ? target.closest<HTMLElement>('[role="option"][data-index]') : null
  const index = card ? Number(card.dataset.index) : Number.NaN
  return Number.isInteger(index) ? index : null
}

export function StoryDock() {
  const { scenario, beats, index, told } = useOnStage()
  const doc = useDoc((state) => state.doc)
  const run = useRun((state) => state.run)
  const status = useRun((state) => state.status)
  const problems = useRun((state) => state.advice)
  const alone = useRun((state) => state.alone)
  const id = useId()
  const scroller = useRef<HTMLDivElement>(null)
  const typed = useRef({ digits: '', at: 0 })
  /** The row has been on the screen with the card on the stage in view. */
  const shown = useRef(false)

  // Worked out when the run, the document or the scenario changes, never for a step: the rows are the tab's too.
  const { rows, drawn, noSource } = useMemo(() => {
    const graph = graphOfRun()
    const reader = runReader()
    // Read again when the status changes: a run is one object while it is being worked out, and whole when ready.
    const there = status !== 'none' && run !== null && reader !== null && beats.length > 0
    const saysSo = (problem: { code: string }) => problem.code === 'noSource'
    return {
      rows: there ? rowsOf(doc, graph, run, reader, scenario, beats, problems) : NO_ROWS,
      /** There is something to tell: a shape work can start at. */
      drawn: graph.entries.length > 0,
      /**
       * Nothing starts work, as far as anybody has said: the core's sentence for it, as the run's check or the
       * drawing's says it. Once a person has said that the shape that stands in is meant to be the start, Build's
       * list has nothing to fix there, and the dock does not send anyone to it.
       */
      noSource: nothingStarts(doc, graph) ? ((problems.find(saysSo) ?? graph.problems.find(saysSo))?.say ?? null) : null,
    }
  }, [doc, run, status, scenario, beats, problems])
  const chapters = useMemo(() => chaptersOf(rows), [rows])
  const count = rows.length
  /** Captions by design, with no lead (2.3): nothing of it has gone missing, and its next stop is a caption. */
  const tour = isTour(scenario)

  // What is to be said of the story as a whole, each in one sentence (3.9), in the order the Story tab says them.
  const notes: DockNote[] = []
  if (noSource !== null) notes.push({ about: 'noSource', say: noSource })
  // Every connector of the story has left the diagram: its steps are captions with nothing moving, pointing at
  // nothing. Not a tour, which is captions by design and lists no work that could have gone anywhere (2.3).
  const captionsOnly = told && scenario.steps.every((step) => (step.hops ?? []).length === 0 && step.at === undefined)
  if (captionsOnly && !tour) notes.push({ about: 'gone', say: GONE })
  if (alone) notes.push({ about: 'alone', say: ALONE })

  // The card on the stage stays in view, one card from the edge it is heading for, also while the story plays.
  // When the step changes or a step comes or goes, not for every edit of the diagram: the row is the person's
  // to scroll. The first time, when the dock opens on a story that is under way, it is there at once.
  useEffect(() => {
    const box = scroller.current
    const card = box?.querySelector<HTMLElement>(`[role="option"][data-index="${index}"]`)
    if (!box || !card) return
    keepInView(box, card, shown.current)
    shown.current = true
  }, [index, count])

  const go = (to: number) => {
    const next = Math.max(-1, Math.min(count - 1, to))
    if (next !== index) goToStep(next)
  }

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (isImeKey(e.nativeEvent) || e.metaKey || e.ctrlKey) return
    // Every key handled here is the list's alone: prevented, so that the command dispatcher never acts on it.
    if (e.altKey) {
      if (e.shiftKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return
      e.preventDefault()
      const earlier = e.key === 'ArrowLeft'
      if (can(earlier ? 'story.stepEarlier' : 'story.stepLater')) moveStep(earlier ? -1 : 1)
      return
    }
    if (e.shiftKey) return
    switch (e.key) {
      case 'ArrowLeft':
        go(index - 1)
        break
      case 'ArrowRight':
        go(index + 1)
        break
      case 'Home':
        go(-1)
        break
      case 'End':
        go(count - 1)
        break
      case 'PageDown':
        useRun.getState().stepForward()
        break
      case 'PageUp':
        useRun.getState().stepBack()
        break
      case 'Enter':
        if (can('story.caption')) editCaption()
        break
      case 'Delete':
      case 'Backspace':
        if (can('story.deleteStep')) deleteStep()
        break
      case 'Escape':
        // Back to the stage; the selection there is left as it is.
        e.stopPropagation()
        e.currentTarget.blur()
        break
      default: {
        if (!/^[0-9]$/.test(e.key)) return
        // "1", then "9" soon after, is step 19; digits that name no step start a new number.
        const sofar = e.timeStamp - typed.current.at < TYPING_PAUSE ? typed.current.digits : ''
        const digits = Number(sofar + e.key) <= count ? sofar + e.key : e.key
        typed.current = { digits, at: e.timeStamp }
        const step = Number(digits)
        if (step >= 1 && step <= count) go(step - 1)
      }
    }
    e.preventDefault()
  }

  const onClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    const at = indexAt(e.target)
    if (at === null) return
    // The keyboard goes back to the stage, so that ' and a clicker's Page Down go on stepping. First, so that a
    // caption being typed in the tab is kept for the step it was typed for.
    const active = document.activeElement
    if (active instanceof HTMLElement && active !== document.body) active.blur()
    goToStep(Math.max(-1, Math.min(count - 1, at)))
  }

  const onDoubleClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    const at = indexAt(e.target)
    // The two clicks before it have put the step on the stage.
    if (at !== null && at >= 0 && can('story.caption')) editCaption()
  }

  if (count === 0 && (!drawn || !run || status === 'working')) {
    return (
      <div className="story-dock" data-testid="story-dock" data-status={status}>
        {drawn ? (
          <div className="story-dock__line" role="status">
            <p>Working the run out…</p>
            <Progress />
          </div>
        ) : noSource !== null ? (
          // There are shapes, and none that work starts at: the core's sentence, and the way to where it is fixed.
          <div className="story-dock__line" data-testid="story-note" data-about="noSource">
            <p>{noSource}</p>
            <FixInBuild />
          </div>
        ) : (
          <div className="story-dock__line">
            <p>
              <strong>Nothing to tell yet.</strong> {STORY_IS} Draw a factory first, or open one.
            </p>
          </div>
        )}
      </div>
    )
  }

  const optionId = (at: number) => `${id}-step-${at}`
  return (
    <div className="story-dock" data-testid="story-dock" data-status={status}>
      <div
        ref={scroller}
        className="story-dock__scroll"
        // A mouse wheel has one direction: over a row that only goes sideways, it moves the row.
        onWheel={(e) => {
          if (e.ctrlKey || e.metaKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return
          e.currentTarget.scrollBy({ left: e.deltaMode === 1 ? e.deltaY * WHEEL_LINE : e.deltaY, behavior: 'instant' })
        }}
      >
        <div
          className="story-dock__list"
          role="listbox"
          aria-label="Steps of the story"
          aria-orientation="horizontal"
          aria-activedescendant={optionId(index)}
          tabIndex={0}
          // One of the kit's controls as far as the keyboard goes (docs/ui-kit.md, 2).
          data-k-control=""
          onKeyDown={onKeyDown}
          // A press on a card does not bring the keyboard here: it stays where it was until the click gives it to the stage.
          onMouseDown={(e) => e.preventDefault()}
          onClick={onClick}
          onDoubleClick={onDoubleClick}
        >
          <div className="story-chapter">
            <div className="story-band" aria-hidden="true" />
            <div className="story-chapter__cards">
              <TitleCard id={optionId(-1)} name={scenario.name} steps={count} stop={stopWords(scenario)} lit={index < 0} />
            </div>
          </div>
          {chapters.map((chapter) => (
            <div key={chapter.rows[0].index} className="story-chapter" role="group" aria-label={chapter.label}>
              <div
                className={cx('story-band', chapter.inside && 'story-band--inside')}
                style={chapter.color !== null && !chapter.inside ? ({ '--band': chapter.color } as CSSProperties) : undefined}
                aria-hidden="true"
                data-testid="story-band"
              >
                <span className="story-band__label">
                  {/* The layer's colour beside its name, on every chapter: the bar is what a long name leaves of it. */}
                  {chapter.color !== null && !chapter.inside && <span className="story-band__swatch" />}
                  <span className="story-band__name">{chapter.label}</span>
                </span>
                <span className="story-band__bar" />
              </div>
              <div className="story-chapter__cards">
                {chapter.rows.map((row) => (
                  <StepCard key={row.index} id={optionId(row.index)} row={row} count={count} stop={stopWords(scenario)} lit={row.index === index} />
                ))}
              </div>
            </div>
          ))}
        </div>
        {/*
          After the list in the document and before it on the screen (the style sheet's `order`): F6 lands on the
          first control of the dock, which stays the list of steps, and Tab goes on from there to a note's button.
        */}
        {notes.map((note) => (
          <div key={note.about} className="story-dock__note" role="note" data-testid="story-note" data-about={note.about} title={note.say}>
            <p>{note.say}</p>
            {note.about === 'noSource' && <FixInBuild />}
            {note.about === 'gone' && (
              <Button size="sm" title="Keeps step 1, removes the steps after it, and records on from there" onClick={() => recordFrom(0)}>
                Record from step 1
              </Button>
            )}
          </div>
        ))}
        <div className="story-chapter">
          <div className="story-band" aria-hidden="true" />
          {/* The button that adds a step, in the words a press earns now. A tour has no way on: its next stop is a caption. */}
          <AddStep tour={tour} />
        </div>
      </div>
    </div>
  )
}
