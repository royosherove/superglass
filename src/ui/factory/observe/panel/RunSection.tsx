import { useLayoutEffect, useMemo, useRef } from 'react'
import { commandUnavailable } from '../../../../commands/meta'
import { formatCount, openScenario, useRun } from '../../../../factory'
import type { RunPart } from '../../../../factory'
import { findingsOf } from '../../../../factory/findings'
import { sayRun } from '../../../../factory/observe'
import { hasLoad, isTour } from '../../../../model/factory'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { Button, EmptyState, Field, Segmented, StatusLine, Switch } from '../../../kit'
import { besideOnStage } from '../../besideOnStage'
import { RestsOnUsual } from '../../quietDrawing/RestsOnUsual'
import { ALL_THE_WORK, ONE_PIECE } from '../../shellWords'
import { runOr, useShellCommand } from '../../useShellCommand'
import { toggleCaptions } from '../actions'
import { CAPTIONS_TITLE } from '../commands'
import { reading } from '../reading'
import { useObserve } from '../store'
import { TraceName } from '../../traces/NamesTable'
import { useTraces } from '../../traces/store'
import { compareLines, expectations, nameFirst, recordedLines } from './facts'
import { RecordedRun, TraceDoor } from './RecordedRun'

/** What the record set aside by the last edit is called beside the run on the stage (docs/design/ai-factory-spec.md, 5.4). */
export const BEFORE_LAST_CHANGE = 'Before my last change'

/** That record in the tab's own sentence, "Compared with the run before my last change": the store's name is the card's, where it begins a line. */
const THE_RUN_BEFORE = 'the run before my last change'

/** What that record is called once another edit has been made: it is still beside the run, and it is two edits old or more. */
export const BEFORE_EARLIER_CHANGE = 'the run before an earlier change'

/** What a run worked out in light detail leaves out, in the one sentence every view says it with (5.3). */
export const LIGHT_DETAIL = 'Worked out without each call, so models and tools never run short here.'

/** Why "All the work" cannot be chosen for a scenario that sends its lead and nothing else. */
const ONE_HAS_NO_LOAD = 'This scenario sends one piece of work: it has no load'

/** And for a tour (2.3), which has no lead either: the strip says "A tour in 8 steps: nothing travels". The command says the same two. */
export const TOUR_HAS_NO_LOAD = 'This scenario is a tour: nothing travels, so it has no load'

/** True when the keyboard put the focus on a control (it shows its ring): a click leaves the keyboard with the stage. */
function byKeyboard(el: Element): boolean {
  try {
    return el.matches(':focus-visible')
  } catch {
    return true
  }
}

/**
 * "Reading": which part of the scenario the run on the stage is (2.3, 11.4), the lead or the load, and the way
 * to read the other. The load cannot be chosen, and is never shown as chosen, for a scenario that has none: the
 * option says why, in the words of its command, to the pointer; and a line under the control says the same in
 * the tab, for whoever is on the keyboard, which a greyed option does not take.
 */
function Reading() {
  const part = useRun((s) => s.part)
  const load = useShellCommand('observe.part.load')
  // The scenario in hand, and what it sends: drawn again when either changes.
  useDoc((s) => s.doc.factory)
  useUI((s) => s.scenarioId)
  const scenario = openScenario()
  const noLoad = !hasLoad(scenario)
  // Its command may have a reason of its own not to run: then the option is greyed as well, and says that reason.
  const off = noLoad || (load.registered && !load.enabled)
  // The option says its command's reason, which tells a tour (nothing travels) from a scenario that sends one piece
  // of work; where the command is not there to say it, the same two sentences.
  const why = !off ? undefined : (commandUnavailable('observe.part.load') ?? (isTour(scenario) ? TOUR_HAS_NO_LOAD : ONE_HAS_NO_LOAD))
  // The store may hold "the load" for a scenario that has none (it starts there): what is read then is the lead.
  const shown: RunPart = noLoad ? 'lead' : part
  // The reason as a sentence of the tab: the command's own words, ended as a sentence is.
  const said = why === undefined ? undefined : /[.!?]$/.test(why) ? why : `${why}.`

  return (
    <div data-testid="observe-reading" data-part={shown}>
      {/* Stacked: the two choices in whole words ("One piece of work", "All the work") need the tab's whole width at its narrowest. */}
      <Field label="Reading" stack hint={said === undefined ? undefined : <span data-testid="observe-reading-why">{said}</span>}>
        <Segmented<RunPart>
          size="sm"
          fill
          value={shown}
          options={[
            { value: 'lead', label: ONE_PIECE },
            { value: 'load', label: ALL_THE_WORK, disabled: off, title: why },
          ]}
          onChange={(next) => runOr(`observe.part.${next}`, () => useRun.getState().setPart(next))}
        />
      </Field>
    </div>
  )
}

