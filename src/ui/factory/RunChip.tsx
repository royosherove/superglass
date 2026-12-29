import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { commandHint } from '../../commands/meta'
import { runCommand } from '../../commands/registry'
import { chipWaits, chipWords, graphOfRun, openScenario, SEND_STREAM_COMMAND, useRun } from '../../factory'
import type { ChipWords } from '../../factory'
import { saysNoWork } from '../../model/saysNoWork'
import { flowsWouldPlay } from '../../sim/playsAlone'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { Button, Spinner, Tooltip } from '../kit'
import { chipButton, whatIfName } from './readout'
import type { ChipButton } from './readout'
import { openFinding } from './shell'
import { chipOfRecorded } from './traces/told'
import { useShellCommand } from './useShellCommand'
import { whatIfActions } from './whatIfActions'
import './runChip.css'

/**
 * For how long after an edit the chip says what the edit did (docs/design/ai-factory-spec.md, 2.5 and 5.4), in
 * milliseconds. `chipWords` keeps no clock: it is asked once more when this long has passed.
 */
const SAYS_CHANGE_FOR = 6000

/**
 * The run chip at the right end of the strip (docs/design/ai-factory-spec.md, 2.5). It draws what `chipWords`
 * (src/factory/words) writes from what the store holds, and decides nothing: what stands before the headline
 * ("What if: A second reviewer"), the headline or the row for no run in its tone, what stands after it in muted
 * ink ("3 worth fixing"), the spinner while the run is being worked out. Before the first run, where nothing is
 * wrong, there is no headline and no span for one.
 *
 * Where there is something to fix, the words that say so are a button: a press opens Build's dock on the first
 * finding of that level (`openFinding`), from any view.
 *
 * After the headline of a run of the lead, what the lead waited for (ai-factory-toc.md, T2.6): how much of its
 * time, or, where nothing held it, what the whole stream does there, and the button that plays the whole stream
 * (`StreamButton`). The words and the button's label are `chipWords`' too.
 *
 * It asks again when the run, its status, the document (the graph, the scenario in hand and whether the drawing
 * says how work runs are read from it), the scenario in hand, the part, the advice, the what-if, the load's
 * bottleneck, the phase in hand or the last change is another one, when other shapes are shown (a connector that carries data may
 * leave the stage with them), and once more when the six seconds after an edit are over.
 */
export function RunChip() {
  const doc = useDoc((s) => s.doc)
  useUI((s) => s.scenarioId)
  const run = useRun((s) => s.run)
  const status = useRun((s) => s.status)
  const part = useRun((s) => s.part)
  const advice = useRun((s) => s.advice)
  const whatIf = useRun((s) => s.whatIf)
  const alone = useRun((s) => s.alone)
  const lastChange = useRun((s) => s.lastChange)
  // What the lead waited for is read from the record on the stage and, for the stream, from the load's bottleneck.
  useRun((s) => s.constraint)
  // Whether a dot would travel turns on the drawing, read above, and on the shapes that are shown.
  useUI((s) => s.shownNodeIds)
  // A phase may give the shape that the lead waited for another name, and leave the run as it is.
  useUI((s) => s.phaseHolds?.phase)
  const now = useChipClock()

  const scenario = openScenario()
  const words = chipWords({
    run,
    status,
    graph: graphOfRun(),
    scenario,
    part,
    advice,
    whatIf: whatIfName(scenario, whatIf),
    alone,
    lastChange,
    now,
    // What the lead waited for (T2.6), as the runtime reads it: nothing unless a whole run of the lead is on the stage.
    ...chipWaits(),
    // A recorded run on the stage says "Recorded …" before its own headline (the owner's feature "traces"): null for every run the engine worked out.
    recorded: chipOfRecorded(run, graphOfRun()),
    saysWork: !saysNoWork(doc),
    flowsWouldPlay: flowsWouldPlay(),
  })
  const button = chipButton(words, advice, run !== null && status !== 'none')

  return (
    <div className="factory-chip" data-testid="run-chip" data-status={status}>
      {words.before !== '' && (
        <span className="factory-chip__before" data-testid="run-chip-before">
          {words.before}
        </span>
      )}
      {(words.busy || words.text !== '') && (
        <span className="factory-chip__run">
          {words.busy && <Spinner size="sm" label="Working it out" />}
          <ChipPart className="factory-chip__text" testid="run-chip-headline" tone={words.tone} button={button?.part === 'text' ? button : null}>
            {words.text}
          </ChipPart>
        </span>
      )}
      {words.waits !== undefined && (
        <Tooltip content={words.waits} side="bottom">
          <span className="factory-chip__waits" data-testid="run-chip-waits">
            {words.waits}
          </span>
        </Tooltip>
      )}
      {words.button !== undefined && <StreamButton button={words.button} />}
      {words.after !== '' && (
        <ChipPart className="factory-chip__after" testid="run-chip-after" button={button?.part === 'after' ? button : null}>
          {words.after}
        </ChipPart>
      )}
    </div>
  )
}

