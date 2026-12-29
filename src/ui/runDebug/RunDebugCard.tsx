import { ArrowDownToDot, ArrowUpFromDot, ChevronDown, ChevronUp, Pause, Play, RedoDot, UndoDot, Video, X } from 'lucide-react'
import { createElement, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode, RefObject } from 'react'
import { followSays } from '../../commands/defs/factory'
import { getCommand, onCommandRan, shortcutLabel } from '../../commands/registry'
import { factoryGraph, playhead, runBeats, runReader, useRun } from '../../factory'
import { kindAt } from '../../factory/story/captions'
import { glyphNodes } from '../../glyphs'
import { inkFor } from '../../model/colors'
import { workKind } from '../../model/factory'
import { standsAt } from '../../runDebug/moves'
import { steppingOf } from '../../runDebug/stops'
import { doingAtStep, doingSays, whereSays, workSays } from '../../runDebug/workWords'
import { captionMetrics, captionWidest, stageBars } from '../../scene/factory/stageText'
import { useDoc } from '../../store/docStore'
import { useRunDebug } from '../../store/runDebug'
import { useUI } from '../../store/uiStore'
import { Boundary } from '../Boundary'
import { playWords } from '../factory/shellWords'
import { runOr, useShellCommand } from '../factory/useShellCommand'
import { Button, IconButton, Kbd, Tooltip } from '../kit'
import { graphAsDrawn } from '../lineCard/graphAsDrawn'
import { cardForm, opens } from './form'
import type { CardForm } from './form'
import { POV, STEP_BACK, STEP_CARD, STEP_INTO, STEP_OUT, STEP_OVER } from './ids'
import { setCardOpen, useCardOpen } from './open'
import { cardPlace } from './place'
import { say, useSaid } from './said'
import { toggleCard, useCardOnStage } from './shown'
import { steppingNow } from './step'
import { backToTheTelling, CARD_AWAY_TITLE, CARD_TITLE, FOLD_TITLE, LET_GO_IN_OBSERVE, letGoBy, OPEN_TITLE, POV_OFF_TITLE, POV_TITLE, STEP_TITLES, TAKE_ONE } from './words'
import './runDebugCard.css'

/**
 * The card for the piece of work in hand, with a debugger's steps: it follows one piece of work through a
 * run, pauses the play, goes on to the next shape and back to the one before, as one steps through code. It
 * stands still above the playback bar for as long as a run is played or stepped
 * (./shown.ts), names the piece of work in hand, where it is and what is being done to it, and has the moves,
 * each with its word, its picture and its key. A person who steps fast presses one button again and again: a
 * card that travelled with the work could be neither pressed nor read. In Story, where the caption has the
 * middle of the foot, it stands in the corner beside the caption, in two rows of three buttons where that
 * corner is narrow (./place.ts): each button is then its picture, named with its key to a resting pointer.
 * In Observe, on the low stage over the list of all work, it is one row: its first line beside its buttons
 * (./form.ts).
 *
 * THREE LINES, each with its room whether it says something or not: (i) the work's name with its kind's tile,
 * then where it stands, the whole way in where it is inside a shape;
 * (ii) what is being done to it now, in Observe's own sentence; (iii) what it has waited and cost,
 * as its tile's card says. In Story and in Observe the card is its first line and its buttons: the view's own
 * card (and Story's caption) say the rest. With no piece of work in hand it is one line that says how to take one. What is said
 * about a step (why it cannot be made: ./said.ts) takes the room of the second and third lines while it is read.
 *
 * It is a bar of the stage (`data-stage-bar`), and its box reaches down to the stage's foot: so a fit, the
 * camera's hold, the caption, the names and the cards keep clear of it, and nothing it names lies under it.
 * In Story's corner a fit and the caption give it nothing, as they give the legend nothing: it stands in the
 * room the tallest caption keeps free of every step. In Observe a fit gives it nothing either: its box is its
 * one row's and ends above the playback bar's row, so a row that is picked is framed as with the card away.
 * Its words are read from the record four times a second at the most, as a tile's card is, never each frame.
 */

/** What the card says of the piece of work in hand. */
interface WorkLines {
  /** The kind's colour and glyph, for its tile. */
  color: string
  glyph: string
  /** What it is with its own name, as its tile's card says it: "Pull request: Fix the login timeout"; a piece with no name of its own as the list of all work calls it: "Pull request 12". */
  title: string
  /** "at Reviewer, through Pull request". */
  where: string
  doing: string
  sums: string
}

