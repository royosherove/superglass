import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { toast } from '../../../../commands/context'
import { factoryGraph, graphOfRun, useRun } from '../../../../factory'
import {
  CONFIRMED_BY_A_REAL_FILE,
  sayFigures,
  sayLeft,
  sayNoConnector,
  sayNoShape,
  sayOtherRuns,
  sayPlaced,
  sayRecordedWhole,
  WORDS,
} from '../../../../factory/traces'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { Button } from '../../../kit'
import { useGraphAsDrawn } from '../../../lineCard/graphAsDrawn'
import { runOr, useShellCommand } from '../../useShellCommand'
import { caseInHand } from '../reading'
import { useObserve } from '../store'
import { RUN_OPEN, RUN_OPEN_TITLE } from '../../traces/commands'
import { TraceName } from '../../traces/NamesTable'
import { takeDrops } from '../../traces/drop'
import { SAID } from '../../traces/marks'
import { askAgain, closeRecordedRun, MADE_UP_EXAMPLE, madeUpFits, onStage, openMadeUp, openRecordedRun } from '../../traces/open'
import { phaseLacks, sayPhaseLacks } from '../../traces/phaseLacks'
import { Said } from '../../traces/Said'
import { isBeside, saidOfSaved, showAgain, showOnly, useTraces } from '../../traces/store'
import { guessWords } from '../../traces/table'
import '../../traces/traces.css'

/**
 * What the block says while the recorded run in hand is not the run on the stage: set beside the scenario's own
 * run (a runtime that takes no record), or not shown (the person stopped comparing with it; another scenario was
 * taken in hand and the runtime let it go; the runtime could not read it on the drawing). On the stage it needs
 * no such sentence: the run that is read there is the recorded one.
 */
export const ON_THE_STAGE = 'The run on the stage is the scenario, simulated.'
export const SET_BESIDE = 'The recorded run is set beside it.'
export const NOT_SHOWN = 'The recorded run is not shown.'

/**
 * What the block says of a file that holds several runs while all of them are shown: how many there are. With
 * one of them shown alone the reader's `sayOtherRuns` says how many others the file holds.
 */
function sayRunsOfFile(runs: number): string {
  return `This file holds ${runs.toLocaleString('en-US')} runs.`
}

/** A list of the block shows this many rows before "Show all". */
const FOLD_PAST = 5

/**
 * The door (docs/traces.md): "Open a recorded run…" with its command's own availability, and for a person with
 * no file of their own "Try a made-up recorded run" while the open diagram is the example it fits; elsewhere one
 * line names that example. It stands in the tab and as the second button of Observe's empty states.
 */
export function TraceDoor() {
  // The drawing as the stage shows it decides whether the made-up run fits: looked at again when it changes or
  // another phase holds the stage (the runtime hands the same graph out until then).
  useDoc((s) => s.doc)
  useUI((s) => s.phaseHolds?.phase)
  const open = useShellCommand(RUN_OPEN)
  const graph = graphOfRun()
  const fits = useMemo(() => madeUpFits(graph), [graph])
  return (
    <>
      <span className="traces-door" data-testid="traces-door">
        <Button size="sm" disabled={open.registered && !open.enabled} onClick={() => runOr(RUN_OPEN, () => void openRecordedRun())}>
          {RUN_OPEN_TITLE}
        </Button>
        {fits && (
          <Button size="sm" variant="ghost" data-testid="traces-made-up" onClick={() => openMadeUp()}>
            Try a made-up recorded run
          </Button>
        )}
      </span>
      {!fits && (
        <p className="observe-panel__muted" data-testid="traces-made-up-where">
          A made-up recorded run fits the example “{MADE_UP_EXAMPLE}”.
        </p>
      )}
    </>
  )
}

function Folded<T>({ items, row, testid }: { items: readonly T[]; row: (item: T, index: number) => ReactNode; testid: string }) {
  const [all, setAll] = useState(false)
  const shown = all ? items : items.slice(0, FOLD_PAST)
  return (
    <>
      <ul className="traces-block__list" data-testid={testid}>
        {shown.map((item, index) => (
          <li key={index} className="traces-block__item">
            {row(item, index)}
          </li>
        ))}
      </ul>
      {items.length > FOLD_PAST && (
        <div className="observe-panel__actions">
          <Button size="sm" variant="ghost" onClick={() => setAll((on) => !on)}>
            {all ? 'Show fewer' : `Show all ${items.length.toLocaleString('en-US')}`}
          </Button>
        </div>
      )}
    </>
  )
}

/** "Copy this file's shape: field names only": what can be pasted to whoever builds a reader, with no value of the file in it. */
async function copyShape(shape: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(shape)
    toast("Copied the file's shape: field names only.", 'success')
  } catch {
    toast("The file's shape could not be copied: this browser does not let a page write to the clipboard.", 'error')
  }
}