/**
 * The button that ends the line of what the lead waited for (T2.6): "Play all the work from the start" runs its command
 * (`factory.stream`: it opens Bottleneck with the load at its start, playing), and is drawn only while that
 * command can run, so that the strip never offers a view that is not on it yet. With no load in the scenario
 * the label is Simulate's "Keep work arriving for the whole run": that command is Simulate's own and runs only in its view, so the
 * button does what it does through the shell's shared action, from whichever view is open.
 */
function StreamButton({ button }: { button: NonNullable<ChipWords['button']> }) {
  const command = useShellCommand(button.command)
  const sends = button.command === SEND_STREAM_COMMAND
  if (!sends && !(command.registered && command.enabled)) return null
  return (
    <Tooltip content={commandHint(button.command) ?? ''} shortcut={command.chord} side="bottom">
      <Button
        size="sm"
        className="factory-chip__stream"
        data-testid="run-chip-stream"
        data-command={button.command}
        onClick={() => (sends ? whatIfActions().sendStream() : runCommand(button.command))}
      >
        {button.label}
      </Button>
    </Tooltip>
  )
}

/**
 * One part of the chip's words: plain words, or, where they say there is something to fix, a button that opens
 * Build's dock on the finding.
 */
function ChipPart({
  className,
  testid,
  tone,
  button,
  children,
}: {
  className: string
  testid: string
  tone?: string
  button: ChipButton | null
  children: ReactNode
}) {
  if (!button) {
    return (
      <span className={className} data-testid={testid} data-tone={tone}>
        {children}
      </span>
    )
  }
  return (
    <Tooltip content="See it in Build" side="bottom">
      <Button
        size="sm"
        variant="ghost"
        className={`${className} factory-chip__fix`}
        data-testid={testid}
        data-tone={tone}
        data-level={button.level}
        data-finding={button.finding}
        onClick={() => openFinding(button.finding)}
      >
        {children}
      </Button>
    </Tooltip>
  )
}

/**
 * The moment the chip is drawn for, as `Date.now()` gives it. The clock is looked at when the chip appears, when
 * the last change is another one, and once more when its six seconds are over: the chip is drawn again then,
 * with nothing in the stores having changed.
 */
function useChipClock(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    let timer = 0
    /** Waits out what is left of the six seconds of the last change, when any is. */
    const wait = () => {
      window.clearTimeout(timer)
      const change = useRun.getState().lastChange
      const left = change ? change.at + SAYS_CHANGE_FOR - Date.now() : 0
      // A timer may ring a moment early by the clock the words are written from: it then waits out the rest.
      if (left > 0) timer = window.setTimeout(look, left)
    }
    const look = () => {
      setNow(Date.now())
      wait()
    }
    const stop = useRun.subscribe((state, before) => {
      if (state.lastChange !== before.lastChange) look()
    })
    // A change that was there before the chip was: its six seconds may be running.
    wait()
    return () => {
      stop()
      window.clearTimeout(timer)
    }
  }, [])
  return now
}