/** How the piece of work in hand is let go, for its name's tooltip: the card has no button for it. Null for the scenario's own piece, which nobody took in hand. */
function letGoSays(view: string): string | null {
  const { followCase, part } = useRun.getState()
  if (followCase === null) return null
  if (view === 'observe') return LET_GO_IN_OBSERVE
  if (part === 'lead') return backToTheTelling(getCommand('run.restart')?.title ?? '')
  return letGoBy(followSays(), shortcutLabel('run.follow'))
}

/** The lines for the piece of work in hand at this moment; null with none in hand, and where the record does not have it. */
function linesNow(): WorkLines | null {
  const now = steppingNow()
  const { run } = useRun.getState()
  const reader = runReader()
  if (!now || !run || !reader) return null
  const { doc } = useDoc.getState()
  const graph = graphAsDrawn(factoryGraph())
  const time = playhead().time
  const found = reader.caseOf(now.piece)
  const item = found.items.find((one) => one.id === now.piece)
  const said = workSays(found, now.piece, time, graph.stations, doc, run.totals.cost)
  if (!item || !said) return null
  const kind = workKind(doc, kindAt(item, time))
  const stop = standsAt(now.stops, now.place)
  const names = new Map(reader.cases().map((work) => [work.case, work.name]))
  const { trace } = steppingOf(run, graph, reader, now.piece)
  const context = { doc, run, graph, workName: (caseId: number) => names.get(caseId) ?? 'A piece of work' }
  // In steps the stop's index is its step's: what is said is what is done at the shape the step shows the work at.
  const told = stop && useRun.getState().motion === 'beats' ? runBeats()[stop.at] : undefined
  return {
    color: kind.color,
    glyph: kind.glyph,
    title: item.label ? said.title : (names.get(now.piece) ?? said.title),
    where: stop ? whereSays(stop, graph) : '',
    doing: (stop && told ? doingAtStep(trace, stop.station, told, context) : null) ?? doingSays(trace, time, context),
    sums: said.sums,
  }
}

/** Seconds between two readings of the record for the card's words, as for the card of the piece of work under the pointer. */
const READ_EVERY_MS = 250

/**
 * The card's words, read when a store changes and no more often than `READ_EVERY_MS`: right after a change that
 * follows a rest (a step lands and the card says so), then at the end of each quarter second while a run plays.
 * The same object for as long as the words are the same.
 */
function useWorkLines(shown: boolean): WorkLines | null {
  const [lines, setLines] = useState<WorkLines | null>(null)
  useEffect(() => {
    if (!shown) return
    let last = -Infinity
    let timer: ReturnType<typeof setTimeout> | null = null
    const read = (): void => {
      timer = null
      last = Date.now()
      let next: WorkLines | null
      try {
        next = linesNow()
      } catch {
        next = null
      }
      setLines((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next))
    }
    const soon = (): void => {
      if (timer !== null) return
      timer = setTimeout(read, Math.max(0, last + READ_EVERY_MS - Date.now()))
    }
    read()
    const offs = [useRun.subscribe(soon), useRunDebug.subscribe(soon), useDoc.subscribe(soon), useUI.subscribe(soon)]
    return () => {
      offs.forEach((off) => off())
      if (timer !== null) clearTimeout(timer)
    }
  }, [shown])
  return shown ? lines : null
}

/** A box of the page in the stage's own pixels. */
function boxIn(stage: DOMRect, element: Element): { left: number; top: number; width: number; height: number } {
  const box = element.getBoundingClientRect()
  return { left: box.left - stage.left, top: box.top - stage.top, width: box.width, height: box.height }
}

/**
 * Stands the card in its place (./place.ts) for as long as it is on the stage: measured before the first paint
 * and then on every animation frame, as the layer's sign and the selection's bar follow the page (the bar
 * moves when the stage changes its size, the view's card grows). Written to the element, and only when it
 * moved: nothing is drawn again for it. `captions`: the open view tells a caption at the foot's middle, and the
 * card stands clear of the widest one of the usual size. `row`: the card is its first line and its buttons on one row.
 * It is handed the stage's bars as a fit reads them, and stands above the camera's bar where it would lie on it.
 */