/** The last file that was not read: the reader's sentence, kept under the button that opens a file, with the way to copy the file's shape. */
function NotRead() {
  const refused = useTraces((s) => s.refused)
  if (!refused) return null
  return (
    <>
      <p className="traces-block__refused" data-testid="traces-refused">
        {refused.say}
      </p>
      {refused.shape !== '' && (
        <div className="observe-panel__actions">
          <Button size="sm" variant="ghost" data-testid="traces-copy-shape" onClick={() => void copyShape(refused.shape)}>
            Copy this file’s shape: field names only
          </Button>
        </div>
      )}
    </>
  )
}

/**
 * A recorded run in Observe's tab (docs/traces.md). With none in hand: the door, what the last file that was not
 * read is, and that everything is read on this machine. With one in hand: when it was recorded, its file, its
 * figures, what was placed; then what has no shape (each row with "Place…"), what a rule that guesses placed
 * (a new step never opens the table: it is said here, with "Place…" to change it), the pairs of shapes with no
 * connector, and what was left out; then the table of names again, another file, and the way out. Every name of
 * the trace here is text in a `<bdi>`. `door: false`: with none in hand the buttons stand elsewhere (an empty
 * state has them), and only what was not read and where a file is read are said here.
 *
 * A recorded run that was opened from a run file saved from Superglass has no trace behind it: the lists are the
 * record's own, as they were when it was made, with no "Place…" and no table of names, and the block says how
 * many of its shapes the drawing no longer has.
 *
 * The shapes of a record are read on the whole drawing, which the record is placed on. While a phase is in hand
 * that does not have them all, one sentence under what was placed says how many it lacks and what to press.
 */
