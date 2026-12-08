import type { CSSProperties } from 'react'
import type { TraceRow } from '../../../../factory/observe'
import { workKind } from '../../../../model/factory'
import { showProperties as keyboardToProperties } from '../../../../scene/overlay/showProperties'
import { useUI } from '../../../../store/uiStore'
import { Button } from '../../../kit'
import { useShellCommand } from '../../useShellCommand'
import { showOnDiagram, showProperties } from '../actions'
import { reading, traceOfCase } from '../reading'
import { useObserve } from '../store'
import { TraceName } from '../../traces/NamesTable'
import { useTraces } from '../../traces/store'
import { barParts, rowFacts, rowHeading, tookWords } from './facts'
import { Facts } from './LookTable'
import { Summary } from './Summary'

/** What each stretch of a bar is, for the key under it. */
const STRETCHES: Record<TraceRow['segments'][number]['kind'], string> = { work: 'working', out: 'a call out', wait: 'in line', hold: 'held' }
const STRETCH_ORDER: ReadonlyArray<TraceRow['segments'][number]['kind']> = ['work', 'out', 'wait', 'hold']

/** For so long a "Show its properties" pressed from the keyboard waits for Design to be shown, in milliseconds: its shape's diagram may have to be opened first. */
const DESIGN_WAIT = 5000

/** True when the keyboard put the focus on a control (it shows its ring): a click leaves the keyboard with the stage. */
function byKeyboard(el: Element): boolean {
  try {
    return el.matches(':focus-visible')
  } catch {
    return true
  }
}

/**
 * "Show its properties" pressed from the keyboard. The button goes with the tab when Design is shown, and a
 * control that had the keyboard does not drop it (docs/ui-kit.md, section 2, rule 2: only Esc gives it back to
 * the stage): the keyboard goes on to the properties that were asked for, where "Show its properties" of a
 * shape's menu puts it (the first row of "In a run", else the first control of the properties). Design is shown
 * at once for a shape of the diagram on the stage, and once its diagram is open for a shape of another.
 */
function propertiesFromKeyboard(): void {
  showProperties()
  if (useUI.getState().sidePanel === 'design') {
    keyboardToProperties()
    return
  }
  const stop = useUI.subscribe((state) => {
    if (state.sidePanel !== 'design') return
    stop()
    keyboardToProperties()
  })
  window.setTimeout(stop, DESIGN_WAIT)
}

/**
 * A picked row in the tab's third section (docs/design/ai-factory-observe.md, 3.5 b): its title, its standard
 * name, the piece of work and when it began, its bar again, alone and full width, then its facts and what can
 * be done with it. For the piece of work's own row: its Summary.
 */
export function RowDetail({ row }: { row: TraceRow }) {
  useObserve((s) => s.revision)
  const show = useShellCommand('observe.show')
  const properties = useShellCommand('observe.properties')
  // The recorded run in hand (docs/traces.md): while it is the run that is read, a row says the trace's own name.
  const recorded = useTraces((s) => s.inHand)
  const read = reading()
  const trace = traceOfCase(row.case)

  if (row.type === 'work') return <Summary caseId={row.case} />
  if (!read || !trace) return null

  const heading = rowHeading(row, trace, read, recorded !== null && recorded.run === read.run ? recorded.report.said : undefined)
  // Of a recorded run the name of the piece of work is the trace's own too: text on one line, in its own
  // direction, before ", lap 1". The heading's line begins with the name the list has.
  const workName = read.run.source === 'recorded' ? read.say.workName(row.case) : ''
  const ownWork = workName !== '' && heading.work.startsWith(workName)
  const parts = barParts(row)
  const kinds = STRETCH_ORDER.filter((kind) => parts.some((part) => part.kind === kind))
  const ink = { '--observe-kind': workKind(read.doc, row.kind).color } as CSSProperties

  return (
    <div className="observe-panel__block" data-testid="observe-row-detail" data-row={row.id}>
      <div className="observe-panel__heading">
        <p className="observe-panel__title">{heading.title}</p>
        {heading.name !== '' && (
          <p className="observe-panel__muted" data-testid="observe-row-name">
            {heading.own ? <TraceName name={heading.name} /> : heading.name}
          </p>
        )}
        <p className={ownWork ? 'traces-named' : undefined} data-testid="observe-row-work">
          {ownWork ? (
            <>
              <TraceName name={workName} />
              <span>{heading.work.slice(workName.length)}</span>
            </>
          ) : (
            heading.work
          )}
        </p>
        <p className="observe-panel__figures">{heading.began}</p>
      </div>
      <div className="observe-panel__bar" role="img" aria-label={`Its time: ${tookWords(row, read.run)}`} style={ink}>
        {parts.length === 0 ? (
          <span className="observe-panel__bar-mark" />
        ) : (
          parts.map((part, index) => (
            <span
              key={index}
              className="observe-panel__bar-part"
              data-kind={part.kind}
              style={{ left: `${part.from * 100}%`, width: `${part.width * 100}%` }}
            />
          ))
        )}
      </div>
      {kinds.length > 1 && (
        <p className="observe-panel__key" style={ink} aria-hidden="true">
          {kinds.map((kind) => (
            <span key={kind}>
              <i className="observe-panel__bar-part" data-kind={kind} />
              {STRETCHES[kind]}
            </span>
          ))}
        </p>
      )}
      <Facts facts={rowFacts(row, trace, read)} />
      <div className="observe-panel__actions">
        <Button
          size="sm"
          shortcut={properties.chord}
          disabled={row.station === null}
          onClick={(e) => (byKeyboard(e.currentTarget) ? propertiesFromKeyboard() : showProperties())}
        >
          Show its properties
        </Button>
        <Button size="sm" shortcut={show.chord} onClick={() => void showOnDiagram()}>
          Show on the diagram
        </Button>
      </div>
    </div>
  )
}