/**
 * The tab's first section (docs/design/ai-factory-spec.md, 11.4): which part of the scenario is read, what the
 * run came to in one sentence, whether it is being worked out, the scenario's expectations, what the last edit
 * did with "Compare" (5.4), and, while the run is compared with another, the two runs' totals side by side.
 * Last, "Show captions of what happens" (11.6): the caption under the stage, which says the row the playhead is in while the
 * run plays.
 */
export function RunSection() {
  useObserve((s) => s.revision)
  const status = useRun((s) => s.status)
  const comparing = useRun((s) => s.comparing)
  const lastChange = useRun((s) => s.lastChange)
  const captions = useObserve((s) => s.captions)
  // The recorded run in hand (docs/traces.md): set beside the run on the stage, it is told apart by its own words.
  const recorded = useTraces((s) => s.inHand)
  const play = useShellCommand('run.toggle')
  const compare = useShellCommand('run.compare')
  const read = reading()
  const stopComparing = useRef<HTMLButtonElement>(null)
  /** "Compare" was pressed from the keyboard: the keyboard goes on to "Stop comparing", which takes its place. */
  const toStop = useRef(false)

  useLayoutEffect(() => {
    if (!toStop.current) return
    toStop.current = false
    stopComparing.current?.focus({ preventScroll: true })
  })

  // An expectation that is not met is said by the shared findings (10.5), of the whole run whatever is in hand:
  // the line under "Expectations" and the row of "Worth a look" are one sentence. Asked once for a reading.
  const notMet = useMemo(() => (read && (read.run.checks?.length ?? 0) > 0 ? findingsOf(read.run, read.graph, read.reader).filter((finding) => finding.code === 'notMet') : []), [read])

  if (!read) {
    if (status === 'working') return <StatusLine busy>Working the run out</StatusLine>
    return (
      <>
        <EmptyState
          title="No run to read yet"
          action={
            <>
              <Button size="sm" shortcut={play.chord} disabled={!play.enabled} onClick={() => runOr('run.toggle', () => useRun.getState().play())}>
                Play
              </Button>{' '}
              {!recorded && <TraceDoor />}
            </>
          }
        />
        <RecordedRun door={false} />
      </>
    )
  }

  const { run, graph } = read
  const say = sayRun(run, graph)
  // Of a recorded run the name of a piece of work is the trace's own (docs/traces.md): untrusted text, shown on
  // one line and in its own direction, and the sentence goes on after it. A simulated run's is said as it was.
  const named = run.source === 'recorded' ? nameFirst(say, (read.cases.find((one) => one.lead) ?? read.cases[0])?.name) : null
  const expects = expectations(run, graph, notMet)
  // The run set aside by the last edit is compared with already: "Compare" has done its work.
  const before = lastChange !== null && comparing !== null && comparing.what === 'run' && comparing.run === lastChange.before
  // A record in hand stays beside the run through the edits that follow (the store keeps it as it was given). Once
  // another edit has been made, the record this tab set there is no longer the one before the last change.
  const earlier = comparing !== null && comparing.what === 'run' && !before && comparing.name === BEFORE_LAST_CHANGE
  // The factory as drawn, or the other run by the name the store gives it: "No what-if", a what-if's or a kept
  // run's own. The record this tab set there is said as the sentence needs it: "the run before my last change".
  // The recorded run in hand, set beside: "the recorded run", and of a file that says no system wrote it "the made-up run".
  const beside = recorded !== null && recorded.run !== null && comparing !== null && comparing.run === recorded.run ? recorded.report.recorded : null
  const other = !comparing
    ? null
    : beside
      ? beside.madeUp
        ? 'the made-up run'
        : 'the recorded run'
      : comparing.what === 'asDrawn'
      ? 'the factory as drawn'
      : earlier
        ? BEFORE_EARLIER_CHANGE
        : comparing.what === 'run' && comparing.name === BEFORE_LAST_CHANGE
          ? THE_RUN_BEFORE
          : comparing.name.trim() || comparing.summary.name.trim() || 'another run'
  const column = !comparing ? '' : beside ? (beside.madeUp ? 'Made up' : 'Recorded') : comparing.what === 'asDrawn' ? 'As drawn' : comparing.what === 'kept' ? 'Kept' : before ? 'Before' : earlier ? 'Earlier' : 'The other'
  // Beside a run that ended too big, whichever of the two it is, no total is set: the block says why.
  const { apart } = besideOnStage(run, comparing)
  // A record that is being worked out has no totals before it is whole; a kept run always has its own.
  const totals = comparing && apart === null && (comparing.what === 'kept' || comparing.run !== null) ? compareLines(run.totals, comparing.summary.totals) : null
  // A recorded run's column never says "$0" of money the trace does not carry, and no wait a trace cannot say.
  const lines = totals !== null && beside && comparing ? recordedLines(totals, beside, comparing.summary.totals) : totals
  const onlyTotals = comparing !== null && comparing.what === 'kept' && comparing.run === null && comparing.summary.basis !== graph.basis

  return (
    <>
      {run.source === 'recorded' ? (
        <div data-testid="observe-run-source">
          <RecordedRun />
        </div>
      ) : (
        <Reading />
      )}
      <p className="observe-panel__figures" data-testid="observe-run-say">
        {named ? (
          <>
            <TraceName name={named.name} lead />
            {named.rest}
          </>
        ) : (
          say
        )}
      </p>
      {status === 'working' && <StatusLine busy>Working the run out</StatusLine>}
      {status === 'old' && <StatusLine busy>The factory has changed: working it out again</StatusLine>}
      {run.detail === 'light' && (
        <p className="observe-panel__muted" data-testid="observe-light">
          {LIGHT_DETAIL}
        </p>
      )}
      <RestsOnUsual run={run} className="observe-panel__muted" />
      {expects && (
        <div className="observe-panel__block" data-testid="observe-expectations">
          {'notChecked' in expects ? (
            <>
              <p className="observe-panel__figures">Expectations</p>
              <p className="observe-panel__muted">{expects.notChecked}</p>
            </>
          ) : (
            <>
              <p className="observe-panel__figures">
                Expectations: {formatCount(expects.met)} of {formatCount(expects.of)} met
              </p>
              {expects.unmet.length > 0 && (
                <ul className="observe-panel__list">
                  {expects.unmet.map((say, index) => (
                    <li key={index} className="observe-panel__muted">
                      {say}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}
      {lastChange && (
        // What the last edit did (5.4): it stays until the next edit, and the run it set aside can be compared with.
        <div className="observe-panel__block" data-testid="observe-last-change">
          <p className="observe-panel__figures">{lastChange.say}</p>
          {!before && (
            <div className="observe-panel__actions">
              <Button
                size="sm"
                onClick={(e) => {
                  toStop.current = byKeyboard(e.currentTarget)
                  useRun.getState().compare({ run: lastChange.before, name: BEFORE_LAST_CHANGE })
                }}
              >
                Compare
              </Button>
            </div>
          )}
        </div>
      )}
      {/* The recorded run in hand, while it is set beside the scenario's own run: what was placed and what has no shape come before the table of the two runs. */}
      {run.source !== 'recorded' && recorded && <RecordedRun />}
      {comparing && other !== null && (
        <div className="observe-panel__block" data-testid="observe-compare">
          <p>Compared with {other}</p>
          {onlyTotals && <p className="observe-panel__muted">Only the totals of this kept run remain: the factory has changed since.</p>}
          {apart !== null ? (
            <p className="observe-panel__muted" data-testid="observe-compare-apart">
              {apart}
            </p>
          ) : lines === null ? (
            <StatusLine busy>{comparing.what === 'asDrawn' ? 'Working out the factory as drawn' : 'Working out the other run'}</StatusLine>
          ) : lines.length === 0 ? (
            <p className="observe-panel__muted">The two runs have no total in common.</p>
          ) : (
            <table className="observe-panel__compare">
              <thead>
                <tr>
                  <th scope="col">
                    <span className="observe-panel__sr">Measure</span>
                  </th>
                  <th scope="col">This run</th>
                  <th scope="col">{column}</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line) => (
                  <tr key={line.measure}>
                    <th scope="row">{line.name}</th>
                    <td>{line.here}</td>
                    <td>{line.there}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div className="observe-panel__actions">
            <Button ref={stopComparing} size="sm" variant="ghost" shortcut={compare.chord} onClick={() => useRun.getState().compare(null)}>
              Stop comparing
            </Button>
          </div>
        </div>
      )}
      {/* The door to a recorded run, while none is in hand. */}
      {run.source !== 'recorded' && !recorded && <RecordedRun />}
      <div data-testid="observe-captions">
        <Switch checked={captions} label={CAPTIONS_TITLE} onChange={() => runOr('observe.captions', toggleCaptions)} />
      </div>
    </>
  )
}