function useCardPlace(shown: boolean, form: CardForm): RefObject<HTMLDivElement | null> {
  const root = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = root.current
    const overlay = element?.parentElement
    const card = element?.firstElementChild
    if (!shown || !element || !overlay || !card) return
    let stands = ''
    const place = (): void => {
      const stage = overlay.getBoundingClientRect()
      const bar = overlay.querySelector('[data-testid="playback-bar"]')
      if (!bar || stage.width === 0) return
      const viewCard = overlay.querySelector('[data-testid="stage-card"]')
      const at = cardPlace({
        stageWidth: stage.width,
        bar: boxIn(stage, bar),
        height: card.getBoundingClientRect().height,
        legend: overlay.querySelector('[data-testid="legend"]') !== null,
        viewCard: viewCard && viewCard.getBoundingClientRect().height > 0 ? boxIn(stage, viewCard) : null,
        caption: form === 'corner' ? captionWidest(stage.width, captionMetrics(stage.height, false)) : null,
        form,
        bars: stageBars(),
      })
      const now = `${Math.round(at.left)} ${Math.round(at.width)} ${Math.round(stage.height - at.top - at.height)}`
      if (now === stands) return
      stands = now
      element.style.setProperty('--run-debug-left', `${Math.round(at.left)}px`)
      element.style.setProperty('--run-debug-width', `${Math.round(at.width)}px`)
      element.style.setProperty('--run-debug-foot', `${Math.round(stage.height - at.top - at.height)}px`)
    }
    place()
    let frame = requestAnimationFrame(function follow() {
      place()
      frame = requestAnimationFrame(follow)
    })
    return () => cancelAnimationFrame(frame)
  }, [shown, form])
  return root
}

/** How long a button wears the ring of its command that ran, in milliseconds: seen from the back of a room, gone before the next step is read. */
const RAN_SHOWS_MS = 600

/**
 * The command that ran last, for a moment after it ran, by whatever door: a key, a menu, the list of commands,
 * a button. The card's button for it wears a ring for that moment, so that a person who presses a key sees
 * which button it was, also where the card has no room to draw the keys on its buttons (two rows of three).
 */
function useRanJustNow(): string | null {
  const [ran, setRan] = useState<string | null>(null)
  useEffect(() => {
    let goes: ReturnType<typeof setTimeout> | null = null
    const off = onCommandRan((id) => {
      if (goes !== null) clearTimeout(goes)
      setRan(id)
      goes = setTimeout(() => setRan(null), RAN_SHOWS_MS)
    })
    return () => {
      off()
      if (goes !== null) clearTimeout(goes)
    }
  }, [])
  return ran
}

/** The kind's tile: its colour, and its glyph in the ink that reads on it, as the stage and the legend draw a piece of work. */
function KindTile({ color, glyph }: { color: string; glyph: string }) {
  const nodes = glyphNodes(glyph) ?? glyphNodes('square-check') ?? []
  return (
    <span className="run-debug__tile" style={{ '--kind': color, '--kind-ink': inkFor(color) } as CSSProperties} aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
        {nodes.map(([tag, attrs], i) => createElement(tag, { key: i, ...attrs }))}
      </svg>
    </span>
  )
}

/**
 * A button of the card: it runs its command and shows the command's word, its picture and the key that works.
 * Its name is said whatever the card's width shows of its word, and its tooltip names it with its key, for the
 * card whose buttons are their pictures alone. Greyed, it says why
 * after its name, in the command's own words, and stays within reach of the pointer and of Tab for that
 * (`aria-disabled`, as a button of the playback bar); pressed then, it says why once more. `ran`: the command
 * that has just run (`useRanJustNow`).
 */
function CardButton({ command, icon, label, wordless, active, ran }: { command: string; icon: ReactNode; label: string; wordless?: boolean; active?: boolean; ran: string | null }) {
  const state = useShellCommand(command)
  const off = !state.enabled
  const why = state.unavailable
  return (
    <Tooltip content={why ? `${label}. ${why}.` : label} shortcut={state.chord}>
      <Button
        variant="ghost"
        size="sm"
        className="run-debug__button"
        icon={icon}
        shortcut={state.chord}
        aria-label={label}
        aria-pressed={active}
        aria-disabled={off || undefined}
        data-command={command}
        data-active={active ? '' : undefined}
        data-ran={ran === command ? '' : undefined}
        onClick={() => {
          if (!off) runOr(command, () => {})
          else if (why) say(`${why}.`)
        }}
      >
        {wordless ? null : <span className="run-debug__word">{label}</span>}
      </Button>
    </Tooltip>
  )
}

