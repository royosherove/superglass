import { useMemo, useSyncExternalStore } from 'react'
import { LET_LAYER_DOWN, LET_LAYER_DOWN_TITLE } from '../../commands/defs/layerRaise'
import { inFactory } from '../../commands/interface'
import { commandUnavailable } from '../../commands/meta'
import { liveChord, onCommandsChanged, runCommand } from '../../commands/registry'
import { useRun } from '../../factory'
import { reducedMotion } from '../../factory/runStore'
import { CONTINUE, JUMP, notShown, SEE_ALL } from '../../factory/words/leanLines'
import { WATCH_HINT_AT_STOP } from '../../factory/words/watch'
import { NEXT_TITLE } from '../../runDebug/words'
import { useSim } from '../../sim/simStore'
import { useDoc } from '../../store/docStore'
import { useRunDebug } from '../../store/runDebug'
import { useUI } from '../../store/uiStore'
import { TO_BREAKPOINT } from '../breakpoints/ids'
import { stopCountNow, stopSaysNow } from '../breakpoints/onStop'
import { CommandButton } from '../chrome/CommandButton'
import { useCommand } from '../chrome/useCommand'
import { raisedLabel } from '../chrome/statusText'
import { useCounts, useRaised } from '../chrome/useStatus'
import { Button, Tooltip } from '../kit'
import { useListStands } from '../layersHidden/stands'
import { onBreakMark } from '../runWatch/follow'
import { useReducedMotion } from '../tutorials/useReducedMotion'
import { notShownNow } from './layerRows'

/*
 * THE CHIPS of the simple UI's (UI-v2's) place line: a standing condition, said for as long as it lasts
 * whatever else is said meanwhile, with the one press that ends it. Each is words and one button in a holder
 * of the folder's own; it is no saying, no row of "Said earlier" and no region. In their order: the stop of a
 * run at a breakpoint, shapes that are not shown, layers that are raised. An agent at work is no chip: the sign over the diagram says
 * it (src/ui/agentSign), in this UI as in the classic one.
 */

/** The commands the two presses run: each is the classic UI's own, under the chip's word. */
export const PLAY = { factory: 'run.toggle', basic: 'flow.toggle' } as const
const SHOW_ALL = 'view.showAll'
/** What "See all" runs for the eyes: after "Show everything" where an eye is closed too, and in its place where an eye alone is closed. */
const SHOW_ALL_LAYERS = 'layer.showAll'

/** A chip's sentence, then a count, then a second sentence. Where the line is short the second sentence leaves first and the count after it; the tip says the whole. */
function Chip({ name, words, count, more, children }: { name: string; words: string; count?: string; more?: string; children: React.ReactNode }) {
  return (
    <span className="lean-chip" data-chip={name} data-testid={`lean-chip-${name}`}>
      <Tooltip content={[words, count, more].filter((part) => part !== undefined).join(' ')} side="bottom">
        <span className="lean-chip__says">
          <span className="lean-chip__words">{words}</span>
          {count !== undefined && ' '}
          {count !== undefined && <span className="lean-chip__count">{count}</span>}
          {more !== undefined && ' '}
          {more !== undefined && <span className="lean-chip__more">{more}</span>}
        </span>
      </Tooltip>
      {children}
    </span>
  )
}

/** Tells `listener` whenever what the stop's sayer would say may have changed: the run, the stop, the breakpoints, Basic's data flow, and that the values of a stop were seen. */
export function onStopChange(listener: () => void): () => void {
  const stops = [useRunDebug.subscribe(listener), useRun.subscribe(listener), useSim.subscribe(listener), useDoc.subscribe(listener), useUI.subscribe(listener), onBreakMark(listener)]
  return () => stops.forEach((stop) => stop())
}

/** What `play` of the run's store asks before it plays nothing: the run goes by the clock and less motion is asked of it. */
const playsNothingNow = (): boolean => useRun.getState().motion === 'time' && reducedMotion()

/**
 * Whether "Play" plays nothing by itself here: a run that goes by the clock, on a computer that asks for less
 * motion. A run in steps plays there, each step landing at once, and so does everything while a picture or a
 * film is made or a movie drives. The one place that answers it, for the sentence of the place and for the
 * stop's chip: it follows the computer's setting while the page is open, and the stores that `onStopChange` hears.
 */
export function usePlaysNothing(): boolean {
  const lessMotion = useReducedMotion()
  const nothing = useSyncExternalStore(onStopChange, playsNothingNow, playsNothingNow)
  return lessMotion && nothing
}

/**
 * The jump to the next breakpoint as a chip's button: one word, so that the count of the stop keeps its room. The
 * command's own title is its tip and its name for a screen reader. The tip names the key that the list of
 * commands shows for the jump, which is on no function key; the button is grey where the jump cannot run.
 */
