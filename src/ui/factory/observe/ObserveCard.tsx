import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { stagePicture, stageScope, useRun } from '../../../factory'
import type { RunState } from '../../../factory'
import { LOOKS } from '../../../factory/observe'
import { workKind } from '../../../model/factory'
import { IconButton, Kbd } from '../../kit'
import { besideOnStage } from '../besideOnStage'
import { runOr, useShellCommand } from '../useShellCommand'
import { allWork, stepWork } from './actions'
import { aheadInLine, cardForAll, cardForWork, comparedName, longestLineNow, waitCauseAt } from './card'
import type { CardModel, ComparedRun } from './card'
import { BEFORE_EARLIER_CHANGE, BEFORE_LAST_CHANGE } from './panel/RunSection'
import { caseInHand, lookContext, reading, traceInHand } from './reading'
import { useObserve } from './store'
import type { Look } from './store'
import { costUnknown, notKnownOf, recordedBand } from '../traces/told'
import './observe.css'
import '../traces/traces.css'

/**
 * The Observe view's card on the stage (docs/design/ai-factory-spec.md, 11.6): the meter. For the piece of work
 * in hand it says its name, where it is or how it ended, what it has come to and where its time went; for all
 * work, how many started and ended, what was spent and, on its last line, the run it is compared with, else what
 * the look in use has counted, else where the longest line is now, a line inside a closed shape included. While
 * the run is compared with another the card for a piece of work says what that run was too, on a line of its
 * own. Everything on it but the run compared with is up to the playhead as `useRun` publishes it, so it counts
 * up while a run plays.
 */

/** The tab's two names for the record an edit set aside: the card calls that record what the tab calls it. */
const SET_ASIDE = { last: BEFORE_LAST_CHANGE, earlier: BEFORE_EARLIER_CHANGE }

/**
 * What the card says now: what card.ts makes of what the view has read, the colour of the kind of work in hand,
 * and for all work the whole sentence of the look in use (the tooltip of its count).
 */
function cardNow(
  look: Look,
  time: number,
  comparing: RunState['comparing'],
  lastChange: RunState['lastChange'],
): { model: CardModel; color: string | null; says: string | null } | null {
  const read = reading()
  if (!read) return null
  // The run this one is compared with, by the name the tab gives it: both cards say what it was, whole. Not
  // beside a run that ended too big, whichever of the two it is.
  const beside = besideOnStage(read.run, comparing, comparing ? comparedName(comparing, lastChange?.before ?? null, SET_ASIDE) : null).compared
  const compared: ComparedRun | null = beside === null ? null : { name: beside.name, totals: beside.totals }
  const caseId = caseInHand()
  // What the card says of a piece of work is the engine's account of it; its strip is its main line, as the dock draws it.
  const work = caseId === null ? undefined : read.reader.cases().find((one) => one.case === caseId)
  const line = caseId === null ? undefined : read.work.find((row) => row.case === caseId)
  if (work && line) {
    const model = cardForWork({
      work,
      segments: line.segments,
      trace: traceInHand(),
      spans: read.reader.caseOf(work.case).spans,
      graph: read.graph,
      run: read.run,
      time,
      count: read.work.length,
      // Its place in a line is the reader's, asked only while it stands in one.
      aheadAt: (station) => aheadInLine(read.reader, read.graph, work.case, station, time),
      // What it waits for is the one reader's of what work waits for, asked only while it stands still.
      cause: () => waitCauseAt(read.reader, read.graph, read.run, work.case, time),
      compared,
      // A recorded run says what its trace does not carry, after its time and whatever figure it has: never "$0".
      notKnown: notKnownOf(read.run),
      notThere: read.notThere,
    })
    return { model, color: workKind(read.doc, work.endedAs).color, says: null }
  }
  // The picture on the stage is of the diagram that is open; without one, the reader's is of the main diagram.
  const onStage = stagePicture()
  const frame = onStage ?? read.reader.frameAt({ at: 'time', time, glide: 0 })
  // A run of the open diagram alone (the core's I7) names its shapes from that diagram down.
  const scope = onStage && !useRun.getState().alone ? stageScope() : ''
  const ctx = look === 'all' ? null : lookContext()
  const table = ctx ? LOOKS[look].table(ctx) : null
  const count = table?.count ?? null
  // The longest line of that picture and of the diagrams inside its shapes: a closed shape hides no line. It is
  // looked for only when the last line is its to say: the reader draws a picture for every shape with work inside.
  const taken = compared !== null || (count !== null && count.trim() !== '')
  const longest = taken ? null : longestLineNow(read.reader, read.graph, time, frame, scope)
  return {
    model: cardForAll({
      run: read.run,
      time,
      counts: frame.counts,
      line: longest ? { name: longest.name, waiting: longest.waiting } : null,
      look: count === null ? null : { name: LOOKS[look].name, count },
      compared,
      // The money line of a recorded run whose trace carries no cost says so, in place of "Nothing spent so far".
      notKnown: costUnknown(read.run) ? notKnownOf(read.run) : undefined,
    }),
    color: null,
    says: table?.say ?? null,
  }
}

