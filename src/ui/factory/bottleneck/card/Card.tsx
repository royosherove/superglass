import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ButtonHTMLAttributes } from 'react'
import { runCommand } from '../../../../commands/registry'
import { baselineReader, chipWaits, chipWords, openScenario, runReader, useRun } from '../../../../factory'
import { inLineAt } from '../../../../factory/bottleneck'
import type { FactoryGraph, RunReader } from '../../../../factory/engine'
import { MEASURES } from '../../../../factory/engine'
import { scorecard, verdictText, whatIfsOf } from '../../../../factory/simulate'
import type { Scorecard, ScoreInput } from '../../../../factory/simulate'
import { KEEP_ARRIVING_TITLE } from '../../../../factory/words/loadTitles'
import { hasLoad, TONE_COLORS } from '../../../../model/factory'
import type { FactoryRun, MeasureId, Scenario, StationId, WhatIf } from '../../../../model/types'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { shapeNames, useGraphAsDrawn } from '../../../lineCard/graphAsDrawn'
import { Button, cx, IconButton, Progress, Tooltip } from '../../../kit'
import { besideOnStage } from '../../besideOnStage'
import { LEGEND_GAP, LEGEND_LINE, LEGEND_SENTENCE } from '../../legendContent'
import { loadSaid } from '../../scenarios'
import { openScenarioPicker, openView } from '../../shell'
import { RUN_AGAIN_SHORT, RUN_AGAIN_TITLE } from '../../shellWords'
import { runOr, useShellCommand } from '../../useShellCommand'
import { whatIfActions } from '../../whatIfActions'
import { suggestions } from '../enter'
import { askAgent, askWords, handNow, onStage, playOnStage, triedNow, tryInHand, useSession, wasNow, whatIfOfPlay } from '../session'
import { useBottleneck } from '../store'
import { cardOf, HEADINGS, PUSH, pushWords, SENDS_ONE_PIECE } from './model'
import type { CardRow } from './model'
import '../bottleneck.css'

/**
 * The Bottleneck view's card on the stage (ai-factory-toc.md, T3.3): the whole run, as Simulate's card, 340 px,
 * in Simulate's order, so the two can be laid side by side. Nine parts: the scenario and "whole run"; the load
 * in words; the what-if on the stage with ‹ and ›; the verdict, Simulate's sentence word for word; the
 * bottleneck; the five as a line of five numbers; the thing to try in hand with its one button; the rows in the
 * theory's order; "A model, not a forecast.", the run's name and the button that runs it again. Its short
 * form ("Less", `bottleneck.card`, and by itself wherever the whole card would not fit the stage) keeps the
 * scenario, the what-if, the verdict, the bottleneck with how sure in its first sentence alone,
 * the thing in hand, the row something tried is judged by (Done, or Lead time where nothing limits
 * what gets done) and, as always, the model's line.
 *
 * It works nothing out: Simulate's card as data (`scorecard` of Simulate's face) is asked once for each run
 * that is ready, `cardOf` (model.ts) adds what is this view's, and the card draws what they give. It never reads
 * the playhead, so nothing in it moves while a run plays. Every press is an action of the view's session, of the
 * shell's shared actions or a command of the registry.
 */

/** The card last asked for, and what it was asked with: there is one card on the stage, and one run on it. */
let lastMade: { key: readonly unknown[]; score: Scorecard } | null = null

/** `scorecard()`, asked once for the same things: reading a run of a week is not done again for a shape that moved. */
function scoreFor(input: ScoreInput, key: readonly unknown[]): Scorecard {
  if (lastMade && lastMade.key.length === key.length && lastMade.key.every((value, at) => value === key[at])) return lastMade.score
  const score = scorecard(input)
  lastMade = { key, score }
  return score
}

/** The two counts last asked for, and the two records they were asked of. */
let lastLines: { run: FactoryRun; other: FactoryRun; lines: { now: number; was: number } | null } | null = null

/**
 * For `sayAfter`, where a line moved: the pieces of work in line at the end of each run
 * at the shape work waited at for longest in the run on the stage, by the one count the text has too (`inLineAt`).
 * Null where the record it is compared with is not held, or the run on the stage names no such shape. Asked once
 * for the same two records.
 */
