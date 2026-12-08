import { openScenario, useRun } from '../../../factory'
import { hasLoad } from '../../../model/factory'
import { useUI } from '../../../store/uiStore'
import type { SidePanelTab } from '../../../store/uiStore'
import { lookForAgent } from '../../agent/asking'
import { viewOpensOn } from '../../sidePanel/away'
import { loadKey } from './session'
import { startStageNotes } from './stageNotes'

/**
 * What happens when the Bottleneck view opens and when it closes, what it says in the status bar while it is
 * open, and what the Agent tab offers there (ai-factory-toc.md, T3.6, T3.7 and T8.4). The shell calls `enter`
 * and `leave` once each (src/ui/factory/lifecycle.ts) and sets the motion in time itself.
 *
 * Opening asks for no run and says no part: the view registers that it plays the load and shows a run the moment
 * it opens (index.ts), and the lifecycle tells the runtime both. The load opens paused, and the what-if that was
 * on the stage stays. The view's tab of the side panel comes forward the first time in a session; the view's
 * plates and its spotlight are set (stageNotes.ts); the agent chat is asked to look for its server if it has not
 * yet. Closing takes off the stage what only this view put there.
 *
 * **The playhead's rule** (T3.6): the playhead goes to the worst moment (the moment the line for the bottleneck
 * was longest, `Constraint.moment`) only if it has never moved for this load; otherwise it stays where the person
 * left it (the specification's 2.3: a switch of view loses no playhead). The bottleneck is read in idle time
 * after the run, so the rule waits for it, and gives way the moment the playhead moves by any other hand.
 * Opened by "Play all the work from the start" (`factory.stream`, T2.6) the load is at its start and playing when the rule
 * looks, which is a playhead that has moved: it stays with the stream.
 */

/* ------------------------------------------------------------ the playhead's rule */

/** The loads whose playhead has moved since the page opened: by the playback, by a seek or a step, in whichever view. */
const moved = new Set<string>()

/**
 * Notes a load whose playhead is anywhere but at rest at its start. True when the load on the stage has moved.
 *
 * The playhead is the load's own once the record on the stage is no longer the lead's. A swap of part says the
 * part first and brings the load's record, on its own playhead, after it (`setPart`): the moment read in between
 * is where the LEAD was left, stepped or played in Build or Story, and is no move of the load's.
 */
function noteMoved(): boolean {
  const { part, playing, time, run } = useRun.getState()
  if (part !== 'load' || !hasLoad(openScenario())) return false
  const key = loadKey()
  if ((playing || time > 0) && run?.part !== 'lead') moved.add(key)
  return moved.has(key)
}

let stopWatching: (() => void) | null = null

/**
 * Follows the playhead of every load from now on, whichever view is open, so that the view knows when it opens
 * whether the playhead has ever moved. The view's folder starts it once, when it loads (index.ts). Returns the
 * function that stops it and forgets what moved (for tests).
 */
export function watchPlayhead(): () => void {
  if (stopWatching) return stopWatching
  noteMoved()
  const unsubscribe = useRun.subscribe((state, before) => {
    if (state.time !== before.time || state.playing !== before.playing || state.part !== before.part) noteMoved()
  })
  stopWatching = () => {
    unsubscribe()
    moved.clear()
    stopWatching = null
  }
  return stopWatching
}

/** True when the playhead of the load on the stage has moved since the page opened. For tests and scripts. */
export function playheadMoved(): boolean {
  return noteMoved()
}

/**
 * The rule itself: with a whole record of the load on the stage, its bottleneck read and a playhead that never
 * moved, the playhead goes to the worst moment, paused. Then it has moved: the rule holds once for a load.
 */
function goToWorstOnce(): void {
  const { run, status, part, constraint } = useRun.getState()
  if (part !== 'load' || !hasLoad(openScenario()) || noteMoved()) return
  if (!run || status !== 'ready' || constraint === null) return
  moved.add(loadKey())
  if (!(constraint.moment > 0)) return
  useRun.getState().seek(Math.min(constraint.moment, run.ended))
}

