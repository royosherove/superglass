import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, ListCollapse, Maximize2, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { LOOKS, workRowId } from '../../../../factory/observe'
import { useUI } from '../../../../store/uiStore'
import { Button, IconButton, Segmented, Select, Toolbar, ToolbarGroup, Tooltip } from '../../../kit'
import type { SelectOption } from '../../../kit'
import { HIDE_DOCK } from '../../shellWords'
import { runOr, useShellCommand } from '../../useShellCommand'
import { allWork, pick, setBars, setLook, setOrder, stepWork, toggleFold } from '../actions'
import { highlighting, STOP_HIGHLIGHTING } from '../lookWords'
import type { Listing, Reading } from '../reading'
import { useObserve } from '../store'
import type { BarsShow, WorkOrder } from '../store'
import { COST_NOT_KNOWN, costUnknown, recordedBand } from '../../traces/told'
import '../../traces/traces.css'
import { zoomFit } from './zoom'

/** The rows that are at the shape or the connector selected on the stage, and what the toolbar says of them. */
export interface RowsAt {
  /** "2 rows at Long-term memory". */
  say: string
  /** What its two buttons are called: "Long-term memory". */
  name: string
  /** How many there are. */
  count: number
  /** Picks the one before or after the picked row, going round. */
  step: (by: 1 | -1) => void
}

export interface DockToolbarProps {
  /** What is listed; null when there is no run. */
  list: Listing | null
  read: Reading | null
  /** The piece of work whose trace is open; null in the list of all work. */
  inHand: number | null
  at: RowsAt | null
  /** The dock is 1,100 px wide or more (where the Tokens column comes in): there is room for "Bars show". */
  wide: boolean
}

/** The three orders of the list of all work (docs/design/ai-factory-spec.md, 11.3), as the toolbar offers them. */
const ORDERS: ReadonlyArray<{ value: WorkOrder; label: string; command: string }> = [
  { value: 'failures', label: 'Failures first', command: 'observe.order.failures' },
  { value: 'slowest', label: 'Slowest first', command: 'observe.order.slowest' },
  { value: 'costliest', label: 'Costliest first', command: 'observe.order.costliest' },
]

/**
 * The top row of the Trace dock, 32 px (docs/design/ai-factory-spec.md, 11.3, as drawn in 11.2): the toolbar and,
 * from 1,100 px of dock, "Bars show".
 *
 * The toolbar, left: where you are, "All work" or "All work › {the piece of work}" with previous and next; the
 * look that is on; the rows at what is selected on the stage, with previous and next. Right: the order of the
 * list, "Fold repeated calls", "Fit" while the bars are zoomed, and the close button. One kit `Toolbar`: one Tab
 * stop, and the arrow keys go from control to control and change nothing. Every control runs its command and
 * shows that command's chord.
 *
 * "Bars show" (Time, Cost) is beyond the specification and stands outside the `Toolbar`, a Tab stop of its own
 * after it: a kit `Segmented` chooses as its arrows move, as a pair of radio buttons
 * does, and inside a toolbar the arrows that walk the bar would choose "Cost" in passing. On the screen it keeps
 * its place before the order of the list: the row is a grid whose columns the toolbar shares, and "Bars show"
 * lies in the column the toolbar leaves empty (dock.css).
 */