function linesFor(run: FactoryRun, other: FactoryRun | null, graph: FactoryGraph): { now: number; was: number } | null {
  const at = run.totals.bottleneck
  const reader = runReader()
  const otherReader = baselineReader()
  if (other === null || at === null || !reader || !otherReader) return null
  if (lastLines && lastLines.run === run && lastLines.other === other) return lastLines.lines
  let lines: { now: number; was: number } | null = null
  try {
    lines = { now: inLineAt(run, graph, reader, at, run.ended), was: inLineAt(other, graph, otherReader, at, other.ended) }
  } catch (error) {
    console.error('Bottleneck could not count the line that moved', error)
  }
  lastLines = { run, other, lines }
  return lines
}

/** What the push was last said to have come to, and what that was asked of. */
let lastPush: { key: readonly unknown[]; said: string } | null = null

/**
 * For part 5 while the what-if of "Send more work until it no longer keeps up" is on the stage: what
 * the push came to, in Simulate's own sentence (`pushWords`). '' where it has nothing to say: `sayAfter` then.
 * Asked once for the same record, what-if, words of the verdict and the shape it is about.
 */
function pushFor(run: FactoryRun, graph: FactoryGraph, reader: RunReader, scenario: Scenario, whatIf: WhatIf, verdict: string, at: StationId | undefined): string {
  const key = [run, graph, reader, scenario, whatIf, verdict, at]
  if (lastPush && lastPush.key.every((value, index) => value === key[index])) return lastPush.said
  let said = ''
  try {
    said = pushWords({ run, graph, reader, scenario, whatIf, verdict, at })
  } catch (error) {
    console.error('Bottleneck could not say what the push came to', error)
  }
  lastPush = { key, said }
  return said
}