/** Holds the rule for as long as the view is open: for the load it opens on, and for another scenario taken in hand there. */
function followRule(): () => void {
  let stopped = false
  // After whoever opened the view has finished: "Play all the work from the start" starts the load playing right after
  // it opens the view, and the rule must find it so.
  const first = setTimeout(() => {
    if (!stopped) goToWorstOnce()
  }, 0)
  const stopRun = useRun.subscribe((state, before) => {
    if (stopped) return
    if (state.run !== before.run || state.status !== before.status || state.constraint !== before.constraint || state.part !== before.part) goToWorstOnce()
  })
  return () => {
    stopped = true
    clearTimeout(first)
    stopRun()
  }
}

/* ------------------------------------------------------------- opening and closing */

/**
 * The tab of the side panel that was showing when the view was last left; null until it has been left once. The
 * side panel shows one tab for every view, and the others change it on the way: none of that is a choice the
 * person made here.
 */
let tabAtLeave: SidePanelTab | null = null
/** Bottleneck has been opened in this session. */
let tabShown = false

/**
 * The view's own tab comes forward in place of Design the first time Bottleneck opens in a session (T3.6), as
 * Story's, Simulate's and Observe's do. After that the person's choice stands: the tab they had here when they
 * left is the one they come back to. The agent's chat is never taken away: someone who is talking to the agent,
 * or whom the agent brought here, goes on reading it.
 */
function showTab(): void {
  const tab = tabShown ? tabAtLeave : 'view'
  tabShown = true
  // By the side panel's own rule (src/ui/sidePanel/away.ts): never in place of the chat, and a panel that a
  // person put away stays away and shows this tab when it comes back.
  if (tab !== null) viewOpensOn(tab)
}

/** What `enter` started, for `leave` to stop. */
let stopRule: (() => void) | null = null
let stopNotes: (() => void) | null = null

function stop(): void {
  stopRule?.()
  stopRule = null
  stopNotes?.()
  stopNotes = null
}

export function enter(): void {
  stop()
  showTab()
  // The agent chat looks for its server the first time its own tab is shown. This view's button for the agent
  // must say what it does from the first press ("Put this question in the chat", or with nobody to ask "Copy the question"):
  // so the chat is asked to look when the view opens, if it has not looked yet, by the
  // chat's own function. It asks nothing of a page that may not ask a server, and looks once.
  lookForAgent()
  stopRule = followRule()
  stopNotes = startStageNotes()
}

export function leave(): void {
  tabAtLeave = useUI.getState().sidePanel
  // Stopping the notes takes the plates, the caption and this view's spotlight off.
  stop()
  // Whatever else was lit while the view was open goes with it: nothing of the view that was left stays on the stage.
  useRun.getState().setSpotlight(null)
}

/** Forgets what the session knows of the tab and the playheads. For tests. */
export function resetEnter(): void {
  stop()
  tabAtLeave = null
  tabShown = false
  moved.clear()
}

/* ------------------------------------------------------------- the status bar */

/** The view's sentence for the status bar, for when nothing else has one (T3.6): a fixed string of the view's registration. */
export const hint = 'Shift+Z tries the one that is picked. Shift+9: the next thing to try. Shift+Y: the bottleneck.'

/* --------------------------------------------------------------- the Agent tab */

/** What the Agent tab offers under its message box while Bottleneck is open (T8.4), word for word: five fixed sentences. */
export const suggestions: readonly string[] = Object.freeze([
  'What holds this factory back, and what would you try first?',
  'Try everything that costs nothing and tell me which gets most done',
  'Is it a rule or a shortage, and has it been tried?',
  'What is waiting right now, and for what?',
  'Make the best one the drawing and guard it',
])
