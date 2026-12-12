import { PLAY_KEY } from '../../factory/words/playKey'
import { liveMark } from '../../sim/bar/feedText'
import { HANDLE } from '../../sim/handle'
import { useLiveFeed } from '../../sim/liveFeed'
import { useSim } from '../../sim/simStore'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { currentDoc, toast } from '../context'
import { onlyIn } from '../interface'
import type { CommandDef } from '../meta'

/** The speeds the faster / slower commands step through. */
export const FLOW_SPEEDS = [0.25, 0.5, 1, 2, 4]

/** The next speed up or down the ladder from any speed, or the same speed at either end. */
export function stepSpeed(speed: number, direction: 1 | -1): number {
  if (direction > 0) return FLOW_SPEEDS.find((s) => s > speed + 1e-9) ?? speed
  return [...FLOW_SPEEDS].reverse().find((s) => s < speed - 1e-9) ?? speed
}

function currentSpeed(): number {
  return currentDoc().settings.sim.speed
}

function changeSpeed(direction: 1 | -1): void {
  const speed = stepSpeed(currentSpeed(), direction)
  if (speed === currentSpeed()) return
  // The speed is a way of watching, not an edit: it stays out of the undo history.
  useDoc.getState().apply(
    (draft) => {
      draft.settings.sim.speed = speed
    },
    { history: false },
  )
  // The flow bar shows the speed; without it, say what it is now.
  if (!useUI.getState().showUI) toast(`Data flow speed ${speed}×`)
}

/**
 * The flow module keeps its live-feed controls in a popover of the flow bar and opens it from its store.
 * Should that ever go away, the scripting interface is still there, and this says how to use it.
 *
 * In AI factory there is no flow bar, so no popover: there the store turns the feed itself on and off and says
 * so (docs/design/ai-factory-spec.md, 2.10; `toggleLiveFeed` in src/sim/simStore.ts). Nothing of the interface
 * is needed for that, so nothing is shown: a stage that is being presented stays bare.
 */
function openLiveFeed(): void {
  const sim = useSim.getState() as Partial<{ toggleLiveFeed: () => void }>
  if (typeof sim.toggleLiveFeed === 'function') {
    // In Basic the popover hangs off the flow bar, which is part of the interface.
    const ui = useUI.getState()
    if (ui.appMode === 'basic' && !ui.showUI) ui.setShowUI(true)
    sim.toggleLiveFeed()
    return
  }
  toast(
    'Drive the data flow from real events in the browser console: ' +
      `${HANDLE}.flow.connect("ws://localhost:8787") for a WebSocket, or ${HANDLE}.flow.emit({ from: "A", to: "B" }).`,
  )
}

/**
 * Basic's data flow. The first six run only in the Basic interface (docs/design/ai-factory-core.md, 1.5): in AI
 * factory they are greyed, say that data flow belongs to Basic, and leave P, Shift+P, E, the full stop and the
 * comma to the playback of a scenario (./factory.ts), which has the same keys.
 *
 * The live feed is the one that runs in both (docs/design/ai-factory-spec.md, 2.10): in AI factory a live event
 * lights the shape and the connector it names, with no work drawn, and the feed can be turned on and off there.
 */
export function flowCommands(): CommandDef[] {
  return [...onlyIn('basic', basicFlowCommands()), liveFeedCommand()]
}

/**
 * What the palette says under the live feed. In AI factory it also says whether the feed is on: the command
 * turns it over there, and once its message has gone nothing else on that screen shows which way it stands
 * (Basic has the flow bar's button for that).
 */
function liveFeedHint(): string {
  if (useUI.getState().appMode !== 'factory') return 'Show real events as packets'
  const feed = useLiveFeed.getState()
  // What a second run does there is the WebSocket's alone: the command turns it over.
  const socketWanted = feed.state !== 'off'
  // Where live events stand is asked first, of the function the status bar and the panel read: events arrive
  // through the app with the WebSocket off, and "The feed is on" beside "Live events: stopped" would be two opinions.
  const mark = liveMark(feed, Date.now())
  if (mark) return `Real events light the drawing. ${mark.label}${socketWanted ? '. Again: turns the WebSocket feed off' : ''}`
  return `Real events light the drawing. ${socketWanted ? 'The feed is on. Again: turns it off' : 'The feed is off'}`
}

function liveFeedCommand(): CommandDef {
  return {
    id: 'flow.liveFeed',
    title: 'Connect a live feed',
    group: 'Flow',
    keywords: 'websocket real events stream telemetry socket api script external data',
    run: openLiveFeed,
    meta: { hint: liveFeedHint },
  }
}

function basicFlowCommands(): CommandDef[] {
  return [
    {
      id: 'flow.toggle',
      title: 'Play data flow',
      group: 'Flow',
      keys: [PLAY_KEY],
      keywords: 'pause start run simulate simulation animate packets traffic toggle',
      run: () => useSim.getState().toggle(),
      checked: () => useSim.getState().playing,
      meta: { hint: 'Play or pause the packets travelling along connectors' },
    },
    {
      id: 'flow.stop',
      title: 'Stop and reset data flow',
      group: 'Flow',
      keys: ['Shift+P'],
      keywords: 'clear packets rewind halt end simulation',
      run: () => useSim.getState().stop(),
    },
    {
      id: 'flow.burst',
      title: 'Send a burst of packets',
      group: 'Flow',
      keys: ['E'],
      keywords: 'emit fire pulse inject send data once',
      run: () => {
        const { nodeIds } = useUI.getState().selection
        useSim.getState().burst(nodeIds.length > 0 ? nodeIds : undefined)
      },
      meta: { hint: 'From the selected shapes, or from every source' },
    },
    {
      id: 'flow.faster',
      title: 'Faster data flow',
      group: 'Flow',
      keys: ['.'],
      keywords: 'speed up quicker accelerate rate',
      run: () => changeSpeed(1),
      enabled: () => stepSpeed(currentSpeed(), 1) !== currentSpeed(),
      meta: { hint: () => `Now ${currentSpeed()}×`, unavailable: 'The data flow is at its fastest' },
    },
    {
      id: 'flow.slower',
      title: 'Slower data flow',
      group: 'Flow',
      keys: [','],
      keywords: 'speed down slow decelerate rate',
      run: () => changeSpeed(-1),
      enabled: () => stepSpeed(currentSpeed(), -1) !== currentSpeed(),
      meta: { hint: () => `Now ${currentSpeed()}×`, unavailable: 'The data flow is at its slowest' },
    },
    {
      id: 'flow.counters',
      title: 'Show packet counters',
      group: 'Flow',
      // N for numbers: a presenter flips these often.
      keys: ['Shift+N'],
      keywords: 'count numbers processed totals statistics hide toggle',
      run: () =>
        useDoc.getState().apply(
          (draft) => {
            draft.settings.sim.showCounters = !draft.settings.sim.showCounters
          },
          { history: false },
        ),
      checked: () => currentDoc().settings.sim.showCounters,
      meta: { hint: 'How many packets each shape has handled' },
    },
  ]
}