/** "Work keeps arriving for 5 days": the load as the window says it (`loadSaid`), with a capital first letter. */
function capital(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** A piece of the card's own text that can be pressed. It keeps the kit's keyboard contract (docs/ui-kit.md, 2). */
function TextButton({ className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" data-k-control="" className={cx('bn-card-link', className)} {...rest}>
      {children}
    </button>
  )
}

/** The measure each row is judged by: which way is better is the engine's to say. */
const MEASURE_OF: Readonly<Record<CardRow['id'], MeasureId>> = { done: 'done', failed: 'failed', leadTime: 'leadTime', open: 'open', cost: 'costPerDone', escaped: 'escaped' }

/** The mark beside "was": it points the way the number went; its tooltip and its name say "better" or "worse", so colour is never the only sign. */
function Mark({ row, better }: { row: CardRow['id']; better: boolean }) {
  const word = better ? 'Better' : 'Worse'
  const up = better === (MEASURES[MEASURE_OF[row]].better === 'more')
  return (
    <Tooltip content={`${word} than the run it is compared with`}>
      <span className="bn-card-mark" data-better={better ? 'yes' : 'no'} data-went={up ? 'up' : 'down'} role="img" aria-label={word.toLowerCase()}>
        {up ? '▲' : '▼'}
      </span>
    </Tooltip>
  )
}

/**
 * One row of part 8: its name, its number, "was" with its mark, what says more about it, and a line under it
 * where it has one. "was" is the number's and stands right after it ("97 of 704 was 108 ▼, 19 a day, expected
 * over 200"), so that it is never read as what the expectation was; where it is the second number's (Lead time's
 * slow time) it follows that one. The short form keeps the number and "was", and with a "was" that is the second
 * number's that number too, so that it never stands beside the first alone.
 */
function Row({ row, short }: { row: CardRow; short: boolean }) {
  const second = row.wasOf === 'detail'
  const was = row.was !== undefined && (
    <span className="bn-card-was">
      {' '}
      was {row.was}
      {typeof row.better === 'boolean' && <Mark row={row.id} better={row.better} />}
    </span>
  )
  return (
    <div className="bn-card-row" data-row={row.id}>
      <dt className="bn-card-label">{row.label}</dt>
      <dd className="bn-card-value">
        {row.value}
        {!second && was}
        {(!short || second) && row.detail !== undefined && <span className="bn-card-muted">, {row.detail}</span>}
        {second && was}
      </dd>
      {!short && row.under !== undefined && <dd className="bn-card-under">{row.under}</dd>}
    </div>
  )
}

/** The shell's surface the card stands on: it scrolls when the stage is too low for the card. */
const SURFACE = '.factory-card'
/** The legend, as the shell mounts it on the same stage, under the card. */
const LEGEND = '[data-testid="legend"]'

/**
 * How many pixels the stage lacks for the whole card as it is drawn now; 0 where it fits. Two terms. By how much
 * its surface would scroll. And by how much it leaves the legend under it less than its title's line and the two
 * rows of its sentence need (`LEGEND_LINE` and `LEGEND_SENTENCE`, the shell's own numbers: 74 px, under which the
 * sentence is cut with three dots): the legend never folds its sentence away, so a whole card
 * that does not scroll but takes that room does not fit either. The legend's room is read
 * as the legend measures it (`legendRoom`): from the card's lower edge and the gap the legend keeps, down to the
 * legend's own lower edge, which stands where it stands whatever the legend shows. With no legend on the stage:
 * the first term alone.
 */
function lacking(surface: HTMLElement, stage: Element | null): number {
  const over = surface.scrollHeight - surface.clientHeight
  let lacks = over > 1 ? over : 0
  const legend = stage?.querySelector<HTMLElement>(LEGEND)?.getBoundingClientRect()
  if (legend && legend.height > 0) {
    const room = Math.floor(legend.bottom - surface.getBoundingClientRect().bottom - LEGEND_GAP)
    const needs = LEGEND_LINE + LEGEND_SENTENCE
    if (room < needs) lacks += needs - room
  }
  return lacks
}

/**
 * The whole card never scrolls by itself, its last line is never cut (T3.3, part 9: always), and it never takes
 * the room of the legend's sentence. Where the whole card would not fit the
 * stage (the reference's "Month-end close" at 1280 x 720, whose part 5 is seven lines; "Review becomes the
 * bottleneck" there with a what-if on the stage, whose whole card leaves the legend 51 px; any card once the dock "Tried" has opened by
 * itself with the first try, since a result must be in sight when it comes), the card is drawn in its short form
 * by itself: the scenario, the what-if, the verdict, the bottleneck, the thing in hand, the row it is judged by
 * and the model's line. "More" gives the whole card, which then scrolls because the person asked for it; that
 * holds until the whole card fits again or the dock is opened or closed (the stage is another height, and the
 * card is asked anew). The person's own fold ("Less" on a card that fits) is theirs and is remembered.
 *
 * `auto`: short by itself now. What is measured is the whole card when it was last drawn whole (`lacking`): `low`
 * says that it did not fit. Drawn short, the whole card is tried again once the stage has grown by what it
 * lacked then, and whenever it is another card: `about` is what the card is made of (the scenario, the what-if
 * on the stage, the record, its bottleneck, what was tried), and when one of them is another, what the last card
 * lacked is forgotten. Measured before the browser paints, so the whole card is not seen for a frame where it
 * does not fit.
 */
function useShortByItself(dockOpen: boolean, folded: boolean, unfolded: boolean, about: readonly [scenario: unknown, whatIf: unknown, record: unknown, constraint: unknown, tried: unknown]): { ref: (card: HTMLDivElement | null) => void; auto: boolean } {
  const [card, ref] = useState<HTMLDivElement | null>(null)
  const [low, setLow] = useState(false)
  /** When the whole card last did not fit: how tall the stage was, and how many pixels it lacked. */
  const measured = useRef<{ stage: number; lacks: number } | null>(null)
  /** What the card was made of when it was last looked at. */
  const shown = useRef(about)
  const auto = !folded && low && !unfolded
  const whole = !(folded || auto)
  const [scenario, whatIf, record, constraint, tried] = about

  useLayoutEffect(() => {
    const surface = card?.closest<HTMLElement>(SURFACE)
    if (!card || !surface) return
    const stage = surface.offsetParent ?? surface.parentElement
    const look = (): void => {
      if (card.dataset.form === 'whole') {
        // Drawn whole: does it fit its stage?
        const lacks = lacking(surface, stage)
        if (lacks > 0) measured.current = { stage: stage?.clientHeight ?? 0, lacks }
        setLow(lacks > 0)
      } else if (card.dataset.low !== undefined && stage && measured.current) {
        // Short by itself: the whole card is tried again when the stage has grown by what it lacked.
        const grew = stage.clientHeight - measured.current.stage
        if (grew > 0 && grew >= measured.current.lacks - 1) setLow(false)
      }
    }
    /** Another card than the one last looked at, and short by itself: what that one lacked says nothing of this one. It is drawn whole and looked at then, before the browser paints. */
    const anew = (): void => {
      const now = [scenario, whatIf, record, constraint, tried] as const
      if (now.every((one, at) => one === shown.current[at])) return
      shown.current = now
      if (card.dataset.form === 'whole' || card.dataset.low === undefined) return
      measured.current = null
      setLow(false)
    }
    anew()
    look()
    if (typeof ResizeObserver === 'undefined') return
    // The whole card is another height (the bottleneck was read, a font came), or the stage is another size (the
    // window changed, the dock was opened, closed or dragged): looked at again.
    const observer = new ResizeObserver(look)
    observer.observe(card)
    if (stage) observer.observe(stage)
    return () => observer.disconnect()
    // The form changed, the dock opened or closed, or the card is made of something else: what this effect
    // measures is another drawing.
  }, [card, dockOpen, whole, scenario, whatIf, record, constraint, tried])

  // The store is told whether the card would be short by itself as things stand (the command that flips the fold
  // asks it); with room for the whole card nobody need have asked for it.
  useEffect(() => {
    useBottleneck.getState().noteCardLow(low)
    if (!low) useBottleneck.getState().forgetUnfolded()
  }, [low])
  // The dock opened or closed: that the whole card was asked for is forgotten, and the card is short by itself anew
  // where it does not fit.
  const dockWas = useRef(dockOpen)
  useEffect(() => {
    if (dockWas.current === dockOpen) return
    dockWas.current = dockOpen
    useBottleneck.getState().forgetUnfolded()
  }, [dockOpen])
  useEffect(() => () => useBottleneck.getState().noteCardLow(false), [])

  return { ref, auto }
}

/** What the card offers in a state with no result, as Simulate's card does there. */
function offer(action: Scorecard['offers'][number]['action']): void {
  if (action === 'build') openView('build')
  else if (action === 'examples') runCommand('file.examples')
  else if (action === 'stream') whatIfActions().sendStream()
}

export function Card() {
  const run = useRun((s) => s.run)
  const status = useRun((s) => s.status)
  const part = useRun((s) => s.part)
  const progress = useRun((s) => s.progress)
  const problems = useRun((s) => s.advice)
  const comparing = useRun((s) => s.comparing)
  const staged = useRun((s) => s.whatIf)
  const constraint = useRun((s) => s.constraint)
  const trail = useRun((s) => s.tried)
  const alone = useRun((s) => s.alone)
  const doc = useDoc((s) => s.doc)
  const scenarioId = useUI((s) => s.scenarioId)
  const folded = useBottleneck((s) => s.cardFolded)
  const cursor = useBottleneck((s) => s.cursor)
  const aside = useBottleneck((s) => s.aside)
  const kept = useBottleneck((s) => s.kept)
  const adopted = useBottleneck((s) => s.adopted)
  const tryIt = useShellCommand('bottleneck.try')
  const stream = useShellCommand('bottleneck.load.stream')
  const again = useShellCommand('run.again')
  const build = useShellCommand('factory.view.build')
  const examples = useShellCommand('file.examples')
  const dockOpen = useUI((s) => s.dock.bottleneck.open)
  const unfolded = useBottleneck((s) => s.cardUnfolded)
  // Short by itself: the whole card would not fit the stage, and the person has not asked for more.
  const { ref, auto } = useShortByItself(dockOpen, folded, unfolded, [scenarioId, staged, run, constraint, trail])
  // Whether an agent can be asked is the agent chat's to know: the session follows it, and the card with it.
  useSession()
  // The short form: the person's fold, or short by itself.
  const short = folded || auto

  // Read through the runtime's and the session's own functions; the stores above are what those follow.
  void scenarioId
  void staged
  void trail
  void cursor
  void aside
  void kept
  void adopted
  const graph = useGraphAsDrawn()
  const scenario = openScenario()
  const whatIf = onStage()
  const reader = runReader()

  /** The record that is compared with is worked out after the run itself: until it is whole there is no "was" to show. */
  const awaited = comparing !== null && comparing.what !== 'kept' && comparing.run === null
  const working = status === 'working' || status === 'old' || (status === 'ready' && awaited)
  const ready = status === 'ready' && run !== null && !awaited

  const errors = problems.reduce((count, problem) => count + (problem.level === 'error' ? 1 : 0), 0)
  const names = useMemo(() => shapeNames(graph), [graph])
  const beside = besideOnStage(ready ? run : null, comparing)
  const score = scoreFor(
    {
      run: ready ? run : null,
      graph,
      scenario,
      whatIf,
      ...beside,
      problems,
      reader: ready && reader ? reader : undefined,
      doc,
    },
    [ready ? run : null, graph.basis, names, scenario, whatIf, ready ? comparing : null, errors, doc.name],
  )
  const hand = handNow()
  // Both records, whole, with a what-if on the stage: the two counts of a line that moved. Neither ended too big.
  const lines = ready && run !== null && part === 'load' && whatIf !== null && comparing?.what === 'noWhatIf' && beside.compared !== null ? linesFor(run, comparing.run, graph) : null
  // The what-if that pushes the load is on the stage: what the push came to stands where `sayAfter`'s sentence would.
  const push = ready && run !== null && part === 'load' && reader && whatIf !== null && playOnStage() === PUSH ? pushFor(run, graph, reader, scenario, whatIf, verdictText(score.verdict), score.verdict.at) : null
  // The what-if a press of the thing in hand's button puts on the stage as it is: the button names it where it holds another change than the thing offers.
  const own = hand.play !== null && hand.offer !== null ? whatIfOfPlay(scenario, hand.play.id, hand.offer.changes) : null
  const card = cardOf({ score, run: ready && part === 'load' ? run : score.state === 'onePiece' && ready ? run : null, graph, reader, scenario, constraint, was: wasNow(), whatIf, tried: triedNow(), hand, own, lines, push })

  /** A button that runs a command shows its shortcut, as on Simulate's card. */
  const chords: Partial<Record<Scorecard['offers'][number]['action'], string | undefined>> = { build: build.chord, examples: examples.chord, stream: stream.chord }

  const head = (
    <>
      {working && (
        <div className="bn-card-progress" aria-hidden="true">
          <Progress value={progress === null ? undefined : progress * 100} />
        </div>
      )}
      <div className="bn-card-line" data-part="scenario">
        <TextButton className="bn-card-scenario bn-card-grow" onClick={() => openScenarioPicker()}>
          {score.scenario}
        </TextButton>
        <Tooltip content={score.coversTip}>
          <span className="bn-card-covers">{score.covers}</span>
        </Tooltip>
      </div>
      {score.state !== 'empty' && score.state !== 'nothingTakesPart' && !(short && score.rows.length > 0 && hasLoad(scenario)) && (
        <p className="bn-card-load" data-part="load">
          {capital(loadSaid(doc, scenario))}
        </p>
      )}
    </>
  )

  // A new diagram, a tour, a first run being worked out, something that will not run: the strip's words for that
  // state, and the buttons Simulate's card has there. With no run and nothing that will not run the strip has no
  // words, and no paragraph is drawn for them.
  const noResult = score.state === 'empty' || score.state === 'nothingTakesPart' || score.state === 'tour' || score.rows.length === 0
  if (noResult) {
    const words = chipWords({ run, status, graph, scenario, part, advice: problems, whatIf: whatIf ? whatIf.name : null, alone, lastChange: null, now: 0 })
    // With no run the strip's words are how many will not run ("2 will not run", its one row in the bad tone):
    // the card's own sentence of the same count is left out there, and the fact stands once (T6).
    const counted = words.tone === 'bad'
    return (
      <div className={cx('bn-card', working && 'bn-card--working')} data-testid="bottleneck-card" data-state={score.state} data-form="state" aria-busy={working || undefined}>
        {head}
        <div className="bn-card-body">
          {words.text !== '' && (
            <p className="bn-card-say" data-part="state" role="status">
              {words.text}
            </p>
          )}
          {score.problems !== null && !counted && (
            <p className="bn-card-problems" data-part="problems">
              {score.problems}
            </p>
          )}
          {score.offers.length > 0 && (
            <div className="bn-card-buttons" data-part="offers">
              {score.offers
                .filter((one) => one.action === 'build' || one.action === 'examples' || one.action === 'stream')
                .map((one) => (
                  <Button key={one.action} size="sm" data-offer={one.action} shortcut={chords[one.action]} onClick={() => offer(one.action)}>
                    {one.label}
                  </Button>
                ))}
            </div>
          )}
        </div>
      </div>
    )
  }

  // No load: one sentence, what held the lead (the longest first, three at most), and Simulate's own "Keep work arriving for the whole run".
  if (score.state === 'onePiece' || !hasLoad(scenario)) {
    // A lead that nothing held (the one reader names no wait worth telling): the strip's own sentence of it, and
    // no wait is named.
    const nothingHeld = card.held.length === 0 ? chipWords({ run, status, graph, scenario, part, advice: problems, whatIf: null, alone, lastChange: null, now: 0, ...chipWaits() }).waits : undefined
    return (
      <div className={cx('bn-card', working && 'bn-card--working')} data-testid="bottleneck-card" data-state="onePiece" data-form="noLoad" aria-busy={working || undefined}>
        {head}
        <div className="bn-card-body">
          {/* The card's own first sentence, then the one of the lead alone from its one writer (`sayConstraint`, T6.1). */}
          <p className="bn-card-say" data-part="noLoad">
            {[SENDS_ONE_PIECE, card.lead].filter(Boolean).join(' ')}
          </p>
          {nothingHeld !== undefined ? (
            <p className="bn-card-held" data-part="held">
              {nothingHeld}
            </p>
          ) : (
            card.held.map((line) => (
              <p key={line} className="bn-card-held" data-part="held">
                {line}
              </p>
            ))
          )}
          <div className="bn-card-buttons" data-part="offers">
            <Button size="sm" data-offer="stream" shortcut={stream.chord} onClick={() => offer('stream')}>
              {KEEP_ARRIVING_TITLE}
            </Button>
          </div>
        </div>
      </div>
    )
  }

  const { verdict } = score
  const canStep = whatIfsOf(scenario).length > 0
  // With a run on the stage and something that will not run, Simulate's card offers the way to Build: so does this one.
  const toBuild = score.problems !== null ? score.offers.find((one) => one.action === 'build') : undefined
  const { five } = card
  // The short form keeps the row something tried is judged by (Done; Lead time where nothing limits what gets
  // done), without what says more about it; "More" unfolds the rest.
  const judged = card.rows.find((row) => row.id === card.judged) ?? card.rows[0]
  const rows = short ? (judged ? [judged] : []) : card.rows
  // Part 5. The short form says how sure in its first sentence alone; what follows it is behind "More".
  const bottleneck = short ? card.bottleneckShort : card.bottleneck
  // Part 9, always (10.3, part 11): "A model, not a forecast.", the name of the run, and the button that runs `run.again`.
  const model = (
    <>
      <span className="bn-card-grow">A model, not a forecast. {score.luck}.</span>
      <Tooltip content={again.title ?? RUN_AGAIN_TITLE} shortcut={again.chord}>
        <TextButton className="bn-card-luck" onClick={() => runOr('run.again', () => useRun.getState().rerun({ reseed: true }))}>
          {RUN_AGAIN_SHORT}
        </TextButton>
      </Tooltip>
    </>
  )

  return (
    <div ref={ref} className={cx('bn-card', short && 'bn-card--short', working && 'bn-card--working')} data-testid="bottleneck-card" data-state="ready" data-form={short ? 'short' : 'whole'} data-low={auto || undefined} aria-busy={working || undefined}>
      {head}
      <div className="bn-card-line bn-card-whatif" data-part="whatIf">
        <span className="bn-card-grow bn-card-muted">{score.whatIf === null ? 'No what-if' : `What if: ${score.whatIf}`}</span>
        <span className="bn-card-steps">
          <IconButton size="sm" icon={<ChevronLeft />} label="The previous what-if" disabled={!canStep} onClick={() => whatIfActions().stepWhatIf(-1)} />
          <IconButton size="sm" icon={<ChevronRight />} label="The next what-if" disabled={!canStep} onClick={() => whatIfActions().stepWhatIf(1)} />
        </span>
      </div>
      <div className="bn-card-body">
        <div className="bn-card-verdict" data-part="verdict" data-tone={verdict.tone} style={{ borderInlineStartColor: TONE_COLORS[verdict.tone] }}>
          <p className="bn-card-say">{verdictText(verdict)}</p>
          {score.changed !== null && <p className="bn-card-changed">{score.changed}</p>}
        </div>
        {score.problems !== null && (
          <p className="bn-card-problems" data-part="problems">
            {score.problems}
          </p>
        )}
        {/* Something will not run: the button Simulate's card has there (T3.3, "Other states"). */}
        {toBuild !== undefined && (
          <div className="bn-card-buttons" data-part="offers">
            <Button size="sm" data-offer="build" shortcut={chords.build} onClick={() => offer('build')}>
              {toBuild.label}
            </Button>
          </div>
        )}
        {bottleneck.length > 0 && (
          <div className="bn-card-bottleneck" data-part="bottleneck">
            {bottleneck.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
        )}
        {!short && (
        <div className="bn-card-five" data-part="five">
          <ol className="bn-card-numbers" aria-label="The five">
            {HEADINGS.map((of) => (
              <li key={of}>
                <TextButton className="bn-card-number" aria-current={of === five.of ? 'step' : undefined} data-of={of} onClick={() => useBottleneck.getState().ask(of)}>
                  {of}
                </TextButton>
              </li>
            ))}
          </ol>
          <p className="bn-card-of">
            {five.of} of 5: {five.name}
          </p>
          <p className="bn-card-asks bn-card-muted">{five.asks}</p>
        </div>
        )}
        <div className="bn-card-hand" data-part="hand">
          {card.hand !== null && <p className="bn-card-handname">{card.hand.name}</p>}
          <div className="bn-card-buttons">
            {card.hand !== null && card.hand.button !== null && (
              <Button size="sm" variant="primary" className="bn-card-try" data-play={card.hand.play} shortcut={tryIt.chord} onClick={() => tryInHand()}>
                {card.hand.button}
              </Button>
            )}
            <span className="bn-card-grow" />
            {/* With nobody signed in it reads "Copy the question" and copies it (T5.2). */}
            <TextButton className="bn-card-ask" data-part="ask" onClick={() => askAgent(card.hand?.ask ?? suggestions[0])}>
              {askWords()}
            </TextButton>
          </div>
        </div>
        <dl className="bn-card-rows" data-part="rows">
          {rows.map((row) => (
            <Row key={row.id} row={row} short={short} />
          ))}
        </dl>
        {/*
          "More" on the card that is short by itself unfolds it for now; else it is the person's fold, which is
          remembered (the store tells the two apart). In the short form the model's line stands on this same line,
          so the short card is no taller for it; under the whole card it has its own, the card's last.
        */}
        <div className={cx('bn-card-fold', short && 'bn-card-model')} data-part={short ? 'model' : undefined}>
          {short && model}
          <TextButton className="bn-card-more" aria-expanded={!short} onClick={() => useBottleneck.getState().foldCard(!short)}>
            {short ? 'More' : 'Less'}
          </TextButton>
        </div>
        {!short && (
          <div className="bn-card-line bn-card-model" data-part="model">
            {model}
          </div>
        )}
      </div>
    </div>
  )
}