export function ObserveCard() {
  // What the view reads of the run has changed: draw again.
  useObserve((s) => s.revision)
  const look = useObserve((s) => s.look)
  const run = useRun((s) => s.run)
  const time = useRun((s) => s.time)
  const comparing = useRun((s) => s.comparing)
  // The next edit makes the record it is compared with an older one: its name on the card follows.
  const lastChange = useRun((s) => s.lastChange)
  useRun((s) => s.followCase)
  const play = useShellCommand('run.toggle')

  let now: ReturnType<typeof cardNow> = null
  let unread = false
  try {
    now = run ? cardNow(look, time, comparing, lastChange) : null
  } catch {
    // A run that cannot be read at this moment (it is being worked out again): the card says so and nothing else.
    unread = true
  }

  if (!now) {
    return (
      <div className="observe-card" data-testid="observe-card" data-scope="none">
        <p className="observe-card__title">{unread ? 'This run cannot be read yet' : 'No run yet'}</p>
        {!unread && (
          <p className="observe-card__line">
            Play the scenario to make one{play.chord ? <Kbd chord={play.chord} className="observe-card__kbd" /> : null}
          </p>
        )}
      </div>
    )
  }

  const { model, color, says } = now
  // A recorded run is told apart on the stage whatever is closed (docs/traces.md): the card's first line says when
  // it was recorded, above everything the card says of any run.
  const band = recordedBand(run)
  const recorded =
    band === null ? null : (
      <p className="observe-card__line traces-card-line" data-testid="observe-card-recorded" title={band}>
        {band}
      </p>
    )
  if (model.kind === 'all') {
    return (
      <div className="observe-card" data-testid="observe-card" data-scope="all">
        {recorded}
        <p className="observe-card__title">{model.title}</p>
        <p className="observe-card__line">{model.counts}</p>
        <p className="observe-card__line">{model.money}</p>
        {model.last !== null && (
          <p
            className="observe-card__line observe-card__line--long"
            data-testid="observe-card-last"
            data-says={model.last.says}
            title={model.last.says === 'look' ? (says ?? model.last.text) : model.last.text}
          >
            {model.last.text}
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="observe-card" data-testid="observe-card" data-scope="one" data-case={model.case}>
      {recorded}
      <div className="observe-card__head">
        {model.steps && (
          <CardButton command="observe.work.previous" icon={<ChevronLeft />} label="Previous piece of work" otherwise={() => stepWork(-1)} />
        )}
        <p className="observe-card__title" title={model.name}>
          {/* Of a recorded run the name of a piece of work is the trace's own: untrusted text, in its own direction. */}
          {band !== null ? <bdi>{model.name}</bdi> : model.name}
        </p>
        {model.steps && (
          <>
            <CardButton command="observe.work.next" icon={<ChevronRight />} label="Next piece of work" otherwise={() => stepWork(1)} />
            <CardButton command="observe.allWork" icon={<X />} label="Stop following: back to all work" otherwise={() => allWork()} />
          </>
        )}
      </div>
      <p className="observe-card__line observe-card__line--long" data-testid="observe-card-where" title={model.where}>
        {model.where}
      </p>
      <p className="observe-card__line">{model.sums}</p>
      {(model.strip.length > 0 || model.share !== null) && (
        <div className="observe-card__line observe-card__time">
          <span
            className="observe-card__strip"
            role="img"
            aria-label="Its time so far: worked on solid, in line hatched, held dotted"
            style={color ? ({ '--observe-kind': color } as CSSProperties) : undefined}
          >
            {model.strip.map((stretch, index) => (
              <span
                key={index}
                className="observe-card__stretch"
                data-kind={stretch.kind}
                style={{ left: `${stretch.from * 100}%`, width: `${Math.max(0, stretch.to - stretch.from) * 100}%` }}
              />
            ))}
          </span>
          {model.share !== null && (
            <span className="observe-card__share" data-testid="observe-card-share" title={model.shareOf ?? undefined}>
              {model.share}
            </span>
          )}
        </div>
      )}
      {model.compared !== null && (
        <p className="observe-card__line observe-card__line--long" data-testid="observe-card-compared" title={model.compared}>
          {model.compared}
        </p>
      )}
    </div>
  )
}

/** A small button of the card: it runs its command, shows the command's chord and greys out while the command is off. */
function CardButton({ command, icon, label, otherwise }: { command: string; icon: ReactNode; label: string; otherwise: () => void }) {
  const state = useShellCommand(command)
  return (
    <IconButton
      size="sm"
      icon={icon}
      label={label}
      shortcut={state.chord}
      disabled={!state.enabled}
      data-command={command}
      onClick={() => runOr(command, otherwise)}
    />
  )
}