/** The card's six buttons, in a debugger's order. On the stage only while the card is: what it hears of the commands that run costs nothing while the card is away. */
function CardButtons() {
  const playing = useRun((s) => s.playing)
  const motion = useRun((s) => s.motion)
  const pov = useShellCommand(POV)
  const ran = useRanJustNow()
  return (
    <div className="run-debug__buttons" role="group" aria-label="Steps">
      <CardButton command={STEP_BACK} icon={<UndoDot />} label={STEP_TITLES.back} ran={ran} />
      <CardButton command="run.toggle" icon={playing ? <Pause /> : <Play />} label={playWords(playing, motion)} active={playing} ran={ran} />
      <CardButton command={STEP_OVER} icon={<RedoDot />} label={STEP_TITLES.over} ran={ran} />
      <CardButton command={STEP_INTO} icon={<ArrowDownToDot />} label={STEP_TITLES.into} ran={ran} />
      <CardButton command={STEP_OUT} icon={<ArrowUpFromDot />} label={STEP_TITLES.out} ran={ran} />
      <CardButton command={POV} icon={<Video />} label={pov.checked ? POV_OFF_TITLE : POV_TITLE} active={pov.checked} wordless ran={ran} />
    </div>
  )
}

function Card() {
  const shown = useCardOnStage()
  const view = useUI((s) => s.factoryView)
  // In Story the card is its first line and its buttons: Story's own card and the caption say the rest. They and
  // the tile's tag name the piece of work, so the line says where it is and not its name again.
  const open = useCardOpen((s) => s.open)
  const form = cardForm(view, open)
  const story = form === 'corner'
  const root = useCardPlace(shown, form)
  const lines = useWorkLines(shown)
  const away = useShellCommand(STEP_CARD)
  const said = useSaid((s) => s.said)
  if (!shown) return null
  const letGo = lines ? letGoSays(view) : null
  return (
    <div ref={root} className="run-debug" data-stage-bar="" data-form={form} data-testid="run-debug-card">
      <section className="run-debug__card" role="group" aria-label={CARD_TITLE}>
        <div className="run-debug__head">
          {lines ? (
            <p className="run-debug__line run-debug__line--first" data-testid="run-debug-where">
              <KindTile color={lines.color} glyph={lines.glyph} />
              {!story && (
                <Tooltip content={letGo === null ? lines.title : `${lines.title}. ${letGo}`}>
                  <strong className="run-debug__name" tabIndex={0}>
                    {lines.title}
                  </strong>
                </Tooltip>
              )}
              {/* Where the line has no room for its words (the card in two rows) a resting pointer reads them whole. */}
              <Tooltip content={lines.where}>
                <span className="run-debug__where">{lines.where}</span>
              </Tooltip>
            </p>
          ) : (
            <Tooltip content={TAKE_ONE}>
              <p className="run-debug__line run-debug__line--first" data-testid="run-debug-where">
                {TAKE_ONE}
              </p>
            </Tooltip>
          )}
          {/* The key that puts the card away stands on the screen beside the cross, as every button's key does. */}
          <span className="run-debug__away">
            {opens(form) && <IconButton size="sm" icon={open ? <ChevronDown /> : <ChevronUp />} label={open ? FOLD_TITLE : OPEN_TITLE} aria-expanded={open} data-testid="run-debug-more" onClick={() => setCardOpen(!open)} />}
            {away.chord && <Kbd chord={away.chord} />}
            <IconButton size="sm" icon={<X />} label={CARD_AWAY_TITLE} shortcut={away.chord} onClick={toggleCard} />
          </span>
        </div>
        {form === 'whole' && said !== null && (
          <p className="run-debug__said" role="status" data-testid="run-debug-said">
            {said}
          </p>
        )}
        {form === 'whole' && said === null && (
          <>
            <p className="run-debug__line" data-testid="run-debug-doing">
              {lines?.doing}
            </p>
            <p className="run-debug__line run-debug__line--quiet" data-testid="run-debug-sums">
              {lines?.sums}
            </p>
          </>
        )}
        <CardButtons />
      </section>
    </div>
  )
}

export function RunDebugCard() {
  return (
    <Boundary name={CARD_TITLE}>
      <Card />
    </Boundary>
  )
}