export function DockToolbar({ list, read, inHand, at, wide }: DockToolbarProps) {
  const look = useObserve((s) => s.look)
  const bars = useObserve((s) => s.bars)
  const fold = useObserve((s) => s.fold)
  const zoomed = useObserve((s) => s.zoom !== 1 || s.offset !== 0)

  const all = useShellCommand('observe.allWork')
  const everything = useShellCommand('observe.look.all')
  const nextBars = useShellCommand('observe.bars.next')
  const barsTime = useShellCommand('observe.bars.time')
  const barsCost = useShellCommand('observe.bars.cost')
  const close = useShellCommand('factory.dock')
  const lookInfo = look === 'all' ? undefined : LOOKS[look]

  // What the toolbar says of a piece of work is what the engine's list says of it.
  const work = inHand === null ? undefined : read?.cases.find((candidate) => candidate.case === inHand)
  const several = (read?.cases.length ?? 0) > 1
  // A recorded run is told apart at a glance, whatever is folded (docs/traces.md): "Recorded 21 Nov, 14:02 UTC".
  const band = recordedBand(read?.run)
  // Its trace may carry no cost: the bars cannot show one, and the option says why.
  const noCost = costUnknown(read?.run)

  return (
    <div className="observe-dock__top" data-observe-top="">
      <Toolbar flat aria-label="Trace" className="observe-dock__toolbar" data-observe-toolbar="">
        <div className="observe-dock__left">
          {band !== null && (
            <span className="traces-band" data-testid="observe-recorded-band" title={band}>
              {band}
            </span>
          )}
          <ToolbarGroup aria-label="Where you are" className="observe-dock__where">
            {(several || !work) && (
              <Button
                size="sm"
                variant="ghost"
                className="observe-dock__crumb"
                shortcut={all.chord}
                // In the list it says where you are and has nothing to do; with one piece of work there is no list.
                disabled={!list || (work !== undefined && !all.enabled)}
                aria-current={work ? undefined : 'page'}
                data-command="observe.allWork"
                onClick={() => (work ? runOr('observe.allWork', () => allWork()) : undefined)}
              >
                All work
              </Button>
            )}
            {work && (
              <>
                {several && (
                  <span className="observe-dock__sep" aria-hidden="true">
                    ›
                  </span>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  className="observe-dock__crumb"
                  aria-current="page"
                  data-observe-work={work.case}
                  onClick={() => pick({ case: work.case, row: workRowId(work.case) })}
                >
                  {/* Of a recorded run the name of a piece of work is the trace's own: untrusted text, in its own direction. */}
                  {band !== null ? <bdi>{work.name}</bdi> : work.name}
                </Button>
                {several && (
                  <>
                    <StepButton command="observe.work.previous" icon={<ChevronLeft />} label="Previous piece of work" otherwise={() => stepWork(-1)} />
                    <StepButton command="observe.work.next" icon={<ChevronRight />} label="Next piece of work" otherwise={() => stepWork(1)} />
                  </>
                )}
              </>
            )}
          </ToolbarGroup>

          {lookInfo && (
            <ToolbarGroup aria-label="What is highlighted">
              <Tooltip content={STOP_HIGHLIGHTING}>
                <Button
                  size="sm"
                  className="observe-dock__look"
                  shortcut={everything.chord}
                  disabled={!everything.enabled}
                  data-command="observe.look.all"
                  onClick={() => runOr('observe.look.all', () => setLook('all'))}
                >
                  {highlighting(lookInfo.name)}
                </Button>
              </Tooltip>
            </ToolbarGroup>
          )}

          {at && (
            <ToolbarGroup aria-label="Rows at what is selected on the diagram" className="observe-dock__at">
              <span className="observe-dock__words" data-observe-at="">
                {at.say}
              </span>
              <IconButton size="sm" icon={<ChevronUp />} label={`Previous at ${at.name}`} disabled={at.count === 0} onClick={() => at.step(-1)} />
              <IconButton size="sm" icon={<ChevronDown />} label={`Next at ${at.name}`} disabled={at.count === 0} onClick={() => at.step(1)} />
            </ToolbarGroup>
          )}
        </div>

        <ToolbarGroup aria-label="The list" className="observe-dock__tools">
          <Order several={several} />
          <ToggleButton command="observe.fold" icon={<ListCollapse />} label="Fold repeated calls" active={fold} otherwise={() => toggleFold()} />
          {zoomed && <StepButton command="observe.zoomFit" icon={<Maximize2 />} label="Fit the bars" otherwise={() => zoomFit()} />}
          <IconButton
            size="sm"
            icon={<X />}
            label={HIDE_DOCK}
            shortcut={close.chord}
            disabled={!close.enabled}
            data-command="factory.dock"
            onClick={() => runOr('factory.dock', () => useUI.getState().setDock({ open: false }))}
          />
        </ToolbarGroup>
      </Toolbar>

      {wide && (
        <div className="observe-dock__bars-show" data-observe-bars-show="">
          <span className="observe-dock__words observe-dock__words--label" aria-hidden="true">
            Bars show
          </span>
          <Segmented<BarsShow>
            size="sm"
            aria-label="Bars show"
            value={bars}
            disabled={!barsTime.enabled && !barsCost.enabled}
            options={[
              { value: 'time', label: 'Time', title: 'Bars show time', shortcut: nextBars.chord, disabled: !barsTime.enabled },
              { value: 'cost', label: 'Cost', title: noCost ? COST_NOT_KNOWN : 'Bars show cost', shortcut: nextBars.chord, disabled: noCost || !barsCost.enabled },
            ]}
            onChange={(next) => runOr(`observe.bars.${next}`, () => setBars(next))}
          />
        </div>
      )}
    </div>
  )
}

/**
 * The order of the list of all work, and so of previous and next: a choice of three, each its command. With one
 * piece of work, or none, there is nothing to put in order.
 */
function Order({ several }: { several: boolean }) {
  const order = useObserve((s) => s.order)
  const failures = useShellCommand('observe.order.failures')
  const slowest = useShellCommand('observe.order.slowest')
  const costliest = useShellCommand('observe.order.costliest')
  const enabled: Record<WorkOrder, boolean> = { failures: failures.enabled, slowest: slowest.enabled, costliest: costliest.enabled }
  const options: SelectOption<WorkOrder>[] = ORDERS.map(({ value, label }) => ({ value, label, disabled: value !== order && !enabled[value] }))
  return (
    <Select
      className="observe-dock__order"
      size="sm"
      aria-label="The order of the list"
      value={order}
      options={options}
      disabled={!several}
      onChange={(next) => {
        const chosen = ORDERS.find((known) => known.value === next)
        if (chosen) runOr(chosen.command, () => setOrder(chosen.value))
      }}
    />
  )
}

/** An icon button that runs a command, shows its chord and greys out while the command cannot run. */
function StepButton({ command, icon, label, otherwise }: { command: string; icon: ReactNode; label: string; otherwise: () => void }) {
  const state = useShellCommand(command)
  return (
    <IconButton size="sm" icon={icon} label={label} shortcut={state.chord} disabled={!state.enabled} data-command={command} onClick={() => runOr(command, otherwise)} />
  )
}

/** The same for something that is on or off: pressed while it is on. */
function ToggleButton({ command, icon, label, active, otherwise }: { command: string; icon: ReactNode; label: string; active: boolean; otherwise: () => void }) {
  const state = useShellCommand(command)
  return (
    <IconButton
      size="sm"
      icon={icon}
      label={label}
      shortcut={state.chord}
      active={active}
      disabled={!state.enabled}
      data-command={command}
      onClick={() => runOr(command, otherwise)}
    />
  )
}