function JumpButton() {
  const { title = NEXT_TITLE, enabled } = useCommand(TO_BREAKPOINT)
  const chord = useSyncExternalStore(onCommandsChanged, () => liveChord(TO_BREAKPOINT))
  return (
    <Tooltip content={title} shortcut={chord} side="bottom">
      <Button size="sm" aria-label={title} data-command={TO_BREAKPOINT} disabled={!enabled} onClick={() => void runCommand(TO_BREAKPOINT)}>
        {JUMP}
      </Button>
    </Tooltip>
  )
}

/** The words that `said` ends with after a blank, taken off: what stands before them. */
const without = (said: string, end: string): string => said.slice(0, -end.length - 1)

/**
 * A run that stands at a breakpoint: the stop's own sentence; then which stop it is and how many there are
 * ("Breakpoint 2 of 18."); then how the values are found, until they were seen once; and one button. The button
 * is "Continue", which plays on; in AI factory, where "Play" plays nothing by itself (`usePlaysNothing`), it is
 * the jump to the next breakpoint. Where the line is short the hint gives way before the count, and the sentence
 * is never cut. The count is handed in by the one place that laid it after the sentence (`stopCountNow`), and is
 * taken off the end as the hint is: no word is looked for in the sentence.
 */
function StopChip() {
  const says = useSyncExternalStore(onStopChange, stopSaysNow, stopSaysNow)
  const count = useSyncExternalStore(onStopChange, stopCountNow, stopCountNow)
  const factory = inFactory()
  const jumps = usePlaysNothing() && factory
  const play = PLAY[factory ? 'factory' : 'basic']
  const title = useCommand(play).title
  if (says === null) return null
  const hint = says.endsWith(` ${WATCH_HINT_AT_STOP}`) ? WATCH_HINT_AT_STOP : undefined
  const counted = hint === undefined ? says : without(says, hint)
  return (
    <Chip name="stop" words={count === null ? counted : without(counted, count)} count={count ?? undefined} more={hint}>
      {jumps ? (
        <JumpButton />
      ) : (
        <CommandButton command={play} label={title ?? CONTINUE} size="sm" tooltipSide="bottom">
          {CONTINUE}
        </CommandButton>
      )}
    </Chip>
  )
}

/** No layer set aside: what the chip counts of them while the list "Layers hidden here" says them on the stage. */
const NONE_ASIDE: readonly string[] = []

/**
 * Shapes that are not shown: a person's "show only", the layers whose eye is closed (each shape counted once,
 * the layers named), and the layers an agent set aside on this page, unless the list on the stage says those.
 * Never while a story holds the set; while a phase holds the stage no eye is counted. "See all" is one button:
 * "Show everything" where that can run, which then opens the eyes too; "Show all layers" where an eye alone is
 * closed.
 */
function NotShownChip() {
  const layers = useDoc((s) => s.doc.layers)
  const nodes = useDoc((s) => s.doc.nodes)
  const shownIds = useUI((s) => (s.shownBy === 'person' ? s.shownNodeIds : null))
  const asideIds = useUI((s) => s.asideLayerIds)
  const listed = useListStands()
  const eyes = useUI((s) => !s.phaseHolds)
  const total = useCounts().nodes
  const everything = useCommand(SHOW_ALL)
  const allLayers = useCommand(SHOW_ALL_LAYERS)
  const { shown, hidden, aside } = useMemo(() => notShownNow({ layers, nodes, shownIds, aside: listed ? NONE_ASIDE : asideIds, eyes }), [layers, nodes, shownIds, asideIds, listed, eyes])
  if (shown === null && aside === 0) return null
  const press = everything.enabled ? everything : allLayers
  const eyeClosed = eyes && layers.some((layer) => !layer.visible)
  return (
    <Chip name="not-shown" words={notShown(shown, total, aside, hidden)}>
      <CommandButton command={press.id} label={press.title ?? SEE_ALL} size="sm" tooltipSide="bottom" afterRun={everything.enabled && eyeClosed ? () => runCommand(SHOW_ALL_LAYERS) : undefined}>
        {SEE_ALL}
      </CommandButton>
    </Chip>
  )
}

/**
 * Layers that are raised in the 3D view: the words of the classic UI's status bar, and "Let layer down" itself,
 * which works on the active layer and says why where that one cannot come down.
 */
function RaisedChip() {
  const raised = useRaised()
  const letDown = useCommand(LET_LAYER_DOWN)
  if (raised.length === 0) return null
  const title = letDown.title ?? LET_LAYER_DOWN_TITLE
  return (
    <Chip name="raised" words={raisedLabel(raised)}>
      <CommandButton command={LET_LAYER_DOWN} label={letDown.enabled ? title : (commandUnavailable(LET_LAYER_DOWN) ?? title)} size="sm" tooltipSide="bottom">
        {title}
      </CommandButton>
    </Chip>
  )
}

export function Chips() {
  return (
    <>
      <StopChip />
      <NotShownChip />
      <RaisedChip />
    </>
  )
}