export function RecordedRun({ door = true }: { door?: boolean }) {
  const hand = useTraces((s) => s.inHand)
  const comparing = useRun((s) => s.comparing)
  const onTheStage = useRun((s) => s.run)
  const handed = useRun((s) => s.handed)
  // The piece of work in hand decides what "This piece of work alone" offers: looked at again when it changes.
  useRun((s) => s.followCase)
  useObserve((s) => s.revision)
  // The names of the shapes are the drawing's, as the stage draws them: said again when it changes.
  const doc = useDoc((s) => s.doc)
  const phase = useUI((s) => s.phaseHolds?.phase ?? null)
  const graph = useGraphAsDrawn()
  const record = hand?.run ?? null
  const lacks = useMemo(() => (record === null ? null : phaseLacks(record, doc, phase, { whole: factoryGraph(), inHand: graphOfRun() })), [record, doc, phase])
  const root = useRef<HTMLDivElement>(null)
  // A trace file let go anywhere on Observe's tab is opened as a recorded run: the tab is where a person aims.
  const none = hand === null
  useEffect(() => {
    const tab = root.current?.closest<HTMLElement>('[data-testid="observe-panel"]') ?? root.current
    return tab ? takeDrops(tab) : undefined
  }, [none])

  if (!hand) {
    return (
      <div ref={root} className="observe-panel__block traces-block" data-testid="traces-block" data-state="none">
        {door && <TraceDoor />}
        <NotRead />
        <p className="observe-panel__muted" data-testid="traces-here">
          {WORDS.here} {WORDS.agentNotTold}
        </p>
      </div>
    )
  }

  const { report, placing } = hand
  const facts = report.recorded
  const beside = isBeside(comparing)
  // The recorded run in hand is the run on the stage (docs/traces.md: it is Observe's, and on the stage while Observe is open).
  const staged = hand.run !== null && handed && onTheStage === hand.run
  // One run of a file that holds many: the piece of work in hand, by the trace it is in the whole record.
  const work = staged && hand.only === null && hand.file.traces > 1 ? caseInHand() : null
  const alone = work === null ? undefined : hand.runs.find((one) => one.item === work && one.id !== '')
  const noShape = placing.rows.filter((row) => row.shape === null).sort((a, b) => b.spans - a.spans)
  // What a rule that guesses placed and nobody has confirmed: a step by its service's name, a model by who serves it.
  const guessed = placing.rows.filter((row) => row.shape !== null && row.guess && row.more === undefined).sort((a, b) => b.spans - a.spans)
  const shapeName = (id: string | null): string => (id === null ? '' : graph.stations.get(id)?.label.trim()) || 'a shape with no name'
  // Of a record opened from a run file: what the drawing has lost of it since it was made.
  const lost = saidOfSaved(hand, graph)

  return (
    <div ref={root} className="observe-panel__block traces-block" data-testid="traces-block" data-state={staged ? 'stage' : beside ? 'beside' : 'in-hand'}>
      {facts.madeUp && <p data-testid="traces-made-up-says">{WORDS.madeUp}</p>}
      <p className="observe-panel__figures" data-testid="traces-when">
        {sayRecordedWhole(facts)}
      </p>
      <p data-testid="traces-file">
        <TraceName name={facts.file} />
      </p>
      <p className="observe-panel__figures" data-testid="traces-figures">
        {sayFigures(report)}
      </p>
      <p data-testid="traces-placed">{sayPlaced(facts, report.added)}</p>
      {lacks !== null && <p data-testid="traces-phase">{sayPhaseLacks(lacks)}</p>}
      {lost !== '' && <p data-testid="traces-still">{lost}</p>}
      {!staged && (
        <p className="observe-panel__muted" data-testid="traces-where">
          {ON_THE_STAGE} {!onStage() && beside ? SET_BESIDE : NOT_SHOWN}
        </p>
      )}
      {!staged && !beside && hand.run !== null && (
        <div className="observe-panel__actions">
          <Button size="sm" data-testid="traces-show" onClick={showAgain}>
            Show the recorded run
          </Button>
        </div>
      )}
      <p className="observe-panel__muted">{WORDS.utc}</p>
      <p className="observe-panel__muted">{WORDS.noWaits}</p>
      {!CONFIRMED_BY_A_REAL_FILE && <p className="observe-panel__muted">{WORDS.builtTo}</p>}
      {hand.only === null && hand.file.traces > 1 && (
        <p className="observe-panel__muted" data-testid="traces-runs">
          {sayRunsOfFile(hand.file.traces)}
        </p>
      )}
      {hand.only !== null && hand.file.traces > 1 && (
        <p className="observe-panel__muted" data-testid="traces-other-runs">
          {sayOtherRuns(hand.file.traces - 1)}
        </p>
      )}
      {(alone !== undefined || hand.only !== null) && (
        // One run of a file that holds many plays over the time it really took; the whole file comes back the same way.
        <div className="observe-panel__actions">
          {alone !== undefined && (
            <Button size="sm" data-testid="traces-alone" onClick={() => showOnly(alone.id)}>
              This piece of work alone
            </Button>
          )}
          {hand.only !== null && (
            <Button size="sm" data-testid="traces-all" onClick={() => showOnly(null)}>
              All {hand.file.traces.toLocaleString('en-US')} runs of the file
            </Button>
          )}
        </div>
      )}

      {noShape.length > 0 && (
        <>
          <p className="observe-panel__subhead">No shape</p>
          <Folded
            items={noShape}
            testid="traces-no-shape"
            row={(row) => (
              <>
                <span className="traces-block__say">
                  <Said text={sayNoShape(row, SAID)} />
                </span>
                {row.more === undefined && !hand.saved && (
                  <Button size="sm" variant="ghost" onClick={() => askAgain(row.key)}>
                    Place…
                  </Button>
                )}
              </>
            )}
          />
        </>
      )}
      {guessed.length > 0 && (
        <>
          <p className="observe-panel__subhead">Placed by a guess</p>
          <Folded
            items={guessed}
            testid="traces-guessed"
            row={(row) => (
              <>
                <span className="traces-block__say">
                  <Said text={guessWords(row, shapeName(row.shape), SAID)} />
                </span>
                {!hand.saved && (
                  <Button size="sm" variant="ghost" onClick={() => askAgain(row.key)}>
                    Place…
                  </Button>
                )}
              </>
            )}
          />
        </>
      )}
      {facts.noConnector.length > 0 && (
        <>
          <p className="observe-panel__subhead">No connector</p>
          <Folded items={facts.noConnector} testid="traces-no-connector" row={(pair) => <span className="traces-block__say">{sayNoConnector(pair, graph)}</span>} />
        </>
      )}
      {report.left.length > 0 && (
        <>
          <p className="observe-panel__subhead">Left out</p>
          <Folded items={report.left} testid="traces-left" row={(left) => <span className="traces-block__say">{sayLeft(left)}</span>} />
        </>
      )}

      <div className="traces-block__actions">
        {!hand.saved && (
          <Button size="sm" data-testid="traces-names" onClick={() => askAgain()}>
            Names of this trace…
          </Button>
        )}
        <Button size="sm" data-testid="traces-another" onClick={() => runOr(RUN_OPEN, () => void openRecordedRun())}>
          Open another…
        </Button>
        <Button size="sm" variant="ghost" data-testid="traces-close" onClick={closeRecordedRun}>
          Close the recorded run
        </Button>
      </div>
      <NotRead />
      <p className="observe-panel__muted" data-testid="traces-here">
        {WORDS.here} {WORDS.agentNotTold}
      </p>
    </div>
  )
}
